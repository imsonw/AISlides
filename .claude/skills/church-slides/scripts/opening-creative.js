// Slide mở đầu của phong cách "sáng tạo": nền theo kiểu + dàn chữ kiểu áp phích (xem opening-styles.js).
// Mọi chữ là khung chữ thật, sửa được trong PowerPoint. build.js truyền vào các hàm đo/vẽ (T) để không lặp lại logic.
const fs = require("fs");
const path = require("path");
const sharp = require("sharp");

const PX = 1920, PY = 1080;
const rgb = (hex) => { const n = parseInt(hex, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const relLum = (hex) => {
  const [r, g, b] = rgb(hex).map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => { const [x, y] = [relLum(a), relLum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

/** Màu của kiểu, lấy màu nền / màu nhấn người dùng chọn thay vào khi vẫn đủ tương phản. */
function colorsOf(style, palette = {}) {
  const c = { ...style.colors };
  if (style.layout === "frame") return c; // mảng màu là linh hồn của kiểu → giữ màu riêng
  const ok = (hex, bg, min) => /^[0-9a-f]{6}$/i.test(hex || "") && contrast(hex, bg) >= min;
  if (style.tone === "light") {
    if (ok(palette.base, c.paper, 8)) { // màu nền đậm của bảng màu → chữ chính và dải đáy
      if (c.theme === c.ink) c.theme = palette.base;
      if (c.theme2 === c.ink) c.theme2 = palette.base;
      c.ink = palette.base;
      if (c.band) c.band = palette.base;
    }
    if (c.band && ok(palette.accent, c.band, 5)) c.bandLabel = palette.accent;
  } else {
    if (ok("FFFFFF", palette.base || "FFFFFF", 11)) c.paper = palette.base;
    if (ok(palette.accent, c.paper, 6)) c.theme2 = palette.accent;
  }
  return c;
}

/**
 * Các slide SAU slide mở đầu (tựa, lời hát, Kinh Thánh…) dùng cùng màu giấy, màu chữ và font tựa với slide mở đầu.
 * Trả về { light, wash, palette, heading }: wash = màu phủ lên ảnh (thay cho phủ đen), palette = màu thay cho bảng màu chung.
 * Web có bản cùng quy tắc ở web/src/utils/followPalette.ts (test kiểm tra hai bên khớp).
 */
function followLook(style, c) {
  const on = (k) => contrast(k, c.paper);
  const text = on(c.theme) > on(c.ink) ? c.theme : c.ink; // màu dễ đọc nhất làm chữ chính
  // màu nhấn: đủ tương phản với giấy và khác hẳn màu chữ
  const accent = [c.theme2, c.theme, c.soft].find((k) => on(k) >= 4.5 && on(text) / on(k) >= 1.2) || c.soft;
  return {
    light: style.tone === "light", wash: c.paper,
    palette: { text, ivory: text, accent, response: accent, muted: c.soft, base: c.paper },
    // chữ viết tay chỉ hợp dòng chủ đề ngắn ở slide mở đầu
    heading: style.fonts.theme === "Pacifico" ? style.fonts.label : style.fonts.theme,
  };
}

/** Cổ điển / Hiện đại: "kiểu" tối giản từ bảng màu chương trình, chỉ để dựng slide chủ đề. */
function plainStyle(palette, heading, label) {
  return {
    style: { tone: "dark", layout: "plain", fonts: { theme: heading, text: "Be Vietnam Pro", label } },
    colors: { paper: palette.base, ink: palette.text, theme: palette.accent, theme2: palette.ivory, soft: palette.muted, line: palette.accent },
  };
}

// ---------- nền ----------
const svg = (body) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${PX}" height="${PY}" viewBox="0 0 ${PX} ${PY}">${body}</svg>`);

// chưa có ảnh: vẽ sẵn một nền đơn giản đúng chất của kiểu (vẫn báo thiếu ảnh)
function placeholder(style, c) {
  const P = `#${c.paper}`;
  if (style.layout === "night") {
    const stars = Array.from({ length: 46 }, (_, i) => `<circle cx="${(i * 397) % PX}" cy="${(i * 173) % 560}" r="${1 + (i % 3) * 0.7}" fill="#F3E3C3" opacity="${0.35 + (i % 4) * 0.15}"/>`).join("");
    return svg(`<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${P}"/><stop offset=".55" stop-color="${P}"/><stop offset="1" stop-color="#C79A5B"/></linearGradient>
      <linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFE9B8" stop-opacity=".75"/><stop offset="1" stop-color="#FFE9B8" stop-opacity=".12"/></linearGradient></defs>
      <rect width="100%" height="100%" fill="url(#g)"/>${stars}<path d="M1450 330L1330 900H1570Z" fill="url(#b)"/>
      <path d="M1450 255l9 62 60 13-60 13-9 80-9-80-60-13 60-13z" fill="#FFF1CF"/>
      <path d="M0 860Q420 740 900 850T1920 800V1080H0Z" fill="${P}" opacity=".55"/><path d="M0 960Q500 860 1000 930T1920 880V1080H0Z" fill="${P}"/>`);
  }
  if (style.layout === "centre") {
    const rim = [["#C9A15A", 0], ["#8FA58A", 45], ["#B5633C", 95]].reverse();
    return svg(`<defs><filter id="s" x="-10%" y="-10%" width="120%" height="120%"><feDropShadow dx="0" dy="6" stdDeviation="9" flood-opacity=".28"/></filter></defs><rect width="100%" height="100%" fill="${P}"/>
      ${rim.map(([f, d]) => `<g filter="url(#s)" fill="${f}"><path d="M0 0H${250 - d * 1.6}Q${330 - d * 1.6} 300 ${220 - d * 1.5} 560T${300 - d * 1.6} 1080H0Z"/><path d="M1920 0H${1670 + d * 1.6}Q${1590 + d * 1.6} 330 ${1700 + d * 1.5} 600T${1620 + d * 1.6} 1080H1920Z"/><path d="M0 1080V${985 + d * 0.7}Q480 ${950 + d * 0.7} 960 ${1010 + d * 0.5}T1920 ${980 + d * 0.7}V1080Z"/></g>`).reverse().join("")}`);
  }
  if (style.layout === "airy") {
    const blob = (x, y, rx, ry, f, o) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${f}" opacity="${o}"/>`;
    return svg(`<defs><filter id="w" x="-30%" y="-30%" width="160%" height="160%"><feTurbulence type="fractalNoise" baseFrequency=".008" numOctaves="4" seed="4"/><feDisplacementMap in="SourceGraphic" scale="150"/><feGaussianBlur stdDeviation="9"/></filter></defs><rect width="100%" height="100%" fill="${P}"/>
      <g filter="url(#w)">${blob(1560, 300, 420, 250, "#A9CBDD", 0.7)}${blob(1720, 420, 260, 170, "#F2C3A0", 0.65)}${blob(1500, 760, 480, 150, "#A8BE9C", 0.75)}${blob(1740, 860, 380, 150, "#7F9F86", 0.6)}${blob(1420, 900, 330, 80, "#D9B26B", 0.5)}</g>`);
  }
  return svg(`<rect width="100%" height="100%" fill="${P}"/><g fill="none" stroke-width="95">
    <circle cx="1540" cy="260" r="430" stroke="#CFE0DB"/><circle cx="1540" cy="260" r="560" stroke="#EFD9A6" opacity=".6"/></g>
    <circle cx="1540" cy="260" r="330" fill="#F0B84B"/><circle cx="1470" cy="215" r="250" fill="#F8DC98"/>
    ${[0, 1, 2, 3, 4, 5].map((i) => `<path d="M1540 560L${1130 + i * 160} 1080H${1200 + i * 160}Z" fill="#F2CC74" opacity="${0.5 - i * 0.04}"/>`).join("")}
    <path d="M960 1080Q1400 760 1920 700V1080Z" fill="#7FA79B"/><path d="M1120 1080Q1500 860 1920 820V1080Z" fill="#${c.ink}"/>`);
}

// ---------- kiểu ảnh trong khung (opening-frames.json) ----------
const colorize = (s, c) => String(s || "").replace(/\{(\w+)\}/g, (_, k) => c[k]);
// chưa có ảnh: mảng chuyển màu ấm trong khung (vẫn báo thiếu ảnh)
const framePlaceholder = (w, h, c) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 100 100" preserveAspectRatio="none"><linearGradient id="g" x1="0" y1="0" x2=".5" y2="1"><stop offset="0" stop-color="#F3D9A4"/><stop offset=".5" stop-color="#D98F4E"/><stop offset="1" stop-color="#${c.band || c.chip}"/></linearGradient><rect width="100" height="100" fill="url(#g)"/><circle cx="50" cy="42" r="17" fill="#FFF3D0" opacity=".85"/></svg>`);

async function frameBackground(src, file, style, c) {
  const layers = [], full = !style.photo;
  let base = sharp({ create: { width: PX, height: PY, channels: 3, background: `#${c.paper}` } });
  if (full && src) base = sharp(src).resize(PX, PY, { fit: "cover" }).removeAlpha();
  else if (style.photo?.backdrop && src) {
    // nền là chính ảnh đó, nhòe và phủ gần trắng
    const soft = await sharp(src).resize(PX, PY, { fit: "cover" }).removeAlpha().blur(28).png().toBuffer();
    base = sharp(soft).composite([{ input: svg(`<rect width="100%" height="100%" fill="#${c.paper}" opacity="${style.photo.backdrop}"/>`) }]);
  }
  if (style.under && !(full && src)) layers.push({ input: svg(colorize(style.under, c)) });
  if (!full) {
    const [x, y, w, h] = style.photo.box;
    // khung hẹp hơn ảnh → cắt quanh vùng nổi bật nhất, không cắt cứng ở giữa
    let pic = sharp(src || framePlaceholder(w, h, c)).resize(w, h, { fit: "cover", position: sharp.strategy.attention }).removeAlpha();
    if (style.photo.tint) pic = sharp(await pic.modulate({ saturation: 0.45 }).toBuffer()).composite([{ input: { create: { width: w, height: h, channels: 3, background: `#${style.photo.tint}` } }, blend: "multiply" }]);
    let input = await pic.png().toBuffer();
    if (style.photo.mask) {
      const mask = await sharp(svg(style.photo.mask)).extract({ left: x, top: y, width: w, height: h }).png().toBuffer();
      input = await sharp(input).ensureAlpha().composite([{ input: mask, blend: "dest-in" }]).png().toBuffer();
    }
    layers.push({ input, left: x, top: y });
  }
  let flat = await sharp(await base.png().toBuffer()).composite(layers).png().toBuffer();
  if (style.veils) {
    const defs = [], rects = [];
    for (const [i, v] of style.veils.entries()) {
      const a = await veilStrength(flat, style, c, ...v.area);
      defs.push(`<linearGradient id="v${i}" x1="0" y1="0" x2="${v.dir === "x" ? 1 : 0}" y2="${v.dir === "y" ? 1 : 0}">${v.stops.map(([o, k]) => `<stop offset="${o}" stop-color="#${c.paper}" stop-opacity="${(a * k).toFixed(3)}"/>`).join("")}</linearGradient>`);
      rects.push(`<rect width="100%" height="100%" fill="url(#v${i})"/>`);
    }
    flat = await sharp(flat).composite([{ input: svg(`<defs>${defs.join("")}</defs>${rects.join("")}`) }]).png().toBuffer();
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  await sharp(flat).composite(style.over ? [{ input: svg(colorize(style.over, c)) }] : []).jpeg({ quality: 93 }).toFile(file);
  return file;
}

/** Cần phủ màu giấy đậm bao nhiêu (0–0.93) để chữ đọc được trên vùng ảnh này (toạ độ theo tỉ lệ khung). */
async function veilStrength(img, style, c, x, y, w, h) {
  const [r, g, b] = rgb(c.paper), paperL = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  const { channels: k } = await sharp(await sharp(img).extract({ left: Math.round(x * PX), top: Math.round(y * PY), width: Math.round(w * PX), height: Math.round(h * PY) }).toBuffer()).stats();
  const L = (0.2126 * k[0].mean + 0.7152 * k[1].mean + 0.0722 * k[2].mean) / 255;
  const sd = Math.max(...k.slice(0, 3).map((q) => q.stdev)) / 255;
  const dark = Math.max(0.17, paperL + 0.03); // nền màu (xanh trời…) vốn sáng hơn nền đêm
  const off = style.tone === "light" ? (0.86 - L) / Math.max(0.05, paperL - L) : (L - dark) / Math.max(0.05, L - paperL);
  return Math.min(0.93, Math.max(0, off, (sd - 0.05) * 3.2));
}

/**
 * Nền slide mở đầu: giữ trọn ảnh, chỉ phủ màu giấy (kem / xanh đêm) sau khối chữ — ảnh càng rối hoặc sai tông
 * thì phủ càng đậm, ảnh vẽ đúng prompt thì gần như không phủ.
 */
async function openingBackground(src, file, style, c) {
  if (style.layout === "frame") return frameBackground(src, file, style, c);
  const base = await sharp(src || placeholder(style, c)).resize(PX, PY, { fit: "cover" }).removeAlpha().png().toBuffer();
  const strength = (x, y, w, h) => veilStrength(base, style, c, x, y, w, h);
  const stop = (o, a) => `<stop offset="${o}" stop-color="#${c.paper}" stop-opacity="${a.toFixed(3)}"/>`;
  const defs = [], rects = [];
  const add = (def) => { defs.push(def); rects.push(`<rect width="100%" height="100%" fill="url(#g${defs.length})"/>`); };
  if (style.layout === "centre") {
    const a = await strength(0.2, 0.06, 0.6, 0.86);
    add(`<radialGradient id="g1" cx=".5" cy=".5" r=".5" gradientTransform="translate(.5 .5) scale(1.12 1.3) translate(-.5 -.5)">${stop(0, a)}${stop(0.68, a)}${stop(1, 0)}</radialGradient>`);
  } else {
    const a = await strength(0.02, 0.04, 0.53, 0.8);
    add(`<linearGradient id="g1">${stop(0, a)}${stop(0.52, a)}${stop(0.74, 0)}</linearGradient>`);
    if (style.layout === "night") {
      const t = await strength(0.56, 0.02, 0.42, 0.18), d = await strength(0, 0.88, 1, 0.12);
      add(`<linearGradient id="g2" x1="0" y1="0" x2="0" y2="1">${stop(0, t)}${stop(0.17, t)}${stop(0.32, 0)}${stop(0.76, 0)}${stop(0.89, d)}${stop(1, d)}</linearGradient>`);
    }
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  await sharp(base).composite([{ input: svg(`<defs>${defs.join("")}</defs>${rects.join("")}`) }]).jpeg({ quality: 93 }).toFile(file);
  return file;
}

/** Tiêu chuẩn của nền đặt được nội dung bài giảng: chữ tương phản ít nhất CALM.contrast ở MỌI điểm, sáng tối chênh nhau không quá CALM.spread. */
const CALM = { contrast: 7, spread: 0.09 };

/** Đo nền (thu nhỏ còn 480×270) khi phủ thêm màu giấy độ đậm a: { contrast thấp nhất với chữ, spread sáng tối }. */
async function measureCalm(img, c, a = 0) {
  const { data } = await sharp(img).resize(480, 270, { fit: "fill" }).removeAlpha().toColourspace("srgb").raw().toBuffer({ resolveWithObject: true });
  const p = rgb(c.paper);
  let low = Infinity, min = 1, max = 0;
  for (let i = 0; i < data.length; i += 3) {
    const q = [0, 1, 2].map((k) => Math.round(data[i + k] * (1 - a) + p[k] * a));
    const L = (0.2126 * q[0] + 0.7152 * q[1] + 0.0722 * q[2]) / 255;
    min = Math.min(min, L); max = Math.max(max, L);
    low = Math.min(low, contrast(c.ink, q.map((v) => v.toString(16).padStart(2, "0")).join("")));
  }
  return { contrast: low, spread: max - min };
}

/**
 * Nền "slide chủ đề" (ngay sau slide mở đầu): chính nền slide mở đầu, phủ màu giấy vừa đủ đạt chuẩn CALM,
 * để người dùng đặt nội dung bài giảng ở bất cứ đâu mà không rối; ảnh chỉ còn là hình chìm (chỉ nhòe nhẹ cho mất chi tiết vụn: nhòe nhiều thì hình thành vết lem).
 */
async function themeBackground(openingFile, file, style, c) {
  const soft = await sharp(openingFile).resize(PX, PY, { fit: "cover" }).removeAlpha().blur(2.5).png().toBuffer();
  const need = Math.min(CALM.contrast, contrast(c.ink, c.paper) * 0.92);
  let a = 0.6;
  for (; a < 0.95; a += 0.02) {
    const m = await measureCalm(soft, c, a);
    if (m.contrast >= need && m.spread <= CALM.spread - 0.01) break;
  }
  const top = Math.max(0.88, a);
  const stop = (o, k) => `<stop offset="${o}" stop-color="#${c.paper}" stop-opacity="${k.toFixed(3)}"/>`;
  await sharp(soft).composite([{ input: svg(`<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">${stop(0, top)}${stop(0.2, top)}${stop(0.36, a)}${stop(1, a)}</linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/>`) }]).jpeg({ quality: 96, chromaSubsampling: "4:4:4" }).toFile(file);
  return file;
}

/**
 * Ảnh tông sáng (giấy kem, trắng) dùng tiếp cho các slide chữ trắng: nhuộm sang màu đậm của kiểu,
 * để slide tựa là "bản đêm" cùng tranh, không phải ảnh sáng bị phủ xám. Ảnh vốn đã tối thì giữ nguyên.
 */
async function deepVersion(src, file, style, c) {
  const base = await sharp(src).resize(PX, PY, { fit: "cover" }).removeAlpha().toColourspace("srgb").png().toBuffer();
  const { channels: k } = await sharp(base).stats();
  if ((0.2126 * k[0].mean + 0.7152 * k[1].mean + 0.0722 * k[2].mean) / 255 < 0.5) return src;
  const [r, g, b] = rgb(c.band || (style.tone === "dark" ? c.paper : c.ink)).map((v) => Math.round(v + (255 - v) * 0.14));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  await sharp(base).composite([{ input: { create: { width: PX, height: PY, channels: 3, background: { r, g, b } } }, blend: "multiply" }]).jpeg({ quality: 93 }).toFile(file);
  return file;
}

// ---------- chữ ----------
const DAYS = ["Chúa nhật", "Thứ hai", "Thứ ba", "Thứ tư", "Thứ năm", "Thứ sáu", "Thứ bảy"];
function dateVi(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || "");
  if (!m) return "";
  return `${DAYS[new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay()]}, ngày ${+m[3]} tháng ${+m[2]} năm ${m[1]}`;
}

// chiều cao một dòng (em) đủ cho dấu tiếng Việt chữ HOA và chữ thường
const LEAD_CAPS = { "Cormorant Garamond": 1.06, "Playfair Display": 1.3, Anton: 1.36, Pacifico: 1.6 };
// font chỉ có một độ đậm → không đặt bold
const boldOf = (font) => !["Anton", "Pacifico"].includes(font);
const LEAD_TEXT = { "Cormorant Garamond": 1.12, "Playfair Display": 1.34 };

/**
 * Chủ đề kiểu áp phích: chia 1–3 dòng, mỗi dòng phóng to cho đầy bề ngang (dòng ngắn thành dòng lớn),
 * không tách từ ghép / tên riêng, ưu tiên dòng đầu nổi nhất. Trả về [{ t, pt }] vừa chiều cao maxH.
 */
// chữ viết tay không đọc được khi toàn HOA → "ĐẶC TÍNH" thành "Đặc Tính" (viết hoa từng từ nên "Chúa" không bị viết thường)
const titleCase = (t) => t.toLocaleLowerCase("vi").replace(/(^|[\s“"(-])(\p{L})/gu, (_, a, b) => a + b.toLocaleUpperCase("vi"));
function themeLines(theme, w, maxH, fonts, cap, T, scriptFirst = false) {
  // fonts: một font, hoặc [font dòng đầu, font các dòng sau]
  const pair = [].concat(fonts), font = pair[0], fontAt = (i) => pair[Math.min(i, pair.length - 1)];
  const text = theme.toLocaleUpperCase("vi"), original = (theme === text ? titleCase(theme) : theme).split(/\s+/).filter(Boolean);
  const units = T.tokens(text, T.cpl(w, 40, "headingCaps", font)).map((g) => g.words.join(" "));
  const leadAt = (i) => LEAD_CAPS[fontAt(i)] || 1.25;
  // dòng đầu chữ viết tay: giữ hoa/thường như người dùng gõ
  const shown = (t, i) => (i === 0 && scriptFirst ? original.slice(0, t.split(" ").length).join(" ") : t);
  const width1 = (t, i) => T.Mz.width(shown(t, i), fontAt(i), 100, { bold: boldOf(fontAt(i)) }) / 100;
  let best = null;
  const consider = (lines) => {
    let pts = lines.map((l, i) => Math.min(cap, (w - 0.25) / width1(l, i)));
    const low = Math.min(...pts);
    pts = pts.map((p) => Math.min(p, low * 2)); // chênh lệch vừa phải, đọc vẫn liền một câu
    const h = pts.reduce((a, p, i) => a + p * leadAt(i) / 72, 0);
    const k = Math.min(1, maxH / h);
    pts = pts.map((p) => Math.floor(p * k));
    let score = Math.min(...pts) * 1.6 + Math.max(...pts) * 0.5;
    lines.forEach((l, i) => { if (i < lines.length - 1 && T.isLead(l.split(" ").pop())) score -= 22; });
    if (lines.length > 1 && pts[0] >= Math.max(...pts)) score += 12;
    if (!best || score > best.score) best = { score, lines: lines.map((t, i) => ({ t: shown(t, i), pt: pts[i], font: fontAt(i), lead: leadAt(i) })) };
  };
  const n = units.length, join = (a, b) => units.slice(a, b).join(" ");
  consider([join(0, n)]);
  for (let i = 1; i < n; i++) {
    consider([join(0, i), join(i, n)]);
    for (let j = i + 1; j < n; j++) consider([join(0, i), join(i, j), join(j, n)]);
  }
  return best.lines;
}

/** Vẽ chữ slide mở đầu; data.strip = slide chủ đề (chỉ dải chủ đề + câu gốc trên cùng). T = { pres, text, Mz, cpl, balance, tokens, isLead, W, H, UP } */
function drawOpening(s, style, c, data, T) {
  const { pres, Mz, W, H } = T, F = style.fonts, data0 = data;
  // mỗi khối chữ một đối tượng bóng MỚI: pptxgenjs đổi đơn vị ngay trên đối tượng này, dùng chung là bóng văng xa dần
  const glow = () => (style.tone === "dark" ? { shadow: { type: "outer", angle: 90, blur: 8, offset: 1, color: "000000", opacity: 0.45 } } : {});
  const put = (t, o) => T.text(s, t, { margin: 0, valign: "middle", ...glow(), ...o });
  const spaced = (t, font, pt, sp, st = {}) => Mz.width(t, font, pt, st) + (t.length * sp) / 72;
  const fit = (t, font, pt, min, w, sp = 0, st = {}) => { while (pt > min && spaced(t, font, pt, sp, st) > w) pt -= 0.5; return pt; };
  const rule = (x, y, w, color) => s.addShape(pres.shapes.LINE, { x, y, w, h: 0, line: { color, width: 1 } });
  // chữ một dòng có hai vạch mảnh hai bên (căn giữa cột)
  const ruled = (t, x, y, w, h, o, color) => {
    put(t, { x, y, w, h, align: "center", ...o });
    const tw = spaced(t, o.fontFace, o.fontSize, o.charSpacing || 0, { bold: o.bold, italic: false }) + 0.35;
    const side = Math.min(1.2, (w - tw) / 2);
    if (side > 0.3) { rule(x + w / 2 - tw / 2 - side, y + h / 2, side, color); rule(x + w / 2 + tw / 2, y + h / 2, side, color); }
  };
  // logo + hệ phái + chi hội
  const church = (x, y, w, align, color) => {
    if (align === "right") align = "left";
    const a = data.denomination, b = T.UP(data.branch), logoW = data.logo ? 0.72 : 0, gap = data.logo ? 0.18 : 0;
    const avail = w - logoW - gap;
    const pa = fit(a, F.label, 13, 9, avail, 2, { bold: true }), pb = fit(b, F.label, 16, 10, avail, 3, { bold: true });
    const tw = Math.min(avail, Math.max(spaced(a, F.label, pa, 2, { bold: true }), spaced(b, F.label, pb, 3, { bold: true })) + 0.1);
    const x0 = align === "center" ? x + (w - logoW - gap - tw) / 2 : x;
    if (data.logo) {
      // logo có nền tối bên trong: đặt nguyên, không đổi màu
      s.addImage({ path: data.logo, x: x0, y, w: logoW, h: logoW, altText: "Logo Hội Thánh" });
    }
    put(a, { x: x0 + logoW + gap, y: y + 0.03, w: tw, h: 0.3, fontFace: F.label, fontSize: pa, bold: true, color, charSpacing: 2, align: "left" });
    put(b, { x: x0 + logoW + gap, y: y + 0.36, w: tw, h: 0.34, fontFace: F.label, fontSize: pb, bold: true, color, charSpacing: 3, align: "left" });
  };

  // nhãn ôm vừa chữ (viên thuốc, khối màu, khung viền), đặt theo căn lề của cột
  const chip = (t, { x, w, y, h, align, pt, font = F.label, sp = 1, ...o }) => {
    const tw = Math.min(w, spaced(t.split("\n").sort((a, b) => b.length - a.length)[0], font, pt, sp, { bold: true }) + 0.4);
    const cx = align === "center" ? x + (w - tw) / 2 : align === "right" ? x + w - tw : x;
    put(t, { x: cx, y, w: tw, h, align: "center", fontFace: font, fontSize: pt, bold: true, charSpacing: sp, shape: pres.shapes.RECTANGLE, shadow: undefined, ...o });
  };
  // tựa buổi lễ + ngày trong cột chữ của kiểu có khung
  const eventParts = (kind, evt, x, w, align, data) => {
    const pt = fit(evt, F.label, 18, 13, w - 0.4, 1, { bold: true });
    const two = spaced(evt, F.label, pt, 1, { bold: true }) > w - 0.4;
    const t = two ? T.balance(evt, T.cpl(w - 0.9, pt, "headingCaps", F.label)) : evt, h = two ? 0.76 : 0.46;
    const dateO = { fontFace: F.label, fontSize: 14, bold: true };
    const filled = kind === "chip" || kind === "chips";
    const style1 = filled ? { fill: { color: c.chip }, color: c.chipText } : { color: c.chipText, line: { color: c.chipText, width: 2 } };
    const out = [];
    if (kind === "plain" || kind === "underline") out.push({ h, draw: (y) => put(t, { x, y, w, h, fontFace: F.label, fontSize: pt, bold: true, charSpacing: 1, color: c.ink, align }) });
    else out.push({ h, draw: (y) => chip(t, { x, w, y, h, align, pt, ...style1 }) });
    if (data.date) {
      out.push({ h: kind === "chips" ? 0.08 : 0.03 });
      out.push({ h: 0.36, draw: (y, dh) => (kind === "chips" ? chip(data.date, { x, w, y, h: dh, align, pt: 13, sp: 0, ...style1 }) : put(data.date, { x, y, w, h: dh, align, color: c.soft, ...dateO })) });
    }
    if (kind === "underline") out.push({ h: 0.08, draw: (y) => rule(x, y + 0.03, w * 0.86, c.chip) });
    out.push({ h: 0.14 });
    return out;
  };
  const refPart = (kind, ref, x, w, align, pt, soft) => {
    const h = kind === "plain" ? 0.4 : 0.44;
    const o = kind === "pill" ? { fill: { color: c.chip }, color: c.chipText, shape: pres.shapes.ROUNDED_RECTANGLE, rectRadius: 0.08 } : { color: soft, line: { color: soft, width: 1.5 }, shape: pres.shapes.ROUNDED_RECTANGLE, rectRadius: 0.2 };
    return { h, draw: (y) => (kind === "plain" ? put(ref, { x, y, w, h, align, fontFace: F.label, fontSize: pt, bold: true, color: soft }) : chip(ref, { x, w, y, h, align, pt: pt - 1, sp: 0, ...o })) };
  };

  // khối giữa: [tựa buổi lễ · ngày] · CHỦ ĐỀ · câu gốc · tham chiếu — chủ đề nhận phần chiều cao còn lại
  const column = ({ x, w, top, bottom, align, withEvent, cap, verseMax, event, ref: refKind, quoteBox, rotate, ink = c.ink, soft = c.soft }, data = data0) => {
    const parts = [];
    const evt = T.UP(data.title || "");
    if (event && evt) parts.push(...eventParts(event, evt, x, w, align, data));
    else if (withEvent && evt) {
      let pt = fit(evt, F.label, 20, 13, w, 2, { bold: true });
      const two = spaced(evt, F.label, pt, 2, { bold: true }) > w;
      parts.push({ h: two ? 0.72 : 0.42, draw: (y, h) => put(two ? T.balance(evt, T.cpl(w - 0.6, pt, "headingCaps", F.label)) : evt, { x, y, w, h, fontFace: F.label, fontSize: pt, bold: true, color: c.ink, charSpacing: 2, align }) });
      if (data.date) parts.push({ h: 0.42, draw: (y, h) => put(data.date, { x, y, w, h, fontFace: "Playfair Display", fontSize: 17, italic: true, color: c.soft, align }) });
      parts.push({ h: 0.12 });
    }
    const themeAt = parts.length;
    // câu gốc: cỡ lớn nhất trong 25 → 17pt mà không quá 4 dòng; dài hơn thì chỉ ghi tham chiếu
    let quote = null;
    if (data.verse) {
      const big = verseMax || 22, min = big - 6;
      for (let pt = big; pt >= min && !quote; pt--) {
        const lines = T.balance(`“${data.verse}”`, T.cpl(w, pt, "body", F.text)).split("\n");
        if (lines.length <= (pt > min ? 3 : 4)) quote = { lines, pt };
      }
    }
    if (quote) {
      const lh = Math.round(quote.pt * (LEAD_TEXT[F.text] || 1.3)), h = (quote.lines.length * lh) / 72 + (quoteBox ? 0.3 : 0.06);
      const box = quoteBox ? { shape: pres.shapes.ROUNDED_RECTANGLE, rectRadius: 0.12, line: { color: soft, width: 1.25 } } : {};
      parts.push({ h: 0.16 }, { h, draw: (y) => put(quote.lines.join("\n"), { x, y, w, h, fontFace: F.text, fontSize: quote.pt, bold: F.text === "Cormorant Garamond", italic: Boolean(F.quoteItalic), color: ink, align, lineSpacing: lh, ...box }) });
    }
    if (data.ref && refKind && refKind !== "ruled") parts.push({ h: 0.12 }, refPart(refKind, data.ref, x, w, align, quote ? 16 : 19, soft));
    else if (data.ref) {
      const o = { fontFace: "Playfair Display", fontSize: quote ? 18 : 22, bold: true, color: c.soft };
      parts.push({ h: 0.1 }, { h: 0.42, draw: (y, h) => (align === "center" ? ruled(data.ref, x, y, w, h, o, c.soft) : put(data.ref, { x, y, w, h, align, ...o })) });
    }
    const rest = parts.reduce((a, p) => a + p.h, 0);
    // "Loạt bài: Tựa bài" → phần trước dấu hai chấm là dòng nhỏ phía trên
    const m = style.layout === "frame" ? /^(.{3,}?:)\s+(.+)$/.exec(data.theme || "") : null;
    const lead0 = m ? { h: 0.5, draw: (y, h) => put(m[1], { x, y, w, h, fontFace: F.label, fontSize: fit(m[1], F.label, 20, 13, w, 0, { bold: true }), bold: true, color: soft, align }) } : null;
    const main = m ? m[2] : data.theme;
    const lines = main ? themeLines(main, w, bottom - top - rest - (lead0?.h || 0), F.theme2 ? [F.theme, F.theme2] : F.theme, cap, T, F.scriptFirst) : [];
    if (lead0) parts.splice(themeAt, 0, lead0);
    parts.splice(themeAt + (lead0 ? 1 : 0), 0, ...lines.map((l, i) => ({
      h: (l.pt * l.lead) / 72,
      draw: (y, h) => put(l.t, { x: align === "left" ? x : align === "right" ? x - 0.2 : x - 0.1, y, w: w + 0.2, h, fontFace: l.font, fontSize: l.pt, bold: boldOf(l.font), color: i === 0 ? c.theme : c.theme2, align, lineSpacing: Math.round(l.pt * l.lead), ...(rotate ? { rotate: (360 + rotate) % 360 } : {}) }),
    })));
    const total = parts.reduce((a, p) => a + p.h, 0);
    let y = top + Math.max(0, (bottom - top - total) / 2);
    for (const p of parts) { p.draw?.(y, p.h); y += p.h; }
  };

  // người hướng dẫn / giảng: các cột đều nhau
  const people = ({ x, w, y, labelColor, nameColor, align, font, rules }) => {
    const n = data.people.length;
    if (!n) return;
    const cw = w / n;
    data.people.forEach(({ label, name: full }, i) => {
      let name = full;
      const bx = x + i * cw, bw = cw - 0.3, l = T.UP(label), big = font === "Cormorant Garamond" ? 24 : 19;
      const lp = fit(l, F.label, 12, 9, bw, 2, { bold: true });
      let np = fit(name, font, big, 13, bw, 0, { bold: true }), role = "";
      // "Mục sư A – Quản nhiệm Hội Thánh" dài quá → chức vụ xuống dòng riêng, tên giữ cỡ lớn
      const m = /^(.+?)\s+[–—-]\s+(.+)$/.exec(name);
      if (np < big * 0.8 && m) { role = m[2]; name = m[1]; np = fit(name, font, big, 13, bw, 0, { bold: true }); }
      const lo = { fontFace: F.label, fontSize: lp, bold: true, color: labelColor, charSpacing: 2 };
      if (rules) ruled(l, bx + 0.15, y, bw, 0.28, lo, labelColor); else put(l, { x: bx + (align === "center" ? 0.15 : 0), y, w: bw, h: 0.28, align, ...lo });
      put(name, { x: bx + (align === "center" ? 0.15 : 0), y: y + 0.29, w: bw, h: 0.42, fontFace: font, fontSize: np, bold: true, color: nameColor, align });
      if (role) put(role, { x: bx + (align === "center" ? 0.15 : 0), y: y + 0.69, w: bw, h: 0.28, fontFace: font, fontSize: fit(role, font, 15, 10, bw), italic: true, color: nameColor, align });
    });
  };
  const hasPeople = data.people.length > 0;

  // "Hướng dẫn: Chấp sự A" mỗi người một dòng; stack = nhãn trên, tên dưới, chức vụ dòng riêng
  const peopleLines = ({ x, w, y, align, stack, onBand }) => {
    const label = onBand ? c.bandLabel : c.soft, ink = onBand ? c.bandText : c.ink;
    if (!stack) {
      const lh = 0.4, y0 = (y ?? 7.12) - data.people.length * lh;
      const one = (p) => `${p.label}: ${p.name}`;
      const pt = Math.min(...data.people.map((p) => fit(one(p), F.label, 17, 11, w - 0.1, 0, { bold: true })));
      data.people.forEach((p, i) => put([{ text: `${p.label}: `, options: { color: label } }, { text: p.name, options: { color: ink } }], { x, y: y0 + i * lh, w, h: lh, align, fontFace: F.label, fontSize: pt, bold: true }));
      return y0;
    }
    for (const p of data.people) {
      const [name, role] = p.name.split(/\s+[–—-]\s+/);
      put(T.UP(p.label), { x, y, w, h: 0.36, align, fontFace: F.label, fontSize: 14, bold: true, charSpacing: 1, color: label });
      put(name, { x, y: y + 0.36, w, h: 0.4, align, fontFace: F.label, fontSize: fit(name, F.label, 18, 11, w, 0, { bold: true }), bold: true, color: ink });
      if (role) put(role, { x, y: y + 0.74, w, h: 0.32, align, fontFace: F.label, fontSize: fit(role, F.label, 14, 10, w), color: ink });
      y += role ? 1.4 : 1.1;
    }
    return H;
  };

  // slide chủ đề: chủ đề bên trái · vạch nhấn · câu gốc + tham chiếu bên phải. Dải này cố ý nhỏ (khoảng 1/6 slide):
  // người dùng cần phần còn lại trống để chiếu nội dung khác
  if (data.strip) {
    const top = 0.22, hasRight = Boolean(data.verse || data.ref), refH = data.ref ? 0.28 : 0;
    const x = 0.45, w = hasRight ? 3.5 : W - 0.9, vx = 4.45, vw = W - vx - 0.5;
    const m = /^(.{3,}?:)\s+(.+)$/.exec(data.theme || ""), leadH = m ? 0.26 : 0; // "Loạt bài: Tựa bài"
    let quote = null;
    if (data.verse) for (let pt = 18; pt >= 12 && !quote; pt--) {
      const lh = Math.round(pt * (LEAD_TEXT[F.text] || 1.3));
      const lines = T.balance(`“${data.verse}”`, T.cpl(vw, pt, "body", F.text)).split("\n");
      const h = (lines.length * lh) / 72 + 0.04;
      if (h + refH <= (pt > 14 ? 1 : 1.35)) quote = { lines, pt, lh, h };
    }
    const lines = data.theme ? themeLines(m ? m[2] : data.theme, w, 1 - leadH, F.theme2 ? [F.theme, F.theme2] : F.theme, 32, T, F.scriptFirst) : [];
    const th = leadH + lines.reduce((a, l) => a + (l.pt * l.lead) / 72, 0), qh = (quote ? quote.h + 0.02 : 0) + refH;
    const bh = Math.max(th, qh);
    let y = top + (bh - th) / 2;
    if (m) { put(m[1], { x, y, w, h: leadH, fontFace: F.label, fontSize: fit(m[1], F.label, 13, 10, w, 0, { bold: true }), bold: true, color: c.soft, align: "left" }); y += leadH; }
    lines.forEach((l, i) => {
      const h = (l.pt * l.lead) / 72;
      put(l.t, { x, y, w: w + 0.2, h, fontFace: l.font, fontSize: l.pt, bold: boldOf(l.font), color: i === 0 ? c.theme : c.theme2, align: "left", lineSpacing: Math.round(l.pt * l.lead) });
      y += h;
    });
    if (!hasRight) return;
    if (lines.length) s.addShape(pres.shapes.RECTANGLE, { x: vx - 0.25, y: top + 0.06, w: 0.04, h: bh - 0.12, fill: { color: c.line || followLook(style, c).palette.accent }, line: { type: "none" } });
    y = top + (bh - qh) / 2;
    if (quote) {
      put(quote.lines.join("\n"), { x: vx, y, w: vw, h: quote.h, fontFace: F.text, fontSize: quote.pt, bold: F.text === "Cormorant Garamond", italic: Boolean(F.quoteItalic), color: c.ink, align: "center", lineSpacing: quote.lh });
      y += quote.h + 0.02;
    }
    if (data.ref) put(`(${data.ref})`, { x: vx, y, w: vw, h: refH, fontFace: F.label, fontSize: quote ? 13 : 18, bold: true, color: c.soft, align: "center" });
    return;
  }

  if (style.layout === "frame") {
    const col = style.column, ch = style.church;
    church(ch.x, ch.y, ch.w, ch.align, c[ch.color || "ink"]);
    const top0 = hasPeople ? peopleLines(style.people) : 7.2;
    if (style.eventAt) {
      const e = style.eventAt, evt = T.UP(data.title || ""), pt = fit(evt, F.label, 18, 12, e.w, 0, { bold: true });
      if (evt) put(evt, { ...e, h: 0.36, fontFace: F.label, fontSize: pt, bold: true, color: c.ink });
      if (data.date) put(data.date, { ...e, y: e.y + 0.36, h: 0.34, fontFace: F.label, fontSize: 15, bold: true, color: c.soft });
    }
    column({ ...col, bottom: Math.min(col.bottom ?? 7.2, style.people.stack || style.people.onBand ? 7.2 : top0 - 0.15) }, col.verse === false ? { ...data, verse: "", ref: "" } : data);
    if (style.verseAt) column({ ...style.verseAt, cap: 40, ink: c.bandText, soft: c.bandLabel }, { ...data, title: "", theme: "" });
    return;
  }

  if (style.layout === "poster") {
    const bandH = hasPeople ? 1.08 : 0.22, x = 0.55, w = 6.95;
    s.addShape(pres.shapes.RECTANGLE, { x: 0, y: H - bandH, w: W, h: bandH, fill: { color: c.band }, line: { type: "none" } });
    s.addShape(pres.shapes.RECTANGLE, { x: 0, y: H - bandH - 0.03, w: W, h: 0.03, fill: { color: c.bandLabel }, line: { type: "none" } });
    church(x, 0.32, w, "center", c.ink);
    column({ x, w, top: 1.2, bottom: H - bandH - 0.2, align: "center", withEvent: true, cap: 118, verseMax: 26 });
    people({ x: 0.4, w: W - 0.8, y: H - bandH + 0.16, labelColor: c.bandLabel, nameColor: c.bandText, align: "center", font: "Cormorant Garamond", rules: true });
    if (data.people.length === 2) s.addShape(pres.shapes.STAR_4_POINT || "star4", { x: W / 2 - 0.17, y: H - bandH / 2 - 0.17, w: 0.34, h: 0.34, fill: { color: c.bandLabel }, line: { type: "none" } });
  } else if (style.layout === "night") {
    church(0.55, 0.38, 6.4, "left", c.ink);
    const rx = 7.35, rw = 5.5, evt = T.UP(data.title || "");
    const pt = fit(evt, F.label, 18, 13, rw, 2, { bold: true });
    const evtLines = spaced(evt, F.label, pt, 2, { bold: true }) > rw ? T.balance(evt, T.cpl(rw - 0.8, pt, "headingCaps", F.label)) : evt;
    const eh = evtLines.includes("\n") ? 0.66 : 0.38;
    if (evt) put(evtLines, { x: rx, y: 0.38, w: rw, h: eh, fontFace: F.label, fontSize: pt, bold: true, color: c.ink, charSpacing: 2, align: "center" });
    if (data.date) ruled(data.date, rx, 0.42 + eh, rw, 0.36, { fontFace: "Playfair Display", fontSize: 15, color: c.soft }, c.soft);
    column({ x: 0.6, w: 6.7, top: 1.45, bottom: hasPeople ? 6.2 : 6.9, align: "center", withEvent: false, cap: 104 });
    people({ x: 0.55, w: W - 0.95, y: 6.48, labelColor: c.theme2, nameColor: c.ink, align: "center", font: "Playfair Display" });
  } else if (style.layout === "centre") {
    const w = 7.7, x = (W - w) / 2;
    church(x, 0.42, w, "center", c.ink);
    column({ x, w, top: 1.3, bottom: hasPeople ? 5.6 : 6.6, align: "center", withEvent: true, cap: 96, verseMax: 19 });
    people({ x, w, y: 5.72, labelColor: c.soft, nameColor: c.ink, align: "center", font: "Playfair Display" });
  } else { // airy
    const x = 0.75, w = 6.7;
    church(x, 0.45, w, "left", c.ink);
    column({ x, w, top: 1.45, bottom: hasPeople ? 5.95 : 6.9, align: "left", withEvent: true, cap: 92, verseMax: 23 });
    if (hasPeople) rule(x, 6.1, w - 0.3, c.theme2);
    people({ x, w, y: 6.24, labelColor: c.soft, nameColor: c.ink, align: "left", font: "Cormorant Garamond" });
  }
}

module.exports = { colorsOf, followLook, plainStyle, openingBackground, themeBackground, measureCalm, CALM, deepVersion, drawOpening, dateVi, titleCase, themeLines, contrast };
