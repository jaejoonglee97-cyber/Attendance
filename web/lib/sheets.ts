/**
 * Google Sheets 연동 레이어
 *
 * 하나의 스프레드시트(GOOGLE_SHEETS_ID) 안에 행사마다 탭(워크시트)이 하나씩 있고,
 * 모든 조회·출석·인쇄 함수는 "어느 행사 탭인지(eventName)"를 인자로 받습니다.
 * → 새 행사를 추가해도 배포/환경변수 변경이 필요 없습니다. (🎪 행사목록 탭이 원본)
 *
 * [행사 탭 컬럼 구조 — Apps Script 와 동일해야 함]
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

import { google, sheets_v4, drive_v3 } from 'googleapis';
import { Readable } from 'stream';
import { randomUUID } from 'crypto';
import { getRedisClient } from './redis';

const SHEET_ID = process.env.GOOGLE_SHEETS_ID!;

const ATTENDEES_CACHE_TTL_MS = 5 * 60 * 1000; // 5분
const EVENTS_CACHE_TTL_MS    = 60 * 1000;     // 1분 — 새 행사가 비교적 빨리 보이도록 짧게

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
  // J(9): qr_link (Apps Script generateQRLinks 용, 웹앱은 사용 안 함)
  SIGNATURE:   10, // K: 서명 이미지 드라이브 파일 ID
} as const;

// 서명 파일 ID를 기록하는 열 (K)
const SIGNATURE_COL_A1 = 'K';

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
  signatureFileId: string; // 서명 이미지 드라이브 파일 ID (없으면 '')
}

// ── 인메모리 캐시 (행사별) ──────────────────────────────────────────────────
const attendeesMemoryCache = new Map<string, { data: Attendee[]; timestamp: number }>();
let eventsMemoryCache: { data: string[]; timestamp: number } | null = null;

// ── A1 표기법용 탭 이름 따옴표 처리 ──────────────────────────────────────────
// 공백·특수문자가 든 탭 이름(예: "2026 하반기 워크숍")은 작은따옴표로 감싸야 함
function quoteSheetName(name: string): string {
  return `'${name.replace(/'/g, "''")}'`;
}

// 서명 이미지를 저장할 공유 드라이브 폴더 ID
const SIGNATURE_FOLDER_ID = process.env.GOOGLE_DRIVE_SIGNATURE_FOLDER_ID ?? '';

// ── Google 클라이언트 ──────────────────────────────────────────────────────
// ⚠️ 클라이언트를 매번 새로 만들면 그때마다 액세스 토큰을 새로 발급받아
//    호출당 수백 ms가 더 든다. 모듈 수준에서 재사용해 토큰 캐시(1시간)를 살린다.
let authClient: InstanceType<typeof google.auth.JWT> | null = null;
let sheetsClient: sheets_v4.Sheets | null = null;
let driveClient: drive_v3.Drive | null = null;

function getAuth() {
  if (!authClient) {
    authClient = new google.auth.JWT({
      email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
      key:   process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
      scopes: [
        'https://www.googleapis.com/auth/spreadsheets',
        'https://www.googleapis.com/auth/drive', // 서명 이미지 업로드/조회 (공유 드라이브)
      ],
    });
  }
  return authClient;
}

function getSheetsClient(): sheets_v4.Sheets {
  if (!sheetsClient) sheetsClient = google.sheets({ version: 'v4', auth: getAuth() });
  return sheetsClient;
}

function getDriveClient(): drive_v3.Drive {
  if (!driveClient) driveClient = google.drive({ version: 'v3', auth: getAuth() });
  return driveClient;
}

// ── 관리/시스템 탭 판별 (이모지·공백 무관) — 이 탭들은 행사가 아님 ──────────────
// (예: '🎪 행사목록', '📊 데이터관리', '설문지 응답 시트1')
function isManagementTab(title: string): boolean {
  const t = title.trim();
  return t.includes('행사목록') || t.includes('데이터관리')
      || t.startsWith('설문지 응답') || t.startsWith('Form Responses');
}

// ── 행사 목록 ────────────────────────────────────────────────────────────────
// 스프레드시트 "탭 제목 목록"(메타데이터)에서 관리 탭을 제외해 행사 탭만 반환.
// ※ 값 읽기 API(values.get)는 이모지가 든 탭 이름의 범위를 파싱하지 못하므로,
//   행사 목록은 값이 아니라 메타데이터에서 얻어 이모지 관리 탭 문제를 우회한다.
export async function listEvents(forceRefresh = false): Promise<string[]> {
  if (!forceRefresh && eventsMemoryCache && Date.now() - eventsMemoryCache.timestamp < EVENTS_CACHE_TTL_MS) {
    return eventsMemoryCache.data;
  }

  try {
    const redis = getRedisClient();
    if (redis && !forceRefresh) {
      const cached = await redis.get<string[]>('events:list');
      if (cached) {
        eventsMemoryCache = { data: cached, timestamp: Date.now() };
        return cached;
      }
    }
  } catch { /* Redis 장애 시 Sheets 폴백 */ }

  const sheets = getSheetsClient();
  const meta = await sheets.spreadsheets.get({
    spreadsheetId: SHEET_ID,
    fields: 'sheets.properties.title',
  });

  const events = (meta.data.sheets ?? [])
    .map(s => (s.properties?.title ?? '').trim())
    .filter(title => title.length > 0 && !isManagementTab(title));

  eventsMemoryCache = { data: events, timestamp: Date.now() };
  try {
    const redis = getRedisClient();
    if (redis) await redis.set('events:list', events, { ex: 60 });
  } catch { /* 무시 */ }

  return events;
}

