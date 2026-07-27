/**
 * POST /api/kiosk/register
 * 명단에 없는 현장 참석자를 태블릿에서 바로 추가 (스태프 인증 필요)
 *
 * body: { event, name, org, position?, phone4? }
 * 응답:
 *  200 { status:'ok', rowId, name }
 *  409 { status:'duplicate', rowId, name, isAttended, signed }  — 이미 명단에 있음
 */

import { NextRequest, NextResponse } from 'next/server';
import { addAttendee, isKnownEvent, hasSignature } from '@/lib/sheets';
import { verifyStaffToken } from '@/lib/auth';

export const runtime = 'nodejs';
export const maxDuration = 30;

export async function POST(request: NextRequest) {
  if (!(await verifyStaffToken(request.headers.get('Authorization')))) {
    return NextResponse.json({ error: '인증이 필요합니다.' }, { status: 401 });
  }

  const body     = await request.json().catch(() => ({}));
  const event    = (body.event ?? '').toString().trim();
  const name     = (body.name ?? '').toString().trim();
  const org      = (body.org ?? '').toString().trim();
  const position = (body.position ?? '').toString().trim();
  const phone4   = (body.phone4 ?? '').toString().replace(/\D/g, '').slice(-4);

  if (!event) {
    return NextResponse.json({ error: '행사를 선택해 주세요.' }, { status: 400 });
  }
  if (!name) {
    return NextResponse.json({ error: '이름을 입력해 주세요.' }, { status: 400 });
  }
  if (!org) {
    return NextResponse.json({ error: '소속기관을 입력해 주세요.' }, { status: 400 });
  }

  try {
    if (!(await isKnownEvent(event))) {
      return NextResponse.json({ error: '존재하지 않는 행사입니다.' }, { status: 400 });
    }

    const result = await addAttendee(event, { name, org, position, phoneLast4: phone4 });

    if (result.status === 'duplicate') {
      return NextResponse.json(
        {
          status:     'duplicate',
          rowId:      result.attendee.rowId,
          rowIndex:   result.attendee.rowIndex,
          name:       result.attendee.name,
          org:        result.attendee.org,
          position:   result.attendee.position,
          isAttended: result.attendee.isAttended,
          signed:     hasSignature(result.attendee),
          attendedAt: result.attendee.attendedAt,
        },
        { status: 409 }
      );
    }

    return NextResponse.json({ status: 'ok', rowId: result.rowId, rowIndex: result.rowIndex, name });
  } catch (error) {
    console.error('[kiosk/register] 오류:', error);
    return NextResponse.json(
      { error: '명단에 추가하는 중 오류가 발생했습니다. 스태프에게 문의해 주세요.' },
      { status: 500 }
    );
  }
}
