/**
 * 서울시사회복지사협회 출석라벨 시스템 — Google Apps Script
 * ──────────────────────────────────────────────────────────────────────────
 *
 * [구조]
 *   하나의 스프레드시트 파일 안에서 여러 행사를 관리합니다.
 *   · 행사 워크시트(탭)      : 행사 하나당 탭 하나. 탭 이름 = 행사명.
 *                             참가자 명단 + 출석/인쇄 기록이 여기 저장됩니다.
 *   · 📊 데이터관리           : 드롭다운으로 행사를 선택하면 그 행사의
 *                             참석률·참석자 명단을 보여주는 대시보드.
 *   · 🎪 행사목록             : 모든 행사의 등록/출석/출석률이 한 줄씩 쌓이는
 *                             요약 표. (데이터관리 드롭다운의 원본이기도 함)
 *
 * [처음 한 번만]
 *   1. 확장 프로그램 → Apps Script → 이 파일 전체 붙여넣기 → 저장
 *   2. CONFIG.APP_URL 을 실제 배포 주소로 수정
 *   3. 시트로 돌아가 새로고침 → 상단 "🎪 행사관리" 메뉴 확인
 *   4. 🎪 행사관리 → "🛠️ 최초 설정" 1회 실행 → 관리 시트 2개 생성
 *
 * [행사마다]
 *   1. 🎪 행사관리 → "➕ 새 행사 만들기" → 행사명 입력 → 탭 자동 생성
 *   2. 새 탭 B(이름)·C(직책)·D(소속)·E(전화번호) 칸에 명단 붙여넣기
 *   3. 🎪 행사관리 → "🎫 QR 토큰 발급" → 나머지 칸(F~I) 일괄 채움
 *   4. 웹앱 환경변수 GOOGLE_SHEET_NAME 을 이 행사 탭 이름으로 변경
 *      (GOOGLE_SHEETS_ID 파일 ID는 그대로 둡니다)
 *
 * [행사 워크시트 컬럼 구조 — web/lib/sheets.ts 와 반드시 동일]
 *   A(0): row_id       행 번호
 *   B(1): name         이름          ← 필수, 붙여넣기
 *   C(2): position     직책 (선택 — 주요 내빈만)
 *   D(3): org          소속 기관      ← 필수, 붙여넣기
 *   E(4): phone_last4  전화번호(뒷4자리) ← 붙여넣기 (전체 번호도 OK, 자동 정규화)
 *   F(5): qr_token     UUID 토큰      ← 자동
 *   G(6): is_attended  출석 여부      ← 자동
 *   H(7): attended_at  출석 처리 시각  ← 자동
 *   I(8): printed      인쇄 완료 여부  ← 자동
 * ──────────────────────────────────────────────────────────────────────────
 */

// ═══════════════════════════════════════════════════════════════════════════
// ★ 설정값
// ═══════════════════════════════════════════════════════════════════════════
const CONFIG = {
  APP_URL: 'https://your-app.vercel.app', // ← 배포 후 실제 URL 로 수정

  // 관리용 시트 이름 (행사 탭으로 오인되지 않도록 이모지 포함)
  // 참고: 웹앱은 이 탭을 값 읽기로 접근하지 않고 스프레드시트 메타데이터에서
  //   행사 목록을 얻으므로, 이모지가 있어도 웹앱 동작에 문제 없습니다.
  DASHBOARD_SHEET: '📊 데이터관리',
  OVERVIEW_SHEET:  '🎪 행사목록',

  // 협회 브랜드 색
  BRAND:      '#008e90',
  BRAND_DARK: '#00696b',

  // 행사 데이터를 스캔할 최대 행 수 (150명 행사면 넉넉)
  MAX_ROWS: 2000,

  // (선택) 구글 폼 연동 시 응답 컬럼 인덱스 (0-based)
  FORM_COL: { NAME: 1, ORG: 2, PHONE: 3, TYPE: 4 },
  // 폼 응답 중 이 키워드가 포함된 "참가 유형"만 명단에 추가.
  // 빈 문자열('')이면 모든 응답을 추가합니다. 예: '오프라인 현장 참석'
  FORM_ONLY_TYPE: '',
};

