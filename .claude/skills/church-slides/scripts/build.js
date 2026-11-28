#!/usr/bin/env node
// Dựng file .pptx từ programs/<thư-mục>/program.json
//   node build.js programs/2026-11-28_truyen-giang
// Đầu ra: <thư-mục>/output/<tên-thư-mục>.pptx + danh sách mục còn thiếu (stdout và output/thieu.txt)
const fs = require("fs");
const path = require("path");
const yaml = require("js-yaml");
const pptxgen = require("pptxgenjs");
const { makeVariants, makeSpecial } = require("./backgrounds");
const { extractSlides } = require("./extract-pptx");

// ---------- tìm thư mục gốc AutoSlides (chứa config/hoi-thanh.yaml) ----------
function findRoot(start) {
  let d = path.resolve(start);
  while (d !== path.dirname(d)) {
    if (fs.existsSync(path.join(d, "config", "hoi-thanh.yaml"))) return d;
    d = path.dirname(d);
  }
  throw new Error("Không tìm thấy config/hoi-thanh.yaml ở thư mục cha nào của " + start);
}

const progDir = path.resolve(process.argv[2] || ".");
const ROOT = process.env.AUTOSLIDES_ROOT || findRoot(progDir);
const cfg = yaml.load(fs.readFileSync(path.join(ROOT, "config/hoi-thanh.yaml"), "utf8"));
const prog = JSON.parse(fs.readFileSync(path.join(progDir, "program.json"), "utf8"));
const P = { ...cfg.palette, ...(prog.palette || {}) };
const F = cfg.fonts;
const S = cfg.sizes;
const missing = [];
// danh xưng của Chúa: tự sửa loại chắc chắn; gom chữ viết thường phụ thuộc ngữ cảnh để báo "CẦN XEM"
const { fixNames, findAmbiguous } = require("./divine-names");
const review = new Set();
const names = (t, where) => {
  const f = fixNames(t);
  const a = findAmbiguous(f);
  if (a.length) review.add(`${where}: "${f}"  (viết thường: ${a.join(", ")})`);
  return f;
};
const UP = (t) => (cfg.uppercaseTitles ? String(t).toLocaleUpperCase("vi") : t);

// ---------- hình học ----------
const W = 13.333, H = 7.5, MX = 0.6;
const CW = W - 2 * MX; // bề rộng vùng nội dung

// Ngắt dòng bằng bề rộng THẬT của chữ (đo từ file font, xem measure.js) — mỗi chữ cái rộng khác nhau
// (0,46–0,55 em ở tiếng Việt), nên đếm ký tự không đủ chính xác.
// "spec" = quy cách 1 dòng: { w: bề rộng khả dụng (inch), pt, family, bold }
const Mz = require("./measure");
Mz.init(path.join(ROOT, "assets/fonts"));
const KINDS = { body: { bold: false }, bodyBold: { bold: true }, heading: { bold: true, heading: true }, headingCaps: { bold: true, heading: true } };
const cpl = (widthIn, pt, kind = "body", family) =>
  ({ w: widthIn - 0.2, pt, bold: KINDS[kind].bold, family: family || (KINDS[kind].heading ? F.heading : F.body) });

// bề rộng 1 từ; token số câu "#19" là chữ nhỏ nâng lên (~55% cỡ chữ)
const wordW = (w, s) => (/^#\d+$/.test(w)
  ? Mz.width(w.slice(1), s.family, s.pt * 0.55, { bold: true })
  : Mz.width(w, s.family, s.pt, { bold: s.bold }));
const spaceW = (s) => Mz.width(" ", s.family, s.pt);
const lineW = (words, s) => words.reduce((a, w) => a + wordW(w, s), 0) + spaceW(s) * Math.max(0, words.length - 1);

function wrapCount(text, s) {
  let lines = 1, cur = 0;
  const sp = spaceW(s);
  for (const w of text.split(/\s+/).filter(Boolean)) {
    const wl = wordW(w, s);
    if (cur === 0) cur = wl;
    else if (cur + sp + wl <= s.w) cur += sp + wl;
    else { lines++; cur = wl; }
    if (wl > s.w) lines += Math.floor(wl / s.w);
  }
  return lines;
}

// Nếu 1 dòng sẽ bị xuống dòng, tự ngắt cân bằng (tránh chữ mồ côi), ưu tiên ngắt sau dấu câu.
// Trả về chuỗi có "\n" ở chỗ ngắt.
function balance(text, s) {
  const n = wrapCount(text, s);
  if (n <= 1) return text;
  const words = text.split(/\s+/).filter(Boolean);
  const ch = s.pt / 72 * 0.5; // ~ bề rộng 1 ký tự (inch) để quy đổi điểm thưởng/phạt
  if (n === 2) {
    let best = null;
    for (let i = 1; i < words.length; i++) {
      const a = words.slice(0, i), b = words.slice(i);
      const wa = lineW(a, s), wb = lineW(b, s);
      if (wa > s.w || wb > s.w) continue;
      let score = Math.abs(wa - wb);                                        // chênh lệch độ dài
      if (/[,;:.!?–-]$/.test(a[a.length - 1])) score -= 6 * ch;            // ngắt sau dấu câu/gạch: tốt
      if (/^[–-]/.test(b[0])) score += 20 * ch;                             // dòng mới bắt đầu bằng gạch: xấu
      if (!best || score < best.score) best = { score, i };
    }
    if (best) return words.slice(0, best.i).join(" ") + "\n" + words.slice(best.i).join(" ");
    return text;
  }
  // ≥3 dòng: tìm bề rộng dòng nhỏ nhất vẫn xếp được trong n dòng → các dòng đều nhau
  const pack = (cap) => {
    const lines = []; let cur = [];
    for (const w of words) {
      if (cur.length && lineW([...cur, w], s) > cap) { lines.push(cur); cur = []; }
      cur.push(w);
    }
    lines.push(cur);
    return lines;
  };
  for (let cap = lineW(words, s) / n; cap <= s.w + 1e-6; cap += 0.05) {
    const lines = pack(cap);
    if (lines.length <= n) return lines.map((l) => l.join(" ")).join("\n");
  }
  return text;
}

// Chia các dòng thành nhóm (mỗi nhóm = 1 slide), cân bằng số dòng hiển thị, không vượt maxLines.
function chunkLines(lines, perLine, maxLines) {
  if (!lines.length) return [];
  const v = lines.map((l) => wrapCount(l, perLine));
  const greedy = (cap) => {
    const groups = []; let g = [], load = 0;
    for (let i = 0; i < lines.length; i++) {
      if (v[i] > cap && cap < maxLines) return null;
      if (g.length && load + v[i] > cap) { groups.push(g); g = []; load = 0; }
      g.push(lines[i]); load += v[i];
    }
    if (g.length) groups.push(g);
    return groups;
  };
  const total = v.reduce((a, b) => a + b, 0);
  const best = greedy(maxLines);
  for (let cap = Math.ceil(total / best.length); cap <= maxLines; cap++) {
    const g = greedy(cap);
    if (g && g.length <= best.length) return g;
  }
  return best;
}

