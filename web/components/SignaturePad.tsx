'use client';

/**
 * 손가락/마우스로 서명하는 캔버스 패드.
 * 획을 뗄 때(pointer-up) onChange(dataUri)를, 지우면 onChange(null)을 호출한다.
 *
 * 모든 prop 기본값은 기존 동작과 동일하므로 휴대폰 흐름(app/page.tsx)은 영향이 없다.
 *  · heightClass — 캔버스 높이 (태블릿은 h-64 등으로 크게)
 *  · lineWidth   — 선 굵기
 *  · exportWidth — 지정 시 이 폭으로 축소해 내보낸다 (PNG 용량 절감)
 *
 * 부모가 프로그램적으로 지울 수는 없다 — 참석자마다 초기화가 필요하면
 * key 를 바꿔 remount 한다.
 */

import { useRef, useEffect, useCallback, useState } from 'react';

export default function SignaturePad({
  onChange,
  heightClass = 'h-44',
  lineWidth = 2.5,
  exportWidth,
}: {
  onChange: (dataUri: string | null) => void;
  heightClass?: string;
  lineWidth?: number;
  exportWidth?: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const hasInk = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [empty, setEmpty] = useState(true);

  // 캔버스 초기화 — 회전·리사이즈로 폭이 실제로 바뀔 때만 다시 잡는다.
  // (ResizeObserver 는 observe() 직후에도 발화하므로 no-op 가드가 필수:
  //  가드가 없으면 canvas.width 대입이 매번 서명을 지운다)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const setup = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return; // 숨겨진 상태
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.round(rect.width * ratio);
      const h = Math.round(rect.height * ratio);
      if (canvas.width === w && canvas.height === h) return; // 변화 없음

      const prev = hasInk.current ? canvas.toDataURL('image/png') : null;
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.scale(ratio, ratio);
      ctx.lineWidth = lineWidth;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#111827';
      if (prev) {
        const img = new Image();
        img.onload = () => ctx.drawImage(img, 0, 0, rect.width, rect.height);
        img.src = prev;
      }
    };

    setup();
    const ro = new ResizeObserver(setup);
    ro.observe(canvas);
    window.addEventListener('orientationchange', setup);
    return () => {
      ro.disconnect();
      window.removeEventListener('orientationchange', setup);
    };
  }, [lineWidth]);

  /** 현재 캔버스를 PNG dataURI 로 (exportWidth 지정 시 축소) */
  const toDataUri = useCallback((canvas: HTMLCanvasElement): string => {
    if (!exportWidth || canvas.width <= exportWidth) return canvas.toDataURL('image/png');
    const scaled = document.createElement('canvas');
    scaled.width = exportWidth;
    scaled.height = Math.max(1, Math.round((canvas.height / canvas.width) * exportWidth));
    const sctx = scaled.getContext('2d');
    if (!sctx) return canvas.toDataURL('image/png');
    sctx.drawImage(canvas, 0, 0, scaled.width, scaled.height);
    return scaled.toDataURL('image/png');
  }, [exportWidth]);

  const pos = useCallback((e: React.PointerEvent) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }, []);

  const start = useCallback((e: React.PointerEvent) => {
    e.preventDefault();
    drawing.current = true;
    last.current = pos(e);
    (e.target as Element).setPointerCapture?.(e.pointerId);
  }, [pos]);

  const move = useCallback((e: React.PointerEvent) => {
    if (!drawing.current) return;
    e.preventDefault();
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx || !last.current) return;
    const p = pos(e);
    ctx.beginPath();
    ctx.moveTo(last.current.x, last.current.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    last.current = p;
    if (!hasInk.current) { hasInk.current = true; setEmpty(false); }
  }, [pos]);

  const end = useCallback(() => {
    if (!drawing.current) return;
    drawing.current = false;
    last.current = null;
    const canvas = canvasRef.current;
    if (canvas && hasInk.current) onChange(toDataUri(canvas));
  }, [onChange, toDataUri]);

  const clear = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    hasInk.current = false;
    setEmpty(true);
    onChange(null);
  }, [onChange]);

  return (
    <div className="w-full">
      <div className="relative">
        <canvas
          ref={canvasRef}
          className={`w-full ${heightClass} bg-white border-2 border-gray-300 rounded-xl touch-none`}
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={end}
          onPointerLeave={end}
          onPointerCancel={end}
        />
        {empty && (
          <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-gray-300 text-sm">
            여기에 서명해 주세요
          </span>
        )}
      </div>
      <div className="flex justify-end mt-2">
        <button
          type="button"
          onClick={clear}
          className="text-sm text-gray-500 hover:text-gray-700 px-3 py-1"
        >
          지우고 다시
        </button>
      </div>
    </div>
  );
}