// 행사 워크시트 헤더
// 화면에 보이는 한글 헤더. (웹앱은 헤더 글자가 아니라 "열 위치"로 읽으므로
//  라벨은 자유롭게 바꿔도 됩니다. 단, 열 순서 A~I 는 절대 바꾸지 마세요.)
const ATTENDANCE_HEADERS = [
  '번호', '이름', '직책', '소속기관', '전화뒷자리',
  'QR토큰', '출석여부', '출석시각', '인쇄여부',
];

// 폼 트리거가 명단을 추가할 "현재 행사" 탭 이름을 저장하는 키
const PROP_ACTIVE_EVENT = 'ACTIVE_EVENT';

// ═══════════════════════════════════════════════════════════════════════════
// 메뉴
// ═══════════════════════════════════════════════════════════════════════════
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('🎪 행사관리')
    .addItem('➕ 새 행사 만들기', 'createEventSheet')
    .addItem('🙋 현장 참석자 등록 (현재 시트)', 'showManualAddPrompt')
    .addItem('🎫 QR 토큰 발급 (현재 시트)', 'fillMissingTokens')
    .addItem('🔗 QR 링크 생성 (현재 시트)', 'generateQRLinks')
    .addSeparator()
    .addItem('🔄 데이터관리 새로고침', 'refreshOverview')
    .addItem('📌 이 시트를 폼 수집 대상으로 지정', 'setActiveEventToCurrent')
    .addSeparator()
    .addItem('🛠️ 최초 설정 (관리 시트 생성)', 'setupWorkbook')
    .addToUi();
}

