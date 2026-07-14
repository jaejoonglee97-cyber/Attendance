/**
 * GET /api/events
 * 등록된 행사 목록 반환 (참가자 조회 페이지의 행사 선택 드롭다운용)
 * (공개 API, 인증 불필요 — 구글시트 '🎪 행사목록' 탭이 원본)
 */

import { NextResponse } from 'next/server';
import { listEvents } from '@/lib/sheets';

export async function GET() {
  try {
    const events = await listEvents();
    return NextResponse.json({ events });
  } catch (error) {
    console.error('[events] 오류:', error);
    return NextResponse.json(
      { error: '행사 목록을 불러오는 중 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}
