/**
 * 명찰 라벨 레이아웃 — "2026 서울사회복지사의 밤" 명찰의 흰 카드 안쪽만 인쇄
 * ─────────────────────────────────────────────────────────────────────────
 * 바깥 명찰(남색 배경·로고)은 미리 인쇄된 여분을 쓰고, 라벨프린터는 흰 카드에
 * 붙일 "이름 → 구분선 ✦ → 소속"만 흑백으로 찍는다. (감열식이라 검정만 가능)
 *
 * 흰 카드 실측: 약 82.3 × 39.3 mm (명찰 90 × 60 mm 안)
 * 카드 높이 기준 비율(디자인 PDF에서 측정):
 *   이름 중심 34.6% · 구분선 62.5% · 소속 중심 78.6%
 *
 *   ┌──────────────────────────────┐  ← 라벨 윗변
 *   │            라지연             │
 *   │   ───────────✦───────────    │
 *   │       가락종합사회복지관        │
 *   ├ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┤  ← 자르는 선 (용지가 카드보다 길 때만)
 *   │   (아래는 잘라서 버림)          │
 *   └──────────────────────────────┘
 * ─────────────────────────────────────────────────────────────────────────
 */

const fs          = require('fs');
const path        = require('path');
const PDFDocument = require('pdfkit');

const MM = 72 / 25.4; // 1mm = 2.8346pt

// 명찰 흰 카드 비율 (가로 대비 세로)
const CARD_RATIO = 39.3 / 82.3;
// 잘라낸 스티커 높이 / 카드 높이 — 흰 칸 안쪽 38.9mm에 위아래 약 2mm 여유
const STICKER_RATIO = 35 / 38.2;
// 카드 높이 대비 위치·크기 (디자인 실측)
const R = {
  nameCenter: 0.346,
  divider:    0.625,
  orgCenter:  0.786,
  nameEm:     0.389, // 이름 글자 크기 (em)
  orgEm:      0.1145,
  dividerLen: 0.81,  // 구분선 길이 (카드 가로 대비)
  star:       0.085, // ✦ 크기 (카드 높이 대비)
};
// 한글 글리프의 시각적 중심이 기준선보다 얼마나 위에 있는지 (em 비율)
const HANGUL_CENTER_ABOVE_BASELINE = 0.36;

// ── 폰트: 명찰 디자인과 같은 계열(Noto Sans KR) ─────────────────────────────
// 1순위는 이 폴더의 fonts/ (저장소에 포함 — 어느 PC에서 실행해도 같은 모양).
// 혹시 빠졌으면 PC에 설치된 글꼴, 그것도 없으면 맑은 고딕으로 대신한다.
function findFont(candidates) {
  return candidates.find(p => p && fs.existsSync(p)) ?? null;
}
const BUNDLED    = path.join(__dirname, 'fonts');
const USER_FONTS = process.env.LOCALAPPDATA
  ? path.join(process.env.LOCALAPPDATA, 'Microsoft', 'Windows', 'Fonts')
  : null;
const SYS_FONTS  = 'C:/Windows/Fonts';
const inDirs = file => [BUNDLED, USER_FONTS, SYS_FONTS].filter(Boolean).map(d => path.join(d, file));

const FONT_NAME = findFont([
  ...inDirs('NotoSansKR-Black.ttf'),
  ...inDirs('NotoSansKR-ExtraBold.ttf'),
  path.join(SYS_FONTS, 'malgunbd.ttf'),
]);
const FONT_ORG = findFont([
  ...inDirs('NotoSansKR-Bold.ttf'),
  path.join(SYS_FONTS, 'malgunbd.ttf'),
]);
const FONT_SMALL = FONT_ORG; // 자르는 선 안내문 (작은 글씨)

// 주어진 폭에 들어갈 때까지 글자 크기를 줄인다
function fitSize(doc, text, font, startSize, minSize, maxWidth) {
  doc.font(font);
  let size = startSize;
  while (size > minSize) {
    doc.fontSize(size);
    if (doc.widthOfString(text) <= maxWidth) return size;
    size -= 0.5;
  }
  return minSize;
}

// 시각적 중심(cy)에 한 줄을 가운데 정렬로 그린다
function drawCentered(doc, text, font, size, cx, cy, maxWidth) {
  doc.font(font).fontSize(size);
  const w = Math.min(doc.widthOfString(text), maxWidth);
  const baseline = cy + HANGUL_CENTER_ABOVE_BASELINE * size;
  // height: 큰 값 — 짧은 용지(80×40 등)에서 pdfkit이 "넘친다"고 판단해
  //         빈 첫 페이지 + 둘째 페이지로 밀어내는 것을 막는다
  doc.text(text, cx - w / 2, baseline, {
    width: w + 1, height: 10_000, align: 'center', baseline: 'alphabetic', lineBreak: false,
  });
}

// 소속이 한 줄에 안 들어가면 공백 기준으로 두 줄로 나눈다
function splitTwoLines(doc, text, maxWidth) {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length < 2) {
    const mid = Math.ceil(text.length / 2);
    return [text.slice(0, mid), text.slice(mid)];
  }
  let best = null;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(' ');
    const b = words.slice(i).join(' ');
    const worst = Math.max(doc.widthOfString(a), doc.widthOfString(b));
    if (!best || worst < best.worst) best = { lines: [a, b], worst };
  }
  return best.lines;
}

// 4방향 반짝이(✦) — 명찰의 금색 장식을 흑백으로
function drawSparkle(doc, cx, cy, s) {
  const rx = s / 2, ry = s * 0.62, k = s * 0.11;
  doc.path(
    `M ${cx} ${cy - ry} ` +
    `Q ${cx + k} ${cy - k} ${cx + rx} ${cy} ` +
    `Q ${cx + k} ${cy + k} ${cx} ${cy + ry} ` +
    `Q ${cx - k} ${cy + k} ${cx - rx} ${cy} ` +
    `Q ${cx - k} ${cy - k} ${cx} ${cy - ry} Z`
  ).fill('black');
}

