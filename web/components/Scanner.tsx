'use client';

/**
 * Scanner — 카메라 기반 QR 스캐너 컴포넌트
 * html5-qrcode 라이브러리 사용 (SSR 제외, dynamic import)
 */

import { useEffect, useRef, useState } from 'react';

interface Props {
  onScan: (token: string) => void;
  active: boolean;
}

export default function Scanner({ onScan, active }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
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
    if (!containerRef.current) return;
    setLoading(true);
    setError(null);

    try {
      // html5-qrcode는 브라우저 전용 라이브러리 — 동적 import
      const { Html5Qrcode } = await import('html5-qrcode');
      const scannerId = 'qr-scanner-container';

      const scanner = new Html5Qrcode(scannerId);
      scannerRef.current = scanner;

      await scanner.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 240, height: 240 } },
        (decodedText) => {
          // 2초 쿨다운 — 연속 스캔 방지
          if (cooldownRef.current) return;
          if (decodedText === lastScannedRef.current) return;

          lastScannedRef.current = decodedText;
          cooldownRef.current = true;
          setTimeout(() => { cooldownRef.current = false; }, 2000);

          // URL에서 token 파라미터 추출
          const token = extractToken(decodedText);
          if (token) onScan(token);
        },
        undefined // 실패 콜백 (매 프레임 호출되어 무시)
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('permission') || msg.includes('NotAllowed')) {
        setError('카메라 접근 권한이 거부되었습니다. 브라우저 설정에서 카메라 권한을 허용해 주세요.');
      } else {
        setError(`카메라를 시작할 수 없습니다: ${msg}`);
      }
    } finally {
      setLoading(false);
    }
  }

  async function stopScanner() {
    const scanner = scannerRef.current as {
      isScanning?: boolean;
      stop?: () => Promise<void>;
    } | null;
    if (scanner?.isScanning) {
      await scanner.stop?.().catch(() => {});
    }
    scannerRef.current = null;
  }

  function extractToken(text: string): string | null {
    // QR 코드 내용이 URL이면 token 파라미터 추출
    try {
      const url = new URL(text);
      const token = url.searchParams.get('token');
      if (token) return token;
    } catch {
      // URL이 아닌 경우 — raw 토큰(UUID)으로 처리
    }
    // UUID v4 패턴 직접 매칭
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(text)) {
      return text;
    }
    return null;
  }

  return (
    <div className="w-full">
      {loading && (
        <div className="flex items-center justify-center h-64 bg-gray-100 rounded-xl">
          <div className="text-center">
            <div className="w-8 h-8 border-4 border-primary-600 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
            <p className="text-sm text-gray-500">카메라 시작 중...</p>
          </div>
        </div>
      )}

      {error && (
        <div className="status-error">
          <p className="text-sm font-medium">{error}</p>
        </div>
      )}

      {/* html5-qrcode가 이 div에 카메라 뷰를 마운트 */}
      <div
        id="qr-scanner-container"
        ref={containerRef}
        className={`rounded-xl overflow-hidden ${loading || error ? 'hidden' : ''}`}
      />

      {active && !loading && !error && (
        <p className="text-center text-xs text-gray-400 mt-2">
          QR 코드를 화면 중앙에 맞춰 비춰주세요
        </p>
      )}
    </div>
  );
}
