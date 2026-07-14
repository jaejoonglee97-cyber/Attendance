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

// 서명 이미지 최대 크기 (base64 dataURI 기준). 과도한 업로드 방지
const MAX_DATAURI_LEN = 400_000; // 약 300KB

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
    if (result.status === 'not_found') {
      return NextResponse.json({ error: '참가자를 찾을 수 없습니다.' }, { status: 404 });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('[sign] 오류:', error);
    // 진단용: 실제 원인을 응답에 포함 (원인 파악 후 제거 예정)
    return NextResponse.json(
      {
        error: '서명 저장 중 오류가 발생했습니다.',
        detail: error instanceof Error ? error.message : String(error),
      },
      { status: 500 }
    );
  }
}