// Tách đoạn văn dài (Kinh Thánh) thành các mảnh vừa slide, ưu tiên ngắt ở dấu câu.
function splitProse(segments, perLine, maxLines) {
  // segments: [{n, text}] → slides: [[{n?, text}]]
  const clauses = [];
  for (const s of segments) {
    const parts = s.text.match(/[^,;:.!?]+[,;:.!?]*\s*/g) || [s.text];
    parts.forEach((t, i) => clauses.push({ n: i === 0 ? s.n : undefined, text: t.trim() }));
  }
  const fits = (arr) => wrapCount(arr.map((c) => (c.n ? `${c.n} ` : "") + c.text).join(" "), perLine) <= maxLines;
  const slides = []; let cur = [];
  for (const c of clauses) {
    if (fits([...cur, c])) { cur.push(c); continue; }
    if (cur.length) slides.push(cur);
    if (fits([c])) { cur = [c]; continue; }
    // mệnh đề quá dài → tách theo từ
    const words = c.text.split(/\s+/); let buf = [], first = true;
    cur = [];
    for (const w of words) {
      const trial = { n: first ? c.n : undefined, text: [...buf, w].join(" ") };
      if (fits([trial])) buf.push(w);
      else { slides.push([{ n: first ? c.n : undefined, text: buf.join(" ") }]); first = false; buf = [w]; }
    }
    cur = [{ n: first ? c.n : undefined, text: buf.join(" ") }];
  }
  if (cur.length) slides.push(cur);
  return slides;
}

// ---------- tiện ích vẽ ----------
const shadow = () => ({ type: "outer", angle: 90, blur: 8, offset: 2, color: "000000", opacity: 0.6 });

function ornament(pres, slide, cx, y, half, color) {
  const gap = 0.3;
  slide.addShape(pres.shapes.LINE, { x: cx - half, y, w: half - gap, h: 0, line: { color, width: 0.75 } });
  slide.addShape(pres.shapes.LINE, { x: cx + gap, y, w: half - gap, h: 0, line: { color, width: 0.75 } });
  slide.addShape(pres.shapes.RECTANGLE, { x: cx - 0.022, y: y - 0.17, w: 0.044, h: 0.34, fill: { color }, line: { type: "none" } });
  slide.addShape(pres.shapes.RECTANGLE, { x: cx - 0.11, y: y - 0.085, w: 0.22, h: 0.044, fill: { color }, line: { type: "none" } });
}

function text(slide, t, opts) {
  slide.addText(t, { isTextBox: true, margin: 0.1, fontFace: F.body, color: P.text, ...opts });
}

// Thu nhỏ cỡ chữ tiêu đề cho đến khi vừa số dòng cho phép
function fitSize(t, widthIn, startPt, maxLines, kind, minPt, family) {
  let pt = startPt;
  while (pt > minPt && wrapCount(t, cpl(widthIn, pt, kind, family)) > maxLines) pt -= 2;
  return pt;
}

function readLibrary(name) {
  const f = path.join(ROOT, "library/noi-dung", name + ".md");
  if (!fs.existsSync(f)) return { missing: true, lines: [], meta: {} };
  const raw = fs.readFileSync(f, "utf8");
  let meta = {}, body = raw;
  const fm = /^---\n([\s\S]*?)\n---\n?/.exec(raw);
  if (fm) { meta = yaml.load(fm[1]) || {}; body = raw.slice(fm[0].length); }
  body = body.replace(/<!--[\s\S]*?-->/g, "");
  const isMissing = !!meta.status || /\[CẦN BỔ SUNG/.test(body);
  const lines = body.split("\n").map((l) => l.trim());
  return { missing: isMissing, lines, meta };
}

// ---------- ảnh nền slide đặc trưng (assets/backgrounds/<nhóm>/) ----------
const BGDIR = path.join(ROOT, "assets/backgrounds");
// đọc YAML an toàn: file không tồn tại / chỉ có chú thích → giá trị mặc định
const loadYaml = (f, dflt) => { try { return fs.existsSync(f) ? yaml.load(fs.readFileSync(f, "utf8")) || dflt : dflt; } catch { return dflt; } };
const catalog = loadYaml(path.join(BGDIR, "catalog.yaml"), {});
const stdItems = loadYaml(path.join(ROOT, "library/muc-chuan.yaml"), []);
const normv = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[đĐ]/g, "d").toLowerCase().replace(/[^a-z0-9]/g, "");
const KIND_BG = { scripture: "kinh-thanh", reading: "kinh-thanh", announcements: "thong-bao", closing: "ket-thuc" };
const uncatalogued = new Set();
let PRES = null, BG_OUT = null;
const spCache = {}, catCount = {};
const seed = [...String(prog.date || "")].reduce((a, c) => a + c.charCodeAt(0), 0); // đổi ảnh theo tuần

function bgCategory(it) {
  if (it.bg) return it.bg;
  const t = normv(it.title);
  // khớp tên dài nhất trước ("Cầu nguyện khai lễ" trước "Cầu nguyện")
  const cands = stdItems.flatMap((m) => [m.name, ...(m.aliases || [])].map((n) => ({ n: normv(n), bg: m.bg })))
    .filter((c) => c.bg && t.startsWith(c.n)).sort((a, b) => b.n.length - a.n.length);
  return cands[0]?.bg || KIND_BG[it.kind] || null;
}
const imagesIn = (cat) => {
  const d = path.join(BGDIR, cat);
  return fs.existsSync(d) ? fs.readdirSync(d).filter((f) => /\.(jpe?g|png|webp)$/i.test(f)).sort().map((f) => `${cat}/${f}`) : [];
};

