'use client';

/**
 * / — 참가자 셀프 조회 + QR 표시 통합 페이지
 *
 * 플로우:
 * 1. 행사 선택 (행사가 하나뿐이면 자동 선택)
 * 2. 이름 (+ 동명이인일 때만 전화번호 뒷자리) 입력
 * 3. /api/lookup 호출 → 본인 QR 토큰 반환
 * 4. QR 코드 화면에 표시 (스태프가 스캔) — QR 안에 token과 event가 함께 담김
 *
 * 편의 기능:
 * - 한 번 조회하면 이 기기에 저장 → 다음엔 [바로 보기] 탭 한 번
 * - 동명이인이면 전화번호 입력을 자동 안내 (409 needPhone4)
 * - 오프라인이어도 저장된 QR 표시
 */

import { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import SignaturePad from '@/components/SignaturePad';

const QRCodeCanvas = dynamic(
  () => import('qrcode.react').then(m => m.QRCodeCanvas),
  { ssr: false }
);

type PageState = 'form' | 'loading' | 'sign' | 'found' | 'not_found' | 'error';
type EventsState = 'loading' | 'ready' | 'empty' | 'error';

interface FoundResult {
  token: string;
  name: string;
  org: string;
  isAttended: boolean;
  event: string;
  signed: boolean;
}

const CACHE_PREFIX    = 'lookup_cache_';
const LAST_LOOKUP_KEY = 'last_lookup';
const SELECTED_EVENT_KEY = 'selected_event';

function cacheKey(event: string, name: string) {
  return `${CACHE_PREFIX}${event}::${name}`;
}

export default function HomePage() {
  const [eventsState, setEventsState] = useState<EventsState>('loading');
  const [events, setEvents]           = useState<string[]>([]);
  const [selectedEvent, setSelectedEvent] = useState('');

  const [pageState, setPageState]   = useState<PageState>('form');
  const [name, setName]             = useState('');
  const [phone4, setPhone4]         = useState('');
  const [result, setResult]         = useState<FoundResult | null>(null);
  const [errorMsg, setErrorMsg]     = useState('');
  const [needPhone4, setNeedPhone4] = useState(false);
  const [lastResult, setLastResult] = useState<FoundResult | null>(null);
  const [signatureData, setSignatureData] = useState<string | null>(null);
  const [signing, setSigning]       = useState(false);
  const [signError, setSignError]   = useState('');
  const canvasWrapRef               = useRef<HTMLDivElement>(null);
  const phone4Ref                   = useRef<HTMLInputElement>(null);

  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? '';

  // ── 행사 목록 로드 ─────────────────────────────────────────────────────────
  useEffect(() => {
    let storedPreference = '';
    try { storedPreference = localStorage.getItem(SELECTED_EVENT_KEY) ?? ''; } catch { /* 무시 */ }

    (async () => {
      try {
        const res = await fetch('/api/events');
        const data = await res.json();
        const list: string[] = res.ok ? (data.events ?? []) : [];

        if (list.length === 0) {
          setEventsState('empty');
          return;
        }

        setEvents(list);
        setEventsState('ready');
        setSelectedEvent(list.includes(storedPreference) ? storedPreference : list[0]);
      } catch {
        setEventsState('error');
      }
    })();
  }, []);

  // ── 지난 조회 복원 (탭 한 번으로 QR 재표시) ─────────────────────────────
  useEffect(() => {
    try {
      const raw = localStorage.getItem(LAST_LOOKUP_KEY);
      if (raw) setLastResult(JSON.parse(raw));
    } catch { /* 무시 */ }
  }, []);

  // 동명이인 안내가 뜨면 전화번호 입력창으로 자동 포커스
  useEffect(() => {
    if (needPhone4) phone4Ref.current?.focus();
  }, [needPhone4]);

  function handleEventChange(value: string) {
    setSelectedEvent(value);
    setNeedPhone4(false);
    try { localStorage.setItem(SELECTED_EVENT_KEY, value); } catch { /* 무시 */ }
  }

  // ── 조회 요청 ──────────────────────────────────────────────────────────
  async function handleLookup(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedEvent) return;

    setPageState('loading');
    setErrorMsg('');

    const trimName   = name.trim();
    const trimPhone4 = phone4.trim();

    try {
      const qs  = new URLSearchParams({ event: selectedEvent, name: trimName, phone4: trimPhone4 });
      const res = await fetch(`/api/lookup?${qs}`);
      const data = await res.json();

      if (!res.ok) {
        // 동명이인 — 전화번호 뒷자리 필요
        if (res.status === 409 && data.needPhone4) {
          setNeedPhone4(true);
          setErrorMsg(data.error ?? '전화번호 뒷자리 4자리를 입력해 주세요.');
          setPageState('form');
          return;
        }
        setErrorMsg(data.error ?? '찾을 수 없습니다.');
        setPageState('not_found');
        return;
      }

      const found: FoundResult = { ...data, event: selectedEvent };

      // 이 기기에 저장 (오프라인·재방문용)
      saveCache(selectedEvent, trimName, found);

      setNeedPhone4(false);
      setResult(found);
      setLastResult(found);

      if (found.signed) {
        // 이미 서명함 → 바로 QR
        setPageState('found');
        setTimeout(() => cacheQRImage(found.token), 600);
      } else {
        // 서명 먼저 받기
        setSignatureData(null);
        setSignError('');
        setPageState('sign');
      }
    } catch {
      // 오프라인 폴백: 이전에 캐시된 데이터 사용
      const cached = loadCache(selectedEvent, trimName);
      if (cached) {
        setResult(cached);
        setPageState('found');
        setErrorMsg('오프라인 상태입니다. 이전에 저장된 QR을 표시합니다.');
      } else {
        setErrorMsg('네트워크에 연결할 수 없습니다.\n인터넷 연결을 확인해 주세요.');
        setPageState('error');
      }
    }
  }

  // ── 지난 QR 바로 보기 ─────────────────────────────────────────────────
  function handleQuickShow() {
    if (!lastResult) return;
    setResult(lastResult);
    setErrorMsg('');
    if (lastResult.signed) {
      setPageState('found');
      setTimeout(() => cacheQRImage(lastResult.token), 600);
    } else {
      setSignatureData(null);
      setSignError('');
      setPageState('sign');
    }
  }

  // ── 서명 저장 → QR 발급 ──────────────────────────────────────────────
  async function submitSignature() {
    if (!result || !signatureData) return;
    setSigning(true);
    setSignError('');
    try {
      const res = await fetch('/api/sign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event: result.event, token: result.token, signature: signatureData }),
      });
      const data = await res.json();
      if (!res.ok) {
        const detail = data.detail ? `\n(원인: ${data.detail})` : '';
        setSignError((data.error ?? '서명을 저장하지 못했습니다. 다시 시도해 주세요.') + detail);
        return;
      }
      const signed: FoundResult = { ...result, signed: true };
      setResult(signed);
      setLastResult(signed);
      saveCache(signed.event, signed.name, signed);
      setPageState('found');
      setTimeout(() => cacheQRImage(signed.token), 600);
    } catch {
      setSignError('네트워크 오류로 서명을 저장하지 못했습니다.');
    } finally {
      setSigning(false);
    }
  }

  function saveCache(event: string, n: string, data: FoundResult) {
    try {
      const payload = JSON.stringify({ ...data, cachedAt: Date.now() });
      localStorage.setItem(cacheKey(event, n), payload);
      localStorage.setItem(LAST_LOOKUP_KEY, payload);
    } catch { /* 무시 */ }
  }

  function loadCache(event: string, n: string): FoundResult | null {
    try {
      const raw = localStorage.getItem(cacheKey(event, n));
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  }

  function cacheQRImage(token: string) {
    const canvas = canvasWrapRef.current?.querySelector('canvas');
    if (!canvas) return;
    try {
      localStorage.setItem('qr_img_' + token, canvas.toDataURL('image/png'));
    } catch { /* 무시 */ }
  }

  function handleReset() {
    setPageState('form');
    setResult(null);
    setErrorMsg('');
    setNeedPhone4(false);
    setPhone4('');
    setSignatureData(null);
    setSignError('');
    // 이름은 유지 (수정 편의)
  }

  const qrValue = result
    ? `${appUrl}/attendee?token=${result.token}&event=${encodeURIComponent(result.event)}`
    : '';

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 렌더링
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  return (
    <main className="min-h-screen flex flex-col bg-white">
      {/* 헤더 배너 */}
      <div className="bg-primary-800 text-white text-center py-6 px-4">
        <p className="text-xs font-medium text-primary-200 mb-1 tracking-widest">
          서울특별시사회복지사협회
        </p>
        <h1 className="text-2xl font-bold leading-tight">출석 확인</h1>
        <p className="text-primary-200 text-sm mt-1">이름을 입력하면 입장 QR이 나옵니다</p>
      </div>

      <div className="flex-1 flex flex-col items-center justify-start px-4 py-8 max-w-sm mx-auto w-full">

        {/* ── 행사 목록 로딩/오류 상태 ───────────────────────────────────── */}
        {eventsState === 'loading' && (
          <div className="flex flex-col items-center gap-3 py-10">
            <div className="w-8 h-8 border-4 border-primary-600 border-t-transparent rounded-full animate-spin" />
            <p className="text-gray-400 text-sm">행사 목록을 불러오는 중...</p>
          </div>
        )}
        {eventsState === 'empty' && (
          <div className="status-warning w-full text-center text-sm">
            현재 등록된 행사가 없습니다.<br />관리자에게 문의해 주세요.
          </div>
        )}
        {eventsState === 'error' && (
          <div className="status-error w-full text-center text-sm">
            행사 목록을 불러오지 못했습니다.<br />인터넷 연결을 확인하고 새로고침해 주세요.
          </div>
        )}

        {/* ── 조회 폼 ──────────────────────────────────────────────────── */}
        {eventsState === 'ready' && (pageState === 'form' || pageState === 'not_found' || pageState === 'error') && (
          <div className="w-full space-y-5">

            {/* 행사 선택 (행사가 2개 이상일 때만 노출) */}
            {events.length > 1 && (
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">
                  행사 선택 <span className="text-red-500">*</span>
                </label>
                <select
                  value={selectedEvent}
                  onChange={e => handleEventChange(e.target.value)}
                  className="w-full border-2 border-gray-200 rounded-xl px-4 py-3 text-base bg-white
                             focus:border-primary-500 focus:outline-none transition-colors"
                >
                  {events.map(ev => (
                    <option key={ev} value={ev}>{ev}</option>
                  ))}
                </select>
              </div>
            )}

            {/* 지난 QR 바로 보기 */}
            {lastResult && (
              <button
                onClick={handleQuickShow}
                className="w-full flex items-center justify-between bg-primary-50 border-2 border-primary-200
                           rounded-2xl px-4 py-4 text-left hover:border-primary-400 transition-colors"
              >
                <div>
                  <p className="text-xs text-primary-600 font-medium">지난번 조회한 QR이 있어요</p>
                  <p className="text-lg font-bold text-primary-900 mt-0.5">
                    {lastResult.name} <span className="text-sm font-normal text-primary-700">님</span>
                  </p>
                  <p className="text-xs text-primary-500 mt-0.5">{lastResult.event}</p>
                </div>
                <span className="flex-shrink-0 bg-primary-700 text-white text-sm font-semibold px-4 py-2.5 rounded-xl">
                  바로 보기
                </span>
              </button>
            )}

            <form onSubmit={handleLookup} className="space-y-4">
              {/* 이름 */}
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">
                  이름 <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={e => { setName(e.target.value); setNeedPhone4(false); }}
                  placeholder="예) 홍길동"
                  className="w-full border-2 border-gray-200 rounded-xl px-4 py-4 text-lg
                             focus:border-primary-500 focus:outline-none transition-colors"
                  autoComplete="name"
                  autoFocus
                  required
                />
              </div>

              {/* 전화번호 뒷자리 */}
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">
                  전화번호 뒷자리 4자리{' '}
                  {needPhone4
                    ? <span className="text-red-500">*</span>
                    : <span className="text-gray-400 font-normal">(선택)</span>}
                </label>
                <input
                  ref={phone4Ref}
                  type="tel"
                  inputMode="numeric"
                  pattern="[0-9]{4}"
                  maxLength={4}
                  value={phone4}
                  onChange={e => setPhone4(e.target.value.replace(/\D/g, ''))}
                  placeholder="예) 1234"
                  required={needPhone4}
                  className={`w-full border-2 rounded-xl px-4 py-4 text-2xl
                             tracking-[0.5em] text-center font-mono
                             focus:outline-none transition-colors ${
                               needPhone4
                                 ? 'border-amber-400 focus:border-amber-500 bg-amber-50'
                                 : 'border-gray-200 focus:border-primary-500'
                             }`}
                />
                <p className="text-xs text-gray-400 mt-1">
                  동명이인 구분에 사용됩니다.
                </p>
              </div>

              {/* 동명이인 안내 */}
              {needPhone4 && (
                <div className="status-warning">
                  <p className="text-sm font-medium whitespace-pre-line">{errorMsg}</p>
                </div>
              )}

              {/* 오류 메시지 */}
              {(pageState === 'not_found' || pageState === 'error') && (
                <div className="status-error">
                  <p className="text-sm font-medium whitespace-pre-line">{errorMsg}</p>
                </div>
              )}

              <button
                type="submit"
                className="btn-primary w-full text-lg py-4"
              >
                내 QR 코드 보기
              </button>
            </form>
          </div>
        )}

        {/* ── 로딩 ─────────────────────────────────────────────────────── */}
        {pageState === 'loading' && (
          <div className="flex flex-col items-center gap-4 py-16">
            <div className="w-12 h-12 border-4 border-primary-600 border-t-transparent rounded-full animate-spin" />
            <p className="text-gray-500">조회 중...</p>
          </div>
        )}

        {/* ── 서명 ─────────────────────────────────────────────────────── */}
        {pageState === 'sign' && result && (
          <div className="w-full space-y-4 animate-[fadeIn_0.3s_ease]">
            <div className="text-center">
              <p className="text-xs text-gray-400 mb-1">{result.event}</p>
              <p className="text-2xl font-bold text-gray-900">
                {result.name} <span className="text-base font-normal text-gray-500">님</span>
              </p>
              <p className="text-gray-500 mt-1 text-sm">{result.org}</p>
            </div>

            <div className="bg-primary-50 rounded-xl px-4 py-3 text-sm text-primary-900 text-center font-medium">
              아래에 서명하시면 입장 QR이 나옵니다.
            </div>

            <SignaturePad onChange={setSignatureData} />

            <p className="text-xs text-gray-400 leading-relaxed">
              입력하신 이름·소속과 서명은 <b>행사 출석부 작성 및 보관</b> 목적으로 수집·이용됩니다.
            </p>

            {signError && (
              <div className="status-error">
                <p className="text-sm font-medium whitespace-pre-line">{signError}</p>
              </div>
            )}

            <button
              onClick={submitSignature}
              disabled={!signatureData || signing}
              className="btn-primary w-full text-lg py-4"
            >
              {signing ? '저장 중...' : '서명 완료 · QR 받기'}
            </button>
            <button
              onClick={handleReset}
              className="w-full py-2 text-sm text-gray-400 hover:text-gray-600 transition-colors"
            >
              ← 다른 사람 조회하기
            </button>
          </div>
        )}

        {/* ── QR 표시 ──────────────────────────────────────────────────── */}
        {pageState === 'found' && result && (
          <div className="w-full space-y-5 animate-[fadeIn_0.3s_ease]">
            {/* 오프라인 경고 */}
            {errorMsg && (
              <div className="status-warning text-xs">{errorMsg}</div>
            )}

            {/* 참가자 정보 */}
            <div className="text-center">
              <p className="text-xs text-gray-400 mb-1">{result.event}</p>
              <p className="text-3xl font-bold text-gray-900">{result.name}</p>
              <p className="text-gray-500 mt-1">{result.org}</p>
              {result.isAttended && (
                <span className="inline-flex items-center gap-1 bg-green-100 text-green-700
                                 text-sm font-medium px-3 py-1 rounded-full mt-2">
                  <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                  </svg>
                  출석 완료
                </span>
              )}
            </div>

            {/* QR 코드 */}
            <div className="flex justify-center">
              <div
                ref={canvasWrapRef}
                className="p-5 bg-white rounded-2xl shadow-lg border border-gray-100"
              >
                <QRCodeCanvas
                  value={qrValue}
                  size={240}
                  level="H"
                  includeMargin={false}
                />
              </div>
            </div>

            {/* 안내 */}
            <div className="text-center space-y-1">
              <p className="font-semibold text-gray-800">
                스태프에게 이 화면을 보여주세요
              </p>
              <p className="text-xs text-gray-400">
                화면 밝기를 높이면 더 잘 찍혀요 · 캡처해 두면 오프라인에서도 사용 가능
              </p>
            </div>

            {/* 다시 찾기 */}
            <button
              onClick={handleReset}
              className="w-full py-3 text-sm text-gray-400 hover:text-gray-600 transition-colors"
            >
              ← 다른 사람 조회하기
            </button>
          </div>
        )}
      </div>

      {/* 하단 링크 */}
      <div className="text-center pb-6 flex items-center justify-center gap-4">
        <Link
          href="/guide"
          className="text-xs text-gray-400 hover:text-gray-600 transition-colors"
        >
          이용 안내
        </Link>
        <span className="text-gray-200">|</span>
        <Link
          href="/staff"
          className="text-xs text-gray-300 hover:text-gray-500 transition-colors"
        >
          스태프 입장
        </Link>
      </div>
    </main>
  );
}
