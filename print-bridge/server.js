/**
 * Print Bridge Server
 * ─────────────────────────────────────────────────────────────────────────
 * Vercel(클라우드)에서 로컬 열전사 프린터로 인쇄 명령을 중계합니다.
 *
 * 실행 방법:
 *   1. cp .env.example .env  →  .env 파일에 설정 입력
 *   2. npm install
 *   3. npm start
 *
 * 외부 노출:
 *   ngrok:       npx ngrok http 3001
 *   Cloudflare:  cloudflared tunnel --url http://localhost:3001
 *
 * 명찰 레이아웃 (62mm × 29mm, DK-11209):
 *   ┌──────────────────────────────┐
 *   │    시립중랑노인종합복지관      │  ← 소속기관 (보통 크기)
 *   │                              │
 *   │         홍길동                │  ← 이름 (2배 크기·굵게)
 *   └──────────────────────────────┘
 * ─────────────────────────────────────────────────────────────────────────
 */

require('dotenv').config();

const express = require('express');
const cors    = require('cors');

const PORT              = parseInt(process.env.PORT               ?? '3001',    10);
const SECRET            = process.env.PRINT_BRIDGE_SECRET         ?? '';
const DRY_RUN           = process.env.DRY_RUN                     === 'true';
const PRINTER_INTERFACE = process.env.PRINTER_INTERFACE           ?? 'usb';
const PRINTER_TYPE      = process.env.PRINTER_TYPE                ?? 'BROTHER';

const app = express();
app.use(express.json());
app.use(cors({ origin: '*' }));

// ── 인증 미들웨어 ─────────────────────────────────────────────────────────
function requireAuth(req, res, next) {
  const auth = req.headers['authorization'] ?? '';
  if (!SECRET) {
    console.warn('[auth] PRINT_BRIDGE_SECRET 미설정 — 개발 모드로 통과');
    return next();
  }
  if (auth !== `Bearer ${SECRET}`) {
    return res.status(401).json({ error: '인증 실패' });
  }
  next();
}

// ── GET /health ────────────────────────────────────────────────────────────
app.get('/health', requireAuth, (req, res) => {
  res.json({
    status: 'ok',
    printerInterface: PRINTER_INTERFACE,
    printerType: PRINTER_TYPE,
    dryRun: DRY_RUN,
    timestamp: new Date().toISOString(),
  });
});

// ── POST /print ────────────────────────────────────────────────────────────
app.post('/print', requireAuth, async (req, res) => {
  const { name, org } = req.body ?? {};

  if (!name || !org) {
    return res.status(400).json({ error: 'name, org 필드가 필요합니다.' });
  }

  // 콘솔 미리보기 (DRY_RUN 여부와 무관하게 항상 출력)
  printPreview(name, org);

  if (DRY_RUN) {
    console.log('  → DRY_RUN 모드 — 실제 인쇄 건너뜀\n');
    return res.json({ success: true, dryRun: true });
  }

  try {
    await printLabel(name, org);
    res.json({ success: true });
  } catch (err) {
    console.error('[print] 오류:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ── 소속기관 길이에 따른 자동 글자 크기 선택 ─────────────────────────────
// 62mm 라벨 기준 한 줄 최대 글자 수 (한글 기준):
//   2배높이:  ~10자
//   보통크기: ~20자
// ※ 열전사 프린터는 '보통'보다 작은 크기를 지원하지 않음
//    20자 초과 소속기관은 보통 크기로 2줄 자동 줄바꿈됨
function getOrgSize(org) {
  const len = org.replace(/[^\uAC00-\uD7A3\u3131-\u314E]/g, '').length || org.length;
  if (len <= 8)  return 'lg';  // 2배높이 (짧은 소속은 크게)
  return 'md';                 // 보통 크기 (긴 소속은 한 줄 or 자동 2줄)
}

function applyOrgSize(printer, size) {
  printer.bold(false);
  if (size === 'lg') {
    printer.setTextDoubleHeight();
  } else {
    printer.setTextNormal();
  }
}

// ── 콘솔 미리보기 ─────────────────────────────────────────────────────────
function printPreview(name, org) {
  const orgSize   = getOrgSize(org);
  const orgLabel  = { lg: '2배높이', md: '보통크기' }[orgSize];
  const WIDTH     = 32;
  const center    = (str, w) => {
    if (str.length >= w) return str;
    const sp = Math.floor((w - str.length) / 2);
    return ' '.repeat(sp) + str;
  };
  const border = '─'.repeat(WIDTH);

  console.log(`\n  ┌${border}┐`);
  console.log(`  │${center(org, WIDTH)}│  ← 소속기관 (${orgLabel})`);
  console.log(`  │${' '.repeat(WIDTH)}│`);
  console.log(`  │${center(`【 ${name} 】`, WIDTH)}│  ← 이름 (2배폭+2배높이 고정)`);
  console.log(`  └${border}┘\n`);
}

// ── 실제 인쇄 ─────────────────────────────────────────────────────────────
async function printLabel(name, org) {
  const { ThermalPrinter, PrinterTypes, CharacterSet } = require('node-thermal-printer');

  const typeMap = {
    BROTHER:  PrinterTypes.BROTHER,
    EPSON:    PrinterTypes.EPSON,
    STAR:     PrinterTypes.STAR,
    BIXOLON:  PrinterTypes.BIXOLON,
  };

  const printer = new ThermalPrinter({
    type: typeMap[PRINTER_TYPE] ?? PrinterTypes.BROTHER,
    interface: PRINTER_INTERFACE,
    characterSet: CharacterSet.PC949_Korean,
    removeSpecialCharacters: false,
    options: { timeout: 5000 },
  });

  const connected = await printer.isPrinterConnected();
  if (!connected) throw new Error('프린터에 연결할 수 없습니다.');

  // ── 명찰 레이아웃 ──────────────────────────────────────────────────────
  printer.alignCenter();

  // 소속기관 — 길이에 따라 자동 크기 조정
  applyOrgSize(printer, getOrgSize(org));
  printer.println(org);

  // 여백
  printer.newLine();

  // 이름 — 항상 2배폭+2배높이 (성명은 2~4자로 짧음)
  printer.setTextDoubleHeight();
  printer.setTextDoubleWidth();
  printer.bold(true);
  printer.println(name);

  printer.cut();
  await printer.execute();
  printer.clear();
}

// ── 서버 시작 ─────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`
┌─────────────────────────────────────────────┐
│         Print Bridge 서버 시작               │
│  주소:    http://localhost:${PORT}               │
│  모드:    ${DRY_RUN ? 'DRY_RUN (미리보기만, 인쇄 안함)' : '실제 인쇄'}    │
│  프린터:  ${PRINTER_INTERFACE.padEnd(36)}│
└─────────────────────────────────────────────┘

명찰 레이아웃 미리보기 (소속기관 길이별 자동 조정):
  ┌────────────────────────────────┐
  │       서울장애인종합복지관        │  ← 소속기관 8자 이하: 2배높이
  │                                │
  │          【 홍길동 】            │  ← 이름: 2배폭+2배높이 고정
  └────────────────────────────────┘
  ┌────────────────────────────────┐
  │  굿네이버스서울중남지부(방화2종합)  │  ← 소속기관 9자 이상: 보통크기
  │                                │
  │          【 홍길동 】            │  ← 이름: 2배폭+2배높이 고정
  └────────────────────────────────┘

외부 노출:
  ngrok:       npx ngrok http ${PORT}
  Cloudflare:  cloudflared tunnel --url http://localhost:${PORT}
`);
});

process.on('SIGINT', () => {
  console.log('\n서버 종료');
  process.exit(0);
});