// → { master, side, st } hoặc null (dùng nền chủ đề)
async function special(it) {
  if (cfg.background.specialSlides === false) return null;
  let rel = it.background || null;
  if (!rel) {
    const cat = bgCategory(it);
    let imgs = cat ? imagesIn(cat) : [];
    if (!imgs.length && it.kind !== "song") imgs = imagesIn("chung");
    if (!imgs.length) return null;
    const k = cat || "chung";
    catCount[k] = (catCount[k] || 0) + 1;
    rel = imgs[(seed + catCount[k] - 1) % imgs.length];
  }
  const src = path.isAbsolute(rel) ? rel : path.join(BGDIR, rel);
  if (!fs.existsSync(src)) { missing.push(`Ảnh nền đặc trưng không tồn tại: ${rel}`); return null; }
  const meta = catalog[rel] || {};
  if (!catalog[rel]) uncatalogued.add(rel);
  const side = it.side || meta.side || "center";
  const key = `${rel}|${side}`;
  if (!spCache[key]) {
    const i = Object.keys(spCache).length;
    const file = await makeSpecial(src, path.join(BG_OUT, `sp-${i}-${side}.jpg`), side, cfg.background);
    PRES.defineSlideMaster({ title: `SP_${i}`, background: { path: file } });
    spCache[key] = `SP_${i}`;
  }
  const font = meta.headingFont && cfg.fonts.available?.[meta.headingFont] ? meta.headingFont : undefined;
  return {
    master: spCache[key], side,
    st: { accent: meta.accent, ivory: meta.text, headingFont: font },
  };
}

// ---------- dựng ----------
async function main() {
  const outDir = path.join(progDir, "output");
  // Ảnh chủ đề: background.png (ảnh chính) + background-2 / background-3 (cùng cảnh, khác góc) — thay phiên theo bài hát.
  // Ưu tiên thư mục chương trình; nếu người dùng lỡ đặt trong output/ hoặc output/_bg/ thì vẫn nhận (kèm nhắc).
  const EXT = ["png", "jpg", "jpeg", "webp"];
  const findBg = (dir, stem) => EXT.map((e) => path.join(dir, `${stem}.${e}`)).find((f) => fs.existsSync(f));
  const bgSrcs = [];
  for (const stem of ["background", "background-2", "background-3"]) {
    let f = findBg(progDir, stem);
    if (!f && (f = findBg(outDir, stem) || findBg(path.join(outDir, "_bg"), stem)))
      console.log(`LƯU Ý: dùng ảnh nền ở ${path.relative(progDir, f)} — nên đặt ở ${path.basename(progDir)}/${path.basename(f)}`);
    if (f) {
      const meta = await require("sharp")(f).metadata();
      if (meta.width < 1920) console.log(`LƯU Ý: ${path.basename(f)} ${meta.width}×${meta.height} nhỏ hơn 1920×1080 — vẫn dùng được, nhưng trên màn chiếu lớn có thể hơi mềm.`);
      bgSrcs.push(f);
    }
  }
  const bgs = [];
  for (const [k, src] of (bgSrcs.length ? bgSrcs : [null]).entries())
    bgs.push(await makeVariants(src, path.join(outDir, "_bg", `img-${k + 1}`), cfg.background, P));
  const bg = bgs[0]; // ảnh chính: mở đầu, mục thường, bài giảng
  if (bg.usingPlaceholder) missing.push("Ảnh nền: chưa có background.png → đang dùng nền tạm (xem image-prompt.md)");
  else if (bgs.length < 3) missing.push(`Ảnh nền: mới có ${bgs.length}/3 ảnh chủ đề (background-2.png, background-3.png giúp các bài hát đa dạng hơn — prompt trong image-prompt.md)`);

  const pres = new pptxgen();
  PRES = pres; BG_OUT = path.join(outDir, "_bg");
  pres.layout = "LAYOUT_WIDE";
  pres.title = prog.theme || prog.title || "Chương trình";
  pres.author = cfg.church.branch;
  pres.defineSlideMaster({ title: "OPENING", background: { path: bg.opening } });
  pres.defineSlideMaster({ title: "TITLE", background: { path: bg.title } });
  pres.defineSlideMaster({ title: "CONTENT", background: { path: bg.content } });
  pres.defineSlideMaster({ title: "QUIET", background: { path: bg.quiet } });
  bgs.forEach((b, k) => b.crops.forEach((c, i) => {
    pres.defineSlideMaster({ title: `SONGTITLE_${k}_${i}`, background: { path: c.songTitle } });
    pres.defineSlideMaster({ title: `TITLE_${k}_${i}`, background: { path: c.title } });
    pres.defineSlideMaster({ title: `CONTENT_${k}_${i}`, background: { path: c.content } });
  }));
  // bài hát thứ i: ảnh i % số_ảnh, khung cắt i % số_khung → các bài liên tiếp khác ảnh và khác khung
  let songNo = 0;
  const nextCrop = () => { const i = songNo++; return `${i % bgs.length}_${i % bg.crops.length}`; };
  const logo = path.join(ROOT, cfg.church.logo);

  const type = prog.type;
  const items = prog.items || [];
  const label = (it) => it.label ? `${it.label} — ${it.title}` : it.title;
  const notesFor = (idx, part) => {
    const it = items[idx], next = items[idx + 1];
    const who = it.person ? ` — ${it.person}` : "";
    const nx = next ? `TIẾP THEO: ${label(next)}${next.person ? " — " + next.person : ""}` : "TIẾP THEO: (hết chương trình)";
    return `${it.n ? "Mục " + it.n + ": " : ""}${label(it)}${who}${part ? `  [${part}]` : ""}\n${nx}${it.notes ? "\n" + it.notes : ""}`;
  };

  // --- Slide mở đầu ---
  pres.addSection({ title: "Mở đầu" });
  {
    const s = pres.addSlide({ masterName: "OPENING", sectionTitle: "Mở đầu" });
    const bx = 0.55, bw = W * 0.55 - 0.75, cx = bx + bw / 2;
    const O = S.opening;
    if (fs.existsSync(logo)) s.addImage({ path: logo, x: cx - 0.38, y: 0.32, w: 0.76, h: 0.76, altText: "Logo Hội Thánh" });
    text(s, cfg.church.denomination, { x: bx, y: 1.15, w: bw, h: 0.34, fontFace: F.heading, fontSize: O.denomination, color: P.accent, align: "center", charSpacing: 3, bold: true });
    text(s, cfg.church.branch, { x: bx, y: 1.46, w: bw, h: 0.4, fontFace: F.heading, fontSize: O.branch, color: P.accent, align: "center", italic: true });
    ornament(pres, s, cx, 2.08, 2.1, P.accent);
    const title = prog.title || cfg.defaultTitles[type];
    const tSize = fitSize(title, bw, O.title, 2, "headingCaps", 18);
    text(s, balance(title, cpl(bw, tSize, "headingCaps")), { x: bx, y: 2.38, w: bw, h: 0.95, fontFace: F.heading, fontSize: tSize, color: P.ivory, bold: true, align: "center", valign: "middle", shadow: shadow() });
    const theme0 = (prog.theme || "").toUpperCase();
    const thSize = fitSize(theme0, bw, O.theme, 2, "headingCaps", 36);
    const theme = balance(theme0, cpl(bw, thSize, "headingCaps"));
    text(s, theme, { x: bx, y: 3.45, w: bw, h: 1.95, fontFace: F.heading, fontSize: thSize, color: P.accent, bold: true, align: "center", valign: "middle", lineSpacingMultiple: 0.95, glow: { size: 12, opacity: 0.35, color: P.accent }, shadow: shadow() });
    if (prog.keyVerseRef) text(s, prog.keyVerseRef, { x: bx, y: 5.55, w: bw, h: 0.45, fontFace: F.heading, fontSize: O.keyVerse, color: P.ivory, italic: true, align: "center" });
    const people = [];
    if (prog.speaker) people.push({ text: `${prog.speakerLabel || "Diễn giả"}: ${prog.speaker}`, options: { breakLine: true } });
    if (prog.host) people.push({ text: `Hướng dẫn: ${prog.host}` });
    if (people.length) text(s, people, { x: bx, y: 6.15, w: bw, h: 0.95, fontSize: O.people, color: P.text, align: "center", valign: "top", paraSpaceAfter: 4 });
    s.addNotes(`SLIDE MỞ ĐẦU (chiếu trong lúc chờ)\nTIẾP THEO: ${items[0] ? label(items[0]) : ""}`);
  }

  // --- Các mục ---
  for (let idx = 0; idx < items.length; idx++) {
    const it = items[idx];
    const sec = `${it.n ? it.n + ". " : ""}${it.label ? it.label + " " : ""}${it.title}`.slice(0, 60);
    pres.addSection({ title: sec });
    const add = (master) => pres.addSlide({ masterName: master, sectionTitle: sec });

    switch (it.kind) {
      case "song": await songSlides(pres, add, it, idx, notesFor, cfg.background.perSongCrop === false ? null : nextCrop()); break;
      case "scripture": await scriptureSlides(pres, add, it, idx, notesFor); break;
      case "reading": await readingSlides(pres, add, it, idx, notesFor); break;
      case "sermon": sermonSlides(pres, add, it, idx, notesFor); break;
      case "announcements": await announcementSlides(pres, add, it, idx, notesFor); break;
      case "closing": await closingSlide(pres, add, it, idx, notesFor, logo); break;
      default:
        await titleSlide(pres, add, it, idx, notesFor);
        // giờ cầu nguyện: thêm slide tĩnh ngay sau slide tựa (tắt bằng "quiet": false)
        if (it.quiet !== false && (it.quiet || bgCategory(it) === "cau-nguyen" || /^cầu nguyện/i.test(it.title))) quietSlide(add("QUIET"), it, idx, notesFor, logo);
    }
  }

  fs.mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, path.basename(progDir) + ".pptx");
  await pres.writeFile({ fileName: outFile });
  const pack = await packageFonts(outFile, outDir);
  console.log(`ĐÓNG GÓI: ${path.relative(progDir, pack.zip)} (pptx + ${pack.files.length} file font: ${pack.families.join(", ")})`);
  let report = missing.length ? missing.map((m) => "- " + m).join("\n") : "(không thiếu gì)";
  if (uncatalogued.size) report += `\n\nẢNH NỀN CHƯA CÓ TRONG catalog.yaml (đang dùng mặc định: chữ giữa, màu chung) — Claude xem ảnh và ghi side/accent/font:\n` + [...uncatalogued].map((r) => "- " + r).join("\n");
  if (review.size) report += `\n\nCẦN XEM — danh xưng viết thường (nếu chỉ về Chúa thì viết HOA; nếu chỉ người thì bỏ qua):\n` + [...review].map((r) => "- " + r).join("\n");
  fs.writeFileSync(path.join(outDir, "thieu.txt"), report + "\n");
  console.log("ĐÃ TẠO: " + outFile);
  console.log("CÒN THIẾU:\n" + report);
}