/** 존재하는 행사인지 확인 — 임의 문자열로 관리 시트(데이터관리 등)를 조회하는 것을 방지 */
export async function isKnownEvent(eventName: string): Promise<boolean> {
  const events = await listEvents();
  return events.includes(eventName);
}

// ── 한국시간(KST, UTC+9) 'YYYY-MM-DD HH:mm:ss' 문자열 ────────────────────────
// 서버 타임존과 무관하게 항상 한국시간으로 기록 (예: '2026-07-14 09:19:18')
function kstNow(): string {
  const d = new Date(Date.now() + 9 * 60 * 60 * 1000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} `
       + `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`;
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
    signatureFileId: (row[COL.SIGNATURE] ?? '').toString().trim(),
  };
}

// ── Sheets에서 전체 로드 (특정 행사 탭) ──────────────────────────────────────
async function fetchFromSheets(eventName: string): Promise<Attendee[]> {
  const sheets = getSheetsClient();
  const response = await sheets.spreadsheets.values.get({
    spreadsheetId: SHEET_ID,
    range: `${quoteSheetName(eventName)}!A2:K`, // 헤더(1행) 제외 (K = 서명)
  });

  const rows = (response.data.values as string[][] | null) ?? [];
  return rows
    .map((row, idx) => rowToAttendee(row, idx + 2))
    .filter(a => a.qrToken.length > 0);
}

// ── 전체 참가자 조회 (행사별 캐시 우선) ──────────────────────────────────────
export async function getAllAttendees(eventName: string, forceRefresh = false): Promise<Attendee[]> {
  const cacheKey = `attendees:${eventName}`;

  if (!forceRefresh) {
    const mem = attendeesMemoryCache.get(eventName);
    if (mem && Date.now() - mem.timestamp < ATTENDEES_CACHE_TTL_MS) return mem.data;

    try {
      const redis = getRedisClient();
      if (redis) {
        const cached = await redis.get<Attendee[]>(cacheKey);
        if (cached) {
          attendeesMemoryCache.set(eventName, { data: cached, timestamp: Date.now() });
          return cached;
        }
      }
    } catch { /* Redis 장애 시 Sheets 폴백 */ }
  }

  const data = await fetchFromSheets(eventName);
  attendeesMemoryCache.set(eventName, { data, timestamp: Date.now() });

  try {
    const redis = getRedisClient();
    if (redis) await redis.set(cacheKey, data, { ex: 300 });
  } catch { /* 무시 */ }

  return data;
}

// ── 토큰으로 조회 ─────────────────────────────────────────────────────────
export async function getAttendeeByToken(eventName: string, token: string): Promise<Attendee | null> {
  const list = await getAllAttendees(eventName);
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
  eventName: string,
  name: string,
  phoneLast4: string,
): Promise<LookupResult> {
  const list = await getAllAttendees(eventName);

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
export async function markAttendance(eventName: string, token: string): Promise<Attendee | null> {
  const list = await getAllAttendees(eventName);
  const a = list.find(x => x.qrToken === token);
  if (!a) return null;

  const now    = kstNow();
  const sheets = getSheetsClient();

  await sheets.spreadsheets.values.update({
    spreadsheetId: SHEET_ID,
    range: `${quoteSheetName(eventName)}!G${a.rowIndex}:H${a.rowIndex}`,
    // RAW: 시각 문자열이 시트에서 날짜로 자동 변환되지 않고 입력한 그대로 저장됨
    valueInputOption: 'RAW',
    requestBody: { values: [['TRUE', now]] },
  });

  invalidateCache(eventName);
  return { ...a, isAttended: true, attendedAt: now };
}

// ── 인쇄 완료 표시 ────────────────────────────────────────────────────────
export async function markPrinted(eventName: string, token: string): Promise<void> {
  const list = await getAllAttendees(eventName);
  const a = list.find(x => x.qrToken === token);
  if (!a) return;

  const sheets = getSheetsClient();
  await sheets.spreadsheets.values.update({
    spreadsheetId: SHEET_ID,
    range: `${quoteSheetName(eventName)}!I${a.rowIndex}`,
    valueInputOption: 'USER_ENTERED',
    requestBody: { values: [['TRUE']] },
  });

  invalidateCache(eventName);
}

// ── 서명 저장 (공유 드라이브 업로드 + 시트 K열에 파일 ID 기록) ─────────────────
export type SaveSignatureResult =
  | { status: 'ok'; fileId: string }
  | { status: 'not_found' }
  | { status: 'not_configured' };

/** dataURI(data:image/png;base64,...)를 PNG로 디코드 */
function decodeDataUri(dataUri: string): { buffer: Buffer; mime: string } | null {
  const m = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/.exec(dataUri.trim());
  if (!m) return null;
  return { mime: m[1], buffer: Buffer.from(m[2], 'base64') };
}

/** 파일명 안전화 (경로 문자 제거) */
function safeFileNamePart(s: string): string {
  return (s || '').replace(/[\\/:*?"<>|\r\n]/g, '').slice(0, 40).trim() || '무명';
}

/**
 * 서명 PNG를 공유 드라이브에 업로드하고 파일 ID를 반환.
 * saveSignature 와 checkInWithSignature 가 공유한다.
 */
async function uploadSignaturePng(
  a: Attendee,
  decoded: { buffer: Buffer; mime: string },
): Promise<string> {
  const drive = getDriveClient();
  const fileName =
    `${safeFileNamePart(a.name)}_${a.phoneLast4 || '0000'}_${a.qrToken.slice(0, 8)}.png`;
  try {
    const created = await drive.files.create({
      requestBody: { name: fileName, parents: [SIGNATURE_FOLDER_ID] },
      media: { mimeType: decoded.mime, body: Readable.from(decoded.buffer) },
      fields: 'id',
      supportsAllDrives: true,
    });
    return created.data.id ?? '';
  } catch (err) {
    console.error('[signature] 드라이브 업로드 실패:', err);
    throw new Error('DRIVE_UPLOAD: ' + (err instanceof Error ? err.message : String(err)));
  }
}

export async function saveSignature(
  eventName: string,
  token: string,
  dataUri: string,
): Promise<SaveSignatureResult> {
  if (!SIGNATURE_FOLDER_ID) return { status: 'not_configured' };

  const decoded = decodeDataUri(dataUri);
  if (!decoded) return { status: 'not_found' }; // 잘못된 형식 — 호출부에서 400 처리

  const list = await getAllAttendees(eventName);
  const a = list.find(x => x.qrToken === token);
  if (!a) return { status: 'not_found' };

  const fileId = await uploadSignaturePng(a, decoded);

  // 시트 K열에 파일 ID 기록
  const sheets = getSheetsClient();
  await sheets.spreadsheets.values.update({
    spreadsheetId: SHEET_ID,
    range: `${quoteSheetName(eventName)}!${SIGNATURE_COL_A1}${a.rowIndex}`,
    valueInputOption: 'RAW',
    requestBody: { values: [[fileId]] },
  });

  invalidateCache(eventName);
  return { status: 'ok', fileId };
}

/** 드라이브에서 서명 이미지를 받아 data URI 로 반환 (출석부 인쇄용). 실패 시 null */
export async function fetchSignatureDataUri(fileId: string): Promise<string | null> {
  if (!fileId) return null;
  try {
    const drive = getDriveClient();
    const res = await drive.files.get(
      { fileId, alt: 'media', supportsAllDrives: true },
      { responseType: 'arraybuffer' }
    );
    const buf = Buffer.from(res.data as ArrayBuffer);
    return `data:image/png;base64,${buf.toString('base64')}`;
  } catch {
    return null;
  }
}

// ── 키오스크: 출석 + 서명 동시 처리 ─────────────────────────────────────────
/**
 * 참가자 식별자. qr_token 은 공개 API(/api/sign)의 인증 수단이므로 태블릿에
 * 내려보내지 않고, row_id + 이름으로 서버에서 찾는다.
 */
export type KioskRef = { rowId: string; name: string };

export type KioskCheckinResult =
  | { status: 'ok'; attendee: Attendee; wroteAttendance: boolean; wroteSignature: boolean }
  | { status: 'already_signed'; attendee: Attendee }
  | { status: 'not_found' }
  | { status: 'ambiguous' }        // 명단이 바뀜 — 클라이언트에 새로고침 지시
  | { status: 'bad_signature' }
  | { status: 'not_configured' };  // GOOGLE_DRIVE_SIGNATURE_FOLDER_ID 미설정

/**
 * 태블릿 키오스크 체크인: 서명을 저장하면서 출석(G·H)까지 한 번에 기록한다.
 * 이미 서명한 사람은 아무것도 쓰지 않고 already_signed 를 돌려준다.
 */
export async function checkInWithSignature(
  eventName: string,
  ref: KioskRef,
  dataUri: string | null,
): Promise<KioskCheckinResult> {
  let decoded: { buffer: Buffer; mime: string } | null = null;
  if (dataUri) {
    if (!SIGNATURE_FOLDER_ID) return { status: 'not_configured' };
    decoded = decodeDataUri(dataUri);
    if (!decoded) return { status: 'bad_signature' };
  }

  // 강제 새로고침 — 5분 캐시로 인한 이중 서명·엉뚱한 행 쓰기를 원천 차단.
  // (전체 읽기와 한 행 읽기의 실측 차이가 없어 — 둘 다 ~330ms — 단순한 쪽을 택한다)
  const list = await getAllAttendees(eventName, true);

  const wantId   = (ref.rowId ?? '').toString().trim();
  const wantName = normName(ref.name ?? '');
  let hits = list.filter(x => (x.rowId ?? '').toString().trim() === wantId);
  if (hits.length === 0) return { status: 'not_found' };
  if (hits.length > 1) {
    hits = hits.filter(x => normName(x.name) === wantName);
    if (hits.length !== 1) return { status: 'ambiguous' };
  }
  if (normName(hits[0].name) !== wantName) return { status: 'not_found' };
  const a = hits[0];

  // 이미 서명 완료 → 서명은 다시 받지 않는다(덮어쓰기 없음).
  // 단 휴대폰에서 서명만 하고 스캔되지 않은 사람은 출석 칸이 비어 있으므로,
  // 그 경우에만 출석(G·H)을 채워 출석부의 두 칸을 일관되게 만든다.
  if (a.signatureFileId) {
    if (!a.isAttended) {
      const t = kstNow();
      await getSheetsClient().spreadsheets.values.update({
        spreadsheetId: SHEET_ID,
        range: `${quoteSheetName(eventName)}!G${a.rowIndex}:H${a.rowIndex}`,
        valueInputOption: 'RAW',
        requestBody: { values: [['TRUE', t]] },
      });
      invalidateCache(eventName);
      return { status: 'already_signed', attendee: { ...a, isAttended: true, attendedAt: t } };
    }
    return { status: 'already_signed', attendee: a };
  }
  if (!decoded) return { status: 'bad_signature' };

  const fileId = await uploadSignaturePng(a, decoded);

  const now = kstNow();
  const tab = quoteSheetName(eventName);
  const data: sheets_v4.Schema$ValueRange[] = [];
  if (!a.isAttended) {
    data.push({ range: `${tab}!G${a.rowIndex}:H${a.rowIndex}`, values: [['TRUE', now]] });
  }
  if (fileId) {
    data.push({ range: `${tab}!${SIGNATURE_COL_A1}${a.rowIndex}`, values: [[fileId]] });
  }

  if (data.length > 0) {
    await getSheetsClient().spreadsheets.values.batchUpdate({
      spreadsheetId: SHEET_ID,
      // RAW: 출석시각 문자열이 시트 날짜로 변환되지 않게 필수
      requestBody: { valueInputOption: 'RAW', data },
    });
  }

  invalidateCache(eventName);
  return {
    status: 'ok',
    attendee: {
      ...a,
      isAttended: true,
      attendedAt: a.attendedAt ?? now,
      signatureFileId: fileId || a.signatureFileId,
    },
    wroteAttendance: !a.isAttended,
    wroteSignature: fileId.length > 0,
  };
}

// ── 키오스크: 현장 참석자 추가 ──────────────────────────────────────────────
export type AddAttendeeResult =
  | { status: 'ok'; rowId: string; rowIndex: number }
  | { status: 'duplicate'; attendee: Attendee };

/**
 * 명단에 없는 현장 참석자를 A~I 열로 추가한다 (J·K는 건드리지 않음).
 * Apps Script addAttendee_ 와 열 순서를 동일하게 유지한다.
 */
export async function addAttendee(
  eventName: string,
  input: { name: string; org: string; position?: string; phoneLast4?: string },
): Promise<AddAttendeeResult> {
  const name = (input.name ?? '').trim();
  const org  = (input.org  ?? '').trim();

  // 중복 판정은 Apps Script isDuplicate_ 와 동일하게 이름 + 소속 기준
  const list = await getAllAttendees(eventName, true);
  const dup = list.find(a => normName(a.name) === normName(name) && (a.org ?? '').trim() === org);
  if (dup) return { status: 'duplicate', attendee: dup };

  const sheets = getSheetsClient();
  const token  = randomUUID();
  const tab    = quoteSheetName(eventName);

  // valueInputOption RAW: 전화 뒷자리 '0342' 가 숫자로 파싱되지 않고 문자열로 남는다
  const appended = await sheets.spreadsheets.values.append({
    spreadsheetId: SHEET_ID,
    range: `${tab}!A:I`,
    valueInputOption: 'RAW',
    insertDataOption: 'INSERT_ROWS',
    requestBody: {
      values: [[
        '',                        // A: row_id — 실제 행 번호를 알고 나서 채운다
        name,                      // B
        (input.position ?? '').trim(), // C
        org,                       // D
        padPhone4(input.phoneLast4),   // E
        token,                     // F
        'FALSE',                   // G
        '',                        // H
        'FALSE',                   // I
      ]],
    },
  });

  // 추가된 실제 행 번호를 응답에서 파싱 (예: "'탭'!A158:I158")
  const updatedRange = appended.data.updates?.updatedRange ?? '';
  const rowMatch = /![A-Z]+(\d+)/.exec(updatedRange);
  const rowIndex = rowMatch ? parseInt(rowMatch[1], 10) : 0;
  if (!rowIndex) {
    invalidateCache(eventName);
    throw new Error('APPEND_ROW_UNKNOWN: ' + updatedRange);
  }

  // row_id 를 행 번호로 확정 (Apps Script 의 rowId = 행 번호 관례와 일치, 유일성 보장)
  const rowId = String(rowIndex);
  await sheets.spreadsheets.values.update({
    spreadsheetId: SHEET_ID,
    range: `${tab}!A${rowIndex}`,
    valueInputOption: 'RAW',
    requestBody: { values: [[rowId]] },
  });

  invalidateCache(eventName);
  return { status: 'ok', rowId, rowIndex };
}

// ── 캐시 무효화 ───────────────────────────────────────────────────────────
export function invalidateCache(eventName: string): void {
  attendeesMemoryCache.delete(eventName);
  try {
    const redis = getRedisClient();
    if (redis) redis.del(`attendees:${eventName}`).catch(() => {});
  } catch { /* 무시 */ }
}
