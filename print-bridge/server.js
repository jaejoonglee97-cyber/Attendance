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
 * 명찰 레이아웃 (80mm × 80mm):
 *   ┌──────────────────────────────┐
 *   │    시립중랑노인종합복지관      │  ← 소속기관
 *   │                              │
 *   │         홍길동                │  ← 이름 (크게·굵게)
 *   └──────────────────────────────┘
 * ─────────────────────────────────────────────────────────────────────────
 */

require('dotenv').config();

const express      = require('express');
const cors         = require('cors');
const fs           = require('fs');
const path         = require('path');
const PDFDocument  = require('pdfkit');
const printer      = require('pdf-to-printer');

const PORT         = parseInt(process.env.PORT             ?? '3001', 10);
const SECRET       = process.env.PRINT_BRIDGE_SECRET       ?? '';
const DRY_RUN      = process.env.DRY_RUN                   === 'true';
const PRINTER_NAME = process.env.PRINTER_NAME              ?? '';

// 맑은 고딕 (Windows 기본 한글 폰트)
const FONT_REGULAR = 'C:/Windows/Fonts/malgun.ttf';
const FONT_BOLD    = 'C:/Windows/Fonts/malgunbd.ttf';
const LABEL_PDF    = path.join(__dirname, 'label.pdf');

// 80mm × 80mm → pt 변환 (1mm = 2.8346pt)
const MM  = 2.8346;
const W   = Math.round(80 * MM);
const H   = Math.round(80 * MM);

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
    timestamp:   new Date().toISOString(),
  });
});

// ── POST /print ────────────────────────────────────────────────────────────
app.post('/print', requireAuth, async (req, res) => {
  const { name, org, position } = req.body ?? {};

  if (!name || !org) {
    return res.status(400).json({ error: 'name, org 필드가 필요합니다.' });
  }

  printPreview(name, org, position);

  if (DRY_RUN) {
    console.log('  → DRY_RUN 모드 — 실제 인쇄 건너뜀\n');
    return res.json({ success: true, dryRun: true });
  }

  try {
    await printLabel(name, org, position);
    res.json({ success: true });
  } catch (err) {
    console.error('[print] 오류:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ── 콘솔 미리보기 ─────────────────────────────────────────────────────────
function printPreview(name, org, position) {
  const WIDTH  = 32;
  const center = (str, w) => {
    if (str.length >= w) return str;
    const sp = Math.floor((w - str.length) / 2);
    return ' '.repeat(sp) + str;
  };
  const border = '─'.repeat(WIDTH);

  console.log(`\n  ┌${border}┐`);
  console.log(`  │${center(org,  WIDTH)}│  ← 소속기관`);
  if (position) {
    console.log(`  │${center(position, WIDTH)}│  ← 직책`);
  }
  console.log(`  │${' '.repeat(WIDTH)}│`);
  console.log(`  │${center(`【 ${name} 】`, WIDTH)}│  ← 이름`);
  console.log(`  └${border}┘\n`);
}

// ── PDF 라벨 생성 + 인쇄 ──────────────────────────────────────────────────
async function printLabel(name, org, position) {
  await makeLabelPDF(name, org, position);
  const opts = { scale: 'noscale' };
  if (PRINTER_NAME) opts.printer = PRINTER_NAME;
  await printer.print(LABEL_PDF, opts);
}

function makeLabelPDF(name, org, position) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: [W, H], margin: 0, autoFirstPage: true });
    const out  = fs.createWriteStream(LABEL_PDF);
    doc.pipe(out);
    out.on('finish', resolve);
    out.on('error',  reject);

    // 소속기관 — 길이에 따라 폰트 크기 자동 조정 (자동 줄바꿈 포함)
    const orgSize = org.length <= 8 ? 22 : org.length <= 14 ? 18 : 15;
    doc.fillColor('black')
       .font(FONT_REGULAR)
       .fontSize(orgSize)
       .text(org, 0, H * 0.10, { width: W, align: 'center' });

    // 직책 (있을 때만)
    if (position) {
      const posY = Math.max(doc.y + 6, H * 0.38);
      doc.font(FONT_REGULAR)
         .fontSize(18)
         .text(position, 0, posY, { width: W, align: 'center' });
    }

    // 이름
    const nameY = Math.max(doc.y + 8, position ? H * 0.56 : H * 0.48);
    doc.font(FONT_BOLD)
       .fontSize(38)
       .text(name, 0, nameY, { width: W, align: 'center' });

    doc.end();
  });
}

// ── 서버 시작 ─────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`
┌─────────────────────────────────────────────┐
│         Print Bridge 서버 시작               │
│  주소:    http://localhost:${PORT}               │
│  모드:    ${DRY_RUN ? 'DRY_RUN (미리보기만)      ' : '실제 인쇄                 '}│
│  프린터:  ${(PRINTER_NAME || '(PRINTER_NAME 미설정)').padEnd(36)}│
└─────────────────────────────────────────────┘
`);
});

process.on('SIGINT', () => {
  console.log('\n서버 종료');
  process.exit(0);
});
