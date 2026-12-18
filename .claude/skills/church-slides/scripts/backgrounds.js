// Tạo 3 biến thể nền từ 1 ảnh chủ đề: opening (gradient tối bên trái), title (mờ vừa), content (mờ mạnh + tối).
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

function leftGradientSvg(stop, darkness) {
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="black" stop-opacity="${darkness}"/>
      <stop offset="${stop * 0.7}" stop-color="black" stop-opacity="${darkness * 0.85}"/>
      <stop offset="${stop}" stop-color="black" stop-opacity="0"/>
    </linearGradient></defs>
    <rect width="100%" height="100%" fill="url(#g)"/></svg>`);
}

function leftMaskSvg(stop) {
  // vùng bên trái mờ (blur) nhạt dần sang phải
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    <defs><linearGradient id="m" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="white" stop-opacity="1"/>
      <stop offset="${stop * 0.75}" stop-color="white" stop-opacity="0.9"/>
      <stop offset="${stop}" stop-color="white" stop-opacity="0"/>
    </linearGradient></defs>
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

// Ảnh gốc + phần trái mờ/tối dần (slide mở đầu, slide tựa bài hát chia đôi)
async function leftFade(base, file, bgCfg, stop) {
  const o = { ...bgCfg.opening, gradientStop: stop ?? bgCfg.opening.gradientStop };
  const Lleft = await lum(base, { left: 0, top: 0, width: Math.round(W * o.gradientStop), height: H });
  o.gradientDarkness = need(Lleft, bgCfg.targetLuminance?.opening ?? 0.16, o.gradientDarkness);
  const blurredLeft = await sharp(await sharp(base).blur(10).png().toBuffer())
    .composite([{ input: leftMaskSvg(o.gradientStop), blend: "dest-in" }]).png().toBuffer();
  await sharp(base)
    .composite([{ input: blurredLeft }, { input: leftGradientSvg(o.gradientStop, o.gradientDarkness) }])
    .jpeg({ quality: 90 }).toFile(file);
}

// Ảnh làm mờ + phủ tối (slide tựa / slide nội dung)
async function blurDark(base, file, c, target) {
  const darken = need(await lum(base), target, c.darken);
  const blurredImg = await sharp(base).blur(c.blur).png().toBuffer();
  await sharp(blurredImg).composite([darkRect(darken)]).jpeg({ quality: 88 }).toFile(file);
}

// Các khung cắt từ ảnh chủ đề — mỗi bài hát dùng một khung để đổi cảm giác mà vẫn cùng chủ đề.
// [tâm x, tâm y] theo tỉ lệ ảnh; zoom = phóng to bao nhiêu lần.
const CROPS = [
  { name: "subject", cx: 0.72, cy: 0.5, zoom: 1.6 },   // nhân vật chính (bên phải theo prompt)
  { name: "sky", cx: 0.55, cy: 0.25, zoom: 1.5 },      // bầu trời / ánh sáng
  { name: "lower", cx: 0.6, cy: 0.75, zoom: 1.5 },     // mặt đất / con đường
  { name: "far", cx: 0.35, cy: 0.5, zoom: 1.4 },       // hậu cảnh bên trái
  { name: "wide", cx: 0.5, cy: 0.5, zoom: 1.15 },      // gần toàn cảnh
];

async function cropOf(base, c) {
  const w = Math.round(W / c.zoom), h = Math.round(H / c.zoom);
  const left = Math.min(W - w, Math.max(0, Math.round(c.cx * W - w / 2)));
  const top = Math.min(H - h, Math.max(0, Math.round(c.cy * H - h / 2)));
  return sharp(base).extract({ left, top, width: w, height: h }).resize(W, H).png().toBuffer();
}

async function makeVariants(srcPath, outDir, bgCfg, palette) {
  fs.mkdirSync(outDir, { recursive: true });
  const usingPlaceholder = !srcPath || !fs.existsSync(srcPath);
  const base = usingPlaceholder
    ? await sharp(placeholderSvg(palette)).png().toBuffer()
    : await sharp(srcPath).resize(W, H, { fit: "cover" }).png().toBuffer();
  const T = bgCfg.targetLuminance || {};
  const f = (n) => path.join(outDir, n);

  const out = { opening: f("bg-opening.jpg"), openingRaw: null, title: f("bg-title.jpg"), content: f("bg-content.jpg"), crops: [] };
  if (!usingPlaceholder) {
    out.openingRaw = f("bg-opening-raw.jpg");
    await sharp(base).jpeg({ quality: 94 }).toFile(out.openingRaw);
  }
  await leftFade(base, out.opening, bgCfg);
  await blurDark(base, out.title, bgCfg.title, T.title ?? 0.18);
  await blurDark(base, out.content, bgCfg.content, T.content ?? 0.13);
  // slide tĩnh (giờ cầu nguyện): rất mờ, tối ~85% — chỉ còn thấp thoáng màu chủ đề

  // khung riêng cho từng bài hát: songTitle (chia đôi: chữ trái, ảnh rõ phải), title, content
  for (const [i, c] of CROPS.entries()) {
    const cb = await cropOf(base, c);
    const v = { name: c.name, songTitle: f(`bg-${i}-songtitle.jpg`), title: f(`bg-${i}-title.jpg`), content: f(`bg-${i}-content.jpg`) };
    await leftFade(cb, v.songTitle, bgCfg, 0.74);  // vùng tối phủ hết khối chữ (~52% bề ngang)
    await blurDark(cb, v.title, bgCfg.title, T.title ?? 0.18);
    // khung cắt ít chi tiết hơn → làm mờ nhẹ hơn một chút để vẫn nhận ra hình
    await blurDark(cb, v.content, { ...bgCfg.content, blur: Math.max(8, bgCfg.content.blur * 0.7) }, T.content ?? 0.13);
    out.crops.push(v);
  }
  return { ...out, usingPlaceholder };
}

// Nền cho slide đặc trưng từ ảnh người dùng (assets/backgrounds/...): làm tối phía đặt chữ, giữ ảnh rõ phía còn lại.
//   side: left | right | center
async function makeSpecial(srcPath, outFile, side, bgCfg) {
  if (fs.existsSync(outFile) && fs.statSync(outFile).mtimeMs > fs.statSync(srcPath).mtimeMs) return outFile; // đã có, ảnh gốc không đổi
  const base = await sharp(srcPath).resize(W, H, { fit: "cover" }).png().toBuffer();
  const T = bgCfg.targetLuminance || {};
  if (side === "center") {
    // làm mờ nhẹ + tối vừa → vẫn nhận ra ảnh, chữ ở giữa đủ tương phản
    await blurDark(base, outFile, { blur: 3, darken: bgCfg.title.darken }, T.title ?? 0.18);
  } else if (side === "right") {
    const tmp = outFile + ".tmp.jpg";
    await leftFade(await sharp(base).flop().png().toBuffer(), tmp, bgCfg, 0.74);
    await sharp(tmp).flop().jpeg({ quality: 90 }).toFile(outFile);
    fs.unlinkSync(tmp);
  } else {
    await leftFade(base, outFile, bgCfg, 0.74);
  }
  return outFile;
}

module.exports = { makeVariants, makeSpecial };
