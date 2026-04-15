/**
 * 스태프 인증 유틸리티
 * - PIN 검증 후 JWT 발급 (24시간 유효)
 * - API 라우트에서 Bearer 토큰 검증에 사용
 */

import { SignJWT, jwtVerify } from 'jose';

function getSecret(): Uint8Array {
  const secret = process.env.JWT_SECRET ?? 'fallback-dev-secret-please-change';
  return new TextEncoder().encode(secret);
}

/** 스태프 PIN 검증 후 JWT 토큰 발급 */
export async function createStaffToken(): Promise<string> {
  return new SignJWT({ role: 'staff' })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('24h')
    .sign(getSecret());
}

/** Authorization 헤더에서 Bearer 토큰을 검증하고 유효 여부 반환 */
export async function verifyStaffToken(authHeader: string | null): Promise<boolean> {
  if (!authHeader?.startsWith('Bearer ')) return false;
  const token = authHeader.slice(7);
  try {
    await jwtVerify(token, getSecret());
    return true;
  } catch {
    return false;
  }
}

/** Print Bridge Bearer 토큰 검증 */
export function verifyPrintBridgeToken(authHeader: string | null): boolean {
  if (!authHeader?.startsWith('Bearer ')) return false;
  const token = authHeader.slice(7);
  return token === process.env.PRINT_BRIDGE_SECRET;
}
