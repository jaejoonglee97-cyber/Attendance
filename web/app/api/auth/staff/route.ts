/**
 * POST /api/auth/staff
 * 스태프 PIN 검증 후 JWT 발급
 */

import { NextRequest, NextResponse } from 'next/server';
import { createStaffToken } from '@/lib/auth';

export async function POST(request: NextRequest) {
  const { pin } = await request.json().catch(() => ({})) as { pin?: string };

  if (!pin) {
    return NextResponse.json({ error: 'PIN이 필요합니다.' }, { status: 400 });
  }

  if (pin !== process.env.STAFF_PIN) {
    return NextResponse.json({ error: 'PIN이 올바르지 않습니다.' }, { status: 401 });
  }

  const token = await createStaffToken();
  return NextResponse.json({ token });
}
