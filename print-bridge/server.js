/**
 * Print Bridge Server
 * ─────────────────────────────────────────────────────────────────────────
 * Vercel(클라우드)에서 로컬 XP-DT108B 라벨프린터로 인쇄 명령을 중계합니다.
 * PDFKit으로 라벨 PDF 생성 → pdf-to-printer로 Windows 프린터에 전송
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
 * 명찰 레이아웃 — label-layout.js 참고
 *   미리 인쇄된 명찰(배경·로고)의 흰 카드에 붙일 "이름 → ✦ → 소속"만 인쇄.
 *   용지 크기는 .env 의 LABEL_WIDTH_MM / LABEL_HEIGHT_MM (기본 80 × 80).
 *   용지가 카드(약 82 × 39mm)보다 길면 자르는 선을 함께 인쇄한다.
 * ─────────────────────────────────────────────────────────────────────────
 */

require('dotenv').config();

const express      = require('express');
const cors         = require('cors');
const path         = require('path');
const printer      = require('pdf-to-printer');
const { makeLabelPDF, FONT_NAME } = require('./label-layout');

const PORT         = parseInt(process.env.PORT             ?? '3001', 10);
const SECRET       = process.env.PRINT_BRIDGE_SECRET       ?? '';
const DRY_RUN      = process.env.DRY_RUN                   === 'true';
const PRINTER_NAME = process.env.PRINTER_NAME              ?? '';

const LABEL_PDF    = path.join(__dirname, 'label.pdf');

// 라벨 용지 크기 (mm) — 프린터에 끼운 롤 규격과 맞출 것
const LABEL_W_MM   = parseFloat(process.env.LABEL_WIDTH_MM  ?? '80');
const LABEL_H_MM   = parseFloat(process.env.LABEL_HEIGHT_MM ?? '80');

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
    status:      'ok',
    printerName: PRINTER_NAME || '(PRINTER_NAME 미설정)',
    dryRun:      DRY_RUN,
    labelSizeMm: `${LABEL_W_MM}x${LABEL_H_MM}`,
    timestamp:   new Date().toISOString(),
  });
});

// ── POST /print ────────────────────────────────────────────────────────────
app.post('/print', requireAuth, async (req, res) => {
  // 명찰에는 이름·소속만 들어간다 (직책은 받아도 인쇄하지 않음)
  const name = String(req.body?.name ?? '').trim();
  const org  = String(req.body?.org  ?? '').trim();

  if (!name) {
    return res.status(400).json({ error: '이름이 필요합니다.' });
  }
  if (name.length > 30 || org.length > 60) {
    return res.status(400).json({ error: '이름 또는 소속이 너무 깁니다.' });
  }

  printPreview(name, org);

  try {
    // DRY_RUN 이어도 label.pdf 는 만들어 둔다 (열어서 모양 확인용)
    const { needsCut } = await makeLabelPDF({ name, org, outPath: LABEL_PDF, widthMm: LABEL_W_MM, heightMm: LABEL_H_MM });
    if (DRY_RUN) {
      console.log(`  → DRY_RUN 모드 — 실제 인쇄 건너뜀 (미리보기: ${LABEL_PDF})\n`);
      return res.json({ success: true, dryRun: true, cut: needsCut });
    }
    await sendToPrinter();
    res.json({ success: true, cut: needsCut });
  } catch (err) {
    console.error('[print] 오류:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ── 콘솔 미리보기 ─────────────────────────────────────────────────────────
function printPreview(name, org) {
  const WIDTH  = 32;
  const center = (str, w) => {
    if (str.length >= w) return str;
    const sp = Math.floor((w - str.length) / 2);
    return ' '.repeat(sp) + str;
  };
  const border = '─'.repeat(WIDTH);

  console.log(`\n  ┌${border}┐`);
  console.log(`  │${center(`【 ${name} 】`, WIDTH)}│  ← 이름`);
  console.log(`  │${center('─── ✦ ───', WIDTH)}│`);
  console.log(`  │${center(org || '(소속 없음)', WIDTH)}│  ← 소속`);
  console.log(`  └${border}┘\n`);
}

// ── 프린터로 전송 ────────────────────────────────────────────────────────
async function sendToPrinter() {
  const opts = { scale: 'noscale' };
  if (PRINTER_NAME) opts.printer = PRINTER_NAME;
  await printer.print(LABEL_PDF, opts);
}

// ── 서버 시작 ─────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`
┌─────────────────────────────────────────────┐
│         Print Bridge 서버 시작               │
│  주소:    http://localhost:${PORT}               │
│  모드:    ${DRY_RUN ? 'DRY_RUN (미리보기만)      ' : '실제 인쇄                 '}│
│  프린터:  ${(PRINTER_NAME || '(PRINTER_NAME 미설정)').padEnd(36)}│
│  용지:    ${`${LABEL_W_MM} x ${LABEL_H_MM} mm`.padEnd(36)}│
│  글꼴:    ${path.basename(FONT_NAME ?? '없음!').padEnd(36)}│
└─────────────────────────────────────────────┘
`);
  checkSetup();
});

// ── 다른 PC에서 처음 켤 때 흔한 문제를 시작 화면에서 바로 알려준다 ─────────────
async function checkSetup() {
  if (!FONT_NAME) {
    console.warn('  ⚠ 한글 글꼴을 찾지 못했습니다. print-bridge\\fonts 폴더가 있는지 확인하세요.\n');
  } else if (!FONT_NAME.startsWith(path.join(__dirname, 'fonts'))) {
    console.warn(`  ⚠ 동봉 글꼴(print-bridge\\fonts)이 없어 ${path.basename(FONT_NAME)} 로 대신 인쇄합니다.\n`);
  }

  try {
    const names = (await printer.getPrinters()).map(p => p.name);
    if (!PRINTER_NAME) {
      console.warn('  ⚠ .env 에 PRINTER_NAME 이 없어 "기본 프린터"로 인쇄됩니다.');
    } else if (!names.includes(PRINTER_NAME)) {
      console.warn(`  ⚠ 이 PC에 "${PRINTER_NAME}" 프린터가 없습니다! 인쇄가 실패합니다.`);
    } else {
      console.log(`  ✓ 프린터 "${PRINTER_NAME}" 확인됨\n`);
      return;
    }
    console.warn('    이 PC에 설치된 프린터 (이 중 라벨프린터 이름을 .env 의 PRINTER_NAME 에 그대로 복사):');
    names.forEach(n => console.warn(`      - ${n}`));
    console.warn('');
  } catch (err) {
    console.warn('  ⚠ 프린터 목록을 확인하지 못했습니다:', err.message);
  }
}

process.on('SIGINT', () => {
  console.log('\n서버 종료');
  process.exit(0);
});
