/**
 * POST /api/scan
 * QR 스캔 처리: 참가자 조회 → 출석 처리 → 인쇄 명령
 * (스태프 전용 — JWT 인증 필요)
 */

import { NextRequest, NextResponse } from 'next/server';
import { getAttendeeByToken, markAttendance, markPrinted } from '@/lib/sheets';
import { verifyStaffToken } from '@/lib/auth';

interface PrintData {
  name: string;
  org: string;
  position?: string;
  token: string;
  timestamp: string;
}

async function triggerPrint(data: PrintData): Promise<{ success: boolean; error?: string }> {
  const printBridgeUrl = process.env.PRINT_BRIDGE_URL;

  if (!printBridgeUrl) {
    console.log('[scan] Print Bridge URL 미설정 — 인쇄 건너뜀');
    return { success: false, error: 'Print Bridge가 설정되지 않았습니다.' };
  }

  try {
    const res = await fetch(`${printBridgeUrl}/print`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.PRINT_BRIDGE_SECRET ?? ''}`,
      },
      body: JSON.stringify(data),
      signal: AbortSignal.timeout(10_000),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`HTTP ${res.status}: ${body}`);
    }

    return { success: true };
  } catch (err) {
    console.error('[scan] 인쇄 오류:', err);
    return { success: false, error: String(err) };
  }
}

export async function POST(request: NextRequest) {
  // 스태프 인증
  if (!(await verifyStaffToken(request.headers.get('Authorization')))) {
    return NextResponse.json({ error: '인증이 필요합니다.' }, { status: 401 });
  }

  const body = await request.json().catch(() => ({})) as {
    token?: string;
    skipPrint?: boolean;
  };

  const { token, skipPrint = false } = body;

  if (!token) {
    return NextResponse.json({ error: '토큰이 필요합니다.' }, { status: 400 });
  }

  try {
    const attendee = await getAttendeeByToken(token);

    if (!attendee) {
      return NextResponse.json(
        { status: 'not_found', error: '등록되지 않은 QR 코드입니다.' },
        { status: 404 }
      );
    }

    // ── 중복 출석 ──────────────────────────────────────────────────────────
    if (attendee.isAttended) {
      return NextResponse.json({
        status: 'already_attended',
        name: attendee.name,
        org: attendee.org,
        attendedAt: attendee.attendedAt,
        printed: attendee.printed,
      });
    }

    // ── 최초 출석 처리 ─────────────────────────────────────────────────────
    const updated = await markAttendance(token);
    if (!updated) {
      return NextResponse.json({ error: '출석 처리 중 오류가 발생했습니다.' }, { status: 500 });
    }

    // ── 인쇄 ───────────────────────────────────────────────────────────────
    let printed = false;
    let printError: string | undefined;

    if (!skipPrint) {
      const printResult = await triggerPrint({
        name: updated.name,
        org: updated.org,
        position: updated.position || undefined,
        token,
        timestamp: updated.attendedAt!,
      });
      printed = printResult.success;
      printError = printResult.error;

      if (printed) {
        await markPrinted(token).catch((e) =>
          console.error('[scan] markPrinted 오류:', e)
        );
      }
    }

    return NextResponse.json({
      status: 'success',
      name: updated.name,
      org: updated.org,
      position: updated.position || undefined,
      attendedAt: updated.attendedAt,
      printed,
      printError,
    });
  } catch (error) {
    console.error('[scan] 서버 오류:', error);
    return NextResponse.json(
      { error: '서버 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.' },
      { status: 500 }
    );
  }
}

/**
 * POST /api/scan/reprint — 재인쇄 요청
 */
export async function PUT(request: NextRequest) {
  if (!(await verifyStaffToken(request.headers.get('Authorization')))) {
    return NextResponse.json({ error: '인증이 필요합니다.' }, { status: 401 });
  }

  const { token } = await request.json().catch(() => ({})) as { token?: string };
  if (!token) return NextResponse.json({ error: '토큰이 필요합니다.' }, { status: 400 });

  const attendee = await getAttendeeByToken(token);
  if (!attendee) {
    return NextResponse.json({ error: '등록되지 않은 QR 코드입니다.' }, { status: 404 });
  }

  const printResult = await triggerPrint({
    name: attendee.name,
    org: attendee.org,
    position: attendee.position || undefined,
    token,
    timestamp: attendee.attendedAt ?? new Date().toISOString(),
  });

  if (printResult.success) {
    await markPrinted(token).catch(() => {});
  }

  return NextResponse.json({
    success: printResult.success,
    error: printResult.error,
  });
}
