/**
 * 행사 출석 체크 시스템 — Google Apps Script
 * ──────────────────────────────────────────────────────────────────────────
 *
 * [설치 방법]
 * 1. Google Sheets → 확장 프로그램 → Apps Script
 * 2. 이 파일 전체를 붙여넣기 후 저장
 * 3. CONFIG 설정값 확인 및 수정
 * 4. setupAttendanceSheet() 함수를 1회 수동 실행 (기존 응답 일괄 처리)
 * 5. 트리거 설정: 시계 아이콘 → 트리거 추가
 *    → 함수: onFormSubmit / 이벤트: 스프레드시트 → 폼 제출 시
 *
 * [설문지 응답 시트1 컬럼 구조]
 * A(0): 타임스탬프
 * B(1): 1. 참석자 성함
 * C(2): 2. 소속 기관/단체명
 * D(3): 3. 연락처 (휴대전화)
 * E(4): 5. 참가 유형을 선택해 주세요.
 * F(5): 6. [선택] 성과공유회 기대 부분
 * G(6): 7. 개인정보 수집 및 이용 동의
 *
 * [출석명단 컬럼 구조 — web/lib/sheets.ts 와 동일]
 * A(0): row_id
 * B(1): name        이름
 * C(2): position    직책 (선택 — 주요 내빈만 입력)
 * D(3): org         소속 기관
 * E(4): phone_last4 전화번호 뒷자리 4자리
 * F(5): qr_token    UUID 토큰
 * G(6): is_attended 출석 여부
 * H(7): attended_at 출석 처리 시각
 * I(8): printed     인쇄 완료 여부
 * ──────────────────────────────────────────────────────────────────────────
 */

// ═══════════════════════════════════════════════════════════════════════════
// ★ 설정값 (환경에 맞게 수정)
// ═══════════════════════════════════════════════════════════════════════════
const CONFIG = {
  FORM_SHEET:       '설문지 응답 시트1',
  ATTENDANCE_SHEET: '출석명단',
  APP_URL:          'https://your-app.vercel.app', // ← 배포 후 실제 URL 입력

  // Form_Responses 컬럼 인덱스 (0-based)
  COL: {
    TIMESTAMP:  0,  // A
    NAME:       1,  // B: 참석자 성함
    ORG:        2,  // C: 소속 기관/단체명
    PHONE:      3,  // D: 연락처 (휴대전화)
    TYPE:       4,  // E: 참가 유형
  },

  OFFLINE_KEYWORD: '오프라인 현장 참석',
};

// 출석명단 헤더
const ATTENDANCE_HEADERS = [
  'row_id', 'name', 'position', 'org', 'phone_last4',
  'qr_token', 'is_attended', 'attended_at', 'printed',
];

