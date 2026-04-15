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
 * 지원 엔드포인트:
 *   GET  /health  — 상태 확인
 *   POST /print   — 명찰 인쇄
 * ─────────────────────────────────────────────────────────────────────────
 */

require('dotenv').config();

const express = require('express');
const cors = require('cors');

const PORT = parseInt(process.env.PORT ?? '3001', 10);
const SECRET = process.env.PRINT_BRIDGE_SECRET ?? '';
const DRY_RUN = process.env.DRY_RUN === 'true';
const PRINTER_INTERFACE = process.env.PRINTER_INTERFACE ?? 'usb';
const PRINTER_TYPE = process.env.PRINTER_TYPE ?? 'BROTHER';
const EVENT_NAME = process.env.EVENT_NAME ?? '행사';

const app = express();
app.use(express.json());
app.use(cors({ origin: '*' })); // 터널 경유 접근 허용

// ── 인증 미들웨어 ─────────────────────────────────────────────────────────
function requireAuth(req, res, next) {
  const auth = req.headers['authorization'] ?? '';
  if (!SECRET) {
    // 비밀키 미설정 시 경고 후 통과 (개발 환경)
    console.warn('[auth] PRINT_BRIDGE_SECRET이 설정되지 않았습니다. 보안 취약!');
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
    eventName: EVENT_NAME,
    timestamp: new Date().toISOString(),
  });
});

// ── POST /print ────────────────────────────────────────────────────────────
app.post('/print', requireAuth, async (req, res) => {
  const { name, org, token, timestamp } = req.body ?? {};

  if (!name || !org) {
    return res.status(400).json({ error: 'name, org 필드가 필요합니다.' });
  }

  const printTime = timestamp ? new Date(timestamp).toLocaleTimeString('ko-KR') : '';

  console.log(`\n[print] ────────────────────────────────`);
  console.log(`  이름: ${name}`);
  console.log(`  소속: ${org}`);
  console.log(`  시간: ${printTime}`);
  console.log(`  토큰: ${token ?? '-'}`);
  console.log(`────────────────────────────────────────`);

  if (DRY_RUN) {
    console.log('[print] DRY_RUN 모드 — 실제 인쇄 건너뜀');
    return res.json({ success: true, dryRun: true });
  }

  try {
    await printLabel({ name, org, printTime });
    res.json({ success: true });
  } catch (err) {
    console.error('[print] 인쇄 오류:', err);
    res.status(500).json({ success: false, error: String(err) });
  }
});

// ── 인쇄 함수 ─────────────────────────────────────────────────────────────
async function printLabel({ name, org, printTime }) {
  const { ThermalPrinter, PrinterTypes, CharacterSet } = require('node-thermal-printer');

  // 프린터 타입 매핑
  const typeMap = {
    BROTHER: PrinterTypes.BROTHER,
    EPSON: PrinterTypes.EPSON,
    STAR: PrinterTypes.STAR,
    BIXOLON: PrinterTypes.BIXOLON,
  };
  const printerType = typeMap[PRINTER_TYPE] ?? PrinterTypes.BROTHER;

  const printer = new ThermalPrinter({
    type: printerType,
    interface: PRINTER_INTERFACE,
    characterSet: CharacterSet.PC949_Korean,
    removeSpecialCharacters: false,
    lineCharacter: '─',
    options: {
      timeout: 5000,
    },
  });

  const isConnected = await printer.isPrinterConnected();
  if (!isConnected) {
    throw new Error('프린터에 연결할 수 없습니다. 연결 상태를 확인해 주세요.');
  }

  // ── 명찰 레이아웃 (62mm × 29mm 기준) ─────────────────────────────────
  printer.alignCenter();

  // 이름 (크게)
  printer.setTextDoubleHeight();
  printer.setTextDoubleWidth();
  printer.bold(true);
  printer.println(name);

  // 소속
  printer.bold(false);
  printer.setTextNormal();
  printer.println(org);

  // 구분선
  printer.drawLine();

  // 행사명 + 시간
  printer.setTextSize(0, 0);
  printer.println(EVENT_NAME);
  if (printTime) printer.println(printTime);

  printer.cut();

  await printer.execute();
  printer.clear();
}

// ── 서버 시작 ─────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`\n┌─────────────────────────────────────┐`);
  console.log(`│  Print Bridge 서버 시작              │`);
  console.log(`│  http://localhost:${PORT}              │`);
  console.log(`│  DRY_RUN: ${DRY_RUN ? 'ON (테스트 모드)  ' : 'OFF (실제 인쇄)  '}       │`);
  console.log(`└─────────────────────────────────────┘`);
  console.log(`\n외부 노출 방법:`);
  console.log(`  ngrok:       npx ngrok http ${PORT}`);
  console.log(`  Cloudflare:  cloudflared tunnel --url http://localhost:${PORT}\n`);
});

// ── 프로세스 종료 처리 ────────────────────────────────────────────────────
process.on('SIGINT', () => {
  console.log('\n[server] 서버를 종료합니다.');
  process.exit(0);
});