// Khối tựa dùng chung: [thập tự] · TỰA NHỎ · TỰA LỚN · dòng phụ — căn giữa theo chiều dọc,
// đặt ở vùng trống của ảnh (side: left | right | center). st = phong cách riêng của ảnh nền (màu, font).
function sideTitle(pres, s, { kicker, title, sub }, side = "center", st = {}) {
  const p = { ...P, ...Object.fromEntries(Object.entries(st).filter(([, v]) => v)) };
  const hf = st.headingFont || F.heading;
  const bw = side === "center" ? CW - 0.6 : W * 0.52 - 0.8;
  const bx = side === "left" ? 0.6 : side === "right" ? W - 0.6 - bw : MX + 0.3;
  const cx = bx + bw / 2;
  const t = UP(title), kind = cfg.uppercaseTitles ? "headingCaps" : "heading";
  const size = fitSize(t, bw, side === "center" ? S.itemTitle : 60, side === "center" ? 2 : 3, kind, 36, hf);
  const per = cpl(bw, size, kind, hf);
  const th = wrapCount(t, per) * Mz.lineHeight(hf, size, 1.0) + 0.1;   // chiều cao thật của tựa (theo metrics font)
  const kh = kicker ? 0.6 : 0, sh = sub ? 0.7 : 0;
  let y = Math.max(0.5, (H - (0.45 + kh + th + sh)) / 2);           // cả khối nằm giữa theo chiều dọc
  ornament(pres, s, cx, y + 0.17, side === "center" ? 1.6 : 1.5, p.accent); y += 0.45;
  if (kicker) { text(s, UP(kicker), { x: bx, y, w: bw, h: 0.5, fontFace: hf, fontSize: 24, color: p.accent, bold: true, align: "center", charSpacing: 4, shadow: shadow() }); y += kh; }
  text(s, balance(t, per), { x: bx, y, w: bw, h: th, fontFace: hf, fontSize: size, color: p.ivory, bold: true, align: "center", valign: "top", lineSpacingMultiple: 1.0, shadow: shadow() });
  y += th;
  if (sub) text(s, sub, { x: bx, y: y + 0.1, w: bw, h: 0.6, fontSize: 28, color: p.accent, align: "center", italic: true, shadow: shadow() });
}

// Slide tĩnh (giờ cầu nguyện): nền chủ đề rất tối, logo nhỏ mờ + tên mục chữ nhỏ màu dịu — không làm phân tâm
function quietSlide(s, it, idx, notesFor, logo) {
  if (fs.existsSync(logo)) s.addImage({ path: logo, x: W / 2 - 0.45, y: H / 2 - 0.85, w: 0.9, h: 0.9, transparency: 55, altText: "Logo Hội Thánh" });
  text(s, UP(it.title), { x: MX, y: H / 2 + 0.2, w: CW, h: 0.5, fontFace: F.heading, fontSize: 20, color: P.muted, align: "center", charSpacing: 4, transparency: 30 });
  s.addNotes(`SLIDE TĨNH — chuyển sang khi bắt đầu cầu nguyện.\n` + notesFor(idx));
}

