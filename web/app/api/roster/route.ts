/**
 * GET /api/roster?event=행사명
 * 출석부 인쇄용 참가자 명단 (스태프 인증 필요)
 * 소속기관 → 이름 순으로 정렬해 반환합니다.
 */

import { NextRequest, NextResponse } from 'next/server';
import { getAllAttendees, isKnownEvent, fetchSignatureDataUri } from '@/lib/sheets';
import { verifyStaffToken } from '@/lib/auth';

export const runtime = 'nodejs';
export const maxDuration = 60; // 예전 드라이브 서명이 많은 행사는 다운로드가 오래 걸림

/**
 * 서명 dataURI 를 붙인다.
 * 시트에 저장된 서명(L열)은 추가 요청 없이 바로 쓰고,
 * 예전 드라이브 방식(K열 파일 ID)만 병렬로 받아온다.
 */
async function attachSignatures<T extends { signatureFileId: string; signatureInline: string }>(
  rows: T[],
): Promise<(T & { signature: string | null })[]> {
  const CONCURRENCY = 8;
  const out: (T & { signature: string | null })[] = new Array(rows.length);
  const needDrive: number[] = [];

  rows.forEach((r, idx) => {
    if (r.signatureInline) out[idx] = { ...r, signature: r.signatureInline };
    else if (r.signatureFileId) needDrive.push(idx);
    else out[idx] = { ...r, signature: null };
  });

  let n = 0;
  async function worker() {
    while (n < needDrive.length) {
      const idx = needDrive[n++];
      out[idx] = { ...rows[idx], signature: await fetchSignatureDataUri(rows[idx].signatureFileId) };
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, needDrive.length) }, worker));
  return out;
}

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
        name:            a.name,
        org:             a.org,
        position:        a.position,
        isAttended:      a.isAttended,
        attendedAt:      a.attendedAt,
        signatureFileId: a.signatureFileId,
        signatureInline: a.signatureInline,
      }))
      .sort((x, y) =>
        (x.org || '').localeCompare(y.org || '', 'ko') ||
        (x.name || '').localeCompare(y.name || '', 'ko')
      );

    const withSignatures = (await attachSignatures(rows)).map(r => ({
      name:       r.name,
      org:        r.org,
      position:   r.position,
      isAttended: r.isAttended,
      attendedAt: r.attendedAt,
      signature:  r.signature, // data URI 또는 null (파일 ID는 노출 안 함)
    }));

    return NextResponse.json(
      { event, count: withSignatures.length, attendees: withSignatures },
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
