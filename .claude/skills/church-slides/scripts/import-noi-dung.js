#!/usr/bin/env node
// Đọc noi-dung.md và ghép lời bài hát / Kinh Thánh vào program.json (theo tên bài).
//   node import-noi-dung.js programs/<dir> [--ghi-de-thu-vien]   (mặc định KHÔNG ghi đè file thư viện đã có nội dung)
// Hỗ trợ nhãn đoạn: [C1] [ĐK] | "Câu 1:" "Điệp khúc:" "ĐK:" | không nhãn (cả bài = 1 đoạn).
// "Thứ tự:" tuỳ chọn — không có thì lấy theo thứ tự xuất hiện (điệp khúc chép lặp lại vẫn đúng).
// Chỉ sửa định dạng, KHÔNG sửa chữ: bỏ khoảng trắng thừa, Ð (U+00D0) → Đ, tách 2 câu chung 1 dòng.
const fs = require("fs");
const path = require("path");
const { fixNames, findAmbiguous } = require("./divine-names");
const H = require("./headings"); // định dạng tiêu đề + thư viện: dùng chung với make-noi-dung.js / lookup-db.js

const GHI_DE_THU_VIEN = process.argv.includes("--ghi-de-thu-vien"); // mặc định KHÔNG ghi đè thư viện đã có nội dung
const dir = path.resolve(process.argv.slice(2).find((a) => !a.startsWith("--")) || ".");
const progFile = path.join(dir, "program.json");
const prog = JSON.parse(fs.readFileSync(progFile, "utf8"));
const md = fs.readFileSync(path.join(dir, "noi-dung.md"), "utf8").replace(/<!--[\s\S]*?-->/g, "");

const norm = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[đĐÐ]/g, "d").toLowerCase().replace(/[^a-z0-9]/g, "");
// "Giê - xu" → "Giê-xu" (gạch nối giữa chữ thường bị gõ thừa khoảng trắng, làm vỡ chữ khi xuống dòng)
const clean = (s) => s.replace(/Ð/g, "Đ").replace(/\s+/g, " ").replace(/(\p{L}) - (\p{Ll})/gu, "$1-$2").trim();
// danh xưng của Chúa: tự sửa loại chắc chắn, ghi lại để báo cáo; gom các chữ cần xem lại
const nameFixes = [], nameWarn = [];
const names = (line, where) => {
  const f = fixNames(line);
  if (f !== line) nameFixes.push(`   ${where}: "${line}" → "${f}"`);
  const a = findAmbiguous(f);
  if (a.length) nameWarn.push(`   ${where}: "${f}"  (viết thường: ${a.join(", ")})`);
  return f;
};
// tách "câu một. Câu hai" thành 2 dòng (chỉ khi sau dấu câu là chữ HOA)
const splitSentences = (l) => l.split(/(?<=[.!?])\s+(?=\p{Lu})/u);

// --- tách các khối "## ..." (bỏ dòng ghi chú của khung: "✅ đã có..." và "(hướng dẫn...)") ---
const blocks = [];
let cur = null;
for (const raw of md.split("\n")) {
  const h = /^##\s+(.*)$/.exec(raw);
  if (h) { cur = { heading: clean(h[1]), lines: [] }; blocks.push(cur); continue; }
  if (/^\s*✅/.test(raw) || /^\s*\(.*\)\s*$/.test(raw)) continue;
  if (cur) cur.lines.push(raw);
}

