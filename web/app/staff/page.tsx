'use client';

/**
 * /staff — 스태프 QR 스캐너 페이지
 *
 * 기능:
 * 1. PIN 로그인 (JWT 토큰 발급 → localStorage 저장)
 * 2. 모드 선택 — 라벨프린터 사용(QR 스캔) / 미사용(태블릿 서명 키오스크)
 * 3. 행사 선택 (오프라인 캐시 대상 지정용 — 온라인 스캔은 QR에 담긴 행사로 자동 처리)
 * 4. QR 스캔 → /api/scan 호출 → 결과 표시
 * 5. 오프라인 명단 사전 동기화
 * 6. 재인쇄 버튼
 * 7. Print Bridge 상태 표시
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';

const Scanner = dynamic(() => import('@/components/Scanner'), {
  ssr: false,
  loading: () => (
    <div className="flex items-center justify-center h-64 bg-gray-100 rounded-xl">
      <div className="w-8 h-8 border-4 border-primary-600 border-t-transparent rounded-full animate-spin" />
    </div>
  ),
});

type ScanStatus = 'idle' | 'loading' | 'success' | 'already_attended' | 'not_found' | 'error';

interface ScanResult {
  status: ScanStatus;
  name?: string;
  org?: string;
  attendedAt?: string;
  printed?: boolean;
  printError?: string;
  error?: string;
  token?: string;
  event?: string;
}

const TOKEN_KEY = 'staff_auth_token';
const OFFLINE_DB_KEY = 'offline_attendees';

/** 저장된 출석시각에서 시:분:초만 추출 (KST 'YYYY-MM-DD HH:mm:ss' 또는 구 ISO 대응) */
function formatAttendedTime(v: string): string {
  const m = v.match(/(\d{2}):(\d{2}):(\d{2})/);
  return m ? `${m[1]}:${m[2]}:${m[3]}` : v;
}
const OFFLINE_DB_EVENT_KEY = 'offline_attendees_event';
const SELECTED_EVENT_KEY = 'staff_selected_event';
const MODE_KEY = 'staff_mode';

type StaffMode = 'scan' | 'kiosk';

/** QR 스캔 텍스트(URL 또는 UUID)에서 token·event를 함께 추출 */
function extractTokenAndEvent(text: string): { token: string; event?: string } | null {
  try {
    const url = new URL(text);
    const token = url.searchParams.get('token') || url.searchParams.get('TOKEN');
    if (token) return { token, event: url.searchParams.get('event') || url.searchParams.get('EVENT') || undefined };
  } catch { /* 절대 URL 아님 */ }
  try {
    const qmark = text.indexOf('?');
    if (qmark !== -1) {
      const params = new URLSearchParams(text.slice(qmark + 1));
      const token = params.get('token') || params.get('TOKEN');
      if (token) return { token, event: params.get('event') || params.get('EVENT') || undefined };
    }
  } catch { /* 무시 */ }
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(text)) {
    return { token: text };
  }
  return null;
}

