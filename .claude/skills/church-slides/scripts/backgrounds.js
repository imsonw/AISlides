// Tạo 3 biến thể nền từ 1 ảnh chủ đề: opening (làm tối phía đặt chữ), title (mờ vừa), content (mờ mạnh + tối).
// layout "left" (hien-dai): chữ bên trái → tối dần từ trái; "center" (co-dien): chữ giữa slide → tối dần từ giữa ra.
// Nếu chưa có ảnh → tạo nền tạm (gradient) để xem bố cục.
const fs = require("fs");
const path = require("path");
const sharp = require("sharp");

const W = 1920, H = 1080;

function hexToRgb(hex) {
  const n = parseInt(hex, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function placeholderSvg(palette) {
  const [r, g, b] = hexToRgb(palette.base);
  const [ar, ag, ab] = hexToRgb(palette.accent);
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="rgb(${r},${g},${b})"/>
        <stop offset="1" stop-color="rgb(${Math.round(r * 0.45)},${Math.round(g * 0.45)},${Math.round(b * 0.45)})"/>
      </linearGradient>
      <radialGradient id="glow" cx="0.78" cy="0.18" r="0.75">
        <stop offset="0" stop-color="rgb(${ar},${ag},${ab})" stop-opacity="0.55"/>
        <stop offset="0.45" stop-color="rgb(${ar},${ag},${ab})" stop-opacity="0.12"/>
        <stop offset="1" stop-color="rgb(${ar},${ag},${ab})" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="100%" height="100%" fill="url(#bg)"/>
    <rect width="100%" height="100%" fill="url(#glow)"/>
    <text x="${W * 0.78}" y="${H * 0.92}" font-family="Arial" font-size="26" fill="white" fill-opacity="0.35" text-anchor="middle">NỀN TẠM — thay bằng background.png</text>
  </svg>`);
}

// Nửa trái (0 → solid) giữ trọn hiệu ứng, rồi nhạt ĐỀU dần tới 0 ở clearAt (gần mép phải ảnh rõ hẳn).
function leftGradientSvg(solid, clearAt, darkness) {
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="black" stop-opacity="${darkness}"/>
      <stop offset="${solid}" stop-color="black" stop-opacity="${darkness}"/>
      <stop offset="${clearAt}" stop-color="black" stop-opacity="0"/>
    </linearGradient></defs>
    <rect width="100%" height="100%" fill="url(#g)"/></svg>`);
}

function leftMaskSvg(solid, clearAt) {
  // vùng bên trái mờ (blur) — cùng dải với lớp tối
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    <defs><linearGradient id="m" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="white" stop-opacity="1"/>
      <stop offset="${solid}" stop-color="white" stop-opacity="1"/>
      <stop offset="${clearAt}" stop-color="white" stop-opacity="0"/>
    </linearGradient></defs>
    <rect width="100%" height="100%" fill="url(#m)"/></svg>`);
}

// vùng giữa: elip mờ/tối nhất ở tâm, nhạt dần ra 4 mép (rx, ry = bán kính theo tỉ lệ khung)
function centerGradientSvg(darkness, rx = 0.55, ry = 0.62) {
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    <defs><radialGradient id="g" cx="0.5" cy="0.5" r="0.5" gradientTransform="translate(0.5 0.5) scale(${rx * 2} ${ry * 2}) translate(-0.5 -0.5)">
      <stop offset="0" stop-color="black" stop-opacity="${darkness}"/>
      <stop offset="0.55" stop-color="black" stop-opacity="${darkness * 0.75}"/>
      <stop offset="1" stop-color="black" stop-opacity="0"/>
    </radialGradient></defs>
    <rect width="100%" height="100%" fill="url(#g)"/></svg>`);
}
function centerMaskSvg(rx = 0.6, ry = 0.72) {
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    <defs><radialGradient id="m" cx="0.5" cy="0.5" r="0.5" gradientTransform="translate(0.5 0.5) scale(${rx * 2} ${ry * 2}) translate(-0.5 -0.5)">
      <stop offset="0" stop-color="white" stop-opacity="1"/>
      <stop offset="0.65" stop-color="white" stop-opacity="0.85"/>
      <stop offset="1" stop-color="white" stop-opacity="0"/>
    </radialGradient></defs>
    <rect width="100%" height="100%" fill="url(#m)"/></svg>`);
}

function darkRect(alpha) {
  return { input: { create: { width: W, height: H, channels: 4, background: { r: 0, g: 0, b: 0, alpha } } } };
}

// Độ sáng trung bình (0–1) → tự tăng độ tối để chữ sáng luôn đủ tương phản dù ảnh sáng hay tối.
async function lum(buf, region) {
  const img = region ? sharp(buf).extract(region) : sharp(buf);
  const { channels } = await img.stats();
  return (0.2126 * channels[0].mean + 0.7152 * channels[1].mean + 0.0722 * channels[2].mean) / 255;
}
const need = (L, target, min) => Math.min(0.9, Math.max(min, L > 0 ? 1 - target / L : 0));

// ---------- phủ màu giấy thay vì phủ đen (bgCfg.wash = hex) ----------
// Phong cách sáng tạo: slide sau cùng tông với slide mở đầu. Phủ vừa đủ để vùng chữ lệch màu giấy không quá `gap`
// (0–1 độ sáng) → ảnh gần tông thì còn thấy rõ, ảnh ngược tông thì phủ dày.
async function washAlpha(buf, hex, gap, min, region) {
  const [r, g, b] = hexToRgb(hex), P = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  const d = Math.abs((await lum(buf, region)) - P);
  return Math.min(0.95, Math.max(min, d > 0 ? 1 - gap / d : 0));
}
const washSvg = (hex, defs, fill) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs>${defs}</defs><rect width="100%" height="100%" fill="${fill}"/></svg>`.replace(/PAPER/g, `#${hex}`));
async function washLeft(base, file, bgCfg) {
  const o = { blur: 12, solid: 0.5, clearAt: 0.95, ...bgCfg.opening };
  const a = await washAlpha(base, bgCfg.wash, 0.07, 0.82, { left: 0, top: 0, width: Math.round(W * o.solid), height: H });
  const soft = await sharp(await sharp(base).blur(o.blur).png().toBuffer()).composite([{ input: leftMaskSvg(o.solid, o.clearAt), blend: "dest-in" }]).png().toBuffer();
  const stop = (at, k) => `<stop offset="${at}" stop-color="PAPER" stop-opacity="${k}"/>`;
  await sharp(base).composite([{ input: soft }, { input: washSvg(bgCfg.wash, `<linearGradient id="g">${stop(0, a)}${stop(o.solid, a)}${stop(o.clearAt, 0)}</linearGradient>`, "url(#g)") }]).jpeg({ quality: 90 }).toFile(file);
}
// tựa căn giữa: dải giấy ngang sau chữ (tựa trải gần hết bề ngang), mép trên và dưới thấy ảnh rõ hơn
async function washCenter(base, file, bgCfg) {
  const soft = await sharp(base).blur(Math.max(0.3, bgCfg.center?.titleBlur ?? 2)).png().toBuffer();
  const a = await washAlpha(base, bgCfg.wash, 0.08, 0.78, { left: 0, top: Math.round(H * 0.25), width: W, height: Math.round(H * 0.5) });
  const stop = (at, k) => `<stop offset="${at}" stop-color="PAPER" stop-opacity="${k.toFixed(3)}"/>`;
  await sharp(soft).composite([{ input: washSvg(bgCfg.wash, `<linearGradient id="g" x1="0" y1="0" x2="0" y2="1">${stop(0, a * 0.35)}${stop(0.24, a)}${stop(0.76, a)}${stop(1, a * 0.35)}</linearGradient>`, "url(#g)") }]).jpeg({ quality: 92 }).toFile(file);
}
async function washAll(base, file, blur, hex, gap, min) {
  const a = await washAlpha(base, hex, gap, min);
  await sharp(await sharp(base).blur(blur).png().toBuffer()).composite([{ input: washSvg(hex, "", `PAPER" opacity="${a.toFixed(3)}`) }]).jpeg({ quality: 88 }).toFile(file);
}