// Slide tựa (mục thông thường) — dùng ảnh nền đặc trưng nếu có (assets/backgrounds), không thì nền chủ đề
async function titleSlide(pres, add, it, idx, notesFor, kicker) {
  const sp = await special(it);
  const s = add(sp ? sp.master : "TITLE");
  const showPerson = it.showPerson ?? false;
  const who = it.performer ? `${it.performerRole ? it.performerRole + ": " : ""}${it.performer}` : it.person;
  const sub = showPerson && who && who.toLowerCase() !== (kicker || "").toLowerCase() ? who : null;
  sideTitle(pres, s, { kicker, title: it.title, sub }, sp ? sp.side : "center", sp ? sp.st : {});
  s.addNotes(notesFor(idx));
}

// Tựa bài hát: trên = "THÁNH CA [số]"; dưới = hình thức trình bày (Tốp ca nam, Đơn ca: Diệu Yến...)
function songKicker(it) {
  if (it.kicker) return it.kicker;
  const num = it.number || /thánh\s*ca\s*(\d+)/i.exec(it.label || "")?.[1];
  const word = cfg.songs?.kicker || "Thánh ca";
  return num ? `${word} ${num}` : word;
}
// Dòng dưới tựa bài hát = HÌNH THỨC trình bày (+ tên). Chức năng tiết mục ("Hát kêu gọi", "Tôn vinh"...)
// KHÔNG hiện trên slide (đã có trong speaker notes).
const FORM_RE = /^(đơn ca|song ca|tam ca|tứ ca|ngũ ca|tốp ca|hợp ca|đồng ca|ca đoàn|ban\s|nhóm\s|độc tấu|hòa tấu|hoà tấu)/i;
function songSub(it) {
  const perf = (it.performer || "").trim();
  // 1) hình thức: performerRole (nếu là hình thức) → label (nếu là hình thức) → suy từ số người
  let form = [it.label, it.performerRole].find((x) => x && FORM_RE.test(x)) || ""; // nhãn cụ thể hơn ("Hợp ca thiếu nhi")
  if (!form && perf && !FORM_RE.test(perf)) {
    const n = perf.split(/\s*(?:\+|,|&|\svà\s)\s*/).filter(Boolean).length;
    form = n === 1 ? "Đơn ca" : n === 2 ? "Song ca" : n === 3 ? "Tam ca" : n === 4 ? "Tứ ca" : "Tốp ca";
  }
  if (!perf) return form || null;
  if (FORM_RE.test(perf)) return perf;                      // "Ban Thanh tráng", "Tốp ca nam"
  // bỏ tên nếu trùng ý với hình thức ("Hợp ca thiếu nhi" / "Các em thiếu nhi")
  const lastWord = normv(perf.split(/\s+/).pop());
  if (form && lastWord && normv(form).includes(lastWord)) return form;
  return form ? `${form}: ${perf}` : perf;
}

async function songSlides(pres, add, it, idx, notesFor, crop) {
  const M = (base) => (crop === null || crop === undefined ? base : `${base}_${crop}`);
  // slide tựa bài hát: chia đôi (chữ trái, ảnh rõ phải) khi có khung riêng; không thì căn giữa
  const s = add(crop === null || crop === undefined ? "TITLE" : M("SONGTITLE"));
  sideTitle(pres, s, { kicker: songKicker(it), title: it.title, sub: songSub(it) }, crop === null || crop === undefined ? "center" : "left");
  s.addNotes(notesFor(idx));

  const per = cpl(CW, S.lyrics, "body");
  let groups = []; // [{lines, chorus}]
  if (it.pptx) {
    const f = path.join(progDir, it.pptx);
    if (!fs.existsSync(f)) missing.push(`Bài hát "${it.title}": không thấy file ${it.pptx}`);
    else {
      let slides = await extractSlides(f);
      const norm = (x) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]/g, "");
      if (slides.length && norm(slides[0].join(" ")).includes(norm(it.title))) slides = slides.slice(1); // bỏ slide tựa có sẵn
      for (const sl of slides) for (const g of chunkLines(sl.map((l) => names(l, it.title)), per, cfg.maxLines.lyrics)) groups.push({ lines: g });
    }
  } else if (it.lyrics) {
    const { order, sections } = it.lyrics;
    const keys = order || Object.keys(sections);
    // đánh số câu khi bài có từ 2 câu trở lên: "1." ở đầu dòng đầu tiên của mỗi câu; điệp khúc: "ĐK:"
    const verseCount = new Set(keys.filter((k) => /^C\d+/i.test(k))).size;
    const numbering = (cfg.songs?.numberVerses ?? true) && verseCount >= 2;
    for (const key of keys) {
      const sec = sections[key];
      if (!sec) { missing.push(`Bài hát "${it.title}": thứ tự có "${key}" nhưng không có lời`); continue; }
      const chorus = /^(ĐK|DK|điệp khúc)/i.test(key);
      const vn = /^C(\d+)/i.exec(key);
      const prefix = !numbering ? "" : vn ? `${vn[1]}. ` : chorus ? "ĐK: " : "";
      // dòng trống trong đoạn = gợi ý ngắt slide
      const blocks = []; let b = [];
      for (const l of sec) { if (!l.trim()) { if (b.length) blocks.push(b); b = []; } else b.push(names(l.trim(), it.title)); }
      if (b.length) blocks.push(b);
      blocks.forEach((bl, bi) => {
        // gắn tiền tố vào dòng đầu để tính độ rộng khi chia slide/ngắt dòng
        const src = bi === 0 && prefix ? [prefix + bl[0], ...bl.slice(1)] : bl;
        chunkLines(src, per, cfg.maxLines.lyrics).forEach((g, gi) =>
          groups.push({ lines: g, chorus, prefix: bi === 0 && gi === 0 ? prefix : "" }));
      });
    }
  }
  if (!groups.length) {
    missing.push(`Bài hát "${label2(it)}": THIẾU LỜI`);
    const s = add(M("CONTENT"));
    text(s, "[THIẾU LỜI]", { x: MX, y: 2.6, w: CW, h: 1.2, fontSize: 54, bold: true, color: "FF8A80", align: "center" });
    text(s, `${label2(it)} — bổ sung trong noi-dung.md hoặc bai-hat/*.pptx`, { x: MX, y: 3.9, w: CW, h: 0.6, fontSize: 20, color: P.muted, align: "center" });
    s.addNotes(notesFor(idx, "THIẾU LỜI"));
    return;
  }
  groups.forEach((g, i) => {
    const s = add(M("CONTENT"));
    text(s, label2(it), { x: MX, y: 0.3, w: CW, h: 0.42, fontSize: 16, color: P.muted, align: "center" });
    const runs = [];
    g.lines.forEach((l, j) => {
      const bal = balance(l, per);
      const brk = { breakLine: j < g.lines.length - 1 };
      if (j === 0 && g.prefix && bal.startsWith(g.prefix)) {
        // số câu / "ĐK:" màu nhấn, đậm, không nghiêng
        runs.push({ text: g.prefix, options: { color: P.accent, bold: true, italic: false } });
        runs.push({ text: bal.slice(g.prefix.length), options: brk });
      } else runs.push({ text: bal, options: brk });
    });
    text(s, runs, { x: MX, y: 0.85, w: CW, h: 6.1, fontSize: S.lyrics, color: P.text, align: "center", valign: "middle", italic: !!g.chorus, lineSpacingMultiple: 1.05, shadow: shadow() });
    s.addNotes(notesFor(idx, `lời ${i + 1}/${groups.length}${g.chorus ? " — điệp khúc" : ""}`));
  });
}
const label2 = (it) => (it.kind === "song" ? songKicker(it) + " · " : it.label ? it.label + " · " : "") + it.title;

