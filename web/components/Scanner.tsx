'use client';

/**
 * Scanner — 카메라 기반 QR 스캐너 컴포넌트
 * html5-qrcode 라이브러리 사용 (SSR 제외, dynamic import)
 */

import { useEffect, useRef, useState } from 'react';

interface Props {
  onScan: (token: string, event?: string) => void;
  active: boolean;
}

export default function Scanner({ onScan, active }: Props) {
  const scannerRef = useRef<unknown>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const lastScannedRef = useRef<string>('');
  const cooldownRef = useRef(false);

  useEffect(() => {
    if (!active) {
      stopScanner();
      return;
    }
    startScanner();
    return () => { stopScanner(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  async function startScanner() {
    setLoading(true);
    setError(null);

    // 이전 잔여 DOM 정리
    const container = document.getElementById('qr-scanner-container');
    if (container) container.innerHTML = '';

    try {
      const { Html5Qrcode } = await import('html5-qrcode');

      const scanner = new Html5Qrcode('qr-scanner-container');
      scannerRef.current = scanner;

      await scanner.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 240, height: 240 } },
        (decodedText) => {
          if (cooldownRef.current) return;
          if (decodedText === lastScannedRef.current) return;

          lastScannedRef.current = decodedText;
          cooldownRef.current = true;
          setTimeout(() => { cooldownRef.current = false; }, 2000);

          const parsed = extractTokenAndEvent(decodedText);
          if (parsed) onScan(parsed.token, parsed.event);
        },
        undefined
      );

      setLoading(false);
    } catch (err) {
      setLoading(false);
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('permission') || msg.includes('NotAllowed') || msg.includes('NotFoundError')) {
        setError('카메라 접근 권한이 거부되었습니다. 브라우저 설정에서 카메라 권한을 허용해 주세요.');
      } else {
        setError(`카메라를 시작할 수 없습니다: ${msg}`);
      }
    }
  }

  async function stopScanner() {
    const scanner = scannerRef.current as {
      isScanning?: boolean;
      stop?: () => Promise<void>;
      clear?: () => void;
    } | null;
    if (scanner?.isScanning) {
      await scanner.stop?.().catch(() => {});
      scanner.clear?.();
    }
    scannerRef.current = null;

    // 잔여 DOM 정리
    const container = document.getElementById('qr-scanner-container');
    if (container) container.innerHTML = '';
  }

  function extractTokenAndEvent(text: string): { token: string; event?: string } | null {
    // 1) 절대 URL (https://...?token=UUID&event=행사명)
    try {
      const url = new URL(text);
      const token = url.searchParams.get('token');
      if (token) return { token, event: url.searchParams.get('event') ?? undefined };
    } catch { /* 절대 URL 아님 */ }

    // 2) 상대 경로 (/attendee?token=UUID&event=행사명) — NEXT_PUBLIC_APP_URL 미설정 시
    try {
      const qmark = text.indexOf('?');
      if (qmark !== -1) {
        const params = new URLSearchParams(text.slice(qmark + 1));
        const token = params.get('token');
        if (token) return { token, event: params.get('event') ?? undefined };
      }
    } catch { /* 무시 */ }

    // 3) UUID raw 값 (행사 정보 없음 — 호출 측에서 현재 선택된 행사로 보완)
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(text)) {
      return { token: text };
    }
    return null;
  }

  // active가 false면 플레이스홀더만 표시
  if (!active) {
    return (
      <div className="flex items-center justify-center h-48 bg-gray-100 rounded-xl text-gray-400 text-sm">
        카메라 꺼짐
      </div>
    );
  }

  return (
    <div className="w-full space-y-2">
      {error && (
        <div className="status-error">
          <p className="text-sm font-medium">{error}</p>
        </div>
      )}

      {/* 컨테이너는 항상 DOM에 존재해야 html5-qrcode가 마운트 가능 */}
      <div className="relative rounded-xl overflow-hidden">
        {loading && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-gray-100 rounded-xl">
            <div className="w-8 h-8 border-4 border-primary-600 border-t-transparent rounded-full animate-spin mb-2" />
            <p className="text-sm text-gray-500">카메라 시작 중...</p>
          </div>
        )}
        <div id="qr-scanner-container" className="rounded-xl overflow-hidden" />
      </div>

      {!loading && !error && (
        <p className="text-center text-xs text-gray-400">
          QR 코드를 화면 중앙에 맞춰 비춰주세요
        </p>
      )}
    </div>
  );
}
