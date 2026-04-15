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
 * [Form_Responses 컬럼 구조]
 * A(0): 타임스탬프
 * B(1): 1. 참석자 성함
 * C(2): 2. 소속 기관/단체명
 * D(3): 3. 연락처 (휴대전화)
 * E(4): 5. 참가 유형을 선택해 주세요.
 * F(5): 6. [선택] 이번 성과공유회에서 가장 기대되는 부분
 * G(6): 7. 개인정보 수집 및 이용 동의
 * ──────────────────────────────────────────────────────────────────────────
 */

// ═══════════════════════════════════════════════════════════════════════════
// ★ 설정값 (환경에 맞게 수정)
// ═══════════════════════════════════════════════════════════════════════════
const CONFIG = {
  // 시트 이름
  FORM_SHEET: 'Form_Responses',  // 구글 폼 응답 시트명
  ATTENDANCE_SHEET: '출석명단',   // 출석 체크 시스템이 읽는 시트명

  // Vercel 앱 URL (배포 후 입력)
  APP_URL: 'https://your-app.vercel.app',

  // Form_Responses 컬럼 인덱스 (0부터 시작)
  COL: {
    TIMESTAMP:    0,  // A: 타임스탬프
    NAME:         1,  // B: 참석자 성함
    ORG:          2,  // C: 소속 기관/단체명
    PHONE:        3,  // D: 연락처 (휴대전화)
    TYPE:         4,  // E: 참가 유형
  },

  // 오프라인 참석자 판별 키워드 (참가 유형 컬럼에 포함된 경우 처리)
  OFFLINE_KEYWORD: '오프라인 현장 참석',
};

// 출석명단 시트 헤더 (web/lib/sheets.ts 의 COL 순서와 동일)
const ATTENDANCE_HEADERS = [
  'row_id',       // A
  'name',         // B: 이름
  'org',          // C: 소속
  'qr_token',     // D: UUID 토큰
  'is_attended',  // E: 출석 여부
  'attended_at',  // F: 출석 시각
  'printed',      // G: 인쇄 완료
];

// ═══════════════════════════════════════════════════════════════════════════
// 1. 최초 설정 (1회 수동 실행)
// ═══════════════════════════════════════════════════════════════════════════
/**
 * 출석명단 시트를 생성하고 기존 Form_Responses 의 오프라인 참가자를 일괄 등록
 * ★ Apps Script 에서 직접 실행하세요 (최초 1회)
 */
function setupAttendanceSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  // 출석명단 시트 생성 or 초기화 여부 확인
  let sheet = ss.getSheetByName(CONFIG.ATTENDANCE_SHEET);
  if (!sheet) {
    sheet = ss.insertSheet(CONFIG.ATTENDANCE_SHEET);
    Logger.log(`"${CONFIG.ATTENDANCE_SHEET}" 시트를 새로 만들었습니다.`);
  }

  // 헤더 행이 없으면 추가
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, ATTENDANCE_HEADERS.length)
      .setValues([ATTENDANCE_HEADERS])
      .setFontWeight('bold')
      .setBackground('#4a235a')
      .setFontColor('#ffffff');
    sheet.setFrozenRows(1);
  }

  // 기존 응답 일괄 처리
  const added = syncAllOfflineAttendees_();
  SpreadsheetApp.getUi().alert(
    `설정 완료!\n오프라인 참가자 ${added}명이 출석명단에 등록되었습니다.`
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// 2. 폼 제출 트리거 (자동 실행)
// ═══════════════════════════════════════════════════════════════════════════
/**
 * 폼 제출 시 자동 실행
 * 트리거: 스프레드시트 → 폼 제출 시 → onFormSubmit
 */
function onFormSubmit(e) {
  try {
    const row = e.values; // 0-based 배열 (타임스탬프 포함)

    const name = (row[CONFIG.COL.NAME] ?? '').trim();
    const org  = (row[CONFIG.COL.ORG]  ?? '').trim();
    const type = (row[CONFIG.COL.TYPE] ?? '').trim();

    // 오프라인 참석자만 처리
    if (!type.includes(CONFIG.OFFLINE_KEYWORD)) {
      Logger.log(`[SKIP] 온라인/기타 참가자: ${name} (${type})`);
      return;
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName(CONFIG.ATTENDANCE_SHEET);

    if (!sheet) {
      Logger.log('[ERROR] 출석명단 시트 없음 — setupAttendanceSheet() 먼저 실행하세요');
      return;
    }

    // 중복 체크 (이름 + 소속 기준)
    if (isDuplicate_(sheet, name, org)) {
      Logger.log(`[SKIP] 이미 등록됨: ${name} / ${org}`);
      return;
    }

    const token = addAttendee_(sheet, name, org);
    Logger.log(`[OK] 등록 완료: ${name} / ${org} → token: ${token}`);

  } catch (err) {
    Logger.log(`[ERROR] onFormSubmit 오류: ${err}`);
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// 3. 수동 재동기화 (필요 시 언제든 실행 가능)
// ═══════════════════════════════════════════════════════════════════════════
/**
 * Form_Responses 전체를 다시 읽어 누락된 오프라인 참가자 추가
 * (폼 제출 트리거 누락 시 수동으로 실행)
 */
function manualSync() {
  const added = syncAllOfflineAttendees_();
  SpreadsheetApp.getUi().alert(`재동기화 완료: ${added}명 추가됨`);
}

/**
 * 출석명단을 초기화하고 전체 재구축
 * ⚠️  출석/인쇄 기록이 모두 사라집니다. 주의해서 사용하세요.
 */
function rebuildAttendanceSheet() {
  const ui = SpreadsheetApp.getUi();
  const result = ui.alert(
    '⚠️ 주의',
    '출석명단 전체를 초기화하고 재구축합니다.\n기존 출석/인쇄 기록이 모두 삭제됩니다.\n계속하시겠습니까?',
    ui.ButtonSet.YES_NO
  );
  if (result !== ui.Button.YES) return;

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(CONFIG.ATTENDANCE_SHEET);
  if (sheet) {
    sheet.clearContents();
    // 헤더 재설정
    sheet.getRange(1, 1, 1, ATTENDANCE_HEADERS.length)
      .setValues([ATTENDANCE_HEADERS])
      .setFontWeight('bold')
      .setBackground('#4a235a')
      .setFontColor('#ffffff');
  }

  const added = syncAllOfflineAttendees_();
  ui.alert(`재구축 완료: ${added}명 등록됨`);
}

// ═══════════════════════════════════════════════════════════════════════════
// 4. QR 링크 목록 생성 (스태프 배포용)
// ═══════════════════════════════════════════════════════════════════════════
/**
 * 출석명단에 QR 링크 컬럼(H) 추가 — 카카오톡/SMS 수동 발송용
 */
function generateQRLinks() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(CONFIG.ATTENDANCE_SHEET);
  if (!sheet) {
    SpreadsheetApp.getUi().alert('출석명단 시트가 없습니다.');
    return;
  }

  const lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    SpreadsheetApp.getUi().alert('등록된 참가자가 없습니다.');
    return;
  }

  // H열 헤더
  sheet.getRange(1, 8).setValue('qr_link').setFontWeight('bold');

  const data = sheet.getRange(2, 4, lastRow - 1, 1).getValues(); // D열: qr_token
  const links = data.map(([token]) => [
    token ? `${CONFIG.APP_URL}/attendee?token=${token}` : ''
  ]);

  sheet.getRange(2, 8, links.length, 1).setValues(links);
  SpreadsheetApp.getUi().alert(
    `QR 링크 생성 완료!\nH열에 ${links.length}개의 링크가 추가되었습니다.\n카카오톡/SMS로 개별 발송하세요.`
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// 내부 헬퍼 함수
// ═══════════════════════════════════════════════════════════════════════════

/** Form_Responses 에서 오프라인 참가자를 출석명단에 동기화 */
function syncAllOfflineAttendees_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const formSheet = ss.getSheetByName(CONFIG.FORM_SHEET);
  const attSheet  = ss.getSheetByName(CONFIG.ATTENDANCE_SHEET);

  if (!formSheet) {
    Logger.log(`[ERROR] "${CONFIG.FORM_SHEET}" 시트를 찾을 수 없습니다.`);
    return 0;
  }
  if (!attSheet) {
    Logger.log(`[ERROR] "${CONFIG.ATTENDANCE_SHEET}" 시트를 찾을 수 없습니다.`);
    return 0;
  }

  const formRows = formSheet.getDataRange().getValues();
  let addedCount = 0;

  for (let i = 1; i < formRows.length; i++) {
    const row  = formRows[i];
    const name = (row[CONFIG.COL.NAME] ?? '').toString().trim();
    const org  = (row[CONFIG.COL.ORG]  ?? '').toString().trim();
    const type = (row[CONFIG.COL.TYPE] ?? '').toString().trim();

    if (!name || !type.includes(CONFIG.OFFLINE_KEYWORD)) continue;
    if (isDuplicate_(attSheet, name, org)) continue;

    addAttendee_(attSheet, name, org);
    addedCount++;
  }

  return addedCount;
}

/** 출석명단에 이름+소속 조합이 이미 있는지 확인 */
function isDuplicate_(sheet, name, org) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return false;
  const data = sheet.getRange(2, 2, lastRow - 1, 2).getValues(); // B,C 컬럼
  return data.some(([n, o]) => n === name && o === org);
}

/** 출석명단에 참가자 행 추가 + UUID 토큰 반환 */
function addAttendee_(sheet, name, org) {
  const rowId = sheet.getLastRow(); // 헤더 포함 행 번호
  const token = Utilities.getUuid();

  sheet.appendRow([
    rowId,    // row_id
    name,     // name
    org,      // org
    token,    // qr_token
    'FALSE',  // is_attended
    '',       // attended_at
    'FALSE',  // printed
  ]);

  return token;
}
