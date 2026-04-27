'use client';

/**
 * / — 참가자 셀프 조회 + QR 표시 통합 페이지
 *
 * 플로우:
 * 1. 이름 + 전화번호 뒷자리 4자리 입력
 * 2. /api/lookup 호출 → 본인 QR 토큰 반환
 * 3. QR 코드 화면에 표시 (스태프가 스캔)
 */

import { useState, useRef } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';

const QRCodeCanvas = dynamic(
  () => import('qrcode.react').then(m => m.QRCodeCanvas),
  { ssr: false }
);

type PageState = 'form' | 'loading' | 'found' | 'not_found' | 'error';

interface FoundResult {
  token: string;
  name: string;
  org: string;
  isAttended: boolean;
}

const CACHE_PREFIX = 'lookup_cache_';

export default function HomePage() {
  const [pageState, setPageState] = useState<PageState>('form');
  const [name, setName]           = useState('');
  const [phone4, setPhone4]       = useState('');
  const [result, setResult]       = useState<FoundResult | null>(null);
  const [errorMsg, setErrorMsg]   = useState('');
  const canvasWrapRef             = useRef<HTMLDivElement>(null);

  const eventName = process.env.NEXT_PUBLIC_EVENT_NAME ?? '행사';
  const appUrl    = process.env.NEXT_PUBLIC_APP_URL    ?? '';

  // ── 조회 요청 ──────────────────────────────────────────────────────────
  async function handleLookup(e: React.FormEvent) {
    e.preventDefault();
    setPageState('loading');
    setErrorMsg('');

    const trimName   = name.trim();
    const trimPhone4 = phone4.trim();

    try {
      const qs  = new URLSearchParams({ name: trimName, phone4: trimPhone4 });
      const res = await fetch(`/api/lookup?${qs}`);
      const data = await res.json();

      if (!res.ok) {
        setErrorMsg(data.error ?? '찾을 수 없습니다.');
        setPageState('not_found');
        return;
      }

      // localStorage 캐시 (오프라인 재접속용)
      try {
        localStorage.setItem(
          CACHE_PREFIX + trimName,
          JSON.stringify({ ...data, cachedAt: Date.now() })
        );
      } catch { /* 무시 */ }

      setResult(data);
      setPageState('found');

      // QR 이미지 캐시 (렌더링 직후)
      setTimeout(() => cacheQRImage(data.token), 600);
    } catch {
      // 오프라인 폴백: 이전에 캐시된 데이터 사용
      const cached = loadCache(trimName);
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

  function loadCache(n: string): FoundResult | null {
    try {
      const raw = localStorage.getItem(CACHE_PREFIX + n);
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
    setPhone4('');
    // 이름은 유지 (수정 편의)
  }

  const qrValue = result ? `${appUrl}/attendee?token=${result.token}` : '';

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 렌더링
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  return (
    <main className="min-h-screen flex flex-col bg-white">
      {/* 헤더 배너 */}
      <div className="bg-primary-800 text-white text-center py-5 px-4">
        <p className="text-xs font-medium text-primary-300 mb-1 tracking-widest uppercase">
          출석 확인
        </p>
        <h1 className="text-xl font-bold leading-tight">{eventName}</h1>
      </div>

      <div className="flex-1 flex flex-col items-center justify-start px-4 py-8 max-w-sm mx-auto w-full">

        {/* ── 조회 폼 ──────────────────────────────────────────────────── */}
        {(pageState === 'form' || pageState === 'not_found' || pageState === 'error') && (
          <div className="w-full space-y-5">
            <div className="text-center mb-2">
              <p className="text-gray-600 text-sm">
                아래 정보를 입력하면<br />
                <strong className="text-gray-900">본인의 입장 QR 코드</strong>가 바로 나타납니다.
              </p>
            </div>

            <form onSubmit={handleLookup} className="space-y-4">
              {/* 이름 */}
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">
                  이름 <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={e => setName(e.target.value)}
                  placeholder="예) 홍길동"
                  className="w-full border-2 border-gray-200 rounded-xl px-4 py-3 text-lg
                             focus:border-primary-500 focus:outline-none transition-colors"
                  autoComplete="name"
                  autoFocus
                  required
                />
              </div>

              {/* 전화번호 뒷자리 */}
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">
                  전화번호 뒷자리 4자리 <span className="text-gray-400 font-normal">(선택)</span>
                </label>
                <input
                  type="tel"
                  inputMode="numeric"
                  pattern="[0-9]{4}"
                  maxLength={4}
                  value={phone4}
                  onChange={e => setPhone4(e.target.value.replace(/\D/g, ''))}
                  placeholder="예) 1234"
                  className="w-full border-2 border-gray-200 rounded-xl px-4 py-3 text-2xl
                             tracking-[0.5em] text-center font-mono
                             focus:border-primary-500 focus:outline-none transition-colors"
                />
                <p className="text-xs text-gray-400 mt-1">
                  동명이인 구분에 사용됩니다.
                </p>
              </div>

              {/* 오류 메시지 */}
              {(pageState === 'not_found' || pageState === 'error') && (
                <div className="status-error">
                  <p className="text-sm font-medium whitespace-pre-line">{errorMsg}</p>
                </div>
              )}

              <button
                type="submit"
                className="btn-primary w-full text-base py-4"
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

        {/* ── QR 표시 ──────────────────────────────────────────────────── */}
        {pageState === 'found' && result && (
          <div className="w-full space-y-5 animate-[fadeIn_0.3s_ease]">
            {/* 오프라인 경고 */}
            {errorMsg && (
              <div className="status-warning text-xs">{errorMsg}</div>
            )}

            {/* 참가자 정보 */}
            <div className="text-center">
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
                화면을 캡처해 두면 오프라인에서도 사용 가능합니다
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
