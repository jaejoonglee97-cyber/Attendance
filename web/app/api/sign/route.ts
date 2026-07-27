/**
 * POST /api/sign
 * 참가자 셀프 서명 저장 (공개 API — 본인 qr_token 이 곧 인증 역할)
 *
 * body: { event, token, signature(dataURI) }
 * 응답:
 *  200 { ok: true }
 *  400 { error }   — 형식 오류 / 미설정 / 크기 초과
 *  404 { error }   — 해당 참가자 없음
 */

import { NextRequest, NextResponse } from 'next/server';
import { saveSignature, isKnownEvent } from '@/lib/sheets';

export const runtime = 'nodejs';

// 서명은 시트 셀에 저장되고 셀 한도는 50,000자 — 그 아래로 제한
const MAX_DATAURI_LEN = 45_000;

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}));
  const event = (body.event ?? '').toString().trim();
  const token = (body.token ?? '').toString().trim();
  const signature = (body.signature ?? '').toString();

  if (!event || !token) {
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

    const result = await saveSignature(event, token, signature);

    if (result.status === 'not_configured') {
      return NextResponse.json(
        { error: '서명 저장소가 설정되지 않았습니다. 관리자에게 문의해 주세요.' },
        { status: 400 }
      );
    }
    if (result.status === 'too_large') {
      return NextResponse.json(
        { error: '서명 이미지가 너무 큽니다. 다시 시도해 주세요.' },
        { status: 400 }
      );
    }
    if (result.status === 'not_found') {
      return NextResponse.json({ error: '참가자를 찾을 수 없습니다.' }, { status: 404 });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('[sign] 오류:', error);
    return NextResponse.json(
      { error: '서명 저장 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.' },
      { status: 500 }
    );
  }
}