async function scriptureSlides(pres, add, it, idx, notesFor) {
  const head = `${it.ref}${it.version ? "  (" + it.version + ")" : ""}`;
  // slide tham chiếu
  await titleSlide(pres, add, { ...it, title: it.ref, showPerson: false }, idx, notesFor, it.title || "Đọc Kinh Thánh");

  if (!it.verses || !it.verses.length) {
    missing.push(`Kinh Thánh ${it.ref}: THIẾU NỘI DUNG (dán vào noi-dung.md, ghi rõ bản dịch)`);
    const s = add("CONTENT");
    text(s, "[THIẾU NỘI DUNG KINH THÁNH]", { x: MX, y: 2.8, w: CW, h: 1.2, fontSize: 48, bold: true, color: "FF8A80", align: "center" });
    text(s, head, { x: MX, y: 4.0, w: CW, h: 0.6, fontSize: 22, color: P.muted, align: "center" });
    s.addNotes(notesFor(idx, "THIẾU NỘI DUNG"));
  } else {
    const verses = it.verses.map((v) => ({ ...v, text: names(v.text, `${it.ref} c.${v.n}`) }));
    // Kinh Thánh: lề hẹp hơn để mỗi dòng chứa nhiều chữ hơn
    const SX = 0.35, SW = W - 2 * SX;
    // Đoạn ngắn (vd 1 câu): thử giữ trọn trong 1 slide, cho phép giảm cỡ chữ tới sizes.scriptureMin, tối đa 5 dòng
    const flatAll = verses.map((v) => `#${v.n} ${v.text}`).join(" ");
    // Chiều cao dòng lấy từ metrics font (Be Vietnam Pro ≈ 1,53 em — chừa chỗ cho dấu tiếng Việt) × giãn dòng.
    let pt = S.scripture, slides = null, ls = 1.05;
    fit: for (let p = S.scripture; p >= (S.scriptureMin || S.scripture); p--) {
      const n = wrapCount(flatAll, cpl(SW, p, "body"));
      for (const l of [1.05, 0.9]) {
        if (n <= 5 && n * Mz.lineHeight(F.body, p, l) <= 6.5) { pt = p; ls = l; slides = [verses.map((v) => ({ n: v.n, text: v.text }))]; break fit; }
      }
    }
    if (!slides) slides = splitProse(verses, cpl(SW, pt, "body"), cfg.maxLines.scripture);
    const per = cpl(SW, pt, "body");
    slides.forEach((sl, i) => {
      const s = add("CONTENT");
      text(s, head, { x: SX, y: 0.2, w: SW, h: 0.4, fontSize: 18, color: P.accent, align: "center", bold: true });
      // ghép cả slide thành 1 chuỗi (số câu = token "#n"), ngắt dòng cân bằng, rồi tách lại thành runs
      const flat = sl.map((c) => (c.n ? `#${c.n} ` : "") + c.text).join(" ");
      const lines = balance(flat, per).split("\n");
      const runs = [];
      lines.forEach((line, li) => {
        const words = line.split(" ");
        let buf = [];
        const flush = (last) => { if (buf.length) runs.push({ text: buf.join(" ") + (last ? "" : " "), options: {} }); buf = []; };
        words.forEach((w, wi) => {
          const m = /^#(\d+)$/.exec(w);
          if (m) { flush(false); runs.push({ text: m[1] + " ", options: { fontSize: Math.round(pt * 0.55), color: P.accent, bold: true, superscript: true } }); }
          else buf.push(w);
          if (wi === words.length - 1) flush(true);
        });
        if (li < lines.length - 1 && runs.length) runs[runs.length - 1].options.breakLine = true;
      });
      text(s, runs, { x: SX, y: 0.7, w: SW, h: 6.6, fontSize: pt, align: "center", valign: "middle", lineSpacingMultiple: ls, shadow: shadow() });
      s.addNotes(notesFor(idx, `câu ${i + 1}/${slides.length}`));
    });
  }

  if (it.keyVerse) {
    const kv = it.keyVerse;
    if (!kv.text) { missing.push(`Câu gốc ${kv.ref}: thiếu nội dung`); return; }
    // câu gốc: cũng ưu tiên trọn 1 slide (giảm tới scriptureMin, tối đa 4 dòng chừa chỗ cho tham chiếu)
    const SX = 0.35, SW = W - 2 * SX, kvText = names(kv.text, kv.ref);
    let kpt = S.scripture, pieces = null;
    for (let p = S.scripture; p >= (S.scriptureMin || S.scripture); p--) {
      if (wrapCount(kvText, cpl(SW, p, "heading")) <= 4) { kpt = p; pieces = [[{ text: kvText }]]; break; }
    }
    const kper = cpl(SW, kpt, "heading");
    if (!pieces) pieces = splitProse([{ text: kvText }], kper, 4);
    pieces.forEach((p, i) => {
      const s = add("TITLE");
      text(s, "CÂU GỐC", { x: SX, y: 0.45, w: SW, h: 0.5, fontFace: F.heading, fontSize: 22, color: P.accent, bold: true, align: "center", charSpacing: 5 });
      text(s, balance(p.map((c) => c.text).join(" "), kper), { x: SX, y: 1.0, w: SW, h: 5.3, fontFace: F.heading, fontSize: kpt, italic: true, color: P.ivory, align: "center", valign: "middle", lineSpacingMultiple: 1.0, shadow: shadow() });
      if (i === pieces.length - 1) text(s, `(${kv.ref})`, { x: SX, y: 6.35, w: SW, h: 0.6, fontFace: F.heading, fontSize: 28, color: P.accent, align: "center", bold: true });
      s.addNotes(notesFor(idx, `câu gốc ${i + 1}/${pieces.length}`));
    });
  }
}

