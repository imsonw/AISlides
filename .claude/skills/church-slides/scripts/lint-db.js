#!/usr/bin/env node
// Quét TOÀN BỘ CSDL bài hát (data/tccd.db, chỉ đọc) tìm lỗi dữ liệu còn sót sau khi làm sạch bằng db-clean.js
// (cùng bộ làm sạch lookup-db.js dùng) — để phát hiện lỗi như "[note]…[/note]" trong câu Kinh Thánh hay hàng Đối Đáp
// bị cắt bằng "…" TRƯỚC khi gặp chúng ở một chương trình thật. Chạy lại mỗi khi cập nhật CSDL mới (extract-db.sh).
//   node lint-db.js [--db <file>] [--quick]      --quick: chỉ quét Bản Truyền Thống 1925 (nhanh hơn)
//   Mã thoát: 0 = sạch, 1 = còn lỗi, 3 = không có CSDL.
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const C = require("./db-clean");
const { findRoot } = require("./headings");

const args = process.argv.slice(2);
const flag = (n) => { const i = args.indexOf(n); return i < 0 ? null : args[i + 1]; };
const DB = path.resolve(flag("--db") || path.join(findRoot(__dirname), "data/tccd.db"));
if (!fs.existsSync(DB)) { console.log(`KHÔNG CÓ CSDL: ${DB}\nChạy: bash .claude/skills/church-slides/scripts/extract-db.sh`); process.exit(3); }

const q = (sql) => {
  const out = execFileSync("sqlite3", ["-readonly", "-json", DB, sql], { encoding: "utf8", maxBuffer: 1024 * 1024 * 1024 });
  return out.trim() ? JSON.parse(out) : [];
};
const problems = []; // LỖI: { area, count, examples[] }
const infos = [];    // GHI NHẬN (đặc điểm có thật của bản dịch, không phải lỗi cần sửa)
const push = (list) => (area, ex) => { let p = list.find((x) => x.area === area); if (!p) list.push((p = { area, count: 0, examples: [] })); p.count++; if (p.examples.length < 3) p.examples.push(ex); };
const note = push(problems), info = push(infos);
const clip = (s) => String(s).replace(/\s+/g, " ").slice(0, 70);

// 1) lời Thánh Ca (thể loại 1) và Tôn Vinh Chúa Hằng Hữu (thể loại 2)
const songs = q("SELECT So, Ten, ID_TC_TheLoai AS cat, Loi FROM TC_ThanhCa WHERE ID_TC_NgonNgu=1 AND ID_TC_TheLoai IN (1,2)");
for (const s of songs) {
  const lines = C.songLines(s.Loi);
  const tag = `${s.cat === 1 ? "Thánh Ca" : "TVCHH"} ${s.So} "${clip(s.Ten)}"`;
  if (!lines.length) { note("bài hát không có lời", tag); continue; }
  for (const a of C.anomalies(lines.join("\n"))) note(`lời bài hát còn ${a}`, tag);
}

// 2) Kinh Thánh Đối Đáp (thể loại 3): sau khi ghép hàng bị cắt, không được còn "…" đầu/cuối hàng hay ký hiệu lạ
const dd = q("SELECT c.So, l.ID_TC_ThanhCa AS bai, l.DiepKhuc AS dk, l.NoiDung AS nd FROM TC_Loi l JOIN TC_ThanhCa c ON c.ID=l.ID_TC_ThanhCa WHERE c.ID_TC_NgonNgu=1 AND c.ID_TC_TheLoai=3 ORDER BY c.So, l.ID");
const byBai = new Map();
for (const r of dd) { if (!byBai.has(r.so ?? r.So)) byBai.set(r.So, []); byBai.get(r.So).push(r); }
for (const [so, rows] of byBai) {
  rows.shift(); // hàng đầu là tiêu đề
  const merged = C.mergeSplitRows(rows.map((r) => ({ ht: Number(r.dk) === 1, t: String(r.nd).replace(/\s+/g, " ").trim() })).filter((r) => r.t));
  for (const r of merged) {
    if (C.ELL_START.test(r.t)) note("Đối Đáp: hàng mở đầu bằng “…” mà không ghép được với hàng trước", `Đối Đáp ${so}: ${clip(r.t)}`);
    for (const a of C.anomalies(r.t)) note(`Đối Đáp còn ${a}`, `Đối Đáp ${so}: ${clip(r.t)}`);
  }
}

// 3) Kinh Thánh tiếng Việt: Bản Truyền Thống 1925 (1) và, nếu không --quick, 4 bản còn lại
const vers = args.includes("--quick") ? [1] : [1, 2, 3, 6, 7];
let nVerses = 0;
for (const v of vers) {
  const ten = (q(`SELECT Ten FROM KT_BanDich WHERE ID=${v}`)[0] || {}).Ten || v;
  const rows = q(`SELECT s.TenSach AS sach, c.Doan AS doan, c.SoCau AS cau, c.NoiDung AS nd FROM KT_Cau c JOIN KT_Sach s ON s.ID=c.ID_KT_Sach WHERE s.ID_KT_BanDich=${v}`);
  nVerses += rows.length;
  // Bản mặc định (1925) phải sạch hoàn toàn. Với các bản khác, 3 điều sau là đặc điểm có thật của bản dịch (ghi nhận, không phải lỗi):
  // câu bỏ trống vì bản gốc không có, số câu dạng "4a/4b", và dấu [...] đánh dấu đoạn có dị bản. Thẻ HTML/ký tự lạ vẫn là lỗi.
  const flag2 = (area, ex) => (v === 1 ? note(area, ex) : info(area, ex));
  for (const r of rows) {
    const t = C.stripMarkup(r.nd);
    if (!t) { flag2(`Kinh Thánh ${ten}: câu rỗng`, `${r.sach} ${r.doan}:${r.cau}`); continue; }
    if (!/^(\d+)(-\d+)?$/.test(String(r.cau).trim())) flag2(`Kinh Thánh ${ten}: số câu lạ`, `${r.sach} ${r.doan}:${r.cau}`);
    for (const a of C.anomalies(t)) (a === "ký hiệu [...]" ? flag2 : note)(`Kinh Thánh ${ten} còn ${a}`, `${r.sach} ${r.doan}:${r.cau} "${clip(t)}"`);
  }
}

console.log(`Đã quét: ${songs.length} bài hát, ${byBai.size} bài Đối Đáp, ${nVerses.toLocaleString("vi")} câu Kinh Thánh (${vers.length} bản).`);
if (infos.length) console.log("ℹ️  Ghi nhận (đặc điểm của các bản dịch khác, lookup-db.js tự báo ⚠️ khi gặp):\n" + infos.map((p) => `     • ${p.area}: ${p.count}`).join("\n"));
if (!problems.length) { console.log("✅ Dữ liệu sạch."); process.exit(0); }
for (const p of problems) console.log(`❌ ${p.area}: ${p.count}\n${p.examples.map((e) => "     • " + e).join("\n")}`);
process.exit(1);
