/**
 * GET /api/attendees/all?event=행사명
 * 특정 행사의 전체 참가자 명단 반환 (스태프 오프라인 캐시용)
 * 스태프 인증 필요
 */

import { NextRequest, NextResponse } from 'next/server';
import { getAllAttendees, isKnownEvent } from '@/lib/sheets';
import { verifyStaffToken } from '@/lib/auth';

export async function GET(request: NextRequest) {
  if (!(await verifyStaffToken(request.headers.get('Authorization')))) {
    return NextResponse.json({ error: '인증이 필요합니다.' }, { status: 401 });
  }

  const event = request.nextUrl.searchParams.get('event')?.trim() ?? '';
  const forceRefresh = request.nextUrl.searchParams.get('refresh') === 'true';

  if (!event) {
    return NextResponse.json({ error: '행사를 선택해 주세요.' }, { status: 400 });
  }

  try {
    if (!(await isKnownEvent(event))) {
      return NextResponse.json({ error: '존재하지 않는 행사입니다.' }, { status: 400 });
    }

    const attendees = await getAllAttendees(event, forceRefresh);

    // 클라이언트에 필요한 필드만 전송 (토큰은 포함해야 오프라인 조회 가능)
    return NextResponse.json(
      attendees.map(({ rowId, name, org, qrToken, isAttended, attendedAt, printed }) => ({
        rowId,
        name,
        org,
        qrToken,
        isAttended,
        attendedAt,
        printed,
      })),
      {
        headers: {
          'Cache-Control': 'no-store',
        },
      }
    );
  } catch (error) {
    console.error('[attendees/all] 오류:', error);
    return NextResponse.json(
      { error: '명단을 불러오는 중 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}
