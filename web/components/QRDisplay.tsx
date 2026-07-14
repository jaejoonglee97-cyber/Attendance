'use client';

/**
 * QRDisplay — 참가자 QR 코드 표시 컴포넌트
 * - qrcode.react로 클라이언트 사이드 QR 렌더링
 * - localStorage에 Base64 이미지 캐시 (오프라인 대비)
 */

import { useEffect, useRef, useState } from 'react';
import { QRCodeCanvas } from 'qrcode.react';

interface Props {
  token: string;
  event: string;
  name: string;
  org: string;
  isAttended: boolean;
}

const CACHE_PREFIX = 'qr_cache_';

export default function QRDisplay({ token, event, name, org, isAttended }: Props) {
  const canvasRef = useRef<HTMLDivElement>(null);
  const [cachedFromStorage, setCachedFromStorage] = useState(false);

  // QR 렌더링 후 localStorage에 캐시
  useEffect(() => {
    const timer = setTimeout(() => {
      const canvas = canvasRef.current?.querySelector('canvas');
      if (!canvas) return;
      try {
        const base64 = canvas.toDataURL('image/png');
        localStorage.setItem(CACHE_PREFIX + token, base64);
        localStorage.setItem(CACHE_PREFIX + token + '_meta', JSON.stringify({ name, org }));
      } catch {
        // localStorage 용량 초과 시 무시
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [token, name, org]);

  // 캐시 여부 확인
  useEffect(() => {
    const cached = localStorage.getItem(CACHE_PREFIX + token);
    setCachedFromStorage(!!cached);
  }, [token]);

  const qrValue = `${process.env.NEXT_PUBLIC_APP_URL ?? ''}/attendee?token=${token}&event=${encodeURIComponent(event)}`;

  return (
    <div className="flex flex-col items-center gap-4">
      {/* 이름 / 소속 */}
      <div className="text-center">
        <p className="text-2xl font-bold text-gray-900">{name}</p>
        <p className="text-gray-500 mt-1">{org}</p>
      </div>

      {/* 출석 상태 배지 */}
      {isAttended && (
        <span className="inline-flex items-center gap-1 bg-green-100 text-green-700 text-sm font-medium px-3 py-1 rounded-full">
          <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
            <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
          </svg>
          출석 완료
        </span>
      )}

      {/* QR 코드 */}
      <div
        ref={canvasRef}
        className="p-4 bg-white rounded-2xl shadow-lg border border-gray-100"
      >
        <QRCodeCanvas
          value={qrValue}
          size={220}
          level="H"
          includeMargin={false}
          imageSettings={{
            src: '',
            x: undefined,
            y: undefined,
            height: 0,
            width: 0,
            excavate: false,
          }}
        />
      </div>

      {/* 안내 문구 */}
      <div className="text-center space-y-1">
        <p className="text-sm font-medium text-gray-700">스태프에게 이 화면을 보여주세요</p>
        <p className="text-xs text-gray-400">
          화면 캡처 후 오프라인에서도 사용 가능합니다
        </p>
        {cachedFromStorage && (
          <p className="text-xs text-blue-500">오프라인 캐시 저장 완료</p>
        )}
      </div>
    </div>
  );
}
