#!/usr/bin/env node
// Tự lấy lời Thánh ca, Kinh Thánh và Kinh Thánh Đối Đáp từ CSDL bài hát (data/tccd.db, CHỈ ĐỌC)
// rồi điền vào noi-dung.md của chương trình, để người dùng xác nhận trước khi nhập vào program.json.
//
//   node lookup-db.js programs/<dir>                       điền mọi mục còn trống, in báo cáo xác nhận
//   node lookup-db.js programs/<dir> --dry                 chỉ in báo cáo, không ghi file
//   node lookup-db.js programs/<dir> --only "Sống Với Chúa" --so 588
//         đổi một bài sang Thánh ca số 588 (sửa luôn tựa trong program.json và tiêu đề trong noi-dung.md)
//   node lookup-db.js programs/<dir> --only "Giăng 17" --ban "Bản Dịch Mới"      đổi bản dịch Kinh Thánh
//   --ghide        cho phép ghi đè cả nội dung người dùng đã dán tay (mặc định KHÔNG BAO GIỜ ghi đè)
//   --db <file>    dùng CSDL khác (mặc định <gốc dự án>/data/tccd.db)
//
// Thứ tự ưu tiên nội dung:  nội dung dán tay  >  CSDL  >  để trống (⚠️).
// Mục điền từ CSDL được đánh dấu bằng dòng <!-- csdl:<mã> ... --> ngay dưới tiêu đề. Người dùng sửa chữ trong mục
// đó thì mã không còn khớp → chạy lại script vẫn KHÔNG ghi đè. Mã thoát: 0 = ổn, 3 = không có CSDL.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { execFileSync } = require("child_process");
const { fixNames } = require("./divine-names");
const H = require("./headings");   // định dạng tiêu đề noi-dung.md, thư viện (dùng chung với make-noi-dung / import)
const C = require("./db-clean");   // làm sạch văn bản thô của CSDL (dùng chung với lint-db.js)

const args = process.argv.slice(2);
const dir = path.resolve(args[0] && !args[0].startsWith("--") ? args[0] : ".");
const flag = (n) => { const i = args.indexOf(n); return i < 0 ? null : args[i + 1] ?? ""; };
const has = (n) => args.includes(n);
const DRY = has("--dry"), GHIDE = has("--ghide");
const ONLY = flag("--only"), SO = flag("--so") ? parseInt(flag("--so"), 10) : null, BAN = flag("--ban");

const root = H.findRoot(dir);
const DB = path.resolve(flag("--db") || path.join(root, "data/tccd.db"));
if (!fs.existsSync(DB)) {
  console.log(`KHÔNG CÓ CSDL: ${path.relative(process.cwd(), DB)}\nLấy file này bằng một lệnh: bash .claude/skills/church-slides/scripts/extract-db.sh (cần ứng dụng Trình Chiếu Cơ Đốc đã cài; chi tiết trong duLieu_huongDan.md). Trong lúc chờ, người dùng dán lời vào noi-dung.md như bình thường.`);
  process.exit(3);
}

const progFile = path.join(dir, "program.json");
const prog = JSON.parse(fs.readFileSync(progFile, "utf8"));
const mdFile = path.join(dir, "noi-dung.md");
if (!fs.existsSync(mdFile)) execFileSync("node", [path.join(__dirname, "make-noi-dung.js"), dir], { stdio: "inherit" });

