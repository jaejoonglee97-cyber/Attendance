'use client';

/**
 * /staff/kiosk?event=행사명 — 태블릿 서명 출석 (라벨프린터 미사용 모드)
 *
 * 참석자가 명단에서 본인 이름을 찾아 → 본인 확인 → 서명하면 출석 처리된다.
 * 서명은 출석부 인쇄(/staff/roster)에 그대로 찍힌다.
 *
 * 참석자가 만지는 화면이므로 다른 페이지로 가는 링크를 두지 않고,
 * 나갈 때는 PIN 을 다시 확인한다.
 */

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import SignaturePad from '@/components/SignaturePad';
import { CHOSEONG_GROUPS, matchesChoseong } from '@/lib/hangul';

interface KioskRow {
  rowId: string;
  rowIndex: number;
  name: string;
  org: string;
  position: string;
  isAttended: boolean;
  attendedAt: string | null;
  signed: boolean;
  phoneHint?: string;
}

type View = 'loading' | 'list' | 'confirm' | 'sign' | 'done' | 'already' | 'register' | 'error';

const TOKEN_KEY = 'staff_auth_token';
const MODE_KEY = 'staff_mode';
const SELECTED_EVENT_KEY = 'staff_selected_event';

const DONE_AUTO_MS = 3000;
const ALREADY_AUTO_MS = 4000;
const IDLE_MS = 60_000;

/** 저장된 출석시각에서 시:분만 */
function hhmm(v: string | null): string {
  if (!v) return '';
  const m = v.match(/(\d{2}):(\d{2})/);
  return m ? `${m[1]}:${m[2]}` : '';
}

/** 공백 제거 비교용 ('홍 길동' ↔ '홍길동') */
function squash(s: string): string {
  return (s ?? '').replace(/\s+/g, '');
}

