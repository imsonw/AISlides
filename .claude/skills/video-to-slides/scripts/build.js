#!/usr/bin/env node
// Dựng .pptx bài hát từ video: mỗi slide = 1 khung hình của video + 1 câu lời đã chốt.
//   node .claude/skills/video-to-slides/scripts/build.js <config.json>      (chạy từ thư mục gốc dự án)
// Cấu hình: xem SKILL.md và examples/nay-anh-thay-khong.json.
// Cần: ffmpeg, và sharp + pptxgenjs trong node_modules của dự án.
const path = require("path");
const fs = require("fs");
const { execFileSync } = require("child_process");
const req = require("module").createRequire(path.join(process.cwd(), "noop.js"));
const sharp = req("sharp");
const PptxGenJS = req("pptxgenjs");

const cfgPath = path.resolve(process.argv[2] || "");
if (!process.argv[2] || !fs.existsSync(cfgPath)) { console.error("Dùng: node build.js <config.json>"); process.exit(1); }
const cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
const rel = (p) => path.resolve(process.cwd(), p);

const VIDEO = rel(cfg.video);
const OUT = rel(cfg.out);
const WORK = rel(cfg.workdir || path.join(path.dirname(cfg.out), "_video-" + path.basename(cfg.out, ".pptx")));
const FRAMES = path.join(WORK, "frames");
const BG = path.join(WORK, "bg");
fs.mkdirSync(FRAMES, { recursive: true });
fs.mkdirSync(BG, { recursive: true });
fs.mkdirSync(path.dirname(OUT), { recursive: true });

const F = Object.assign({ heading: "Playfair Display", body: "Be Vietnam Pro" }, cfg.fonts);
const C = Object.assign({ title: "F2C96B", subtitle: "FFF8E7", text: "FFFFFF", cleanText: "4A2E14" }, cfg.colors);
const STYLE = Object.assign({
  bandStart: 0.6,      // dải mờ bắt đầu từ 60% chiều cao (phủ 40% dưới, nơi video hay đặt phụ đề)
  fade: 150,           // độ cao (px, trên khung 1080) của vùng chuyển mờ dần phía trên dải
  bandBrightness: 0.42, // dải mờ tối đến mức nào (1 = giữ nguyên)
  blur: 24,
  topBrightness: 0.92,  // làm tối nhẹ phần ảnh rõ phía trên
  fontSize: 52,
  cleanFontSize: 42,
}, cfg.style);

const W = 1920, H = 1080;
const pad = (n) => String(n).padStart(2, "0");
const ssArg = (t) => String(t);

// Kiểm tra cấu hình TRƯỚC khi dựng: lỗi chép mốc thời gian (thừa/thiếu một mốc làm lệch cả dãy cảnh) chỉ lộ ra khi xem slide,
// nên bắt bằng máy: mốc phải tăng dần, nằm trong video, và có đủ chữ.
function validate(c, duration) {
  const errs = [];
  if (!c.title) errs.push('thiếu "title"');
  if (!Array.isArray(c.slides) || !c.slides.length) errs.push('"slides" trống');
  const inRange = (t) => typeof t === "number" && isFinite(t) && t >= 0 && t < duration;
  if (c.titleTime !== undefined && !inRange(c.titleTime)) errs.push(`titleTime ${c.titleTime} ngoài video (dài ${duration.toFixed(1)}s)`);
  let prev = -1;
  (c.slides || []).forEach((s, i) => {
    const at = `slide ${i + 1} ("${String(s.text || "").slice(0, 30)}")`;
    if (!String(s.text || "").trim()) errs.push(`${at}: thiếu "text"`);
    if (!inRange(s.t)) errs.push(`${at}: t=${s.t} ngoài video (dài ${duration.toFixed(1)}s)`);
    else if (s.t <= prev) errs.push(`${at}: t=${s.t} không lớn hơn mốc của slide trước (${prev}) — dãy mốc phải tăng dần; thường do chép thừa/thiếu một mốc`);
    else prev = s.t;
    if (s.mode === "clean" && s.cleanT !== undefined && !inRange(s.cleanT)) errs.push(`${at}: cleanT=${s.cleanT} ngoài video`);
    if (s.mode && !["band", "clean"].includes(s.mode)) errs.push(`${at}: mode "${s.mode}" không hợp lệ (band | clean)`);
  });
  return errs;
}

function extract(t, file) {
  execFileSync("ffmpeg", ["-v", "error", "-y", "-ss", ssArg(t), "-i", VIDEO, "-frames:v", "1", file]);
  return file;
}

// Ngắt 2 dòng cân nhau, ưu tiên ngắt sau dấu , . ! ? — tránh chữ rơi lẻ một mình ở dòng cuối
function balance(s, maxOneLine = 26) {
  if (s.includes("\n") || s.length <= maxOneLine) return s;
  const w = s.split(" ");
  let best = null;
  for (let k = 1; k < w.length; k++) {
    const a = w.slice(0, k).join(" "), b = w.slice(k).join(" ");
    const score = Math.max(a.length, b.length) - (/[,!?.;:]$/.test(a) ? 6 : 0);
    if (!best || score < best.score) best = { score, t: a + "\n" + b };
  }
  return best.t;
}

