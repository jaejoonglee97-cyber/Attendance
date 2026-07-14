'use client';

/**
 * /attendee?token=UUID
 * 참가자 QR 코드 조회 페이지
 * - 서버에서 토큰 유효성 검증
 * - QR 코드 렌더링 및 localStorage 오프라인 캐시
 */

import { useEffect, useState, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import dynamic from 'next/dynamic';

// QRDisplay는 캔버스 조작이 필요하므로 SSR 제외
const QRDisplay = dynamic(() => import('@/components/QRDisplay'), { ssr: false });

interface AttendeeInfo {
  name: string;
  org: string;
  isAttended: boolean;
}

const CACHE_KEY_PREFIX = 'attendee_info_';

function AttendeePage() {
  const searchParams = useSearchParams();
  const token = searchParams.get('token');
  const event = searchParams.get('event');

  const [info, setInfo] = useState<AttendeeInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [fromCache, setFromCache] = useState(false);

  useEffect(() => {
    if (!token || !event) {
      setError('유효하지 않은 링크입니다.\n참가자 조회 페이지에서 다시 QR을 발급받아 주세요.');
      setLoading(false);
      return;
    }
    fetchAttendeeInfo(token, event);
  }, [token, event]);

  async function fetchAttendeeInfo(t: string, ev: string) {
    // 오프라인 캐시 먼저 확인
    const cached = localStorage.getItem(CACHE_KEY_PREFIX + t);
    if (cached) {
      try {
        setInfo(JSON.parse(cached));
        setFromCache(true);
      } catch { /* 캐시 파싱 오류 무시 */ }
    }

    // 서버에서 최신 정보 조회
    try {
      const qs = new URLSearchParams({ token: t, event: ev });
      const res = await fetch(`/api/verify?${qs}`);
      const data = await res.json();

      if (!res.ok) {
        if (!cached) setError(data.error ?? '알 수 없는 오류가 발생했습니다.');
        return;
      }

      setInfo(data);
      setFromCache(false);
      // 오프라인 캐시 업데이트
      localStorage.setItem(CACHE_KEY_PREFIX + t, JSON.stringify(data));
    } catch {
      if (!cached) {
        setError('네트워크 연결을 확인해 주세요.\n오프라인 상태에서는 이전에 저장된 QR 코드를 사용하세요.');
      }
    } finally {
      setLoading(false);
    }
  }

  // ── 로딩 ──────────────────────────────────────────────────────────────────
  if (loading) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="w-10 h-10 border-4 border-primary-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-gray-500 text-sm">참가자 정보를 불러오는 중...</p>
        </div>
      </main>
    );
  }

  // ── 오류 ──────────────────────────────────────────────────────────────────
  if (error && !info) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
        <div className="max-w-sm w-full card text-center">
          <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <svg className="w-8 h-8 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </div>
          <h2 className="text-lg font-bold text-gray-900 mb-2">QR 코드를 불러올 수 없습니다</h2>
          <p className="text-gray-500 text-sm whitespace-pre-line">{error}</p>
          <p className="mt-4 text-xs text-gray-400">
            문제가 지속되면 현장 스태프에게 문의하세요.
          </p>
        </div>
      </main>
    );
  }

  // ── 정상 ──────────────────────────────────────────────────────────────────
  return (
    <main className="min-h-screen flex flex-col items-center justify-between bg-gray-50 py-8 px-4">
      {/* 헤더 */}
      <div className="w-full max-w-sm">
        <div className="text-center mb-6">
          <div className="inline-block bg-primary-800 text-white text-xs font-medium px-3 py-1 rounded-full mb-2">
            서울특별시사회복지사협회
          </div>
          <h1 className="text-xl font-bold text-gray-900">입장 QR 코드</h1>
        </div>
      </div>

      {/* QR 코드 카드 */}
      <div className="w-full max-w-sm card">
        {fromCache && (
          <div className="mb-3 text-center">
            <span className="inline-flex items-center gap-1 text-xs text-amber-600 bg-amber-50 px-2 py-1 rounded-full">
              <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
              </svg>
              오프라인 캐시에서 불러왔습니다
            </span>
          </div>
        )}

        {info && token && event && (
          <QRDisplay
            token={token}
            event={event}
            name={info.name}
            org={info.org}
            isAttended={info.isAttended}
          />
        )}
      </div>

      {/* 하단 안내 */}
      <div className="w-full max-w-sm text-center">
        <p className="text-xs text-gray-400">
          이 QR 코드는 본인 확인용입니다. 타인에게 공유하지 마세요.
        </p>
      </div>
    </main>
  );
}

export default function AttendeePageWrapper() {
  return (
    <Suspense fallback={
      <main className="min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-primary-600 border-t-transparent rounded-full animate-spin" />
      </main>
    }>
      <AttendeePage />
    </Suspense>
  );
}
