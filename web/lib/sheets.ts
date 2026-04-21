/**
 * Google Sheets 연동 레이어
 *
 * [출석명단 컬럼 구조 — Apps Script 와 동일해야 함]
 * A(0): row_id
 * B(1): name        이름
 * C(2): org         소속 기관
 * D(3): phone_last4 전화번호 뒷자리 4자리
 * E(4): qr_token    UUID 토큰
 * F(5): is_attended 출석 여부
 * G(6): attended_at 출석 처리 시각
 * H(7): printed     인쇄 완료 여부
 * I(8): position    직책 (선택 — 주요 내빈만 입력)
 */

import { google, sheets_v4 } from 'googleapis';
import { getRedisClient } from './redis';

const SHEET_ID   = process.env.GOOGLE_SHEETS_ID!;
const SHEET_NAME = process.env.GOOGLE_SHEET_NAME ?? '출석명단';
const CACHE_TTL_MS = 5 * 60 * 1000; // 5분

const COL = {
  ROW_ID:      0, // A
  NAME:        1, // B
  ORG:         2, // C
  PHONE_LAST4: 3, // D
  QR_TOKEN:    4, // E
  IS_ATTENDED: 5, // F
  ATTENDED_AT: 6, // G
  PRINTED:     7, // H
  POSITION:    8, // I (선택 — 주요 내빈만)
} as const;

export interface Attendee {
  rowIndex:    number;
  rowId:       string;
  name:        string;
  org:         string;
  phoneLast4:  string;
  qrToken:     string;
  isAttended:  boolean;
  attendedAt:  string | null;
  printed:     boolean;
  position:    string;
}

// ── 인메모리 캐시 ──────────────────────────────────────────────────────────
let memoryCache: { data: Attendee[]; timestamp: number } | null = null;

function isCacheValid() {
  return memoryCache !== null && Date.now() - memoryCache.timestamp < CACHE_TTL_MS;
}

// ── Sheets 클라이언트 ──────────────────────────────────────────────────────
function getAuth() {
  return new google.auth.JWT({
    email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
    key:   process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });
}

function getSheetsClient(): sheets_v4.Sheets {
  return google.sheets({ version: 'v4', auth: getAuth() });
}

// ── 전화번호 뒷자리 정규화 — 항상 4자리 문자열 ('342' → '0342') ───────────
function padPhone4(raw: string | undefined): string {
  const s = (raw ?? '').toString().trim();
  if (!s) return '';
  return s.padStart(4, '0');
}

// ── 행 → Attendee 변환 ────────────────────────────────────────────────────
function rowToAttendee(row: string[], rowIndex: number): Attendee {
  return {
    rowIndex,
    rowId:       row[COL.ROW_ID]      ?? '',
    name:        row[COL.NAME]        ?? '',
    org:         row[COL.ORG]         ?? '',
    phoneLast4:  padPhone4(row[COL.PHONE_LAST4]),
    qrToken:     row[COL.QR_TOKEN]    ?? '',
    isAttended:  (row[COL.IS_ATTENDED] ?? '').toUpperCase() === 'TRUE',
    attendedAt:  row[COL.ATTENDED_AT] || null,
    printed:     (row[COL.PRINTED]    ?? '').toUpperCase() === 'TRUE',
    position:    row[COL.POSITION]    ?? '',
  };
}

// ── Sheets에서 전체 로드 ───────────────────────────────────────────────────
async function fetchFromSheets(): Promise<Attendee[]> {
  const sheets = getSheetsClient();
  const response = await sheets.spreadsheets.values.get({
    spreadsheetId: SHEET_ID,
    range: `${SHEET_NAME}!A2:I`, // 헤더(1행) 제외
  });

  const rows = (response.data.values as string[][] | null) ?? [];
  return rows
    .map((row, idx) => rowToAttendee(row, idx + 2))
    .filter(a => a.qrToken.length > 0);
}

// ── 전체 참가자 조회 (캐시 우선) ──────────────────────────────────────────
export async function getAllAttendees(forceRefresh = false): Promise<Attendee[]> {
  if (!forceRefresh) {
    if (isCacheValid()) return memoryCache!.data;

    try {
      const redis = getRedisClient();
      if (redis) {
        const cached = await redis.get<Attendee[]>('attendees:all');
        if (cached) {
          memoryCache = { data: cached, timestamp: Date.now() };
          return cached;
        }
      }
    } catch { /* Redis 장애 시 Sheets 폴백 */ }
  }

  const data = await fetchFromSheets();
  memoryCache = { data, timestamp: Date.now() };

  try {
    const redis = getRedisClient();
    if (redis) await redis.set('attendees:all', data, { ex: 300 });
  } catch { /* 무시 */ }

  return data;
}

// ── 토큰으로 조회 ─────────────────────────────────────────────────────────
export async function getAttendeeByToken(token: string): Promise<Attendee | null> {
  const list = await getAllAttendees();
  return list.find(a => a.qrToken === token) ?? null;
}

// ── 이름 + 전화번호 뒷자리로 조회 (현장 셀프 조회용) ──────────────────────
export async function lookupAttendee(
  name: string,
  phoneLast4: string,
): Promise<Attendee | null> {
  const list = await getAllAttendees();

  const trimName   = name.trim();
  const trimPhone4 = padPhone4(phoneLast4); // 사용자 입력도 4자리로 정규화

  // 1순위: 이름 + 전화번호 뒷자리 완전 일치
  if (trimPhone4) {
    const exact = list.filter(
      a => a.name === trimName && a.phoneLast4 === trimPhone4
    );
    if (exact.length > 0) return exact[0];
  }

  // 2순위: 이름만 일치 (전화번호 DB에 없는 경우 or 단독 등록)
  const byName = list.filter(a => a.name === trimName);
  if (byName.length === 1) return byName[0];

  // 3순위: 이름 중복 → 전화번호로 재시도
  if (byName.length > 1 && trimPhone4) {
    const byBoth = byName.filter(a => a.phoneLast4 === trimPhone4);
    if (byBoth.length > 0) return byBoth[0];
  }

  return null;
}

// ── 출석 처리 ─────────────────────────────────────────────────────────────
export async function markAttendance(token: string): Promise<Attendee | null> {
  const list = await getAllAttendees();
  const a = list.find(x => x.qrToken === token);
  if (!a) return null;

  const now    = new Date().toISOString();
  const sheets = getSheetsClient();

  await sheets.spreadsheets.values.update({
    spreadsheetId: SHEET_ID,
    range: `${SHEET_NAME}!F${a.rowIndex}:G${a.rowIndex}`,
    valueInputOption: 'USER_ENTERED',
    requestBody: { values: [['TRUE', now]] },
  });

  invalidateCache();
  return { ...a, isAttended: true, attendedAt: now };
}

// ── 인쇄 완료 표시 ────────────────────────────────────────────────────────
export async function markPrinted(token: string): Promise<void> {
  const list = await getAllAttendees();
  const a = list.find(x => x.qrToken === token);
  if (!a) return;

  const sheets = getSheetsClient();
  await sheets.spreadsheets.values.update({
    spreadsheetId: SHEET_ID,
    range: `${SHEET_NAME}!H${a.rowIndex}`,
    valueInputOption: 'USER_ENTERED',
    requestBody: { values: [['TRUE']] },
  });

  invalidateCache();
}

// ── 캐시 무효화 ───────────────────────────────────────────────────────────
export function invalidateCache(): void {
  memoryCache = null;
  try {
    const redis = getRedisClient();
    if (redis) redis.del('attendees:all').catch(() => {});
  } catch { /* 무시 */ }
}
