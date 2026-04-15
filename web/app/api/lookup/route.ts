/**
 * GET /api/lookup?name=홍길동&phone4=1234
 *
 * 현장 셀프 조회 API — 이름 + 전화번호 뒷자리로 본인 QR 토큰 반환
 * (공개 API, 인증 불필요)
 */

import { NextRequest, NextResponse } from 'next/server';
import { lookupAttendee } from '@/lib/sheets';

export async function GET(request: NextRequest) {
  const name    = request.nextUrl.searchParams.get('name')?.trim()   ?? '';
  const phone4  = request.nextUrl.searchParams.get('phone4')?.trim() ?? '';

  if (!name) {
    return NextResponse.json({ error: '이름을 입력해 주세요.' }, { status: 400 });
  }

  try {
    const attendee = await lookupAttendee(name, phone4);

    if (!attendee) {
      return NextResponse.json(
        {
          error:
            '등록된 참가자를 찾을 수 없습니다.\n이름 또는 전화번호 뒷자리를 다시 확인해 주세요.\n' +
            '문제가 지속되면 현장 스태프에게 문의해 주세요.',
        },
        { status: 404 }
      );
    }

    return NextResponse.json({
      token:      attendee.qrToken,
      name:       attendee.name,
      org:        attendee.org,
      isAttended: attendee.isAttended,
    });
  } catch (error) {
    console.error('[lookup] 오류:', error);
    return NextResponse.json(
      { error: '서버 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.' },
      { status: 500 }
    );
  }
}
