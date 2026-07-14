/**
 * GET /api/roster?event=행사명
 * 출석부 인쇄용 참가자 명단 (스태프 인증 필요)
 * 소속기관 → 이름 순으로 정렬해 반환합니다.
 */

import { NextRequest, NextResponse } from 'next/server';
import { getAllAttendees, isKnownEvent } from '@/lib/sheets';
import { verifyStaffToken } from '@/lib/auth';

export async function GET(request: NextRequest) {
  if (!(await verifyStaffToken(request.headers.get('Authorization')))) {
    return NextResponse.json({ error: '인증이 필요합니다.' }, { status: 401 });
  }

  const event = request.nextUrl.searchParams.get('event')?.trim() ?? '';
  if (!event) {
    return NextResponse.json({ error: '행사를 선택해 주세요.' }, { status: 400 });
  }

  try {
    if (!(await isKnownEvent(event))) {
      return NextResponse.json({ error: '존재하지 않는 행사입니다.' }, { status: 400 });
    }

    const attendees = await getAllAttendees(event, true);
    const rows = attendees
      .map(a => ({
        name:       a.name,
        org:        a.org,
        position:   a.position,
        isAttended: a.isAttended,
        attendedAt: a.attendedAt,
      }))
      .sort((x, y) =>
        (x.org || '').localeCompare(y.org || '', 'ko') ||
        (x.name || '').localeCompare(y.name || '', 'ko')
      );

    return NextResponse.json(
      { event, count: rows.length, attendees: rows },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('[roster] 오류:', error);
    return NextResponse.json(
      { error: '명단을 불러오는 중 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}