// Ảnh rõ + dải mờ tối phủ phần dưới (che phụ đề in cứng của video, đồng thời làm nền cho chữ)
async function bandBg(frame, out) {
  const base = await sharp(frame).resize(W, H, { kernel: "lanczos3" }).sharpen({ sigma: 0.8 })
    .modulate({ brightness: STYLE.topBrightness }).toBuffer();
  const top = Math.round(H * STYLE.bandStart);
  const bandH = H - top + STYLE.fade;
  const blurred = await sharp(frame).resize(W, H, { kernel: "lanczos3" }).blur(STYLE.blur)
    .modulate({ brightness: STYLE.bandBrightness, saturation: 0.85 })
    .extract({ left: 0, top: top - STYLE.fade, width: W, height: bandH }).toBuffer();
  const mask = Buffer.from(`<svg width="${W}" height="${bandH}"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="${STYLE.fade / bandH}" stop-color="#fff" stop-opacity="1"/>
    <stop offset="1" stop-color="#fff" stop-opacity="1"/></linearGradient></defs>
    <rect width="${W}" height="${bandH}" fill="url(#g)"/></svg>`);
  const band = await sharp(blurred).ensureAlpha().composite([{ input: mask, blend: "dest-in" }]).png().toBuffer();
  await sharp(base).composite([{ input: band, left: 0, top: top - STYLE.fade }]).jpeg({ quality: 90 }).toFile(out);
  return out;
}

// Ảnh sạch (khung không có phụ đề), không phủ gì — dùng khi dải mờ sẽ che mất nhân vật chính
async function cleanBg(frame, out) {
  await sharp(frame).resize(W, H, { kernel: "lanczos3" }).sharpen({ sigma: 0.8 }).jpeg({ quality: 92 }).toFile(out);
  return out;
}

(async () => {
  if (!fs.existsSync(VIDEO)) {
    console.error(`KHÔNG THẤY VIDEO: ${VIDEO}\nSửa "video" trong ${path.basename(cfgPath)} cho đúng đường dẫn hiện tại của file (đường dẫn tương đối tính từ thư mục gốc dự án).`);
    process.exit(1);
  }
  const duration = parseFloat(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", VIDEO], { encoding: "utf8" }));
  const problems = validate(cfg, duration);
  if (problems.length) {
    console.error(`CẤU HÌNH CHƯA ĐÚNG (${path.basename(cfgPath)}) — chưa dựng:\n` + problems.map((p) => "  ❌ " + p).join("\n"));
    process.exit(1);
  }
  const pres = new PptxGenJS();
  pres.layout = "LAYOUT_WIDE"; // 13.333 x 7.5 in
  pres.title = cfg.title;
  const SW = 13.333, bandY = 7.5 * STYLE.bandStart;
  const shadow = { type: "outer", angle: 90, blur: 8, offset: 2, color: "000000", opacity: 0.7 };

  const sheetFrames = [];

  // Slide tựa
  const tf = extract(cfg.titleTime ?? 3, path.join(FRAMES, "00.png"));
  sheetFrames.push(tf);
  const ts = pres.addSlide();
  ts.background = { path: await bandBg(tf, path.join(BG, "00.jpg")) };
  ts.addText(String(cfg.title).toUpperCase(), { x: 0.5, y: bandY + 0.25, w: SW - 1, h: 1.3, fontFace: F.heading,
    fontSize: 60, bold: true, color: C.title, align: "center", valign: "middle", shadow });
  if (cfg.subtitle) ts.addText(cfg.subtitle, { x: 0.5, y: bandY + 1.6, w: SW - 1, h: 0.6, fontFace: F.body,
    fontSize: 26, italic: true, color: C.subtitle, align: "center", valign: "middle", shadow });

  // Slide lời
  for (let i = 0; i < cfg.slides.length; i++) {
    const sl = cfg.slides[i];
    const n = pad(i + 1);
    const s = pres.addSlide();
    const text = (sl.prefix || "") + sl.text;
    if (sl.mode === "clean") {
      const fr = extract(sl.cleanT ?? sl.t, path.join(FRAMES, `${n}.png`));
      sheetFrames.push(fr);
      s.background = { path: await cleanBg(fr, path.join(BG, `${n}.jpg`)) };
      const b = Object.assign({ x: 6.8, y: 1.6, w: 6.3, h: 3.6 }, sl.box);
      s.addText(balance(text, 18), { ...b, fontFace: F.body, fontSize: sl.fontSize || STYLE.cleanFontSize, bold: true,
        color: sl.color || C.cleanText, align: "center", valign: "middle", lineSpacingMultiple: 1.05 });
    } else {
      const fr = extract(sl.t, path.join(FRAMES, `${n}.png`));
      sheetFrames.push(fr);
      s.background = { path: await bandBg(fr, path.join(BG, `${n}.jpg`)) };
      s.addText(balance(text), { x: 0.4, y: bandY + 0.15, w: SW - 0.8, h: 7.5 - bandY - 0.3, fontFace: F.body,
        fontSize: sl.fontSize || STYLE.fontSize, bold: true, color: sl.color || C.text, align: "center", valign: "middle",
        lineSpacingMultiple: 1.0 });
    }
    s.addNotes(sl.text);
  }
  await pres.writeFile({ fileName: OUT });

  // Bảng xem nhanh các khung đã chọn (kiểm tra đúng cảnh trước khi chiếu)
  try {
    execFileSync("ffmpeg", ["-v", "error", "-y", "-framerate", "1", "-i", path.join(FRAMES, "%02d.png"),
      "-vf", "scale=384:-1,tile=4x8", "-frames:v", "1", path.join(WORK, "frames-sheet.jpg")]);
  } catch (_) {}
  console.log(`OK ${OUT} — ${cfg.slides.length + 1} slide`);
  console.log(`Bảng khung hình đã chọn: ${path.join(WORK, "frames-sheet.jpg")} (thứ tự: slide tựa rồi các slide lời, 4 cột)`);
})();