// Ảnh gốc + phần trái mờ/tối dần (slide mở đầu, slide tựa bài hát chia đôi)
// Kiểu nền căn trái (hien-dai) — MỘT kiểu cho slide mở đầu, mọi slide tựa và ảnh đặc trưng lệch trái/phải:
// nửa trái mờ + phủ tối ~50% (gradientDarkness), từ giữa sang phải rõ đều dần (solid → clearAt).
// Ảnh quá sáng thì tối thêm chút cho chữ đọc được, nhưng không quá maxDarkness.
async function leftFade(base, file, bgCfg) {
  if (bgCfg.wash) return washLeft(base, file, bgCfg);
  const o = { gradientDarkness: 0.5, maxDarkness: 0.65, blur: 12, solid: 0.5, clearAt: 0.95, ...bgCfg.opening };
  const Lleft = await lum(base, { left: 0, top: 0, width: Math.round(W * o.solid), height: H });
  const dark = Math.min(o.maxDarkness, need(Lleft, bgCfg.targetLuminance?.opening ?? 0.24, o.gradientDarkness));
  const blurredLeft = await sharp(await sharp(base).blur(Math.max(0.3, o.blur)).png().toBuffer())
    .composite([{ input: leftMaskSvg(o.solid, o.clearAt), blend: "dest-in" }]).png().toBuffer();
  await sharp(base)
    .composite([{ input: blurredLeft }, { input: leftGradientSvg(o.solid, o.clearAt, dark) }])
    .jpeg({ quality: 90 }).toFile(file);
}