/**
 * 라벨 PDF 생성
 * @param {object} p
 * @param {string} p.name      이름 (필수)
 * @param {string} [p.org]     소속 (없으면 이름만 가운데)
 * @param {string} p.outPath   저장 경로
 * @param {number} [p.widthMm=80]   라벨 용지 가로
 * @param {number} [p.heightMm=80]  라벨 용지 세로
 * @returns {Promise<{needsCut: boolean}>} 자르는 선을 넣었는지
 */
function makeLabelPDF({ name, org = '', outPath, widthMm = 80, heightMm = 80 }) {
  if (!FONT_NAME || !FONT_ORG) {
    return Promise.reject(new Error('한글 폰트를 찾지 못했습니다 (Noto Sans KR 또는 맑은 고딕 필요)'));
  }

  return new Promise((resolve, reject) => {
    const W = widthMm * MM;
    const H = heightMm * MM;

    // 카드 영역(band): 가로는 최대 80mm, 세로는 명찰 카드 비율
    const bandW = Math.min(W, 80 * MM);
    const bandH = bandW * CARD_RATIO;
    const needsCut = H - bandH >= 6 * MM; // 용지가 카드보다 충분히 길면 자르는 선
    const bandX = (W - bandW) / 2;
    const cx = bandX + bandW / 2;

    // 잘라낸 스티커 높이: 흰 칸 안쪽(실측 81.7 × 38.9mm)보다 위아래 2mm씩 작게.
    // 카드 높이 그대로 자르면 금테를 덮으므로, 글자 크기는 두고 내용만 위로 올려
    // 스티커를 흰 칸 가운데 붙였을 때 원래 명찰과 같은 자리에 오게 한다.
    const stickerH = bandH * STICKER_RATIO;
    const bandY = needsCut ? -(bandH - stickerH) / 2 : (H - bandH) / 2;

    const doc = new PDFDocument({ size: [W, H], margin: 0, autoFirstPage: true });
    const out = fs.createWriteStream(outPath);
    doc.pipe(out);
    out.on('finish', () => resolve({ needsCut }));
    out.on('error', reject);
    doc.fillColor('black');

    const nameText = String(name).trim();
    const orgText  = String(org ?? '').trim();
    const maxNameW = bandW * 0.90;
    const maxOrgW  = bandW * 0.86;

    if (!orgText) {
      // 소속이 없으면 이름만 카드 정중앙에
      const size = fitSize(doc, nameText, FONT_NAME, R.nameEm * bandH, 18, maxNameW);
      drawCentered(doc, nameText, FONT_NAME, size, cx, bandY + bandH / 2, maxNameW);
    } else {
      // ① 이름
      const nameSize = fitSize(doc, nameText, FONT_NAME, R.nameEm * bandH, 18, maxNameW);
      drawCentered(doc, nameText, FONT_NAME, nameSize, cx, bandY + R.nameCenter * bandH, maxNameW);

      // ② 구분선 + ✦
      const dy   = bandY + R.divider * bandH;
      const half = (R.dividerLen * bandW) / 2;
      const star = R.star * bandH;
      doc.save().lineWidth(0.7).strokeColor('black')
         .moveTo(cx - half, dy).lineTo(cx - star * 0.9, dy).stroke()
         .moveTo(cx + star * 0.9, dy).lineTo(cx + half, dy).stroke()
         .restore();
      drawSparkle(doc, cx, dy, star);

      // ③ 소속 (길면 줄이고, 그래도 길면 두 줄)
      const orgStart = R.orgEm * bandH;
      const orgMin   = 9;
      doc.font(FONT_ORG).fontSize(orgMin);
      const oneLine = doc.widthOfString(orgText) <= maxOrgW;
      const oy = bandY + R.orgCenter * bandH;
      if (oneLine) {
        const size = fitSize(doc, orgText, FONT_ORG, orgStart, orgMin, maxOrgW);
        drawCentered(doc, orgText, FONT_ORG, size, cx, oy, maxOrgW);
      } else {
        const lines = splitTwoLines(doc.font(FONT_ORG).fontSize(orgMin), orgText, maxOrgW);
        const size = Math.min(
          fitSize(doc, lines[0], FONT_ORG, orgStart * 0.85, 7, maxOrgW),
          fitSize(doc, lines[1], FONT_ORG, orgStart * 0.85, 7, maxOrgW),
        );
        const gap   = size * 1.15;
        const shift = 0.6 * MM; // 구분선과 너무 붙지 않게 살짝 아래로
        drawCentered(doc, lines[0], FONT_ORG, size, cx, oy - gap / 2 + shift, maxOrgW);
        drawCentered(doc, lines[1], FONT_ORG, size, cx, oy + gap / 2 + shift, maxOrgW);
      }
    }

    // ④ 자르는 선 — 위쪽만 잘라서 명찰 흰 카드에 붙이면 됨
    if (needsCut) {
      const cutY = stickerH;
      doc.save().lineWidth(0.5).strokeColor('black').dash(3, { space: 2.5 })
         .moveTo(0, cutY).lineTo(W, cutY).stroke().undash().restore();
      doc.font(FONT_SMALL).fontSize(7).fillColor('black')
         .text('✂  이 선을 따라 잘라 명찰 흰 칸에 붙이세요', 0, cutY + 2.2 * MM, {
           width: W, height: 10_000, align: 'center', lineBreak: false,
         });
    }

    doc.end();
  });
}

module.exports = { makeLabelPDF, FONT_NAME, FONT_ORG };