// ---------- tiện ích ----------
const q = (sql) => {
  const out = execFileSync("sqlite3", ["-readonly", "-json", DB, sql], { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  return out.trim() ? JSON.parse(out) : [];
};
const esc = (s) => String(s).replace(/'/g, "''");
const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[đĐÐ]/g, "d").toLowerCase().replace(/[^a-z0-9]/g, "");
const tokens = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[đĐÐ]/g, "d").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
const similar = (a, b) => {
  const A = new Set(tokens(a)), B = new Set(tokens(b));
  if (!A.size || !B.size) return true;
  let inter = 0; for (const t of A) if (B.has(t)) inter++;
  return inter / new Set([...A, ...B]).size >= 0.6;
};
const sha = (s) => crypto.createHash("sha1").update(s).digest("hex").slice(0, 8);
const titleCase = (s) => fixNames(String(s).replace(/\s+/g, " ").replace(/[?!.…]+$/, "").trim().toLocaleLowerCase("vi")
  .replace(/(^|\s)(\p{L})/gu, (m, a, b) => a + b.toLocaleUpperCase("vi")));
const canonBook = (s) => norm(String(s).trim().replace(/^(III|II|I)\s+/i, (m) => ({ i: "1 ", ii: "2 ", iii: "3 " }[m.trim().toLowerCase()])));
const stripHtml = C.stripMarkup;
const clip = (s, n = 70) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

// ---------- noi-dung.md → các khối "## ..." ----------
let mdLines = fs.readFileSync(mdFile, "utf8").split("\n");
function blocks() {
  const idx = [];
  mdLines.forEach((l, i) => { if (/^##\s+/.test(l)) idx.push(i); });
  return idx.map((s, k) => ({ start: s, end: k + 1 < idx.length ? idx[k + 1] : mdLines.length, heading: mdLines[s].replace(/\s+$/, "") }));
}
const findBlock = (prefix) => blocks().find((b) => b.heading === prefix || b.heading.startsWith(prefix + " ("));
const MARK = /^<!--\s*csdl:([0-9a-f]{8})\b.*-->\s*$/;
// nội dung "thật" của khối: bỏ tiêu đề, ghi chú khung (✅, (hướng dẫn)), dấu csdl, dòng chỉ có số câu trống
function bodyOf(b) {
  const body = mdLines.slice(b.start + 1, b.end);
  const marker = body.map((l) => MARK.exec(l)).find(Boolean);
  const real = body.filter(isReal);
  return { real, hash: marker ? marker[1] : null, text: real.join("\n").trim() };
}
// dòng "thật" của nội dung (bỏ dòng trống, dấu csdl, ghi chú khung, dòng chỉ có số câu) — dùng chung cho mã kiểm tra và so sánh
const isReal = (l) => l.trim() && !MARK.test(l) && !/^\s*✅/.test(l) && !/^\s*\(.*\)\s*$/.test(l) && !/^\s*\d+\s*$/.test(l);
// 'empty' = trống; 'csdl' = điền từ CSDL, chưa ai sửa; 'tay' = người dùng đã dán/sửa
function stateOf(b) {
  const { real, hash, text } = bodyOf(b);
  if (!real.length) return "empty";
  if (hash && sha(text) === hash) return "csdl";
  return "tay";
}
function writeBlock(prefix, newHeading, source, contentLines) {
  const b = findBlock(prefix);
  const text = contentLines.filter(isReal).join("\n").trim();
  const repl = [newHeading, `<!-- csdl:${sha(text)} ${source} -->`, ...contentLines, ""];
  mdLines.splice(b.start, b.end - b.start, ...repl);
}

// ---------- tra cứu ----------
let songIndex = null;
function songs() {
  if (songIndex) return songIndex;
  const cats = Object.fromEntries(q("SELECT ID, Ten FROM TC_TheLoai WHERE ID_TC_NgonNgu=1").map((r) => [r.ID, r.Ten]));
  songIndex = q("SELECT ID, So, Ten, ID_TC_TheLoai AS cat FROM TC_ThanhCa WHERE ID_TC_NgonNgu=1 AND ID_TC_TheLoai<>3")
    .map((r) => ({ ...r, catName: cats[r.cat] || `thể loại ${r.cat}`, n: norm(r.Ten) }));
  return songIndex;
}
const catRank = (c) => (c === 1 ? 0 : c === 2 ? 1 : c === 4 ? 2 : 3 + c);

function songTask(it) {
  const label = it.label || "", title = it.title || "";
  const nl = norm(label);
  let num = null, cat = null;
  let m = /^thanhca(\d+)$/.exec(nl); if (m) { num = +m[1]; cat = 1; }
  if (!m && (m = /^(?:tvchh|tonvinhchuahanghuu|tonvinh)(\d+)$/.exec(nl))) { num = +m[1]; cat = 2; }
  if (SO) { num = SO; cat = cat || 1; }
  const notes = [];
  let row = null, why = null;
  if (num) {
    row = songs().find((s) => s.cat === cat && s.So === num);
    if (!row) why = `không có bài số ${num} trong ${cat === 2 ? "Tôn Vinh Chúa Hằng Hữu" : "Thánh Ca"}`;
    else if (!SO && !similar(row.Ten, title)) {
      why = `số ${num} là "${row.Ten}", không khớp tựa "${title}" — xác nhận lại số bài hoặc tựa`;
      row = null;
    }
  } else {
    let c = songs().filter((s) => s.n === norm(title));
    if (!c.length && norm(title).length >= 6) {
      c = songs().filter((s) => s.n.includes(norm(title)) || norm(title).includes(s.n));
      if (c.length) notes.push("tựa gần đúng");
    }
    c.sort((a, b) => catRank(a.cat) - catRank(b.cat) || a.So - b.So);
    if (!c.length) why = `không tìm thấy bài tựa "${title}" trong CSDL`;
    else {
      row = c[0];
      if (c.length > 1) notes.push("còn bài trùng tựa: " + c.slice(1, 4).map((s) => `${s.catName} ${s.So}`).join(", "));
    }
  }
  if (!row) return { ok: false, why };
  const loi = (q(`SELECT Loi FROM TC_ThanhCa WHERE ID=${row.ID}`)[0] || {}).Loi || "";
  const lines = C.songLines(loi);
  if (!lines.length) return { ok: false, why: `bài ${row.catName} ${row.So} chưa có lời trong CSDL` };
  const odd = C.anomalies(lines.join("\n"));
  if (odd.length) notes.push(`THIẾU kiểm tra: còn ${odd.join(", ")} lạ trong lời (xem noi-dung.md)`);
  if (row.cat !== 1) notes.push(`${row.catName} (không phải Thánh Ca 903, slide tựa sẽ không ghi số)`);
  const out = (row.cat === 1 ? [`Thánh Ca ${row.So} - ${row.Ten.replace(/\s+/g, " ").trim()}`] : []).concat(lines);
  const verses = lines.filter((l) => /^Câu\s*\d+\s*:?$/i.test(l.trim())).length;
  const refrains = lines.filter((l) => /^(Điệp khúc|ĐK)\s*:?$/i.test(l.trim())).length;
  const first = lines.find((l) => l.trim() && !/^(Câu\s*\d+|Điệp khúc|ĐK)\s*:?$/i.test(l.trim())) || "";
  return { ok: true, row, out, notes, summary: `${row.catName} ${row.So} "${row.Ten.replace(/\s+/g, " ").trim()}" — ${verses || "?"} câu, ${refrains} điệp khúc, ${lines.filter((l) => l.trim()).length} dòng. Mở đầu: "${clip(first.trim())}"` };
}

function parseRef(ref) {
  const m = /^(.+?)\s+(\d+)\s*:\s*([\d\s,\-–]+)$/.exec(String(ref || "").trim());
  if (!m) return null;
  const set = new Set();
  for (const part of m[3].split(",")) {
    const r = /^\s*(\d+)\s*(?:[-–]\s*(\d+))?\s*$/.exec(part);
    if (!r) return null;
    for (let v = +r[1]; v <= +(r[2] || r[1]); v++) set.add(v);
  }
  return { book: m[1].trim(), chapter: m[2], verses: set };
}
function scriptureTask(it) {
  const p = parseRef(it.ref);
  if (!p) return { ok: false, why: `không đọc được tham chiếu "${it.ref}" (cần dạng "Giăng 17:3" hoặc "Thi Thiên 77:11-15")` };
  const vers = q("SELECT ID, Ma, Ten FROM KT_BanDich");
  const want = BAN || it.version;
  const notes = [];
  let ver = null;
  if (want) {
    const w = norm(want);
    ver = vers.find((v) => norm(v.Ten) === w || norm(v.Ma) === w) || vers.find((v) => norm(v.Ten).includes(w) || w.includes(norm(v.Ten)));
    if (!ver) return { ok: false, why: `không có bản dịch "${want}" trong CSDL (có: ${vers.filter((v) => [1, 2, 3, 6, 7].includes(v.ID)).map((v) => v.Ten).join("; ")})` };
  } else { ver = vers.find((v) => v.ID === 1); notes.push("chương trình chưa ghi bản dịch → dùng mặc định"); }
  // Tên sách khác nhau giữa các bản ("Thi-thiên" / "Thánh Thi", "Rô-ma" / "La-mã") nhưng số thứ tự sách (1–66) thì cố định:
  // tìm tên ở bản đang chọn rồi ở các bản tiếng Việt khác, lấy số thứ tự, rồi chọn sách cùng số thứ tự trong bản đang chọn.
  const books = q(`SELECT ID, TenSach, SoThuTu, ID_KT_BanDich AS ban FROM KT_Sach WHERE ID_KT_BanDich IN (${[ver.ID, 1, 2, 3, 6, 7].join(",")})`);
  const hitBook = [ver.ID, 1, 2, 3, 6, 7].map((id) => books.find((b) => b.ban === id && canonBook(b.TenSach) === canonBook(p.book))).find(Boolean);
  const book = hitBook && books.find((b) => b.ban === ver.ID && b.SoThuTu === hitBook.SoThuTu);
  if (!book) return { ok: false, why: `không tìm thấy sách "${p.book}" trong ${ver.Ten}` };
  const rows = q(`SELECT SoCau, NoiDung FROM KT_Cau WHERE ID_KT_Sach=${book.ID} AND Doan='${esc(p.chapter)}' ORDER BY SoThuTu`);
  const out = []; const got = new Set();
  for (const r of rows) {
    const m = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(String(r.SoCau).trim());
    if (!m) continue;
    const a = +m[1], b = +(m[2] || m[1]);
    const hit = [...p.verses].some((v) => v >= a && v <= b);
    if (!hit) continue;
    for (let v = a; v <= b; v++) got.add(v);
    if (b > a) notes.push(`câu ${a}-${b} được gộp thành một trong bản này`);
    out.push(`${a} ${stripHtml(r.NoiDung)}`);
  }
  const odd = C.anomalies(out.join("\n"));
  if (odd.length) notes.push(`THIẾU kiểm tra: còn ${odd.join(", ")} lạ trong câu (xem noi-dung.md)`);
  const missing = [...p.verses].filter((v) => !got.has(v));
  if (!out.length) return { ok: false, why: `không có ${book.TenSach} ${p.chapter}:${[...p.verses].join(",")} trong ${ver.Ten}` };
  if (missing.length) notes.push(`THIẾU câu ${missing.join(", ")} (không có trong CSDL)`);
  return { ok: true, ver, out, notes, summary: `${it.ref} — ${ver.Ten}: ${out.length} câu. Câu đầu: "${clip(out[0], 90)}"` };
}

function doiDapTask(it) {
  const m = /doi-?dap-(\d+)$/i.exec(it.content || "") || /(?:đối đáp|doi dap).*?(\d+)/i.exec(it.title || "");
  const so = SO || (m && +m[1]);
  if (!so) return { ok: false, why: "không biết số bài Kinh Thánh Đối Đáp" };
  const song = q(`SELECT ID, Ten FROM TC_ThanhCa WHERE ID_TC_TheLoai=3 AND ID_TC_NgonNgu=1 AND So=${so}`)[0];
  if (!song) return { ok: false, why: `không có Kinh Thánh Đối Đáp số ${so}` };
  const rows = q(`SELECT DiepKhuc, NoiDung FROM TC_Loi WHERE ID_TC_ThanhCa=${song.ID} ORDER BY ID`);
  const head = rows.shift();
  const heading = (head && head.NoiDung || "").replace(/\r/g, "").split("\n").map((s) => s.trim()).filter(Boolean);
  const topic = titleCase(heading[heading.length - 1] || song.Ten);
  // CSDL cắt câu dài thành 2 hàng liên tiếp cùng người đọc, nối bằng "…": ghép lại (xem db-clean.js)
  const merged = C.mergeSplitRows(rows
    .map((r) => ({ ht: Number(r.DiepKhuc) === 1, t: String(r.NoiDung).replace(/\s+/g, " ").trim() }))
    .filter((r) => r.t));
  const out = [];
  merged.forEach((r) => { out.push(`${r.ht ? "HT" : "HD"}: ${r.t}`); if (r.ht) out.push(""); });
  const pairs = merged.filter((r) => r.ht).length;
  const odd = C.anomalies(out.join("\n"));
  const notes = odd.length ? [`THIẾU kiểm tra: còn ${odd.join(", ")} lạ trong lời (xem noi-dung.md)`] : [];
  return { ok: true, so, topic, out, notes, summary: `Kinh Thánh Đối Đáp số ${so} "${topic}" — ${pairs} cặp HD/HT. Mở đầu: "${clip(out[0] || "", 80)}"` };
}

// ---------- chạy ----------
const report = []; // {icon, line}
const todo = { ok: 0, warn: 0, skip: 0 };
const add = (icon, line) => { report.push(`${icon} ${line}`); icon === "✅" ? todo.ok++ : icon === "⚠️" ? todo.warn++ : todo.skip++; };
let progChanged = false;
const wantItem = (heading) => !ONLY || norm(heading).includes(norm(ONLY));

for (const it of prog.items || []) {
  if (it.titleOnly) continue;
  let prefix, build;
  if (it.kind === "song") {
    prefix = H.prefixFor(it);
    if (!wantItem(prefix)) continue;
    if ((it.lyrics || it.pptx) && !ONLY) { add("•", `${it.label ? it.label + " — " : ""}${it.title}: đã có lời trong program.json, bỏ qua`); continue; }
    build = songTask;
  } else if (it.kind === "scripture") {
    prefix = H.prefixFor(it);
    if (!wantItem(prefix)) continue;
    if (it.verses && it.verses.length && !ONLY) { add("•", `Kinh Thánh ${it.ref}: đã có nội dung trong program.json, bỏ qua`); continue; }
    build = scriptureTask;
  } else if (it.kind === "reading" && /doi-?dap-\d+$/i.test(it.content || "")) {
    prefix = H.prefixFor(it);
    if (!wantItem(prefix + " " + it.title)) continue;
    if (!H.libMissing(root, it.content) && !ONLY) { add("•", `${it.title}: đã có trong thư viện (library/noi-dung/${it.content}.md), bỏ qua`); continue; }
    build = doiDapTask;
  } else continue;

  const block = findBlock(prefix);
  const name = it.kind === "song" ? `${it.label ? it.label + " — " : ""}${it.title}` : it.kind === "scripture" ? `Kinh Thánh ${it.ref}` : it.title;
  if (!block) { add("⚠️", `${name}: chưa có tiêu đề trong noi-dung.md (chạy make-noi-dung.js để xem mục thiếu)`); continue; }
  const st = stateOf(block);
  if (st === "tay" && !GHIDE) { add("•", `${name}: giữ nguyên nội dung bạn đã dán/sửa tay (dán tay luôn ưu tiên hơn CSDL)`); continue; }

  const r = build(it);
  if (!r.ok) { add("⚠️", `${name}: ${r.why}`); continue; }
  const src = it.kind === "song" ? `${r.row.catName.replace(/\s+/g, "")}#${r.row.So}` : it.kind === "scripture" ? `KT:${r.ver.Ma}` : `KTDD#${r.so}`;
  let newHeading = block.heading;
  if (it.kind === "scripture") newHeading = `${H.prefixFor(it)} (${r.ver.Ten})`;
  if (it.kind === "song" && SO) { // đổi sang bài khác: cập nhật tựa (và nhãn nếu nhãn chỉ là "Thánh ca [số]")
    const newTitle = titleCase(r.row.Ten);
    if (/^thánh ca( \d+)?$/i.test(it.label || "")) it.label = `Thánh ca ${r.row.So}`;
    it.title = newTitle; progChanged = true;
    newHeading = H.prefixFor(it);
  }
  if (it.kind === "scripture" && (BAN || !it.version)) { it.version = r.ver.Ten; progChanged = true; }
  writeBlock(prefix, newHeading, src, r.out);
  const extra = r.notes && r.notes.length ? `  [${r.notes.join("; ")}]` : "";
  const chg = it.kind === "song" && SO ? `  (đã đổi tựa trong program.json thành "${it.title}")` : "";
  add(r.notes && r.notes.some((n) => /THIẾU|không phải Thánh Ca|trùng tựa|gần đúng|gộp/.test(n)) ? "⚠️" : "✅", `${name} → ${r.summary}${extra}${chg}`);
}

if (!DRY) {
  fs.writeFileSync(mdFile, mdLines.join("\n"));
  if (progChanged) fs.writeFileSync(progFile, JSON.stringify(prog, null, 2) + "\n");
}
console.log(`${DRY ? "[CHẠY THỬ — chưa ghi file] " : ""}Kết quả tra CSDL cho ${path.relative(process.cwd(), dir) || dir}:\n`);
console.log(report.join("\n"));
console.log(`\n✅ ${todo.ok} điền được · ⚠️ ${todo.warn} cần xem lại · • ${todo.skip} giữ nguyên/bỏ qua`);
if (!DRY && (todo.ok || todo.warn)) console.log(`Đã ghi vào ${path.relative(process.cwd(), mdFile)} (mục từ CSDL có dòng <!-- csdl:... -->). CHỜ NGƯỜI DÙNG XÁC NHẬN rồi mới chạy import-noi-dung.js.`);