export default function StaffPage() {
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [pin, setPin] = useState('');
  const [pinError, setPinError] = useState('');
  const [pinLoading, setPinLoading] = useState(false);

  const [events, setEvents] = useState<string[]>([]);
  const [selectedEvent, setSelectedEvent] = useState('');

  const [mode, setMode] = useState<StaffMode | null>(null);
  const router = useRouter();

  const [scannerActive, setScannerActive] = useState(false);
  const [scanResult, setScanResult] = useState<ScanResult | null>(null);
  const [manualToken, setManualToken] = useState('');

  const [printBridgeStatus, setPrintBridgeStatus] = useState<'unknown' | 'online' | 'offline'>('unknown');
  const [offlineSyncStatus, setOfflineSyncStatus] = useState<'idle' | 'syncing' | 'done' | 'error'>('idle');

  // 현장 추가 인원 — 이름·소속을 직접 입력해 명찰만 출력 (시트 기록은 스태프가 직접)
  const [walkName, setWalkName] = useState('');
  const [walkOrg, setWalkOrg] = useState('');
  const [walkPrint, setWalkPrint] = useState<
    { state: 'idle' } | { state: 'printing' } | { state: 'done'; name: string; dryRun: boolean; cut: boolean } | { state: 'error'; message: string }
  >({ state: 'idle' });

  const scanInputRef = useRef<HTMLInputElement>(null);

  // 스캔 결과가 없을 때 스캐너 입력창에 자동 포커스
  useEffect(() => {
    if (!scanResult) {
      setTimeout(() => scanInputRef.current?.focus(), 150);
    }
  }, [scanResult]);

  // ── 인증 토큰 · 모드 복원 ──────────────────────────────────────────────────
  // 키오스크 모드로 저장돼 있으면 태블릿이 새로고침·재부팅 후 자동으로 복귀한다.
  // (?mode=choose 가 스태프의 탈출구 — useSearchParams 를 쓰면 이 페이지에도
  //  Suspense 래퍼가 필요해지므로 클라이언트 전용 효과에서 직접 읽는다)
  useEffect(() => {
    const stored = localStorage.getItem(TOKEN_KEY);
    if (stored) setAuthToken(stored);

    const storedMode = localStorage.getItem(MODE_KEY);
    const wantChoose = new URLSearchParams(window.location.search).get('mode') === 'choose';

    if (storedMode === 'kiosk' && stored && !wantChoose) {
      let ev = '';
      try { ev = localStorage.getItem(SELECTED_EVENT_KEY) ?? ''; } catch { /* 무시 */ }
      router.replace('/staff/kiosk' + (ev ? `?event=${encodeURIComponent(ev)}` : ''));
      return;
    }
    if (storedMode === 'scan' && !wantChoose) setMode('scan');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── 로그인 후 초기화 ───────────────────────────────────────────────────────
  useEffect(() => {
    if (!authToken) return;
    fetchEvents();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authToken]);

  // 프린터 상태는 라벨프린터 모드에서만 확인 (키오스크에서 불필요한 경고 방지)
  useEffect(() => {
    if (!authToken || mode !== 'scan') return;
    checkPrintBridge();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authToken, mode]);

  // 행사 선택이 바뀔 때마다 그 행사 기준으로 오프라인 명단 재동기화 (스캔 모드 전용)
  useEffect(() => {
    if (!authToken || !selectedEvent || mode !== 'scan') return;
    prefetchOfflineData(selectedEvent);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authToken, selectedEvent, mode]);

  // ── PIN 로그인 ─────────────────────────────────────────────────────────────
  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setPinLoading(true);
    setPinError('');

    try {
      const res = await fetch('/api/auth/staff', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin }),
      });
      const data = await res.json();

      if (!res.ok) {
        setPinError(data.error ?? '로그인 실패');
        return;
      }

      localStorage.setItem(TOKEN_KEY, data.token);
      setAuthToken(data.token);
    } catch {
      setPinError('네트워크 오류가 발생했습니다.');
    } finally {
      setPinLoading(false);
      setPin('');
    }
  }

  function handleLogout() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(MODE_KEY);
    setAuthToken(null);
    setMode(null);
    setScannerActive(false);
    setScanResult(null);
  }

  // ── 모드 선택 ──────────────────────────────────────────────────────────────
  function chooseScanMode() {
    try { localStorage.setItem(MODE_KEY, 'scan'); } catch { /* 무시 */ }
    setMode('scan');
  }

  function chooseKioskMode() {
    try {
      localStorage.setItem(MODE_KEY, 'kiosk');
      // 이 태블릿이 전에 스캔 콘솔로 쓰였다면 오프라인 캐시에 전원의 qr_token 이
      // 남아 있다 — 참석자가 만지는 기기이므로 반드시 지운다.
      localStorage.removeItem(OFFLINE_DB_KEY);
      localStorage.removeItem(OFFLINE_DB_KEY + '_ts');
      localStorage.removeItem(OFFLINE_DB_EVENT_KEY);
    } catch { /* 무시 */ }
    router.push('/staff/kiosk' + (selectedEvent ? `?event=${encodeURIComponent(selectedEvent)}` : ''));
  }

  function resetMode() {
    try { localStorage.removeItem(MODE_KEY); } catch { /* 무시 */ }
    setMode(null);
    setScannerActive(false);
    setScanResult(null);
  }

  // ── 행사 목록 로드 ─────────────────────────────────────────────────────────
  async function fetchEvents() {
    let storedPreference = '';
    try { storedPreference = localStorage.getItem(SELECTED_EVENT_KEY) ?? ''; } catch { /* 무시 */ }

    try {
      const res = await fetch('/api/events', { headers: { Authorization: `Bearer ${authToken}` } });
      const data = await res.json();
      const list: string[] = res.ok ? (data.events ?? []) : [];
      setEvents(list);
      if (list.length > 0) {
        setSelectedEvent(list.includes(storedPreference) ? storedPreference : list[0]);
      }
    } catch { /* 오프라인일 수 있음 — 이전 선택값 유지 */ }
  }

  function handleEventChange(value: string) {
    setSelectedEvent(value);
    try { localStorage.setItem(SELECTED_EVENT_KEY, value); } catch { /* 무시 */ }
  }

  // ── Print Bridge 상태 확인 ─────────────────────────────────────────────────
  async function checkPrintBridge() {
    try {
      const res = await fetch('/api/print', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.status === 401) {
        handleLogout();
        return;
      }
      const data = await res.json();
      setPrintBridgeStatus(data.online ? 'online' : 'offline');
    } catch {
      setPrintBridgeStatus('offline');
    }
  }

  // ── 오프라인 명단 동기화 (선택된 행사 기준) ─────────────────────────────────
  async function prefetchOfflineData(event: string) {
    setOfflineSyncStatus('syncing');
    try {
      const res = await fetch(`/api/attendees/all?event=${encodeURIComponent(event)}`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.status === 401) {
        handleLogout();
        return;
      }
      if (!res.ok) throw new Error('API 오류');
      const data = await res.json();
      localStorage.setItem(OFFLINE_DB_KEY, JSON.stringify(data));
      localStorage.setItem(OFFLINE_DB_EVENT_KEY, event);
      localStorage.setItem(OFFLINE_DB_KEY + '_ts', Date.now().toString());
      setOfflineSyncStatus('done');
    } catch {
      setOfflineSyncStatus('error');
    }
  }

  // ── QR 스캔 처리 ──────────────────────────────────────────────────────────
  const handleScan = useCallback(async (token: string, scannedEvent?: string) => {
    const event = scannedEvent || selectedEvent;

    if (!event) {
      setScanResult({ status: 'error', token, error: '행사가 선택되지 않았습니다. 상단에서 행사를 선택해 주세요.' });
      return;
    }

    setScannerActive(false);
    setScanResult({ status: 'loading', token, event });

    try {
      const res = await fetch('/api/scan', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ token, event }),
      });
      const data = await res.json();

      if (res.status === 401) {
        handleLogout();
        return;
      }

      setScanResult({
        status: data.status ?? (res.ok ? 'success' : 'error'),
        ...data,
        token,
        event,
      });
    } catch {
      // 오프라인 폴백 — 사전 동기화된 명단(선택된 행사 기준)에서 조회
      const offlineResult = lookupOffline(token, event);
      setScanResult(
        offlineResult
          ? { status: 'success', ...offlineResult, token, event, printError: '오프라인 모드 — 인쇄 불가' }
          : { status: 'error', error: '네트워크 오류. 오프라인 캐시에도 없는 참가자입니다.', token, event }
      );
    }
  }, [authToken, selectedEvent]);

  function lookupOffline(token: string, event: string) {
    const cachedEvent = localStorage.getItem(OFFLINE_DB_EVENT_KEY);
    if (cachedEvent !== event) return null; // 다른 행사로 동기화된 캐시는 사용하지 않음
    const raw = localStorage.getItem(OFFLINE_DB_KEY);
    if (!raw) return null;
    const list: Array<{ qrToken: string; name: string; org: string; isAttended: boolean; attendedAt: string | null }> = JSON.parse(raw);
    const found = list.find((a) => a.qrToken === token);
    if (!found) return null;
    return { name: found.name, org: found.org, isAttended: found.isAttended, attendedAt: found.attendedAt ?? undefined };
  }

  // ── 재인쇄 ────────────────────────────────────────────────────────────────
  async function handleReprint() {
    if (!scanResult?.token || !scanResult?.event) return;
    try {
      const res = await fetch('/api/scan', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ token: scanResult.token, event: scanResult.event }),
      });
      const data = await res.json();
      setScanResult((prev) => prev ? { ...prev, printed: data.success, printError: data.error } : prev);
    } catch {
      setScanResult((prev) => prev ? { ...prev, printError: '재인쇄 요청 실패' } : prev);
    }
  }

  // ── 현장 추가 인원 명찰 출력 ──────────────────────────────────────────────
  async function handleWalkInPrint() {
    const name = walkName.trim();
    const org = walkOrg.trim();
    if (!name || walkPrint.state === 'printing') return;

    setWalkPrint({ state: 'printing' });
    try {
      const res = await fetch('/api/print', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ name, org }),
      });
      if (res.status === 401) {
        handleLogout();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setWalkPrint({ state: 'error', message: data.error ?? '출력에 실패했습니다.' });
        return;
      }
      setWalkPrint({ state: 'done', name, dryRun: !!data.dryRun, cut: !!data.cut });
      setWalkName('');
      setWalkOrg('');
      // 블루투스 스캐너는 키보드처럼 입력되므로, 다음 QR이 이름칸에 들어가지 않게 스캔칸으로 복귀
      setTimeout(() => scanInputRef.current?.focus(), 100);
    } catch {
      setWalkPrint({ state: 'error', message: '프린터 연결을 확인해주세요.' });
    }
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // PIN 로그인 화면
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  if (!authToken) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-primary-900 px-4">
        <div className="max-w-sm w-full">
          <div className="text-center mb-8">
            <p className="text-xs font-medium text-primary-300 mb-1 tracking-widest">
              서울특별시사회복지사협회
            </p>
            <h1 className="text-2xl font-bold text-white mb-1">출석라벨 시스템</h1>
            <p className="text-primary-200 text-sm">스태프 전용</p>
          </div>

          <form onSubmit={handleLogin} className="card space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                스태프 PIN
              </label>
              <input
                type="password"
                inputMode="numeric"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="PIN 입력"
                className="w-full border border-gray-300 rounded-xl px-4 py-3 text-center text-2xl tracking-widest focus:outline-none focus:ring-2 focus:ring-primary-500"
                maxLength={8}
                autoFocus
              />
              {pinError && <p className="text-red-500 text-sm mt-1">{pinError}</p>}
            </div>
            <button
              type="submit"
              disabled={pinLoading || pin.length < 4}
              className="btn-primary w-full"
            >
              {pinLoading ? '확인 중...' : '입장'}
            </button>
          </form>
        </div>
      </main>
    );
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 모드 선택 화면 (라벨프린터 사용 / 미사용)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  if (mode === null) {
    return (
      <main className="min-h-screen bg-primary-900 px-4 py-10">
        <div className="max-w-md mx-auto">
          <div className="text-center mb-8">
            <p className="text-xs font-medium text-primary-300 mb-1 tracking-widest">
              서울특별시사회복지사협회
            </p>
            <h1 className="text-2xl font-bold text-white mb-1">출석 방식 선택</h1>
            <p className="text-primary-200 text-sm">어떻게 출석을 받으시겠어요?</p>
          </div>

          {/* 행사 선택 (2개 이상일 때만) */}
          {events.length > 1 && (
            <div className="card mb-4">
              <label className="block text-sm font-medium text-gray-700 mb-1">행사</label>
              <select
                value={selectedEvent}
                onChange={(e) => handleEventChange(e.target.value)}
                className="w-full border-2 border-gray-200 rounded-xl px-4 py-3 text-base bg-white
                           focus:border-primary-500 focus:outline-none"
              >
                {events.map(ev => <option key={ev} value={ev}>{ev}</option>)}
              </select>
            </div>
          )}
          {events.length === 1 && (
            <p className="text-center text-primary-200 text-sm mb-4">{selectedEvent}</p>
          )}

          <div className="space-y-4">
            <button
              onClick={chooseScanMode}
              className="card w-full text-left hover:ring-2 hover:ring-primary-400 transition-shadow"
            >
              <div className="flex items-start gap-4">
                <span className="text-4xl flex-shrink-0">🖨️</span>
                <div>
                  <p className="text-lg font-bold text-gray-900">라벨프린터 사용</p>
                  <p className="text-sm text-gray-500 mt-1 leading-relaxed">
                    참가자 QR을 스캔해 출석 처리하고 명찰을 인쇄합니다.
                    <br />프린터가 연결된 PC에서 사용하세요.
                  </p>
                </div>
              </div>
            </button>

            <button
              onClick={chooseKioskMode}
              disabled={!selectedEvent}
              className="card w-full text-left hover:ring-2 hover:ring-primary-400 transition-shadow
                         disabled:opacity-50"
            >
              <div className="flex items-start gap-4">
                <span className="text-4xl flex-shrink-0">✍️</span>
                <div>
                  <p className="text-lg font-bold text-gray-900">라벨프린터 미사용</p>
                  <p className="text-sm text-gray-500 mt-1 leading-relaxed">
                    태블릿을 놓아두면 참석자가 직접 이름을 찾아 서명합니다.
                    <br />프린터가 필요 없습니다.
                  </p>
                </div>
              </div>
            </button>
          </div>

          {/* 출석부는 모드와 무관하게 여기서도 바로 인쇄 */}
          {selectedEvent && (
            <a
              href={`/staff/roster?event=${encodeURIComponent(selectedEvent)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-6 flex items-center justify-between bg-primary-800 text-white rounded-xl px-4 py-3
                         hover:bg-primary-700 transition-colors"
            >
              <span className="text-sm font-semibold">📋 출석부 인쇄 · PDF 저장</span>
              <span className="text-lg">›</span>
            </a>
          )}

          <button
            onClick={handleLogout}
            className="w-full text-center text-primary-300 hover:text-white text-sm mt-4 py-2"
          >
            로그아웃
          </button>
        </div>
      </main>
    );
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 스태프 메인 화면
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  return (
    <main className="min-h-screen bg-gray-50">
      {/* 헤더 */}
      <header className="bg-primary-800 text-white px-4 py-3 flex items-center justify-between">
        <div>
          <p className="font-bold">출석라벨 시스템</p>
          <p className="text-xs text-primary-200">스태프 콘솔</p>
        </div>
        <div className="flex items-center gap-3">
          {/* Print Bridge 상태 */}
          <div className="flex items-center gap-1 text-xs">
            <span
              className={`w-2 h-2 rounded-full ${
                printBridgeStatus === 'online' ? 'bg-green-400' :
                printBridgeStatus === 'offline' ? 'bg-red-400' : 'bg-gray-400'
              }`}
            />
            <span className="text-primary-200">
              {printBridgeStatus === 'online' ? '프린터 연결됨' :
               printBridgeStatus === 'offline' ? '프린터 오프라인' : '프린터 확인 중'}
            </span>
          </div>
          <button onClick={resetMode} className="text-xs text-primary-200 hover:text-white">
            모드 변경
          </button>
          <button onClick={handleLogout} className="text-xs text-primary-200 hover:text-white">
            로그아웃
          </button>
        </div>
      </header>

      <div className="max-w-sm mx-auto px-4 py-6 space-y-4">
        {/* 행사 선택 */}
        {events.length > 0 && (
          <div className="card space-y-1.5">
            <label className="block text-xs font-semibold text-gray-500">담당 행사</label>
            {events.length > 1 ? (
              <select
                value={selectedEvent}
                onChange={(e) => handleEventChange(e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary-500"
              >
                {events.map(ev => <option key={ev} value={ev}>{ev}</option>)}
              </select>
            ) : (
              <p className="text-sm font-semibold text-gray-800">{selectedEvent}</p>
            )}
            <p className="text-xs text-gray-400">
              QR 온라인 스캔은 자동으로 올바른 행사에 반영됩니다. 이 선택은 오프라인 캐시 대상용입니다.
            </p>
            {selectedEvent && (
              <a
                href={`/staff/roster?event=${encodeURIComponent(selectedEvent)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1 inline-flex items-center gap-1.5 text-sm font-medium text-primary-700 bg-primary-50 hover:bg-primary-100 rounded-lg px-3 py-2 transition-colors"
              >
                📋 이 행사 출석부 인쇄 · PDF 저장
              </a>
            )}
          </div>
        )}
        {events.length === 0 && (
          <div className="status-warning text-xs">
            등록된 행사가 없습니다. 구글 시트에서 행사를 먼저 만들어 주세요.
          </div>
        )}

        {/* 오프라인 동기화 상태 */}
        {offlineSyncStatus !== 'idle' && (
          <div className={`text-xs px-3 py-2 rounded-lg flex items-center gap-2 ${
            offlineSyncStatus === 'done' ? 'bg-green-50 text-green-700' :
            offlineSyncStatus === 'syncing' ? 'bg-blue-50 text-blue-700' :
            'bg-amber-50 text-amber-700'
          }`}>
            {offlineSyncStatus === 'syncing' && (
              <div className="w-3 h-3 border-2 border-current border-t-transparent rounded-full animate-spin flex-shrink-0" />
            )}
            {offlineSyncStatus === 'done' && '✓ 오프라인 명단 동기화 완료'}
            {offlineSyncStatus === 'syncing' && '명단 동기화 중...'}
            {offlineSyncStatus === 'error' && '명단 동기화 실패 — 온라인 전용 모드'}
          </div>
        )}

        {/* 스캔 결과 */}
        {scanResult && scanResult.status !== 'loading' && (
          <ScanResultCard
            result={scanResult}
            onReprint={handleReprint}
            onNextScan={() => {
              setScanResult(null);
              setScannerActive(true);
            }}
          />
        )}

        {/* 로딩 */}
        {scanResult?.status === 'loading' && (
          <div className="card flex items-center gap-3">
            <div className="w-8 h-8 border-4 border-primary-600 border-t-transparent rounded-full animate-spin flex-shrink-0" />
            <p className="text-gray-600">처리 중...</p>
          </div>
        )}

        {/* 스캐너 */}
        {!scanResult && (
          <div className="card space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-gray-800">QR 코드 스캔</h2>
              <div className="flex items-center gap-1.5 text-xs bg-green-50 text-green-700 px-2 py-1 rounded-full">
                <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
                스캐너 대기 중
              </div>
            </div>

            {/* 블루투스 스캐너 / 수동 입력 */}
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const raw = (scanInputRef.current?.value ?? manualToken).trim();
                if (!raw) return;
                const parsed = extractTokenAndEvent(raw);
                handleScan(parsed?.token ?? raw, parsed?.event);
                setManualToken('');
                if (scanInputRef.current) scanInputRef.current.value = '';
              }}
            >
              <input
                ref={scanInputRef}
                type="password"
                value={manualToken}
                onChange={(e) => setManualToken(e.target.value)}
                placeholder="스캐너로 읽어주세요 (영문 자판 권장)"
                className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 font-mono tracking-widest"
              />
              <button
                type="submit"
                className="bg-primary-700 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-primary-800"
              >
                확인
              </button>
            </form>

            {/* 카메라 토글 */}
            <div className="border-t pt-3">
              <button
                onClick={() => setScannerActive((v) => !v)}
                className={`text-sm font-medium px-3 py-1 rounded-lg transition-colors ${
                  scannerActive
                    ? 'bg-red-100 text-red-700 hover:bg-red-200'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                {scannerActive ? '카메라 끄기' : '카메라도 사용하기'}
              </button>
            </div>

            {scannerActive && <Scanner onScan={handleScan} active={scannerActive} />}
          </div>
        )}

        {/* 현장 추가 인원 — 직접 입력 출력 */}
        <div className="card space-y-3">
          <div>
            <h2 className="font-semibold text-gray-800">현장 추가 인원 명찰 출력</h2>
            <p className="text-xs text-gray-500 mt-0.5">
              명단에 없는 분은 이름·소속을 입력해 바로 출력하세요. 스프레드시트에는 직접 적어주세요.
            </p>
          </div>
          <form
            className="space-y-2"
            onSubmit={(e) => { e.preventDefault(); handleWalkInPrint(); }}
          >
            <input
              value={walkName}
              onChange={(e) => { setWalkName(e.target.value); if (walkPrint.state !== 'printing') setWalkPrint({ state: 'idle' }); }}
              placeholder="이름 (필수)"
              maxLength={30}
              autoComplete="off"
              className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
            <input
              value={walkOrg}
              onChange={(e) => { setWalkOrg(e.target.value); if (walkPrint.state !== 'printing') setWalkPrint({ state: 'idle' }); }}
              placeholder="소속 (예: 가락종합사회복지관)"
              maxLength={60}
              autoComplete="off"
              className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
            <button
              type="submit"
              disabled={!walkName.trim() || walkPrint.state === 'printing'}
              className="w-full bg-primary-700 text-white py-3 rounded-lg font-semibold hover:bg-primary-800 disabled:bg-gray-300 disabled:cursor-not-allowed"
            >
              {walkPrint.state === 'printing' ? '출력 중...' : '🖨️ 명찰 출력'}
            </button>
          </form>
          {walkPrint.state === 'done' && (
            <p className="text-sm text-green-700 bg-green-50 rounded-lg px-3 py-2">
              ✓ {walkPrint.name} 님 명찰을 {walkPrint.dryRun ? '미리보기로 만들었습니다 (DRY_RUN — 실제 인쇄 안 됨)' : '출력했습니다'}.{walkPrint.cut ? ' 점선 위쪽만 잘라 명찰 흰 칸에 붙이세요.' : ''}
            </p>
          )}
          {walkPrint.state === 'error' && (
            <p className="text-sm text-red-700 bg-red-50 rounded-lg px-3 py-2">✗ {walkPrint.message}</p>
          )}
          {printBridgeStatus === 'offline' && walkPrint.state !== 'error' && (
            <p className="text-xs text-amber-700">⚠ 프린터 연결이 꺼져 있어요. 시작.bat 으로 켠 PC에서 출력해 주세요.</p>
          )}
        </div>

        {/* 새로고침 버튼 */}
        <button
          onClick={() => { checkPrintBridge(); fetchEvents(); if (selectedEvent) prefetchOfflineData(selectedEvent); }}
          className="w-full text-sm text-gray-400 hover:text-gray-600 py-2"
        >
          상태 새로고침
        </button>
      </div>
    </main>
  );
}

// ── 스캔 결과 카드 ─────────────────────────────────────────────────────────
function ScanResultCard({
  result,
  onReprint,
  onNextScan,
}: {
  result: ScanResult;
  onReprint: () => void;
  onNextScan: () => void;
}) {
  const statusConfig = {
    success: {
      bg: 'status-success',
      icon: '✓',
      iconBg: 'bg-green-500',
      label: '출석 처리 완료',
    },
    already_attended: {
      bg: 'status-warning',
      icon: '!',
      iconBg: 'bg-amber-500',
      label: '이미 출석 처리됨',
    },
    not_found: {
      bg: 'status-error',
      icon: '✗',
      iconBg: 'bg-red-500',
      label: '미등록 참가자',
    },
    error: {
      bg: 'status-error',
      icon: '✗',
      iconBg: 'bg-red-500',
      label: '오류 발생',
    },
    loading: { bg: '', icon: '', iconBg: '', label: '' },
    idle: { bg: '', icon: '', iconBg: '', label: '' },
  }[result.status] ?? { bg: 'status-error', icon: '?', iconBg: 'bg-gray-500', label: '알 수 없음' };

  return (
    <div className="card space-y-4">
      <div className={`rounded-xl p-4 ${statusConfig.bg}`}>
        <div className="flex items-start gap-3">
          <div className={`w-8 h-8 ${statusConfig.iconBg} text-white rounded-full flex items-center justify-center font-bold flex-shrink-0`}>
            {statusConfig.icon}
          </div>
          <div className="flex-1 min-w-0">
            <p className="font-semibold">{statusConfig.label}</p>
            {result.name && (
              <p className="text-xl font-bold mt-1 truncate">{result.name}</p>
            )}
            {result.org && (
              <p className="text-sm opacity-75 truncate">{result.org}</p>
            )}
            {result.attendedAt && result.status === 'already_attended' && (
              <p className="text-xs opacity-60 mt-1">
                최초 출석: {formatAttendedTime(result.attendedAt)}
              </p>
            )}
            {result.error && (
              <p className="text-sm mt-1">{result.error}</p>
            )}
          </div>
        </div>
      </div>

      {/* 인쇄 상태 */}
      {(result.status === 'success' || result.status === 'already_attended') && (
        <div className="flex items-center justify-between text-sm">
          <span className="text-gray-500">명찰 인쇄</span>
          {result.printed ? (
            <span className="text-green-600 font-medium">인쇄 완료</span>
          ) : (
            <span className="text-amber-600">
              {result.printError ?? '인쇄 안됨'}
            </span>
          )}
        </div>
      )}

      {/* 버튼 */}
      <div className="flex gap-2">
        {(result.status === 'success' || result.status === 'already_attended') && (
          <button
            onClick={onReprint}
            className="flex-1 btn-secondary text-sm py-2"
          >
            재인쇄
          </button>
        )}
        <button
          onClick={onNextScan}
          className="flex-1 btn-primary text-sm py-2"
        >
          다음 스캔
        </button>
      </div>
    </div>
  );
}