function parseSong(lines) {
  let order = null, number = null;
  const sections = {}; const seq = [];
  let key = null, buf = [], verseAuto = 0;
  const flush = () => {
    if (key === null && !buf.some((l) => l)) { buf = []; return; }
    const k = key || "C1";
    // bỏ dòng trống đầu/cuối
    while (buf.length && !buf[0]) buf.shift();
    while (buf.length && !buf[buf.length - 1]) buf.pop();
    if (!buf.length) { buf = []; return; }
    if (sections[k] && sections[k].join("\n") !== buf.join("\n")) {
      // cùng nhãn nhưng khác lời → đoạn mới
      let i = 2; while (sections[`${k}-${i}`]) i++;
      sections[`${k}-${i}`] = buf; seq.push(`${k}-${i}`);
    } else { sections[k] = buf; seq.push(k); }
    buf = [];
  };
  for (const raw of lines) {
    const l = clean(raw);
    const ord = /^Thứ tự:\s*(.*)$/i.exec(l);
    if (ord) { const o = ord[1].split(/[,\s]+/).filter(Boolean); if (o.length) order = o; continue; }
    const hymn = /^Thánh ca\s+(\d+)\s*[-–:]/i.exec(l);              // dòng tựa "Thánh Ca 516 - ..." → lấy số bài
    if (hymn) { number = hymn[1]; continue; }
    const lab = /^\[(.+?)\]$/.exec(l) || /^(Câu\s*\d+|Điệp khúc|ĐK|Đk|Coda|Kết)\s*:?\s*$/i.exec(l);
    if (lab) {
      flush();
      const t = lab[1];
      const v = /Câu\s*(\d+)/i.exec(t);
      key = v ? `C${v[1]}` : /điệp khúc|^đk$/i.test(t) ? "ĐK" : t.toUpperCase();
      if (/^C$/.test(key)) key = `C${++verseAuto}`;
      continue;
    }
    if (!l) { buf.push(""); continue; }
    buf.push(...splitSentences(l));
  }
  flush();
  // gộp nhiều dòng trống liên tiếp
  for (const k of Object.keys(sections)) sections[k] = sections[k].filter((l, i, a) => l || a[i - 1]);
  return { order: order || seq, sections, number };
}

function parseScripture(heading, lines) {
  const verses = []; let version;
  const v = /\(([^)]*)\)/.exec(heading);
  if (v && !/ghi tên bản dịch/i.test(v[1])) version = v[1];
  for (const raw of lines) {
    const l = clean(raw);
    const m = /^(\d+)\s+(.+)$/.exec(l);
    if (m) verses.push({ n: +m[1], text: m[2] });
    else if (verses.length && l && !/^[\p{L} ]+\d+:\d+/u.test(l)) verses[verses.length - 1].text += " " + l;
  }
  return { verses, version };
}