// ═══════════════════════════════════════════════════════════════════════════
// 1. 최초 설정 — 데이터관리 + 행사목록 시트 생성
// ═══════════════════════════════════════════════════════════════════════════
function setupWorkbook() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureOverviewSheet_(ss);
  ensureDashboardSheet_(ss);
  refreshOverview();
  SpreadsheetApp.getUi().alert(
    '최초 설정 완료!\n\n' +
    '· 📊 데이터관리 · 🎪 행사목록 시트가 준비되었습니다.\n' +
    '· 이제 "➕ 새 행사 만들기"로 첫 행사를 추가하세요.'
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// 2. 새 행사 만들기
// ═══════════════════════════════════════════════════════════════════════════
function createEventSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const ui = SpreadsheetApp.getUi();

  const res = ui.prompt(
    '새 행사 만들기',
    '행사명을 입력하세요. (이 이름이 탭 이름이 됩니다)\n예) 2026 하반기 워크숍',
    ui.ButtonSet.OK_CANCEL
  );
  if (res.getSelectedButton() !== ui.Button.OK) return;

  const name = res.getResponseText().trim();
  if (!name) { ui.alert('행사명이 비어 있습니다.'); return; }

  // 이름 검증
  if (name === CONFIG.DASHBOARD_SHEET || name === CONFIG.OVERVIEW_SHEET) {
    ui.alert('그 이름은 관리 시트 전용입니다. 다른 이름을 쓰세요.'); return;
  }
  if (name.indexOf("'") !== -1) {
    ui.alert("행사명에 작은따옴표(')는 사용할 수 없습니다."); return;
  }
  if (ss.getSheetByName(name)) {
    ui.alert('같은 이름의 탭이 이미 있습니다.'); return;
  }

  const sheet = ss.insertSheet(name);
  applyEventHeaders_(sheet);

  // 관리 시트가 없으면 함께 생성
  ensureOverviewSheet_(ss);
  ensureDashboardSheet_(ss);
  refreshOverview();
  setActiveEvent_(name);

  // 데이터관리 드롭다운을 방금 만든 행사로 선택
  const dash = ss.getSheetByName(CONFIG.DASHBOARD_SHEET);
  if (dash) dash.getRange('C3').setValue(name);

  sheet.activate();
  ui.alert(
    `"${name}" 행사 탭이 만들어졌습니다!\n\n` +
    '다음 단계:\n' +
    '1. B·C·D·E 칸에 참가자 명단을 붙여넣기\n' +
    '2. 🎪 행사관리 → "🎫 QR 토큰 발급" 실행'
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// 3. QR 토큰 일괄 발급 (현재 보고 있는 행사 시트 대상)
// ═══════════════════════════════════════════════════════════════════════════
/**
 * 현재 활성 시트에서:
 *  · 이름이 있는 모든 행의 전화번호(E)를 항상 뒷 4자리로 정리
 *    (전체 번호 '010-1234-7876' 를 붙여넣어도 '7876' 로 자동 변환)
 *  · QR토큰(F)이 비어 있는 행에는 번호·토큰·출석여부·인쇄여부를 새로 발급
 * 이미 토큰이 있는 행의 출석/인쇄 기록은 그대로 두므로, 인원을 추가로
 * 붙여넣거나 전화번호를 다시 붙여넣고 실행해도 안전합니다.
 */
function fillMissingTokens() {
  const ss    = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getActiveSheet();
  const ui    = SpreadsheetApp.getUi();

  if (!isEventSheet_(sheet)) {
    ui.alert('행사 시트가 아닙니다.\n\n먼저 "➕ 새 행사 만들기"로 만든 행사 탭을 연 뒤 실행하세요.');
    return;
  }

  const lastRow = sheet.getLastRow();
  if (lastRow < 2) { ui.alert('입력된 참가자가 없습니다.\nB·C·D·E 칸에 명단을 먼저 붙여넣으세요.'); return; }

  const range = sheet.getRange(2, 1, lastRow - 1, ATTENDANCE_HEADERS.length); // A:I
  const rows  = range.getValues();
  let filled  = 0; // 새로 토큰 발급된 인원
  let phones  = 0; // 전화번호가 정리된 건수

  const updated = rows.map((row, i) => {
    const name = (row[1] || '').toString().trim(); // B: 이름
    if (!name) return row; // 빈 행은 건너뜀

    // 전화번호는 항상 뒷 4자리로 정리 (전체 번호를 붙여넣어도 OK)
    const rawPhone  = (row[4] || '').toString();
    const cleaned   = extractLast4_(rawPhone);
    if (cleaned !== rawPhone.trim()) phones++;
    row[4] = cleaned;

    const existingToken = (row[5] || '').toString().trim(); // F: QR토큰
    if (existingToken) return row; // 토큰은 이미 있으면 유지

    row[0] = i + 2;                    // A: 번호
    row[5] = Utilities.getUuid();      // F: QR토큰
    row[6] = 'FALSE';                  // G: 출석여부
    row[7] = '';                       // H: 출석시각
    row[8] = 'FALSE';                  // I: 인쇄여부
    filled++;
    return row;
  });

  sheet.getRange('E2:E' + lastRow).setNumberFormat('@'); // 앞자리 0 보존
  range.setValues(updated);
  refreshOverview();

  ui.alert(
    `완료!\n· QR 토큰 발급: ${filled}명\n· 전화번호 뒷4자리 정리: ${phones}건`
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// 4. QR 링크 열 생성 (J열 — 개별 발송용)
// ═══════════════════════════════════════════════════════════════════════════
function generateQRLinks() {
  const ss    = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getActiveSheet();
  const ui    = SpreadsheetApp.getUi();

  if (!isEventSheet_(sheet)) { ui.alert('행사 시트에서 실행하세요.'); return; }

  const lastRow = sheet.getLastRow();
  if (lastRow < 2) { ui.alert('참가자가 없습니다.'); return; }

  sheet.getRange(1, 10).setValue('qr_link').setFontWeight('bold'); // J1

  const tokens  = sheet.getRange(2, 6, lastRow - 1, 1).getValues(); // F열
  const evParam = encodeURIComponent(sheet.getName());
  const links   = tokens.map(([t]) => [t ? `${CONFIG.APP_URL}/attendee?token=${t}&event=${evParam}` : '']);

  sheet.getRange(2, 10, links.length, 1).setValues(links);
  ui.alert(`QR 링크 ${links.length}개 생성 완료 (J열)`);
}

// ═══════════════════════════════════════════════════════════════════════════
// 5. 데이터관리 새로고침 — 행사목록 재구축 + 드롭다운 갱신
// ═══════════════════════════════════════════════════════════════════════════
function refreshOverview() {
  const ss       = SpreadsheetApp.getActiveSpreadsheet();
  const overview = ensureOverviewSheet_(ss);
  ensureDashboardSheet_(ss);

  // 모든 행사 시트 수집 (탭 순서 유지)
  const eventNames = ss.getSheets()
    .filter(isEventSheet_)
    .map(s => s.getName());

  // 기존 데이터 영역 초기화 (헤더 1행 제외)
  const maxClear = Math.max(overview.getMaxRows() - 1, 1);
  overview.getRange(2, 1, maxClear, 6).clearContent();

  // 행사별 요약 — 이름 + 통계 formula 한 줄씩
  if (eventNames.length > 0) {
    const values = eventNames.map((name, idx) => {
      const r = idx + 2; // 실제 행 번호
      const ref = col => `INDIRECT("'"&$A${r}&"'!${col}2:${col}${CONFIG.MAX_ROWS}")`;
      return [
        name,
        `=IF($A${r}="","",COUNTA(${ref('B')}))`,                                   // 등록
        `=IF($A${r}="","",SUMPRODUCT(--(UPPER(${ref('G')}&"")="TRUE")))`,          // 출석
        `=IF($A${r}="","",IFERROR($C${r}/$B${r},0))`,                              // 출석률
        `=IF($A${r}="","",$B${r}-$C${r})`,                                         // 미출석
        `=IF($A${r}="","",SUMPRODUCT(--(UPPER(${ref('I')}&"")="TRUE")))`,          // 인쇄완료
      ];
    });
    overview.getRange(2, 1, values.length, 6).setValues(values);
    overview.getRange(2, 4, values.length, 1).setNumberFormat('0.0%'); // 출석률 %
  }

  applyDashboardValidation_(ss);
}

// ═══════════════════════════════════════════════════════════════════════════
// 6. 폼 수집 대상 지정 + 폼 트리거 (선택 기능)
// ═══════════════════════════════════════════════════════════════════════════
function setActiveEventToCurrent() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
  const ui = SpreadsheetApp.getUi();
  if (!isEventSheet_(sheet)) { ui.alert('행사 시트에서 실행하세요.'); return; }
  setActiveEvent_(sheet.getName());
  ui.alert(`"${sheet.getName()}" 을(를) 폼 수집 대상으로 지정했습니다.\n이제 구글 폼 응답이 이 탭에 자동 추가됩니다.`);
}

/**
 * 구글 폼 제출 트리거용. (트리거: 스프레드시트 → 폼 제출 시)
 * "폼 수집 대상"으로 지정된 행사 탭에 신청자를 추가하고 QR을 발급합니다.
 */
function onFormSubmit(e) {
  try {
    const target = getActiveEvent_();
    if (!target) { Logger.log('[SKIP] 폼 수집 대상 미지정'); return; }

    const ss    = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName(target);
    if (!sheet || !isEventSheet_(sheet)) { Logger.log('[ERROR] 대상 시트 없음: ' + target); return; }

    const row   = e.values || [];
    const name  = (row[CONFIG.FORM_COL.NAME]  || '').toString().trim();
    const org   = (row[CONFIG.FORM_COL.ORG]   || '').toString().trim();
    const phone = (row[CONFIG.FORM_COL.PHONE] || '').toString().trim();
    const type  = (row[CONFIG.FORM_COL.TYPE]  || '').toString().trim();
    if (!name) return;

    // 참가 유형 필터 (CONFIG.FORM_ONLY_TYPE 가 설정된 경우에만 적용)
    if (CONFIG.FORM_ONLY_TYPE && type.indexOf(CONFIG.FORM_ONLY_TYPE) === -1) {
      Logger.log('[SKIP] 유형 불일치: ' + type);
      return;
    }
    if (isDuplicate_(sheet, name, org)) { Logger.log('[SKIP] 중복: ' + name); return; }

    addAttendee_(sheet, name, org, extractLast4_(phone));
    refreshOverview();
  } catch (err) {
    Logger.log('[ERROR] onFormSubmit: ' + err);
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// 7. 현장 참석자 수동 등록 (미리 신청 안 한 워크인 참가자)
// ═══════════════════════════════════════════════════════════════════════════
/**
 * 현재 열려 있는 행사 탭에 워크인 참가자를 즉석 등록하고 QR 토큰을 발급합니다.
 * 등록 후 안내된 QR 주소로 접속하면(또는 메인 페이지에서 이름 조회) 스태프가
 * 스캔해 출석 처리 + 명찰 인쇄를 할 수 있습니다.
 */
function showManualAddPrompt() {
  const ss    = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getActiveSheet();
  const ui    = SpreadsheetApp.getUi();

  if (!isEventSheet_(sheet)) {
    ui.alert('행사 시트에서 실행하세요.\n\n현장 참석자를 추가할 행사 탭을 먼저 여세요.');
    return;
  }

  // 1/4 이름 (필수)
  const nameRes = ui.prompt('현장 등록 1/4 · 이름', '참석자 이름을 입력하세요. (필수)', ui.ButtonSet.OK_CANCEL);
  if (nameRes.getSelectedButton() !== ui.Button.OK) return;
  const name = nameRes.getResponseText().trim();
  if (!name) { ui.alert('이름이 비어 있어 등록을 취소했습니다.'); return; }

  // 2/4 소속
  const orgRes = ui.prompt('현장 등록 2/4 · 소속', '소속 기관/단체를 입력하세요.', ui.ButtonSet.OK_CANCEL);
  if (orgRes.getSelectedButton() !== ui.Button.OK) return;
  const org = orgRes.getResponseText().trim();

  // 3/4 직책 (선택 — 명찰에 인쇄됨)
  const posRes = ui.prompt('현장 등록 3/4 · 직책(선택)', '직책이 있으면 입력하세요. (명찰에 인쇄됩니다)\n없으면 비워두고 확인을 누르세요.', ui.ButtonSet.OK_CANCEL);
  if (posRes.getSelectedButton() !== ui.Button.OK) return;
  const position = posRes.getResponseText().trim();

  // 4/4 전화번호 (선택 — 동명이인 구분)
  const phoneRes = ui.prompt('현장 등록 4/4 · 전화번호(선택)', '전화번호(전체 또는 뒷 4자리)를 입력하세요.\n동명이인 구분에 쓰입니다. 없으면 비워두고 확인.', ui.ButtonSet.OK_CANCEL);
  if (phoneRes.getSelectedButton() !== ui.Button.OK) return;
  const phone4 = extractLast4_(phoneRes.getResponseText().trim());

  // 중복 확인
  if (isDuplicate_(sheet, name, org)) {
    const dup = ui.alert('중복 확인', `이미 "${name} / ${org}" 이(가) 명단에 있습니다.\n그래도 추가할까요?`, ui.ButtonSet.YES_NO);
    if (dup !== ui.Button.YES) return;
  }

  const token = addAttendee_(sheet, name, org, phone4, position);
  refreshOverview();

  const link = `${CONFIG.APP_URL}/attendee?token=${token}&event=${encodeURIComponent(sheet.getName())}`;
  ui.alert(
    '현장 등록 완료 ✅',
    `"${sheet.getName()}" 명단에 추가되었습니다.\n\n` +
    `· 이름: ${name}\n· 소속: ${org}` + (position ? `\n· 직책: ${position}` : '') + `\n\n` +
    `[명찰 출력 방법]\n` +
    `참석자 휴대폰에서 메인 페이지에 이름을 입력하면 QR이 나옵니다. ` +
    `스태프가 그 QR을 스캔하면 출석 처리 + 명찰이 인쇄됩니다.\n\n` +
    `직접 열 수 있는 QR 주소:\n${link}`,
    ui.ButtonSet.OK
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// 내부 헬퍼
// ═══════════════════════════════════════════════════════════════════════════

/**
 * 행사 시트인지 판별 — 1행 A·B 칸을 표식으로 사용.
 * 한글('번호','이름')·영어('row_id','name') 헤더를 모두 인식합니다.
 */
function isEventSheet_(sheet) {
  const name = sheet.getName();
  if (name === CONFIG.DASHBOARD_SHEET || name === CONFIG.OVERVIEW_SHEET) return false;
  if (name.indexOf('설문지 응답') === 0 || name.indexOf('Form Responses') === 0) return false;
  if (sheet.getLastColumn() < 6 || sheet.getLastRow() < 1) return false;
  const hdr = sheet.getRange(1, 1, 1, 2).getValues()[0];
  const a = String(hdr[0]).trim();
  const b = String(hdr[1]).trim();
  const okA = (a === '번호' || a === 'row_id');
  const okB = (b === '이름' || b === 'name');
  return okA && okB;
}

/** 행사 시트 헤더 + 서식 적용 */
function applyEventHeaders_(sheet) {
  const hr = sheet.getRange(1, 1, 1, ATTENDANCE_HEADERS.length);
  hr.setValues([ATTENDANCE_HEADERS])
    .setFontWeight('bold')
    .setBackground(CONFIG.BRAND)
    .setFontColor('#ffffff');
  sheet.setFrozenRows(1);
  sheet.getRange('E:E').setNumberFormat('@'); // phone_last4 앞자리 0 보존
  sheet.setColumnWidth(6, 250); // qr_token 넓게
  // L열: 웹앱이 서명 이미지를 통째로 텍스트(수만 자)로 저장하는 칸 — 기본으로 숨김
  sheet.hideColumns(12);
}

/** 🎪 행사목록 시트 확보 (없으면 생성) */
function ensureOverviewSheet_(ss) {
  let sheet = ss.getSheetByName(CONFIG.OVERVIEW_SHEET);
  if (!sheet) sheet = ss.insertSheet(CONFIG.OVERVIEW_SHEET, 0);

  const headers = ['행사명', '등록', '출석', '출석률', '미출석', '인쇄완료'];
  const hr = sheet.getRange(1, 1, 1, headers.length);
  hr.setValues([headers])
    .setFontWeight('bold')
    .setBackground(CONFIG.BRAND_DARK)
    .setFontColor('#ffffff');
  sheet.setFrozenRows(1);
  sheet.setColumnWidth(1, 260);
  return sheet;
}

/** 📊 데이터관리 시트 확보 (없으면 생성 + 레이아웃) */
function ensureDashboardSheet_(ss) {
  let sheet = ss.getSheetByName(CONFIG.DASHBOARD_SHEET);
  const isNew = !sheet;
  if (isNew) sheet = ss.insertSheet(CONFIG.DASHBOARD_SHEET, 0);

  // 제목
  sheet.getRange('A1').setValue('📊 행사 데이터 관리')
    .setFontSize(16).setFontWeight('bold').setFontColor(CONFIG.BRAND_DARK);

  // 드롭다운
  sheet.getRange('A3').setValue('행사 선택 →').setFontWeight('bold');
  sheet.getRange('C3').setBackground('#e6f6f6').setFontWeight('bold').setFontSize(12);

  // 통계 라벨 + 수식
  const N = CONFIG.MAX_ROWS;
  const rows = [
    ['A5', '등록 인원', 'C5', `=IF($C$3="","",COUNTA(INDIRECT("'"&$C$3&"'!B2:B${N}")))`],
    ['A6', '출석 인원', 'C6', `=IF($C$3="","",SUMPRODUCT(--(UPPER(INDIRECT("'"&$C$3&"'!G2:G${N}")&"")="TRUE")))`],
    ['A7', '출석률',   'C7', `=IF($C$3="","",IFERROR($C$6/$C$5,0))`],
    ['A8', '명찰 인쇄', 'C8', `=IF($C$3="","",SUMPRODUCT(--(UPPER(INDIRECT("'"&$C$3&"'!I2:I${N}")&"")="TRUE")))`],
  ];
  rows.forEach(([lc, label, vc, formula]) => {
    sheet.getRange(lc).setValue(label).setFontWeight('bold');
    sheet.getRange(vc).setFormula(formula).setFontSize(12);
  });
  sheet.getRange('C7').setNumberFormat('0.0%');

  // 참석자 명단 (출석자만: 이름 · 소속 · 출석시각)
  sheet.getRange('A10').setValue('✅ 출석자 명단').setFontWeight('bold').setFontColor(CONFIG.BRAND_DARK);
  sheet.getRange('A11:C11').setValues([['이름', '소속', '출석 시각']])
    .setFontWeight('bold').setBackground('#e6f6f6');
  const listFormula =
    `=IF($C$3="","",IFERROR(` +
    `FILTER({INDIRECT("'"&$C$3&"'!B2:B${N}"),INDIRECT("'"&$C$3&"'!D2:D${N}"),INDIRECT("'"&$C$3&"'!H2:H${N}")},` +
    `UPPER(INDIRECT("'"&$C$3&"'!G2:G${N}")&"")="TRUE"),` +
    `"아직 출석자가 없습니다."))`;
  sheet.getRange('A12').setFormula(listFormula);

  sheet.setColumnWidth(1, 180);
  sheet.setColumnWidth(2, 160);
  sheet.setColumnWidth(3, 200);

  return sheet;
}

/** 데이터관리 드롭다운을 행사목록 A2:A 로 연결 */
function applyDashboardValidation_(ss) {
  const dash     = ss.getSheetByName(CONFIG.DASHBOARD_SHEET);
  const overview = ss.getSheetByName(CONFIG.OVERVIEW_SHEET);
  if (!dash || !overview) return;

  const rule = SpreadsheetApp.newDataValidation()
    .requireValueInRange(overview.getRange('A2:A' + CONFIG.MAX_ROWS), true)
    .setAllowInvalid(false)
    .build();
  dash.getRange('C3').setDataValidation(rule);
}

function setActiveEvent_(name) {
  PropertiesService.getDocumentProperties().setProperty(PROP_ACTIVE_EVENT, name);
}
function getActiveEvent_() {
  return PropertiesService.getDocumentProperties().getProperty(PROP_ACTIVE_EVENT);
}

/** 전화번호에서 뒷자리 4자리 추출 — 항상 4자리 문자열 (앞자리 0 보존) */
function extractLast4_(phone) {
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 0) return '';
  return digits.slice(-4).padStart(4, '0'); // '342' → '0342'
}

function isDuplicate_(sheet, name, org) {
  const last = sheet.getLastRow();
  if (last < 2) return false;
  const data = sheet.getRange(2, 2, last - 1, 3).getValues(); // B, C, D
  return data.some(([n, , o]) => n === name && o === org);
}

function addAttendee_(sheet, name, org, phone4, position) {
  const token = Utilities.getUuid();
  const rowId = sheet.getLastRow() + 1; // 새로 추가될 실제 행 번호
  sheet.appendRow([
    rowId, name, position || '', org, phone4, token, 'FALSE', '', 'FALSE',
  ]);
  sheet.getRange(rowId, 5).setNumberFormat('@'); // 전화뒷자리 앞자리 0 보존
  return token;
}
