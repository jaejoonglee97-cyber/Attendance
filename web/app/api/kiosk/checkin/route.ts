/**
 * POST /api/kiosk/checkin
 * 태블릿 키오스크 체크인 — 서명 저장 + 출석 처리를 한 번에 (스태프 인증 필요)
 *
 * body: { event, rowId, name, signature(dataURI) }
 *  · name 은 조회 키가 아니라 체크섬 — 명단이 바뀐 상태의 오래된 화면이
 *    엉뚱한 행에 서명을 남기는 것을 막는다.
 *
 * 응답: 성공·거부 모두 200 + status 로 분기 (/api/scan 관례와 동일)
 *  200 { status:'ok' | 'already_signed', ... }
 *  400 형식/미설정 · 404 없음 · 409 명단 변경 · 401 인증 · 500 서버
 */

import { NextRequest, NextResponse } from 'next/server';
import { checkInWithSignature, isKnownEvent } from '@/lib/sheets';
import { verifyStaffToken } from '@/lib/auth';

export const runtime = 'nodejs';
export const maxDuration = 30;

// 서명은 시트 셀에 저장되고 셀 한도는 50,000자 — 그 아래로 제한
const MAX_DATAURI_LEN = 45_000;

export async function POST(request: NextRequest) {
  if (!(await verifyStaffToken(request.headers.get('Authorization')))) {
    return NextResponse.json({ error: '인증이 필요합니다.' }, { status: 401 });
  }

  const body      = await request.json().catch(() => ({}));
  const event     = (body.event ?? '').toString().trim();
  const rowId     = (body.rowId ?? '').toString().trim();
  const name      = (body.name ?? '').toString().trim();
  const signature = (body.signature ?? '').toString();

  if (!event || !rowId || !name) {
    return NextResponse.json({ error: '행사와 참가자 정보가 필요합니다.' }, { status: 400 });
  }
  if (!signature.startsWith('data:image/')) {
    return NextResponse.json({ error: '서명 형식이 올바르지 않습니다.' }, { status: 400 });
  }
  if (signature.length > MAX_DATAURI_LEN) {
    return NextResponse.json({ error: '서명 이미지가 너무 큽니다. 다시 시도해 주세요.' }, { status: 400 });
  }

  try {
    if (!(await isKnownEvent(event))) {
      return NextResponse.json({ error: '존재하지 않는 행사입니다.' }, { status: 400 });
    }

    const result = await checkInWithSignature(event, { rowId, name }, signature);

    switch (result.status) {
      case 'ok':
        return NextResponse.json({
          status:     'ok',
          name:       result.attendee.name,
          org:        result.attendee.org,
          position:   result.attendee.position,
          attendedAt: result.attendee.attendedAt,
        });

      case 'already_signed':
        return NextResponse.json({
          status:     'already_signed',
          name:       result.attendee.name,
          attendedAt: result.attendee.attendedAt,
        });

      case 'ambiguous':
        return NextResponse.json(
          { status: 'ambiguous', error: '명단이 변경되었습니다. 목록을 새로 불러옵니다.' },
          { status: 409 }
        );

      case 'not_found':
        return NextResponse.json(
          { status: 'not_found', error: '명단에서 찾을 수 없습니다. 스태프에게 문의해 주세요.' },
          { status: 404 }
        );

      case 'bad_signature':
        return NextResponse.json({ error: '서명 형식이 올바르지 않습니다.' }, { status: 400 });

      case 'too_large':
        return NextResponse.json({ error: '서명 이미지가 너무 큽니다. 다시 시도해 주세요.' }, { status: 400 });

      case 'not_configured':
        return NextResponse.json(
          { error: '서명 저장소가 설정되지 않았습니다. 관리자에게 문의해 주세요.' },
          { status: 400 }
        );
    }
  } catch (error) {
    console.error('[kiosk/checkin] 오류:', error);
    return NextResponse.json(
      { error: '저장 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.' },
      { status: 500 }
    );
  }
}