const report = [];
for (const b of blocks) {
  const content = b.lines.filter((l) => clean(l));
  if (/^Kinh Thánh\b/i.test(b.heading)) {
    const it = prog.items.find((x) => x.kind === "scripture" && b.heading.includes(x.ref));
    if (!it) { report.push(`⚠️  Không thấy mục Kinh Thánh khớp với "${b.heading}"`); continue; }
    const { verses, version } = parseScripture(b.heading, b.lines);
    if (!verses.length) { report.push(`⚠️  ${b.heading}: chưa có câu nào`); continue; }
    for (const v of verses) v.text = names(v.text, `${it.ref} c.${v.n}`);
    it.verses = verses;
    if (version) it.version = version; else delete it.version;
    report.push(`✅ ${it.ref}: ${verses.length} câu${version ? " (" + version + ")" : " — ⚠️ chưa ghi tên bản dịch"}`);
    continue;
  }
  if (/^Giảng luận/i.test(b.heading)) continue;
  // "## Thư viện: <id> (Tên)" → lưu vào library/noi-dung/<id>.md để dùng lại các tuần sau
  const lib = H.LIB_HEADING.exec(b.heading);
  if (lib) {
    const body = b.lines.map((l) => l.replace(/\s+$/, "")).filter((l) => !/^\(.*\)$/.test(l.trim()));
    while (body.length && !body[0].trim()) body.shift();
    while (body.length && !body[body.length - 1].trim()) body.pop();
    if (!body.length) { report.push(`·  Thư viện ${lib[1]}: trống (giữ nguyên)`); continue; }
    const root = H.findRoot(dir);
    const title = (/\((.*)\)\s*$/.exec(b.heading) || [])[1] || lib[1];
    const text = body.map((l) => (l.trim() ? names(clean(l).replace(/^(HD|HT)\s*:\s*/i, (m, r) => r.toUpperCase() + ": "), lib[1]) : ""));
    const content = `---\ntitle: "${title}"\n---\n${text.join("\n")}\n`;
    const libPath = H.libFile(root, lib[1]);
    // Thư viện dùng chung cho mọi chương trình: file đã có nội dung thật thì KHÔNG ghi đè trừ khi người dùng yêu cầu rõ
    if (fs.existsSync(libPath) && !H.libMissing(root, lib[1]) && !GHI_DE_THU_VIEN) {
      const cur = fs.readFileSync(libPath, "utf8");
      if (cur === content) { report.push(`·  Thư viện ${lib[1]}: đã có, nội dung giống hệt (không đổi)`); continue; }
      const a = cur.split("\n"), n = content.split("\n"), diff = [];
      for (let i = 0; i < Math.max(a.length, n.length) && diff.length < 4; i++) if ((a[i] || "") !== (n[i] || "")) diff.push(`   dòng ${i + 1}: "${(a[i] || "").slice(0, 60)}" → "${(n[i] || "").slice(0, 60)}"`);
      report.push(`⚠️  Thư viện ${lib[1]}: đã có file library/noi-dung/${lib[1]}.md khác với mục này trong noi-dung.md — GIỮ NGUYÊN file thư viện. Khác ở:`, ...diff, `   Muốn thay bằng nội dung trong noi-dung.md: chạy lại với --ghi-de-thu-vien`);
      continue;
    }
    fs.writeFileSync(libPath, content);
    report.push(`✅ Thư viện ${lib[1]}: đã lưu ${text.filter(Boolean).length} dòng vào library/noi-dung/${lib[1]}.md`);
    continue;
  }
  const title = b.heading.includes(" - ") ? b.heading.split(" - ").slice(1).join(" - ") : b.heading;
  const it = prog.items.find((x) => x.kind === "song" && norm(x.title) === norm(title))
    || prog.items.find((x) => x.kind === "song" && (norm(title).includes(norm(x.title)) || norm(x.title).includes(norm(title))));
  if (!it) { report.push(`⚠️  Không thấy bài hát khớp với "${b.heading}"`); continue; }
  if (!content.some((l) => !/^(Thứ tự:|\[.*\]$)/.test(clean(l)))) { report.push(`·  ${it.title}: trống (giữ nguyên)`); continue; }
  const { number, ...lyrics } = parseSong(b.lines);
  if (number) it.number = number;               // số thánh ca → tựa "THÁNH CA 179"
  for (const [k, sec] of Object.entries(lyrics.sections)) lyrics.sections[k] = sec.map((l) => (l ? names(l, `${it.title} [${k}]`) : l));
  it.lyrics = lyrics; delete it.pptx;
  const nLines = Object.values(lyrics.sections).reduce((s, a) => s + a.filter(Boolean).length, 0);
  report.push(`✅ ${it.title}${it.number ? " (TC " + it.number + ")" : ""}: ${Object.keys(lyrics.sections).length} đoạn, ${nLines} dòng, thứ tự ${lyrics.order.join(" → ")}`);
}

fs.writeFileSync(progFile, JSON.stringify(prog, null, 2) + "\n");
if (nameFixes.length) report.push(`\n✏️  Đã chuẩn hoá danh xưng (${nameFixes.length}):`, ...nameFixes);
if (nameWarn.length) report.push(`\n🔎 CẦN XEM danh xưng viết thường — nếu chỉ về Chúa thì sửa HOA trong noi-dung.md rồi nhập lại; nếu chỉ người thì giữ nguyên (${nameWarn.length}):`, ...nameWarn);
console.log(report.join("\n"));
