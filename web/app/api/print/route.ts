/**
 * POST /api/print
 * Print Bridge 상태 확인 및 직접 인쇄 테스트용
 * (스태프 인증 필요)
 */

import { NextRequest, NextResponse } from 'next/server';
import { verifyStaffToken } from '@/lib/auth';

export async function GET(request: NextRequest) {
  if (!(await verifyStaffToken(request.headers.get('Authorization')))) {
    return NextResponse.json({ error: '인증이 필요합니다.' }, { status: 401 });
  }

  const printBridgeUrl = process.env.PRINT_BRIDGE_URL;
  if (!printBridgeUrl) {
    return NextResponse.json({ configured: false, message: 'Print Bridge URL이 설정되지 않았습니다.' });
  }

  try {
    const res = await fetch(`${printBridgeUrl}/health`, {
      headers: { Authorization: `Bearer ${process.env.PRINT_BRIDGE_SECRET ?? ''}` },
      signal: AbortSignal.timeout(5_000),
    });
    const data = await res.json().catch(() => ({}));
    return NextResponse.json({ configured: true, online: res.ok, ...data });
  } catch {
    return NextResponse.json({ configured: true, online: false, error: 'Print Bridge에 연결할 수 없습니다.' });
  }
}

export async function POST(request: NextRequest) {
  if (!(await verifyStaffToken(request.headers.get('Authorization')))) {
    return NextResponse.json({ error: '인증이 필요합니다.' }, { status: 401 });
  }

  const printBridgeUrl = process.env.PRINT_BRIDGE_URL;
  if (!printBridgeUrl) {
    return NextResponse.json({ error: 'Print Bridge URL이 설정되지 않았습니다.' }, { status: 503 });
  }

  const body = await request.json().catch(() => ({}));

  try {
    const res = await fetch(`${printBridgeUrl}/print`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.PRINT_BRIDGE_SECRET ?? ''}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    const data = await res.json().catch(() => ({}));
    return NextResponse.json(data, { status: res.ok ? 200 : res.status });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