// ═══════════════════════════════════════════════════════════════════════════
// 1. 최초 설정 (1회 수동 실행)
// ═══════════════════════════════════════════════════════════════════════════
function setupAttendanceSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(CONFIG.ATTENDANCE_SHEET);

  if (!sheet) {
    sheet = ss.insertSheet(CONFIG.ATTENDANCE_SHEET);
    Logger.log(`"${CONFIG.ATTENDANCE_SHEET}" 시트 생성`);
  }

  // 헤더 설정 (비어 있을 때만)
  if (sheet.getLastRow() === 0) {
    const headerRange = sheet.getRange(1, 1, 1, ATTENDANCE_HEADERS.length);
    headerRange.setValues([ATTENDANCE_HEADERS])
               .setFontWeight('bold')
               .setBackground('#4a235a')
               .setFontColor('#ffffff');
    sheet.setFrozenRows(1);
  }

  // D열(phone_last4)을 텍스트 형식으로 지정 — 앞자리 0 보존
  sheet.getRange('D:D').setNumberFormat('@');

  const added = syncAllOfflineAttendees_();
  SpreadsheetApp.getUi().alert(
    `설정 완료!\n오프라인 참가자 ${added}명이 출석명단에 등록되었습니다.`
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// 2. 폼 제출 트리거
// ═══════════════════════════════════════════════════════════════════════════
function onFormSubmit(e) {
  try {
    const row   = e.values;
    const name  = (row[CONFIG.COL.NAME]  ?? '').trim();
    const org   = (row[CONFIG.COL.ORG]   ?? '').trim();
    const phone = (row[CONFIG.COL.PHONE] ?? '').trim();
    const type  = (row[CONFIG.COL.TYPE]  ?? '').trim();

    if (!type.includes(CONFIG.OFFLINE_KEYWORD)) {
      Logger.log(`[SKIP] 온라인: ${name}`);
      return;
    }

    const ss    = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName(CONFIG.ATTENDANCE_SHEET);

    if (!sheet) {
      Logger.log('[ERROR] 출석명단 시트 없음');
      return;
    }

    if (isDuplicate_(sheet, name, org)) {
      Logger.log(`[SKIP] 중복: ${name}`);
      return;
    }

    const phone4 = extractLast4_(phone);
    const token  = addAttendee_(sheet, name, org, phone4);
    Logger.log(`[OK] ${name} / ${org} / ${phone4} → ${token}`);

  } catch (err) {
    Logger.log(`[ERROR] onFormSubmit: ${err}`);
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// 3. 수동 재동기화
// ═══════════════════════════════════════════════════════════════════════════
function manualSync() {
  const added = syncAllOfflineAttendees_();
  SpreadsheetApp.getUi().alert(`재동기화 완료: ${added}명 추가됨`);
}

function rebuildAttendanceSheet() {
  const ui = SpreadsheetApp.getUi();
  const res = ui.alert(
    '⚠️ 주의',
    '출석명단 전체를 초기화하고 재구축합니다.\n기존 출석/인쇄 기록이 모두 삭제됩니다.\n계속하시겠습니까?',
    ui.ButtonSet.YES_NO
  );
  if (res !== ui.Button.YES) return;

  const ss    = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(CONFIG.ATTENDANCE_SHEET);
  if (sheet) {
    sheet.clearContents();
    const hr = sheet.getRange(1, 1, 1, ATTENDANCE_HEADERS.length);
    hr.setValues([ATTENDANCE_HEADERS]).setFontWeight('bold')
      .setBackground('#4a235a').setFontColor('#ffffff');
  }

  const added = syncAllOfflineAttendees_();
  ui.alert(`재구축 완료: ${added}명 등록됨`);
}

// ═══════════════════════════════════════════════════════════════════════════
// 4. 기존 phone_last4 앞자리 0 복구 (1회 실행)
// ═══════════════════════════════════════════════════════════════════════════
/**
 * 이미 저장된 출석명단의 phone_last4 값 중 3자리인 것을 4자리로 패딩
 * ★ 지금 당장 1회 실행하세요
 */
function fixPhoneLast4() {
  const ss    = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(CONFIG.ATTENDANCE_SHEET);
  if (!sheet) { SpreadsheetApp.getUi().alert('출석명단 시트 없음'); return; }

  const lastRow = sheet.getLastRow();
  if (lastRow < 2) { SpreadsheetApp.getUi().alert('데이터 없음'); return; }

  // E열 전체를 텍스트 형식으로 먼저 변경
  const colE = sheet.getRange(2, 5, lastRow - 1, 1);
  colE.setNumberFormat('@');

  const values = colE.getValues();
  let fixedCount = 0;

  const fixed = values.map(([v]) => {
    const s = v.toString().trim();
    if (!s) return [''];
    if (s.length < 4) {
      fixedCount++;
      return [s.padStart(4, '0')]; // '342' → '0342'
    }
    return [s];
  });

  colE.setValues(fixed);
  SpreadsheetApp.getUi().alert(`완료! ${fixedCount}개 항목의 앞자리 0이 복구되었습니다.`);
}

// ═══════════════════════════════════════════════════════════════════════════
// 5. QR 링크 열 생성 (참고용 — 발송 없이 관리자 확인용)
// ═══════════════════════════════════════════════════════════════════════════
function generateQRLinks() {
  const ss    = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(CONFIG.ATTENDANCE_SHEET);
  if (!sheet) { SpreadsheetApp.getUi().alert('출석명단 없음'); return; }

  const lastRow = sheet.getLastRow();
  if (lastRow < 2) { SpreadsheetApp.getUi().alert('참가자 없음'); return; }

  sheet.getRange(1, 10).setValue('qr_link').setFontWeight('bold'); // J열

  const tokens = sheet.getRange(2, 6, lastRow - 1, 1).getValues(); // F열: qr_token
  const links  = tokens.map(([t]) => [t ? `${CONFIG.APP_URL}/attendee?token=${t}` : '']);

  sheet.getRange(2, 10, links.length, 1).setValues(links);
  SpreadsheetApp.getUi().alert(`QR 링크 ${links.length}개 생성 완료 (I열)`);
}

// ═══════════════════════════════════════════════════════════════════════════
// 내부 헬퍼
// ═══════════════════════════════════════════════════════════════════════════

function syncAllOfflineAttendees_() {
  const ss        = SpreadsheetApp.getActiveSpreadsheet();
  const formSheet = ss.getSheetByName(CONFIG.FORM_SHEET);
  const attSheet  = ss.getSheetByName(CONFIG.ATTENDANCE_SHEET);

  if (!formSheet || !attSheet) {
    Logger.log('[ERROR] 시트 없음');
    return 0;
  }

  const rows  = formSheet.getDataRange().getValues();
  let added   = 0;

  for (let i = 1; i < rows.length; i++) {
    const row   = rows[i];
    const name  = (row[CONFIG.COL.NAME]  ?? '').toString().trim();
    const org   = (row[CONFIG.COL.ORG]   ?? '').toString().trim();
    const phone = (row[CONFIG.COL.PHONE] ?? '').toString().trim();
    const type  = (row[CONFIG.COL.TYPE]  ?? '').toString().trim();

    if (!name || !type.includes(CONFIG.OFFLINE_KEYWORD)) continue;
    if (isDuplicate_(attSheet, name, org)) continue;

    const phone4 = extractLast4_(phone);
    addAttendee_(attSheet, name, org, phone4);
    added++;
  }

  return added;
}

/** 전화번호에서 뒷자리 4자리 추출 — 항상 4자리 문자열로 반환 (앞자리 0 보존) */
function extractLast4_(phone) {
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 0) return '';
  const last4 = digits.slice(-4);
  return last4.padStart(4, '0'); // 예: '342' → '0342'
}

function isDuplicate_(sheet, name, org) {
  const last = sheet.getLastRow();
  if (last < 2) return false;
  const data = sheet.getRange(2, 2, last - 1, 3).getValues(); // B, C, D
  return data.some(([n, p, o]) => n === name && o === org);
}

function addAttendee_(sheet, name, org, phone4) {
  const rowId = sheet.getLastRow(); // 헤더 포함 행 번호
  const token = Utilities.getUuid();

  sheet.appendRow([
    rowId,    // A: row_id
    name,     // B: name
    '',       // C: position
    org,      // D: org
    phone4,   // E: phone_last4
    token,    // F: qr_token
    'FALSE',  // G: is_attended
    '',       // H: attended_at
    'FALSE',  // I: printed
  ]);

  return token;
}
