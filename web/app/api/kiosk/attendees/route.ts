/**
 * GET /api/kiosk/attendees?event=행사명[&refresh=true]
 * 태블릿 키오스크 명단 (스태프 인증 필요)
 *
 * ⚠️ qr_token 은 공개 API(/api/sign)의 인증 수단이므로 절대 내보내지 않는다.
 *    phone_last4·서명 파일 ID 도 내보내지 않는다.
 *    동명이인+동소속+동직책이 겹치는 행에만 phoneHint('****1234')를 붙인다.
 */

import { NextRequest, NextResponse } from 'next/server';
import { getAllAttendees, isKnownEvent, hasSignature } from '@/lib/sheets';
import { verifyStaffToken } from '@/lib/auth';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  if (!(await verifyStaffToken(request.headers.get('Authorization')))) {
    return NextResponse.json({ error: '인증이 필요합니다.' }, { status: 401 });
  }

  const event   = request.nextUrl.searchParams.get('event')?.trim() ?? '';
  const refresh = request.nextUrl.searchParams.get('refresh') === 'true';

  if (!event) {
    return NextResponse.json({ error: '행사를 선택해 주세요.' }, { status: 400 });
  }

  try {
    if (!(await isKnownEvent(event))) {
      return NextResponse.json({ error: '존재하지 않는 행사입니다.' }, { status: 400 });
    }

    const list = await getAllAttendees(event, refresh);

    // 이름+소속+직책이 완전히 같은 행 묶음 → 그 행들만 전화 뒷자리 힌트 노출
    const dupCount = new Map<string, number>();
    const keyOf = (a: { name: string; org: string; position: string }) =>
      `${a.name.replace(/\s+/g, '')}|${a.org}|${a.position}`;
    for (const a of list) dupCount.set(keyOf(a), (dupCount.get(keyOf(a)) ?? 0) + 1);

    const attendees = list
      .map(a => ({
        rowId:      a.rowId,
        rowIndex:   a.rowIndex,
        name:       a.name,
        org:        a.org,
        position:   a.position,
        isAttended: a.isAttended,
        attendedAt: a.attendedAt,
        signed:     hasSignature(a),
        ...((dupCount.get(keyOf(a)) ?? 0) > 1 && a.phoneLast4
          ? { phoneHint: `****${a.phoneLast4}` }
          : {}),
      }))
      .sort((x, y) => (x.name || '').localeCompare(y.name || '', 'ko'));

    return NextResponse.json(
      { event, count: attendees.length, attendees },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('[kiosk/attendees] 오류:', error);
    return NextResponse.json(
      { error: '명단을 불러오는 중 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}
