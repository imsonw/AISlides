// Kinh Thánh Đối Đáp lấy thẳng từ CSDL (không còn thư viện library/noi-dung/): lời CSDL là chuẩn — giữ nguyên từng hàng,
// kể cả hàng nối bằng "…" và ghi chú trong ngoặc; chỉ gộp khoảng trắng/xuống dòng giữa câu.
// Bản mẫu 29/11 (Đối Đáp số 12) cũng so với CSDL, không so với bản thư viện cũ.
// Tín điều và Chúc phước: luôn chỉ slide tựa, không cần nội dung.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { SCRIPTS, HAS_DB, DB, run, tempProgram, execFileSync } = require("./helpers");

const opt = { skip: HAS_DB ? false : "chưa có data/tccd.db (chạy extract-db.sh)" };
const imp = path.join(SCRIPTS, "import-noi-dung.js");

function pipeline(items) {
  const t = tempProgram("dd", { type: "tho-phuong", date: "2026-01-01", title: "Thử", items });
  run(path.join(SCRIPTS, "make-noi-dung.js"), [t.dir]);
  const l = run(path.join(SCRIPTS, "lookup-db.js"), [t.dir]);
  const i = run(imp, [t.dir]);
  const prog = JSON.parse(fs.readFileSync(path.join(t.dir, "program.json"), "utf8"));
  const md = fs.readFileSync(path.join(t.dir, "noi-dung.md"), "utf8");
  return { t, lookup: l.out, imp: i.out, prog, md };
}

// hàng của bài Đối Đáp số n trong CSDL (bỏ hàng tiêu đề), chỉ gộp khoảng trắng
function dbRows(n) {
  const sql = `SELECT l.DiepKhuc AS dk, l.NoiDung AS nd FROM TC_Loi l JOIN TC_ThanhCa c ON c.ID=l.ID_TC_ThanhCa WHERE c.ID_TC_NgonNgu=1 AND c.ID_TC_TheLoai=3 AND c.So=${n} ORDER BY l.ID`;
  const rows = JSON.parse(execFileSync("sqlite3", ["-readonly", "-json", DB, sql], { encoding: "utf8" }) || "[]");
  rows.shift();
  return rows.map((r) => `${Number(r.dk) === 1 ? "HT" : "HD"}: ${String(r.nd).replace(/\s+/g, " ").trim()}`).filter((l) => !/^H[DT]: $/.test(l));
}
// so chữ, bỏ qua Ð/Đ và hoa/thường danh xưng (import chuẩn hoá theo quy tắc chung, không đổi từ)
const loose = (s) => s.replace(/Ð/g, "Đ").toLowerCase();

for (const n of [12, 26]) {
  test(`Đối Đáp số ${n}: lời trong program.json giống từng hàng CSDL (không ghép, không bỏ hàng "…")`, opt, () => {
    const { t, prog, md } = pipeline([{ kind: "reading", title: `Kinh Thánh đối đáp số ${n}`, content: `kinh-thanh-doi-dap-${n}` }]);
    try {
      assert.ok(md.includes(`## Kinh Thánh Đối Đáp số ${n}`), md.slice(0, 400));
      const got = (prog.items[0].lines || []).filter(Boolean);
      assert.deepStrictEqual(got.map(loose), dbRows(n).map(loose));
    } finally { t.cleanup(); }
  });
}

test("Đối Đáp 26: giữ hàng nối bằng “…”; xuống dòng giữa câu gộp thành một dòng; 2 hàng HT liền nhau chung một slide", opt, () => {
  const { t, prog } = pipeline([{ kind: "reading", title: "Kinh Thánh đối đáp số 26", content: "kinh-thanh-doi-dap-26" }]);
  try {
    const lines = prog.items[0].lines;
    assert.ok(lines.includes("HD: … vì biết rằng công khó của anh em trong Chúa chẳng phải là vô ích đâu."), lines.join("\n"));
    assert.ok(lines.some((l) => l.endsWith("làm công việc Chúa cách dư dật luôn,…")), "xuống dòng giữa câu chưa được gộp");
    const i = lines.findIndex((l) => l.startsWith("HT: Vì tình yêu thương của Đấng Christ"));
    assert.ok(i >= 0 && lines[i + 1].startsWith("HT: … và chúng tôi"), lines.slice(i, i + 2).join(" | "));
  } finally { t.cleanup(); }
});

test("Đối Đáp 95: ghi chú trong ngoặc của CSDL được giữ nguyên", opt, () => {
  const { t, prog } = pipeline([{ kind: "reading", title: "Kinh Thánh đối đáp số 95", content: "kinh-thanh-doi-dap-95" }]);
  try {
    assert.ok(prog.items[0].lines.some((l) => l.includes("(ấy là điều răn thứ nhứt, có một lời hứa nối theo)")));
  } finally { t.cleanup(); }
});

test("Tín điều và Chúc phước: không tạo khối nội dung, không báo thiếu", () => {
  const t = tempProgram("td", {
    type: "tho-phuong", date: "2026-01-01", title: "Thử",
    items: [
      { kind: "reading", title: "Xác quyết niềm tin", subtitle: "Bài Tín Điều Các Sứ Đồ", content: "tin-dieu-cac-su-do" },
      { kind: "closing", title: "Chúc phước", content: "chuc-phuoc" },
    ],
  });
  try {
    run(path.join(SCRIPTS, "make-noi-dung.js"), [t.dir]);
    const md = fs.readFileSync(path.join(t.dir, "noi-dung.md"), "utf8");
    assert.ok(!/^## .*(Tín Điều|Chúc phước|Thư viện)/m.test(md), md);
  } finally { t.cleanup(); }
});

test("noi-dung.md cũ còn mục \"## Thư viện: …\" → nhập bỏ qua, không báo nhầm là bài hát", () => {
  const t = tempProgram("old", { type: "tho-phuong", date: "2026-01-01", title: "Thử", items: [{ kind: "closing", title: "Chúc phước", content: "chuc-phuoc" }] });
  try {
    fs.writeFileSync(path.join(t.dir, "noi-dung.md"), "# Nội dung\n\n## Thư viện: chuc-phuoc (Chúc phước)\nNguyện xin Đức Chúa Trời…\n");
    const r = run(imp, [t.dir]);
    assert.match(r.out, /Bỏ qua mục cũ/);
    assert.ok(!/Không thấy bài hát/.test(r.out), r.out);
  } finally { t.cleanup(); }
});

test("Đối Đáp dán tay trong noi-dung.md (không có dấu CSDL) → nhập vào lines, chuẩn hoá HD/HT", () => {
  const t = tempProgram("tay", { type: "tho-phuong", date: "2026-01-01", title: "Thử", items: [{ kind: "reading", title: "Kinh Thánh đối đáp số 7", content: "kinh-thanh-doi-dap-7" }] });
  try {
    fs.writeFileSync(path.join(t.dir, "noi-dung.md"), "# Nội dung\n\n## Kinh Thánh Đối Đáp số 7 (Thử)\nhd:  Dòng   một\nHT: Dòng hai\n\nHD: Dòng ba\n");
    run(imp, [t.dir]);
    const prog = JSON.parse(fs.readFileSync(path.join(t.dir, "program.json"), "utf8"));
    assert.deepStrictEqual(prog.items[0].lines, ["HD: Dòng một", "HT: Dòng hai", "", "HD: Dòng ba"]);
  } finally { t.cleanup(); }
});