async function readingSlides(pres, add, it, idx, notesFor) {
  // có phụ đề (vd "An Tâm Do Xác Tín") → tựa nhỏ là tên mục, tựa lớn là phụ đề
  if (it.subtitle) await titleSlide(pres, add, { ...it, title: it.subtitle, showPerson: false }, idx, notesFor, it.title);
  else await titleSlide(pres, add, { ...it, showPerson: false }, idx, notesFor);
  let lines = it.lines;
  if (!lines && it.content) {
    const lib = readLibrary(it.content);
    if (lib.missing) missing.push(`Thư viện "${it.content}.md": chưa có nội dung chính thức (library/noi-dung/${it.content}.md)`);
    else lines = lib.lines;
  }
  if (!lines || !lines.length) {
    const s = add("CONTENT");
    text(s, `[THIẾU NỘI DUNG: ${it.title}]`, { x: MX, y: 2.8, w: CW, h: 1.4, fontSize: 44, bold: true, color: "FF8A80", align: "center" });
    s.addNotes(notesFor(idx, "THIẾU NỘI DUNG"));
    return;
  }
  // dòng: "HD: ..." | "HT: ..." | "..." ; dòng trống = ngắt slide
  const parsed = []; let block = [];
  for (const raw of lines) {
    if (!raw.trim()) { if (block.length) parsed.push(block); block = []; continue; }
    const m = /^(HD|HT):\s*(.*)$/.exec(raw.trim());
    block.push(m ? { role: m[1], text: names(m[2], it.title) } : { role: "", text: names(raw.trim(), it.title) });
  }
  if (block.length) parsed.push(block);
  const per = cpl(CW, S.reading, "bodyBold");
  const hasRoles = parsed.flat().some((l) => l.role);
  const slides = [];
  for (const b of parsed) {
    const groups = chunkLines(b.map((l) => l.text), per, cfg.maxLines.reading);
    let k = 0;
    for (const g of groups) { slides.push(b.slice(k, k + g.length)); k += g.length; }
  }
  slides.forEach((sl, i) => {
    const s = add("CONTENT");
    text(s, (it.subtitle ? it.subtitle + " · " : "") + it.title, { x: MX, y: 0.3, w: CW - 3, h: 0.42, fontSize: 16, color: P.muted });
    if (hasRoles) text(s, [
      { text: "Hướng dẫn", options: { color: P.text } }, { text: "   ·   ", options: { color: P.muted } },
      { text: "Hội Thánh", options: { color: P.response, bold: true } },
    ], { x: W - MX - 3.2, y: 0.3, w: 3.2, h: 0.42, fontSize: 16, align: "right" });
    const runs = sl.map((l, j) => ({ text: balance(l.text, per), options: { breakLine: j < sl.length - 1, color: l.role === "HT" ? P.response : P.text, bold: l.role === "HT" } }));
    text(s, runs, { x: MX, y: 0.85, w: CW, h: 6.1, fontSize: S.reading, align: "center", valign: "middle", lineSpacingMultiple: 1.05, paraSpaceAfter: 8, shadow: shadow() });
    s.addNotes(notesFor(idx, `${i + 1}/${slides.length}`));
  });
}

function sermonSlides(pres, add, it, idx, notesFor) {
  const s = add("TITLE");
  const hasKv = !!it.keyVerseText;
  // không có câu gốc → khối tựa nằm giữa slide; có câu gốc → đẩy lên trên
  const y0 = hasKv ? 1.35 : 2.2;
  ornament(pres, s, W / 2, y0 - 0.72, 1.6, P.accent);
  text(s, (it.kicker || "GIẢNG LỜI CHÚA").toUpperCase(), { x: MX, y: y0 - 0.55, w: CW, h: 0.5, fontFace: F.heading, fontSize: 22, color: P.accent, bold: true, align: "center", charSpacing: 5 });
  const theme0 = it.title.toUpperCase();
  const size = fitSize(theme0, CW - 1, hasKv ? 58 : 66, 2, "headingCaps", 40);
  const theme = balance(theme0, cpl(CW - 1, size, "headingCaps"));
  text(s, theme, { x: MX + 0.5, y: y0, w: CW - 1, h: 2.0, fontFace: F.heading, fontSize: size, color: P.accent, bold: true, align: "center", valign: "middle", lineSpacingMultiple: 0.95, glow: { size: 12, opacity: 0.35, color: P.accent }, shadow: shadow() });
  if (it.ref) text(s, it.ref, { x: MX, y: y0 + 2.15, w: CW, h: 0.55, fontFace: F.heading, fontSize: 28, color: P.ivory, italic: true, align: "center" });
  if (hasKv) {
    const kvSize = fitSize(it.keyVerseText, CW - 2, 24, 3, "body", 18);
    text(s, `“${names(it.keyVerseText, it.keyVerseRef || it.title)}”`, { x: MX + 1, y: 4.35, w: CW - 2, h: 1.45, fontSize: kvSize, color: P.text, italic: true, align: "center", valign: "middle", shadow: shadow() });
    if (it.keyVerseRef) text(s, `(${it.keyVerseRef})`, { x: MX, y: 5.8, w: CW, h: 0.45, fontSize: 20, color: P.accent, bold: true, align: "center" });
  }
  if (it.person) text(s, it.person, { x: MX, y: 6.55, w: CW, h: 0.5, fontSize: 22, color: P.muted, align: "center" });
  s.addNotes(notesFor(idx, "tựa bài giảng"));

  (it.points || []).forEach((pt, i) => {
    const p = typeof pt === "string" ? { text: pt } : pt;
    const ps = add("CONTENT");
    text(ps, it.title, { x: MX, y: 0.3, w: CW, h: 0.42, fontSize: 16, color: P.muted, align: "center" });
    if (p.marker) text(ps, p.marker, { x: MX, y: 1.2, w: CW, h: 1.0, fontFace: F.heading, fontSize: 54, color: P.accent, bold: true, align: "center" });
    const size2 = fitSize(p.text, CW, S.sermonPoint, 4, "bodyBold", 36);
    text(ps, p.text, { x: MX, y: 2.2, w: CW, h: 3.6, fontSize: size2, bold: true, align: "center", valign: "middle", shadow: shadow() });
    if (p.ref) text(ps, p.ref, { x: MX, y: 5.9, w: CW, h: 0.6, fontFace: F.heading, fontSize: 28, color: P.accent, italic: true, align: "center" });
    ps.addNotes(notesFor(idx, `ý ${i + 1}`));
  });
}

