/**
 * Google Sheets 연동 레이어
 *
 * [출석명단 컬럼 구조 — Apps Script 와 동일해야 함]
 * A(0): row_id
 * B(1): name        이름
 * C(2): position    직책 (선택 — 주요 내빈만 입력)
 * D(3): org         소속 기관
 * E(4): phone_last4 전화번호 뒷자리 4자리
 * F(5): qr_token    UUID 토큰
 * G(6): is_attended 출석 여부
 * H(7): attended_at 출석 처리 시각
 * I(8): printed     인쇄 완료 여부
 */

import { google, sheets_v4 } from 'googleapis';
import { getRedisClient } from './redis';

const SHEET_ID   = process.env.GOOGLE_SHEETS_ID!;
const SHEET_NAME = process.env.GOOGLE_SHEET_NAME ?? '출석명단';
// A1 표기법에서 공백·특수문자가 든 탭 이름은 작은따옴표로 감싸야 함
// (예: "2026 하반기 워크숍" 같은 행사별 탭 이름을 쓸 때 필요)
const QUOTED_SHEET_NAME = `'${SHEET_NAME.replace(/'/g, "''")}'`;
const CACHE_TTL_MS = 5 * 60 * 1000; // 5분

const COL = {
  ROW_ID:      0, // A
  NAME:        1, // B
  POSITION:    2, // C
  ORG:         3, // D
  PHONE_LAST4: 4, // E
  QR_TOKEN:    5, // F
  IS_ATTENDED: 6, // G
  ATTENDED_AT: 7, // H
  PRINTED:     8, // I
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

function rowToAttendee(row: string[], rowIndex: number): Attendee {
  return {
    rowIndex,
    rowId:       row[COL.ROW_ID]      ?? '',
    name:        row[COL.NAME]        ?? '',
    position:    row[COL.POSITION]    ?? '',
    org:         row[COL.ORG]         ?? '',
    phoneLast4:  padPhone4(row[COL.PHONE_LAST4]),
    qrToken:     row[COL.QR_TOKEN]    ?? '',
    isAttended:  (row[COL.IS_ATTENDED] ?? '').toUpperCase() === 'TRUE',
    attendedAt:  row[COL.ATTENDED_AT] || null,
    printed:     (row[COL.PRINTED]    ?? '').toUpperCase() === 'TRUE',
  };
}

// ── Sheets에서 전체 로드 ───────────────────────────────────────────────────
async function fetchFromSheets(): Promise<Attendee[]> {
  const sheets = getSheetsClient();
  const response = await sheets.spreadsheets.values.get({
    spreadsheetId: SHEET_ID,
    range: `${QUOTED_SHEET_NAME}!A2:I`, // 헤더(1행) 제외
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
// 이름 비교용 정규화 — 모든 공백 제거 ('홍 길동' → '홍길동')
function normName(raw: string): string {
  return raw.replace(/\s+/g, '');
}

export type LookupResult =
  | { status: 'found'; attendee: Attendee }
  | { status: 'need_phone4' }   // 동명이인 존재 — 전화번호 뒷자리 필요
  | { status: 'not_found' };

export async function lookupAttendee(
  name: string,
  phoneLast4: string,
): Promise<LookupResult> {
  const list = await getAllAttendees();

  const inputName  = normName(name);
  const trimPhone4 = padPhone4(phoneLast4); // 사용자 입력도 4자리로 정규화

  // 이름 일치 (공백 무시)
  const byName = list.filter(a => normName(a.name) === inputName);
  if (byName.length === 0) return { status: 'not_found' };

  // 1순위: 이름 + 전화번호 뒷자리 완전 일치
  if (trimPhone4) {
    const exact = byName.filter(a => a.phoneLast4 === trimPhone4);
    if (exact.length > 0) return { status: 'found', attendee: exact[0] };
  }

  // 2순위: 이름 단독 등록 → 바로 반환
  if (byName.length === 1) return { status: 'found', attendee: byName[0] };

  // 3순위: 동명이인 — 전화번호 없이는 특정 불가
  return { status: 'need_phone4' };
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
    range: `${QUOTED_SHEET_NAME}!G${a.rowIndex}:H${a.rowIndex}`,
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
    range: `${QUOTED_SHEET_NAME}!I${a.rowIndex}`,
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