// Ảnh gốc + vùng GIỮA mờ/tối dần ra mép (slide mở đầu, slide tựa bài hát của bố cục căn giữa)
// Mặc định thấy TRỌN ảnh: không làm mờ (center.blur = 0), chỉ phủ tối nhẹ sau khối chữ — chữ đọc được nhờ bóng đổ.
// wholeBlur > 0: làm mờ nhẹ CẢ ảnh trước (tựa thánh ca), rồi mới phủ tối sau khối chữ.
async function centerFade(baseIn, file, bgCfg, wholeBlur = 0) {
  if (bgCfg.wash) return washCenter(baseIn, file, bgCfg);
  const c = { blur: 0, darkness: 0.28, target: 0.34, ...(bgCfg.center || {}) };
  const base = wholeBlur > 0 ? await sharp(baseIn).blur(Math.max(0.3, wholeBlur)).png().toBuffer() : baseIn;
  const Lmid = await lum(base, { left: Math.round(W * 0.2), top: Math.round(H * 0.15), width: Math.round(W * 0.6), height: Math.round(H * 0.7) });
  const dark = need(Lmid, c.target, c.darkness);
  const layers = [];
  if (c.blur > 0)
    layers.push({ input: await sharp(await sharp(base).blur(c.blur).png().toBuffer()).composite([{ input: centerMaskSvg(), blend: "dest-in" }]).png().toBuffer() });
  layers.push({ input: centerGradientSvg(dark) });
  await sharp(base).composite(layers).jpeg({ quality: 92 }).toFile(file);
}

// Ảnh làm mờ + phủ tối (slide tựa / slide nội dung)
async function blurDark(base, file, c, target, wash) {
  // c.darken ≥ 0.5 = slide lời / Kinh Thánh: phủ dày hơn slide câu gốc
  if (wash) return washAll(base, file, c.blur, wash, c.darken >= 0.5 ? 0.05 : 0.08, c.darken >= 0.5 ? 0.8 : 0.7);
  const darken = need(await lum(base), target, c.darken);
  const blurredImg = await sharp(base).blur(c.blur).png().toBuffer();
  await sharp(blurredImg).composite([darkRect(darken)]).jpeg({ quality: 88 }).toFile(file);
}

// Các khung cắt từ ảnh chủ đề — mỗi bài hát dùng một khung để đổi cảm giác mà vẫn cùng chủ đề.
// [tâm x, tâm y] theo tỉ lệ ảnh; zoom = phóng to bao nhiêu lần.
const CROPS_LEFT = [
  { name: "subject", cx: 0.72, cy: 0.5, zoom: 1.6 },   // nhân vật chính (bên phải theo prompt)
  { name: "sky", cx: 0.55, cy: 0.25, zoom: 1.5 },      // bầu trời / ánh sáng
  { name: "lower", cx: 0.6, cy: 0.75, zoom: 1.5 },     // mặt đất / con đường
  { name: "far", cx: 0.35, cy: 0.5, zoom: 1.4 },       // hậu cảnh bên trái
  { name: "wide", cx: 0.5, cy: 0.5, zoom: 1.15 },      // gần toàn cảnh
];
// bố cục căn giữa: prompt chừa vùng giữa, chủ thể thấp / sát hai mép
const CROPS_CENTER = [
  { name: "subject", cx: 0.5, cy: 0.7, zoom: 1.5 },    // chủ thể ở phần dưới
  { name: "sky", cx: 0.5, cy: 0.28, zoom: 1.5 },       // bầu trời / ánh sáng
  { name: "left", cx: 0.28, cy: 0.55, zoom: 1.5 },     // mép trái
  { name: "right", cx: 0.72, cy: 0.55, zoom: 1.5 },    // mép phải
  { name: "wide", cx: 0.5, cy: 0.5, zoom: 1.15 },      // gần toàn cảnh
];