async function announcementSlides(pres, add, it, idx, notesFor) {
  await titleSlide(pres, add, { ...it, showPerson: false }, idx, notesFor);
  const list = it.announcements || [];
  if (!list.length) { missing.push("Thông báo: chưa có nội dung"); return; }
  const per = cpl(CW - 0.5, S.announcement, "body");
  const groups = chunkLines(list, per, cfg.maxLines.announcement);
  groups.forEach((g, i) => {
    const s = add("CONTENT");
    text(s, UP(it.title) + (groups.length > 1 ? `  (${i + 1}/${groups.length})` : ""), { x: MX, y: 0.35, w: CW, h: 0.6, fontFace: F.heading, fontSize: 28, color: P.accent, bold: true, align: "center" });
    const runs = g.map((l, j) => ({ text: l, options: { bullet: { code: "2022" }, breakLine: j < g.length - 1 } }));
    text(s, runs, { x: MX + 0.2, y: 1.15, w: CW - 0.4, h: 5.9, fontSize: S.announcement, align: "left", valign: "middle", paraSpaceAfter: 10, shadow: shadow() });
    s.addNotes(notesFor(idx, `thông báo ${i + 1}/${groups.length}`));
  });
}

async function closingSlide(pres, add, it, idx, notesFor, logo) {
  const sp = await special(it);
  const s = add(sp ? sp.master : "TITLE");
  const P0 = { ...P }; // dùng màu/font của ảnh đặc trưng (nếu có) cho slide này
  if (sp?.st.accent) P.accent = sp.st.accent;
  if (sp?.st.ivory) P.ivory = sp.st.ivory;
  const F0 = F.heading; if (sp?.st.headingFont) F.heading = sp.st.headingFont;
  try { closingBody(s, it, logo); } finally { Object.assign(P, P0); F.heading = F0; }
  s.addNotes(notesFor(idx));
}
function closingBody(s, it, logo) {
  let body = it.text;
  if (!body && it.content) {
    const lib = readLibrary(it.content);
    if (lib.missing) missing.push(`Thư viện "${it.content}.md": chưa có nội dung (slide ${it.title} chỉ hiện tựa)`);
    else body = lib.lines.filter(Boolean).join("\n");
  }
  if (fs.existsSync(logo)) s.addImage({ path: logo, x: W / 2 - 0.55, y: body ? 0.5 : 1.3, w: 1.1, h: 1.1, altText: "Logo Hội Thánh" });
  text(s, UP(it.title), { x: MX, y: body ? 1.7 : 2.6, w: CW, h: 1.3, fontFace: F.heading, fontSize: 66, color: P.accent, bold: true, align: "center", valign: "middle", glow: { size: 10, opacity: 0.3, color: P.accent }, shadow: shadow() });
  if (body) text(s, body, { x: MX + 0.6, y: 3.1, w: CW - 1.2, h: 3.2, fontFace: F.heading, fontSize: 30, italic: true, color: P.ivory, align: "center", valign: "middle", shadow: shadow() });
  text(s, `${cfg.church.denomination} · ${cfg.church.branch}`, { x: MX, y: 6.55, w: CW, h: 0.45, fontFace: F.heading, fontSize: 16, color: P.muted, align: "center", charSpacing: 2 });
}

// Kèm font để mang sang máy khác: output/fonts/ (chỉ font slide thật sự dùng) + CAI-FONT.txt + <tên>.zip gói tất cả.
async function packageFonts(pptxFile, outDir) {
  const JSZip = require("jszip");
  const zipIn = await JSZip.loadAsync(fs.readFileSync(pptxFile));
  const families = new Set();
  for (const name of Object.keys(zipIn.files).filter((n) => /^ppt\/(slides|slideLayouts|slideMasters)\/[^/]+\.xml$/.test(n))) {
    const xml = await zipIn.file(name).async("string");
    for (const m of xml.matchAll(/typeface="([^"+][^"]*)"/g)) if (Mz.FILES[m[1]]) families.add(m[1]);
  }
  const fontSrc = path.join(ROOT, "assets/fonts");
  const fontOut = path.join(outDir, "fonts");
  fs.mkdirSync(fontOut, { recursive: true });
  const files = [...families].flatMap((fam) => [...new Set(Object.values(Mz.FILES[fam]))])
    .filter((f) => fs.existsSync(path.join(fontSrc, f)));
  for (const f of files) fs.copyFileSync(path.join(fontSrc, f), path.join(fontOut, f));
  const guide = [
    "CÀI FONT TRƯỚC KHI MỞ FILE TRÌNH CHIẾU",
    "=======================================",
    `File ${path.basename(pptxFile)} dùng các font: ${[...families].join(", ")}.`,
    "Nếu máy chưa có, PowerPoint sẽ thay bằng font khác → vỡ bố cục, có thể lỗi dấu.",
    "",
    "WINDOWS:  mở thư mục fonts → chọn tất cả file .ttf (Ctrl+A) → chuột phải → \"Install for all users\"",
    "          (hoặc \"Cài đặt cho tất cả người dùng\"). Sau đó TẮT HẲN rồi mở lại PowerPoint.",
    "MAC:      mở thư mục fonts → chọn tất cả file .ttf → nhấp đúp → \"Install\" trong Font Book.",
    "          Sau đó thoát hẳn (Cmd+Q) rồi mở lại PowerPoint / Keynote.",
    "",
    "Kiểm tra: mở file, xem slide đầu — tiêu đề phải là chữ có chân (serif) trang trọng, không phải Arial/Calibri.",
  ].join("\n");
  fs.writeFileSync(path.join(outDir, "CAI-FONT.txt"), guide + "\n");
  const base = path.basename(pptxFile, ".pptx");
  const z = new JSZip();
  z.file(path.basename(pptxFile), fs.readFileSync(pptxFile));
  z.file("CAI-FONT.txt", guide + "\n");
  for (const f of files) z.file(`fonts/${f}`, fs.readFileSync(path.join(fontOut, f)));
  const zipPath = path.join(outDir, `${base}.zip`);
  fs.writeFileSync(zipPath, await z.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));
  return { zip: zipPath, files, families: [...families] };
}

main().catch((e) => { console.error(e); process.exit(1); });