function KioskInner() {
  const sp = useSearchParams();
  const router = useRouter();

  const [event, setEvent] = useState('');
  const [events, setEvents] = useState<string[]>([]);
  const [rows, setRows] = useState<KioskRow[]>([]);
  const [view, setView] = useState<View>('loading');
  const [error, setError] = useState('');
  const [needLogin, setNeedLogin] = useState(false);

  const [query, setQuery] = useState('');
  const [choseong, setChoseong] = useState<string | null>(null);

  const [selected, setSelected] = useState<KioskRow | null>(null);
  const [signatureData, setSignatureData] = useState<string | null>(null);
  const [padKey, setPadKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const submittingRef = useRef(false);

  const [doneInfo, setDoneInfo] = useState<{ name: string; at: string } | null>(null);

  // 현장 추가
  const [regName, setRegName] = useState('');
  const [regOrg, setRegOrg] = useState('');
  const [regPosition, setRegPosition] = useState('');
  const [regPhone4, setRegPhone4] = useState('');
  const [regBusy, setRegBusy] = useState(false);
  const [regError, setRegError] = useState('');

  // 종료 PIN 게이트
  const [exitOpen, setExitOpen] = useState(false);
  const [exitPin, setExitPin] = useState('');
  const [exitError, setExitError] = useState('');
  const [exitBusy, setExitBusy] = useState(false);
  const [staffUnlocked, setStaffUnlocked] = useState(false);

  const token = () => {
    try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
  };

  /** 토큰이 만료·무효(401)면 지우고 PIN 화면으로 보낸다 */
  const handleAuthExpired = useCallback(() => {
    try {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(MODE_KEY); // 자동 복귀 루프 방지
    } catch { /* 무시 */ }
    setNeedLogin(true);
    setError('로그인이 만료되었습니다. 스태프 PIN을 다시 입력해 주세요.');
    setView('error');
  }, []);

  // ── 명단 로드 ──────────────────────────────────────────────────────────────
  const loadList = useCallback(async (ev: string, refresh = false) => {
    const t = token();
    if (!t) { setNeedLogin(true); setError('스태프 로그인이 필요합니다.'); setView('error'); return; }
    try {
      const res = await fetch(
        `/api/kiosk/attendees?event=${encodeURIComponent(ev)}${refresh ? '&refresh=true' : ''}`,
        { headers: { Authorization: `Bearer ${t}` } }
      );
      if (res.status === 401) { handleAuthExpired(); return; }
      const data = await res.json();
      if (!res.ok) { setError(data.error ?? '명단을 불러오지 못했습니다.'); setView('error'); return; }
      setRows(data.attendees ?? []);
      setView(v => (v === 'loading' || v === 'error' ? 'list' : v));
    } catch {
      setError('네트워크 오류가 발생했습니다. 인터넷 연결을 확인해 주세요.');
      setView('error');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handleAuthExpired]);

  // ── 행사 결정 → 명단 로드 ──────────────────────────────────────────────────
  useEffect(() => {
    const t = token();
    if (!t) { setNeedLogin(true); setError('스태프 로그인이 필요합니다.'); setView('error'); return; }

    const fromQuery = sp.get('event')?.trim() ?? '';
    let stored = '';
    try { stored = localStorage.getItem(SELECTED_EVENT_KEY) ?? ''; } catch { /* 무시 */ }

    const pick = fromQuery || stored;

    // 행사 변경 메뉴에서 쓸 수 있도록, 어떤 경로로 들어왔든 전체 행사 목록도 받아둔다
    fetch('/api/events').then(r => r.json()).then(d => setEvents(d.events ?? [])).catch(() => {});

    if (pick) { setEvent(pick); loadList(pick); return; }

    (async () => {
      try {
        const res = await fetch('/api/events');
        const data = await res.json();
        const list: string[] = res.ok ? (data.events ?? []) : [];
        setEvents(list);
        if (list.length > 0) { setEvent(list[0]); loadList(list[0]); }
        else { setError('등록된 행사가 없습니다.'); setView('error'); }
      } catch {
        setError('행사 목록을 불러오지 못했습니다.');
        setView('error');
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** 스태프 메뉴에서 다른 행사로 전환 */
  function switchEvent(ev: string) {
    setEvent(ev);
    setRows([]);
    setQuery('');
    setChoseong(null);
    try { localStorage.setItem(SELECTED_EVENT_KEY, ev); } catch { /* 무시 */ }
    router.replace(`/staff/kiosk?event=${encodeURIComponent(ev)}`);
    setView('loading');
    loadList(ev, true);
    closeStaffMenu();
  }

  // ── 완료·이미완료 화면 자동 복귀 ────────────────────────────────────────────
  useEffect(() => {
    if (view !== 'done' && view !== 'already') return;
    const ms = view === 'done' ? DONE_AUTO_MS : ALREADY_AUTO_MS;
    const timer = setTimeout(() => backToList(), ms);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  // ── 유휴 복귀 (반쯤 서명된 화면이 다음 사람을 막지 않게) ─────────────────────
  const idleRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bumpIdle = useCallback(() => {
    if (idleRef.current) clearTimeout(idleRef.current);
    idleRef.current = setTimeout(() => backToList(), IDLE_MS);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (view !== 'confirm' && view !== 'sign' && view !== 'register') {
      if (idleRef.current) clearTimeout(idleRef.current);
      return;
    }
    bumpIdle();
    return () => { if (idleRef.current) clearTimeout(idleRef.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  function backToList() {
    setView('list');
    setSelected(null);
    setSignatureData(null);
    setSaveError('');
    setQuery('');
    setChoseong(null);
    setPadKey(k => k + 1);
  }

  // ── 목록 필터 ──────────────────────────────────────────────────────────────
  const filtered = useMemo(() => {
    const q = squash(query);
    return rows.filter(r => {
      if (choseong && !matchesChoseong(r.name, choseong)) return false;
      if (!q) return true;
      return squash(r.name).includes(q) || squash(r.org).includes(q);
    });
  }, [rows, query, choseong]);

  const attendedCount = rows.filter(r => r.signed).length;

  // ── 이름 선택 ──────────────────────────────────────────────────────────────
  function pickPerson(r: KioskRow) {
    setSelected(r);
    setSaveError('');
    if (r.signed) { setView('already'); return; }
    setSignatureData(null);
    setPadKey(k => k + 1);
    setView('confirm');
  }

  // ── 서명 저장 (출석 처리 포함) ──────────────────────────────────────────────
  async function submitSignature() {
    if (!selected || !signatureData) return;
    if (submittingRef.current) return;      // 빠른 두 번 탭 방지 (state 는 비동기)
    submittingRef.current = true;
    setSaving(true);
    setSaveError('');

    const t = token();
    try {
      const res = await fetch('/api/kiosk/checkin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` },
        body: JSON.stringify({
          event, rowId: selected.rowId, name: selected.name, signature: signatureData,
        }),
      });
      if (res.status === 401) { handleAuthExpired(); return; }
      const data = await res.json();

      if (res.status === 409) {                       // 명단이 바뀜
        setSaveError(data.error ?? '명단이 변경되었습니다.');
        loadList(event, true);
        return;
      }
      if (!res.ok) {
        setSaveError(data.error ?? '저장하지 못했습니다. 다시 시도해 주세요.');
        return;                                       // padKey 는 올리지 않음 → 획 보존
      }

      if (data.status === 'already_signed') {
        patchRow(selected.rowId, { signed: true, isAttended: true, attendedAt: data.attendedAt });
        setView('already');
        return;
      }

      // 해당 행만 로컬에서 갱신 — 매번 전체(150여 명)를 다시 읽지 않는다.
      // 전체 동기화는 ↻ 새로고침 / 행사 전환 때만.
      patchRow(selected.rowId, { signed: true, isAttended: true, attendedAt: data.attendedAt });
      setDoneInfo({ name: data.name ?? selected.name, at: hhmm(data.attendedAt) });
      setSignatureData(null);
      setView('done');
    } catch {
      setSaveError('네트워크 오류로 저장하지 못했습니다. 다시 시도해 주세요.');
    } finally {
      setSaving(false);
      submittingRef.current = false;
    }
  }

  function patchRow(rowId: string, patch: Partial<KioskRow>) {
    setRows(prev => prev.map(r => (r.rowId === rowId ? { ...r, ...patch } : r)));
    setSelected(prev => (prev && prev.rowId === rowId ? { ...prev, ...patch } : prev));
  }

  // ── 현장 추가 ──────────────────────────────────────────────────────────────
  async function submitRegister() {
    const name = regName.trim();
    const org = regOrg.trim();
    if (!name || !org) { setRegError('이름과 소속기관을 입력해 주세요.'); return; }

    setRegBusy(true);
    setRegError('');
    const t = token();
    try {
      const res = await fetch('/api/kiosk/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` },
        body: JSON.stringify({ event, name, org, position: regPosition.trim(), phone4: regPhone4 }),
      });
      if (res.status === 401) { handleAuthExpired(); return; }
      const data = await res.json();

      if (res.status === 409 && data.status === 'duplicate') {
        // 이미 명단에 있음 → 그 사람으로 진행
        await loadList(event, true);
        const row: KioskRow = {
          rowId: data.rowId, rowIndex: Number(data.rowIndex) || 0,
          name: data.name, org: data.org ?? org,
          position: data.position ?? '', isAttended: !!data.isAttended,
          attendedAt: data.attendedAt ?? null, signed: !!data.signed,
        };
        clearRegisterForm();
        setSelected(row);
        if (row.signed) { setView('already'); return; }
        setSignatureData(null);
        setPadKey(k => k + 1);
        setRegError('');
        setView('confirm');
        return;
      }

      if (!res.ok) { setRegError(data.error ?? '추가하지 못했습니다.'); return; }

      const row: KioskRow = {
        rowId: data.rowId, rowIndex: Number(data.rowIndex) || 0, name, org,
        position: regPosition.trim(), isAttended: false, attendedAt: null, signed: false,
      };
      clearRegisterForm();
      setRows(prev => [...prev, row].sort((a, b) => a.name.localeCompare(b.name, 'ko')));
      setSelected(row);
      setSignatureData(null);
      setPadKey(k => k + 1);
      setView('confirm');
    } catch {
      setRegError('네트워크 오류가 발생했습니다.');
    } finally {
      setRegBusy(false);
    }
  }

  function clearRegisterForm() {
    setRegName(''); setRegOrg(''); setRegPosition(''); setRegPhone4('');
  }

  // ── 스태프 메뉴 (PIN 확인 후 열림) ──────────────────────────────────────────
  // 출석부는 전원의 이름·소속·서명이 담기므로 참석자에게 노출되지 않도록
  // 반드시 PIN 뒤에 둔다.
  async function submitStaffPin(e: React.FormEvent) {
    e.preventDefault();
    setExitBusy(true);
    setExitError('');
    try {
      const res = await fetch('/api/auth/staff', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: exitPin }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setExitError(data.error ?? 'PIN이 올바르지 않습니다.'); return; }
      // 토큰도 갱신해 둔다 (만료 임박 상태에서 출석부가 401 나는 것을 방지)
      if (data.token) {
        try { localStorage.setItem(TOKEN_KEY, data.token); } catch { /* 무시 */ }
      }
      setStaffUnlocked(true);
    } catch {
      setExitError('네트워크 오류가 발생했습니다.');
    } finally {
      setExitBusy(false);
      setExitPin('');
    }
  }

  function closeStaffMenu() {
    setExitOpen(false);
    setStaffUnlocked(false);
    setExitPin('');
    setExitError('');
  }

  function leaveKiosk() {
    try { localStorage.removeItem(MODE_KEY); } catch { /* 무시 */ }
    router.replace('/staff?mode=choose');
  }

  // ── 재로그인 (토큰 만료 시 이 화면에서 바로) ────────────────────────────────
  async function submitRelogin(e: React.FormEvent) {
    e.preventDefault();
    setExitBusy(true);
    setExitError('');
    try {
      const res = await fetch('/api/auth/staff', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: exitPin }),
      });
      const data = await res.json();
      if (!res.ok) { setExitError(data.error ?? 'PIN이 올바르지 않습니다.'); return; }
      try {
        localStorage.setItem(TOKEN_KEY, data.token);
        localStorage.setItem(MODE_KEY, 'kiosk');
      } catch { /* 무시 */ }
      setNeedLogin(false);
      setError('');
      setView('loading');
      const ev = event || sp.get('event')?.trim() || '';
      if (ev) { setEvent(ev); loadList(ev, true); }
      else { window.location.reload(); }
    } catch {
      setExitError('네트워크 오류가 발생했습니다.');
    } finally {
      setExitBusy(false);
      setExitPin('');
    }
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  if (view === 'loading') {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-gray-50">
        <div className="w-12 h-12 border-4 border-primary-600 border-t-transparent rounded-full animate-spin" />
        <p className="text-gray-500">명단을 불러오는 중입니다…</p>
      </div>
    );
  }

  if (view === 'error') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 px-6">
        <div className="card max-w-md w-full text-center space-y-4">
          <p className="text-lg font-bold text-gray-900">
            {needLogin ? '스태프 PIN을 입력해 주세요' : '화면을 열 수 없습니다'}
          </p>
          <p className="text-gray-600 whitespace-pre-line text-sm">{error}</p>

          {/* 토큰 만료·미로그인이면 이 화면에서 바로 다시 로그인 */}
          {needLogin ? (
            <form onSubmit={submitRelogin} className="space-y-3">
              <input
                type="password"
                inputMode="numeric"
                value={exitPin}
                onChange={(e) => setExitPin(e.target.value)}
                placeholder="PIN 입력"
                maxLength={8}
                autoFocus
                className="w-full border-2 border-gray-200 rounded-xl px-4 py-3 text-center text-2xl
                           tracking-widest focus:border-primary-500 focus:outline-none"
              />
              {exitError && <p className="text-red-500 text-sm">{exitError}</p>}
              <button
                type="submit"
                disabled={exitBusy || exitPin.length < 4}
                className="btn-primary w-full"
              >
                {exitBusy ? '확인 중…' : '키오스크 열기'}
              </button>
            </form>
          ) : (
            events.length > 1 && (
              <select
                value={event}
                onChange={(e) => { setEvent(e.target.value); setView('loading'); loadList(e.target.value); }}
                className="w-full border-2 border-gray-200 rounded-xl px-4 py-3"
              >
                {events.map(ev => <option key={ev} value={ev}>{ev}</option>)}
              </select>
            )
          )}

          <button onClick={() => router.replace('/staff?mode=choose')} className="btn-secondary w-full">
            스태프 화면으로
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      {/* 헤더 — 참석자용 화면이므로 다른 링크는 두지 않는다 */}
      <header className="bg-primary-800 text-white px-6 py-4 flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs text-primary-300">서울특별시사회복지사협회</p>
          <p className="text-lg md:text-xl font-bold truncate">{event}</p>
        </div>
        <div className="flex items-center gap-4 flex-shrink-0">
          <span className="text-sm text-primary-200">
            총 {rows.length}명 · 서명 {attendedCount}명
          </span>
          <button
            onClick={() => loadList(event, true)}
            className="text-sm text-primary-200 hover:text-white"
          >
            ↻ 새로고침
          </button>
          <button
            onClick={() => { setExitOpen(true); setStaffUnlocked(false); setExitError(''); }}
            className="text-xs text-primary-300 hover:text-white border border-primary-600 rounded-lg px-2 py-1"
          >
            🔒 스태프
          </button>
        </div>
      </header>

      {/* 스태프 메뉴 — PIN 확인 후 출석부 인쇄·종료 */}
      {exitOpen && (
        <div className="bg-white border-b-2 border-primary-200 px-6 py-4">
          {!staffUnlocked ? (
            <form onSubmit={submitStaffPin} className="max-w-md mx-auto flex items-end gap-3">
              <div className="flex-1">
                <label className="block text-xs font-semibold text-gray-500 mb-1">
                  스태프 PIN을 입력하세요 (출석부 인쇄 · 종료)
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  value={exitPin}
                  onChange={(e) => setExitPin(e.target.value)}
                  maxLength={8}
                  autoFocus
                  className="w-full border-2 border-gray-200 rounded-xl px-4 py-3 text-center text-xl tracking-widest
                             focus:border-primary-500 focus:outline-none"
                />
                {exitError && <p className="text-red-500 text-sm mt-1">{exitError}</p>}
              </div>
              <button type="submit" disabled={exitBusy || exitPin.length < 4} className="btn-primary py-3">
                {exitBusy ? '확인 중…' : '확인'}
              </button>
              <button type="button" onClick={closeStaffMenu} className="btn-secondary py-3">
                취소
              </button>
            </form>
          ) : (
            <div className="max-w-2xl mx-auto space-y-4">
              <p className="text-xs font-semibold text-gray-500">스태프 메뉴</p>

              <div className="flex flex-wrap gap-3">
                <a
                  href={`/staff/roster?event=${encodeURIComponent(event)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-primary py-3 px-5"
                >
                  📋 출석부 인쇄 · PDF 저장
                </a>
                <button onClick={leaveKiosk} className="btn-secondary py-3 px-5">
                  🖨️ 모드 변경 (스태프 화면)
                </button>
                <a href="/" className="btn-secondary py-3 px-5">
                  🏠 홈으로
                </a>
                <button onClick={closeStaffMenu} className="btn-secondary py-3 px-5">
                  ✕ 닫고 키오스크 계속
                </button>
              </div>

              {events.length > 1 && (
                <div>
                  <label className="block text-xs font-semibold text-gray-500 mb-1">다른 행사로 전환</label>
                  <select
                    value={event}
                    onChange={(e) => switchEvent(e.target.value)}
                    className="w-full border-2 border-gray-200 rounded-xl px-4 py-3 bg-white
                               focus:border-primary-500 focus:outline-none"
                  >
                    {events.map(ev => <option key={ev} value={ev}>{ev}</option>)}
                  </select>
                </div>
              )}

              <p className="text-xs text-gray-400">
                출석부는 새 창에서 열립니다. 인쇄가 끝나면 그 창을 닫고 <b>닫고 키오스크 계속</b>을 누르세요.
              </p>
            </div>
          )}
        </div>
      )}

      {/* ── 명단 ─────────────────────────────────────────────────────────── */}
      {view === 'list' && (
        <>
          <div className="sticky top-0 z-10 bg-gray-50 border-b border-gray-200 px-6 py-4 space-y-3">
            <div className="max-w-3xl mx-auto space-y-3">
              <div className="relative">
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="이름 또는 소속기관 검색"
                  className="w-full border-2 border-gray-300 rounded-2xl px-5 py-4 text-xl md:text-2xl
                             focus:border-primary-500 focus:outline-none"
                />
                {query && (
                  <button
                    onClick={() => setQuery('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600
                               text-base px-3 py-2"
                  >
                    ✕ 지우기
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
                <button
                  onClick={() => setChoseong(null)}
                  className={`px-3 py-2 rounded-lg text-base font-medium border-2 ${
                    choseong === null
                      ? 'bg-primary-700 text-white border-primary-700'
                      : 'bg-white text-gray-600 border-gray-200'
                  }`}
                >
                  전체
                </button>
                {CHOSEONG_GROUPS.map(g => (
                  <button
                    key={g}
                    onClick={() => setChoseong(prev => (prev === g ? null : g))}
                    className={`w-11 py-2 rounded-lg text-base font-medium border-2 ${
                      choseong === g
                        ? 'bg-primary-700 text-white border-primary-700'
                        : 'bg-white text-gray-600 border-gray-200'
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex-1 px-6 py-5">
            <div className="max-w-3xl mx-auto">
              {filtered.length === 0 ? (
                <p className="text-center text-gray-500 py-16">
                  검색 결과가 없습니다.<br />
                  아래 <b>명단에 이름이 없어요</b>를 눌러 직접 추가하실 수 있습니다.
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {filtered.map(r => (
                    <button
                      key={r.rowId}
                      onClick={() => pickPerson(r)}
                      className={`min-h-[88px] text-left p-4 rounded-2xl bg-white border-2 transition-colors
                        ${r.signed
                          ? 'border-gray-200 opacity-60'
                          : 'border-gray-200 active:bg-primary-50 active:border-primary-400'}`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xl md:text-2xl font-bold text-gray-900 truncate">
                            {r.name}
                            {r.position && (
                              <span className="ml-2 text-sm font-normal text-gray-500">{r.position}</span>
                            )}
                          </p>
                          <p className="text-base text-gray-600 truncate mt-0.5">
                            {r.org}
                            {r.phoneHint && <span className="ml-2 text-gray-400">{r.phoneHint}</span>}
                          </p>
                        </div>
                        <span className="flex-shrink-0">
                          {r.signed ? (
                            <span className="text-sm font-semibold text-green-700 bg-green-50 border border-green-200 rounded-lg px-2 py-1">
                              ✓ 완료
                            </span>
                          ) : r.isAttended ? (
                            <span className="text-sm font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1">
                              출석됨
                            </span>
                          ) : (
                            <span className="text-gray-300 text-2xl">›</span>
                          )}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="sticky bottom-0 bg-white border-t border-gray-200 px-6 py-4">
            <div className="max-w-3xl mx-auto">
              <button
                onClick={() => { clearRegisterForm(); setRegError(''); setView('register'); }}
                className="btn-secondary w-full text-lg py-4"
              >
                명단에 이름이 없어요
              </button>
            </div>
          </div>
        </>
      )}

      {/* ── 본인 확인 ────────────────────────────────────────────────────── */}
      {view === 'confirm' && selected && (
        <div className="flex-1 flex items-center justify-center px-6 py-8" onPointerDown={bumpIdle}>
          <div className="card max-w-xl w-full text-center space-y-6">
            <div>
              <p className="text-4xl md:text-5xl font-bold text-gray-900">{selected.name}</p>
              {selected.position && (
                <p className="text-xl text-gray-500 mt-2">{selected.position}</p>
              )}
              <p className="text-xl text-gray-600 mt-1">{selected.org}</p>
            </div>
            <p className="text-lg font-semibold text-gray-800">본인이 맞습니까?</p>
            <div className="flex gap-3">
              <button onClick={backToList} className="btn-secondary flex-1 text-xl py-5">
                아니요 (뒤로)
              </button>
              <button
                onClick={() => { setPadKey(k => k + 1); setSignatureData(null); setView('sign'); }}
                className="btn-primary flex-1 text-xl py-5"
              >
                네, 서명하기
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── 서명 ─────────────────────────────────────────────────────────── */}
      {view === 'sign' && selected && (
        <div className="flex-1 flex items-center justify-center px-6 py-8" onPointerDown={bumpIdle}>
          <div className="card max-w-2xl w-full space-y-4">
            <div className="text-center">
              <p className="text-2xl font-bold text-gray-900">
                {selected.name}
                <span className="text-base font-normal text-gray-500 ml-2">님</span>
              </p>
              <p className="text-gray-500 text-sm mt-0.5">{selected.org}</p>
            </div>

            <div className="bg-primary-50 rounded-xl px-4 py-3 text-center text-primary-900 font-medium">
              아래에 서명해 주세요
            </div>

            <SignaturePad
              key={padKey}
              onChange={setSignatureData}
              heightClass="h-64 md:h-80"
              lineWidth={3.5}
              exportWidth={640}
            />

            <p className="text-xs text-gray-400 leading-relaxed">
              이름·소속과 서명은 <b>행사 출석부 작성 및 보관</b> 목적으로 수집·이용됩니다.
            </p>

            {saveError && (
              <div className="status-error">
                <p className="text-sm font-medium whitespace-pre-line">{saveError}</p>
              </div>
            )}

            <div className="flex gap-3">
              <button onClick={backToList} disabled={saving} className="btn-secondary flex-1 text-lg py-4">
                취소
              </button>
              <button
                onClick={submitSignature}
                disabled={!signatureData || saving}
                className="btn-primary flex-[2] text-lg py-4"
              >
                {saving ? '저장 중…' : '서명 완료 · 출석하기'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── 완료 ─────────────────────────────────────────────────────────── */}
      {view === 'done' && doneInfo && (
        <div className="flex-1 flex items-center justify-center px-6 py-8 bg-green-50">
          <div className="text-center space-y-5">
            <div className="w-28 h-28 mx-auto rounded-full bg-green-600 text-white flex items-center justify-center text-6xl">
              ✓
            </div>
            <p className="text-4xl font-bold text-green-900">{doneInfo.name} 님</p>
            <p className="text-2xl text-green-800">출석 처리되었습니다</p>
            {doneInfo.at && <p className="text-lg text-green-700">{doneInfo.at}</p>}
            <button onClick={backToList} className="btn-primary text-lg py-4 px-10 mt-2">
              확인
            </button>
            <p className="text-sm text-green-700">잠시 후 명단으로 돌아갑니다</p>
          </div>
        </div>
      )}

      {/* ── 이미 서명 완료 ───────────────────────────────────────────────── */}
      {view === 'already' && selected && (
        <div className="flex-1 flex items-center justify-center px-6 py-8 bg-amber-50">
          <div className="text-center space-y-4 max-w-lg">
            <div className="w-24 h-24 mx-auto rounded-full bg-amber-500 text-white flex items-center justify-center text-5xl">
              !
            </div>
            <p className="text-3xl font-bold text-amber-900">{selected.name} 님</p>
            <p className="text-xl text-amber-800">이미 서명이 완료되었습니다</p>
            {selected.attendedAt && (
              <p className="text-lg text-amber-700">출석 {hhmm(selected.attendedAt)}</p>
            )}
            <p className="text-sm text-amber-700">문의는 스태프에게 말씀해 주세요</p>
            <button onClick={backToList} className="btn-primary text-lg py-4 px-10 mt-2">
              확인
            </button>
          </div>
        </div>
      )}

      {/* ── 현장 추가 ────────────────────────────────────────────────────── */}
      {view === 'register' && (
        <div className="flex-1 flex items-center justify-center px-6 py-8" onPointerDown={bumpIdle}>
          <div className="card max-w-xl w-full space-y-4">
            <div className="text-center">
              <p className="text-2xl font-bold text-gray-900">현장 등록</p>
              <p className="text-gray-500 text-sm mt-1">이름과 소속기관을 입력해 주세요</p>
            </div>

            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1">
                이름 <span className="text-red-500">*</span>
              </label>
              <input
                type="text" value={regName} onChange={(e) => setRegName(e.target.value)}
                placeholder="예) 홍길동"
                className="w-full border-2 border-gray-200 rounded-xl px-4 py-4 text-lg
                           focus:border-primary-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1">
                소속기관 <span className="text-red-500">*</span>
              </label>
              <input
                type="text" value={regOrg} onChange={(e) => setRegOrg(e.target.value)}
                placeholder="예) ○○종합사회복지관"
                className="w-full border-2 border-gray-200 rounded-xl px-4 py-4 text-lg
                           focus:border-primary-500 focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">
                  직책 <span className="text-gray-400 font-normal">(선택)</span>
                </label>
                <input
                  type="text" value={regPosition} onChange={(e) => setRegPosition(e.target.value)}
                  placeholder="예) 사회복지사"
                  className="w-full border-2 border-gray-200 rounded-xl px-4 py-4 text-lg
                             focus:border-primary-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">
                  전화 뒷 4자리 <span className="text-gray-400 font-normal">(선택)</span>
                </label>
                <input
                  type="tel" inputMode="numeric" maxLength={4} value={regPhone4}
                  onChange={(e) => setRegPhone4(e.target.value.replace(/\D/g, ''))}
                  placeholder="1234"
                  className="w-full border-2 border-gray-200 rounded-xl px-4 py-4 text-lg text-center
                             tracking-widest font-mono focus:border-primary-500 focus:outline-none"
                />
              </div>
            </div>

            {regError && (
              <div className="status-error">
                <p className="text-sm font-medium">{regError}</p>
              </div>
            )}

            <div className="flex gap-3">
              <button onClick={backToList} disabled={regBusy} className="btn-secondary flex-1 text-lg py-4">
                뒤로
              </button>
              <button
                onClick={submitRegister}
                disabled={regBusy || !regName.trim() || !regOrg.trim()}
                className="btn-primary flex-[2] text-lg py-4"
              >
                {regBusy ? '추가 중…' : '추가하고 서명하기'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function KioskPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-primary-600 border-t-transparent rounded-full animate-spin" />
      </div>
    }>
      <KioskInner />
    </Suspense>
  );
}
