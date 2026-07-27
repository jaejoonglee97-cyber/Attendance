/**
 * GET /api/lookup?event=행사명&name=홍길동&phone4=1234
 *
 * 현장 셀프 조회 API — 행사 + 이름 + 전화번호 뒷자리로 본인 QR 토큰 반환
 * (공개 API, 인증 불필요)
 *
 * 응답:
 *  200 { token, name, org, isAttended }
 *  409 { needPhone4: true, error }   — 동명이인 존재, 전화번호 뒷자리 필요
 *  404 { error }                     — 미등록
 */

import { NextRequest, NextResponse } from 'next/server';
import { lookupAttendee, isKnownEvent, hasSignature } from '@/lib/sheets';

export async function GET(request: NextRequest) {
  const event  = request.nextUrl.searchParams.get('event')?.trim()  ?? '';
  const name   = request.nextUrl.searchParams.get('name')?.trim()   ?? '';
  const phone4 = request.nextUrl.searchParams.get('phone4')?.trim() ?? '';

  if (!event) {
    return NextResponse.json({ error: '행사를 선택해 주세요.' }, { status: 400 });
  }
  if (!name) {
    return NextResponse.json({ error: '이름을 입력해 주세요.' }, { status: 400 });
  }

  try {
    if (!(await isKnownEvent(event))) {
      return NextResponse.json({ error: '존재하지 않는 행사입니다. 목록을 새로고침해 주세요.' }, { status: 400 });
    }

    const result = await lookupAttendee(event, name, phone4);

    if (result.status === 'need_phone4') {
      return NextResponse.json(
        {
          needPhone4: true,
          error: phone4
            ? '같은 이름이 여러 명 있어요.\n전화번호 뒷자리 4자리를 다시 확인해 주세요.'
            : '같은 이름이 여러 명 있어요.\n전화번호 뒷자리 4자리를 입력해 주세요.',
        },
        { status: 409 }
      );
    }

    if (result.status === 'not_found') {
      return NextResponse.json(
        {
          error:
            '등록된 참가자를 찾을 수 없습니다.\n이름을 다시 확인해 주세요.\n' +
            '문제가 지속되면 현장 스태프에게 문의해 주세요.',
        },
        { status: 404 }
      );
    }

    const attendee = result.attendee;
    return NextResponse.json({
      token:      attendee.qrToken,
      name:       attendee.name,
      org:        attendee.org,
      isAttended: attendee.isAttended,
      signed:     hasSignature(attendee), // 이미 서명했는지
    });
  } catch (error) {
    console.error('[lookup] 오류:', error);
    return NextResponse.json(
      { error: '서버 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.' },
      { status: 500 }
    );
  }
}
