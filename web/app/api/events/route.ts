/**
 * GET /api/events
 * 등록된 행사 목록 반환 (참가자 조회 페이지의 행사 선택 드롭다운용)
 * (공개 API, 인증 불필요 — 구글시트 '🎪 행사목록' 탭이 원본)
 */

import { NextResponse } from 'next/server';
import { listEvents } from '@/lib/sheets';

// ⚠️ 이 라우트는 요청 인자를 쓰지 않아 Next.js가 정적으로 굳혀버린다(빌드 시점의
//    행사 목록이 그대로 박힘). 그러면 배포 뒤에 추가한 행사 탭이 영원히 안 보인다.
//    반드시 동적으로 유지할 것.
export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET() {
  try {
    const events = await listEvents();
    return NextResponse.json({ events }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('[events] 오류:', error);
    return NextResponse.json(
      { error: '행사 목록을 불러오는 중 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}
