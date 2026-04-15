/**
 * GET /api/verify?token=UUID
 * 참가자 토큰 유효성 검증 및 기본 정보 반환
 * (공개 API — 참가자 본인이 QR 페이지 접속 시 호출)
 */

import { NextRequest, NextResponse } from 'next/server';
import { getAttendeeByToken } from '@/lib/sheets';

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get('token');

  if (!token) {
    return NextResponse.json({ error: '토큰이 필요합니다.' }, { status: 400 });
  }

  try {
    const attendee = await getAttendeeByToken(token);

    if (!attendee) {
      return NextResponse.json(
        { error: '등록되지 않은 토큰입니다. 사전 등록 여부를 확인해 주세요.' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      name: attendee.name,
      org: attendee.org,
      isAttended: attendee.isAttended,
    });
  } catch (error) {
    console.error('[verify] Sheets API error:', error);
    return NextResponse.json(
      { error: '서버 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.' },
      { status: 500 }
    );
  }
}