// Nền SLIDE TỰA — một kiểu duy nhất cho mọi slide tựa (mục, Kinh Thánh, thánh ca, ảnh đặc trưng giữa):
//   căn giữa (co-dien): mờ nhẹ cả ảnh (center.titleBlur) + tối nhẹ hình elip sau khối chữ
//   căn trái (hien-dai): mờ + tối nhẹ dần bên trái, rõ bên phải
async function titleCard(base, file, bgCfg, centered) {
  if (centered) return centerFade(base, file, bgCfg, bgCfg.center?.titleBlur ?? 2);
  return leftFade(base, file, bgCfg);
}

async function cropOf(base, c) {
  const w = Math.round(W / c.zoom), h = Math.round(H / c.zoom);
  const left = Math.min(W - w, Math.max(0, Math.round(c.cx * W - w / 2)));
  const top = Math.min(H - h, Math.max(0, Math.round(c.cy * H - h / 2)));
  return sharp(base).extract({ left, top, width: w, height: h }).resize(W, H).png().toBuffer();
}

async function makeVariants(srcPath, outDir, bgCfg, palette, layout = "left") {
  const centered = layout === "center";
  fs.mkdirSync(outDir, { recursive: true });
  const usingPlaceholder = !srcPath || !fs.existsSync(srcPath);
  const base = usingPlaceholder
    ? await sharp(placeholderSvg(palette)).png().toBuffer()
    : await sharp(srcPath).resize(W, H, { fit: "cover" }).png().toBuffer();
  const T = bgCfg.targetLuminance || {};
  const f = (n) => path.join(outDir, n);

  // head = nền slide tựa (titleCard); title = mờ đều + tối (slide câu gốc, bài giảng/kết của hien-dai); content = slide lời
  const out = { opening: f("bg-opening.jpg"), openingRaw: null, head: f("bg-head.jpg"), title: f("bg-title.jpg"), content: f("bg-content.jpg"), crops: [] };
  if (!usingPlaceholder) {
    out.openingRaw = f("bg-opening-raw.jpg");
    await sharp(base).jpeg({ quality: 94 }).toFile(out.openingRaw);
  }
  if (centered) await centerFade(base, out.opening, bgCfg);
  else await leftFade(base, out.opening, bgCfg);
  await titleCard(base, out.head, bgCfg, centered);
  await blurDark(base, out.title, bgCfg.title, T.title ?? 0.18, bgCfg.wash);
  await blurDark(base, out.content, bgCfg.content, T.content ?? 0.13, bgCfg.wash);
  // slide tĩnh (giờ cầu nguyện): rất mờ, tối ~85% — chỉ còn thấp thoáng màu chủ đề

  // khung riêng cho từng bài hát: head (slide tựa, cùng kiểu titleCard), title, content
  for (const [i, c] of (centered ? CROPS_CENTER : CROPS_LEFT).entries()) {
    const cb = await cropOf(base, c);
    const v = { name: c.name, head: f(`bg-${i}-head.jpg`), title: f(`bg-${i}-title.jpg`), content: f(`bg-${i}-content.jpg`) };
    await titleCard(cb, v.head, bgCfg, centered);
    await blurDark(cb, v.title, bgCfg.title, T.title ?? 0.18, bgCfg.wash);
    // khung cắt ít chi tiết hơn → làm mờ nhẹ hơn một chút để vẫn nhận ra hình
    await blurDark(cb, v.content, { ...bgCfg.content, blur: Math.max(8, bgCfg.content.blur * 0.7) }, T.content ?? 0.13, bgCfg.wash);
    out.crops.push(v);
  }
  return { ...out, usingPlaceholder };
}

// Nền cho slide đặc trưng từ ảnh người dùng (assets/backgrounds/...): làm tối phía đặt chữ, giữ ảnh rõ phía còn lại.
//   side: left | right | center   (center → cùng kiểu nền slide tựa căn giữa: titleCard)
async function makeSpecial(srcPath, outFile, side, bgCfg) {
  if (fs.existsSync(outFile) && fs.statSync(outFile).mtimeMs > fs.statSync(srcPath).mtimeMs) return outFile; // đã có, ảnh gốc không đổi
  const base = await sharp(srcPath).resize(W, H, { fit: "cover" }).png().toBuffer();
  if (side === "center") {
    await titleCard(base, outFile, bgCfg, true);
  } else if (side === "right") {
    const tmp = outFile + ".tmp.jpg";
    await leftFade(await sharp(base).flop().png().toBuffer(), tmp, bgCfg);
    await sharp(tmp).flop().jpeg({ quality: 90 }).toFile(outFile);
    fs.unlinkSync(tmp);
  } else {
    await leftFade(base, outFile, bgCfg);
  }
  return outFile;
}

module.exports = { makeVariants, makeSpecial };
