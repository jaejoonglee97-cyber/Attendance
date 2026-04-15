/**
 * Google Sheets 연동 레이어
 * - 서비스 계정 인증
 * - 참가자 CRUD (조회, 출석 처리, 인쇄 완료 표시)
 * - 메모리 캐시 (5분 TTL) + Upstash Redis 옵션
 */

import { google, sheets_v4 } from 'googleapis';
import { getRedisClient } from './redis';

const SHEET_ID = process.env.GOOGLE_SHEETS_ID!;
const SHEET_NAME = process.env.GOOGLE_SHEET_NAME ?? 'Sheet1';
const CACHE_TTL_MS = 5 * 60 * 1000; // 5분

// Sheets 컬럼 매핑 (A=0, B=1, ...)
const COL = {
  ROW_ID: 0,       // A: row_id
  NAME: 1,         // B: 이름
  ORG: 2,          // C: 소속
  QR_TOKEN: 3,     // D: qr_token
  IS_ATTENDED: 4,  // E: 출석 여부 (TRUE/FALSE)
  ATTENDED_AT: 5,  // F: 출석 처리 시각
  PRINTED: 6,      // G: 인쇄 완료 여부
} as const;

export interface Attendee {
  rowIndex: number;   // 시트 행 번호 (1-based, 헤더 제외)
  rowId: string;
  name: string;
  org: string;
  qrToken: string;
  isAttended: boolean;
  attendedAt: string | null;
  printed: boolean;
}

// ── 인메모리 캐시 ──────────────────────────────────────────────────────────
let memoryCache: { data: Attendee[]; timestamp: number } | null = null;

function isMemoryCacheValid(): boolean {
  return memoryCache !== null && Date.now() - memoryCache.timestamp < CACHE_TTL_MS;
}

// ── Google Sheets 클라이언트 ───────────────────────────────────────────────
function getAuth() {
  return new google.auth.JWT({
    email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
    key: process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });
}

function getSheetsClient(): sheets_v4.Sheets {
  return google.sheets({ version: 'v4', auth: getAuth() });
}

// ── 행 데이터 → Attendee 변환 ─────────────────────────────────────────────
function rowToAttendee(row: string[], rowIndex: number): Attendee {
  return {
    rowIndex,
    rowId: row[COL.ROW_ID] ?? '',
    name: row[COL.NAME] ?? '',
    org: row[COL.ORG] ?? '',
    qrToken: row[COL.QR_TOKEN] ?? '',
    isAttended: (row[COL.IS_ATTENDED] ?? '').toUpperCase() === 'TRUE',
    attendedAt: row[COL.ATTENDED_AT] || null,
    printed: (row[COL.PRINTED] ?? '').toUpperCase() === 'TRUE',
  };
}

// ── 전체 참가자 Sheets에서 로드 ───────────────────────────────────────────
async function fetchFromSheets(): Promise<Attendee[]> {
  const sheets = getSheetsClient();
  const response = await sheets.spreadsheets.values.get({
    spreadsheetId: SHEET_ID,
    range: `${SHEET_NAME}!A2:G`, // 헤더 행(1행) 제외
  });

  const rows = (response.data.values as string[][] | null) ?? [];
  return rows
    .map((row, idx) => rowToAttendee(row, idx + 2)) // +2: 1-based + 헤더
    .filter((a) => a.qrToken.length > 0);           // 토큰 없는 행 제외
}

// ── 전체 참가자 조회 (캐시 우선) ──────────────────────────────────────────
export async function getAllAttendees(forceRefresh = false): Promise<Attendee[]> {
  if (!forceRefresh) {
    // 1. 인메모리 캐시
    if (isMemoryCacheValid()) return memoryCache!.data;

    // 2. Redis 캐시
    try {
      const redis = getRedisClient();
      if (redis) {
        const cached = await redis.get<Attendee[]>('attendees:all');
        if (cached) {
          memoryCache = { data: cached, timestamp: Date.now() };
          return cached;
        }
      }
    } catch {
      // Redis 장애 시 Sheets로 폴백
    }
  }

  // 3. Sheets에서 직접 로드
  const data = await fetchFromSheets();

  // 캐시 저장
  memoryCache = { data, timestamp: Date.now() };
  try {
    const redis = getRedisClient();
    if (redis) {
      await redis.set('attendees:all', data, { ex: 300 }); // 5분 TTL
    }
  } catch {
    // Redis 저장 실패는 무시
  }

  return data;
}

// ── 토큰으로 참가자 조회 ──────────────────────────────────────────────────
export async function getAttendeeByToken(token: string): Promise<Attendee | null> {
  const attendees = await getAllAttendees();
  return attendees.find((a) => a.qrToken === token) ?? null;
}

// ── 출석 처리 ─────────────────────────────────────────────────────────────
export async function markAttendance(token: string): Promise<Attendee | null> {
  const attendees = await getAllAttendees();
  const attendee = attendees.find((a) => a.qrToken === token);
  if (!attendee) return null;

  const now = new Date().toISOString();
  const sheets = getSheetsClient();

  await sheets.spreadsheets.values.update({
    spreadsheetId: SHEET_ID,
    range: `${SHEET_NAME}!E${attendee.rowIndex}:F${attendee.rowIndex}`,
    valueInputOption: 'USER_ENTERED',
    requestBody: { values: [['TRUE', now]] },
  });

  invalidateCache();
  return { ...attendee, isAttended: true, attendedAt: now };
}

// ── 인쇄 완료 표시 ────────────────────────────────────────────────────────
export async function markPrinted(token: string): Promise<void> {
  const attendees = await getAllAttendees();
  const attendee = attendees.find((a) => a.qrToken === token);
  if (!attendee) return;

  const sheets = getSheetsClient();
  await sheets.spreadsheets.values.update({
    spreadsheetId: SHEET_ID,
    range: `${SHEET_NAME}!G${attendee.rowIndex}`,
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
  } catch {
    // 무시
  }
}

// ── 헤더 행 초기화 (최초 Sheets 설정 시 1회 실행) ─────────────────────────
export async function initSheetHeaders(): Promise<void> {
  const sheets = getSheetsClient();
  await sheets.spreadsheets.values.update({
    spreadsheetId: SHEET_ID,
    range: `${SHEET_NAME}!A1:G1`,
    valueInputOption: 'RAW',
    requestBody: {
      values: [['row_id', 'name', 'org', 'qr_token', 'is_attended', 'attended_at', 'printed']],
    },
  });
}
