// Tự tra CSDL: so với "bản chuẩn" là lời người dùng đã dán tay ở chương trình 29/11 (tests/fixtures/golden-2026-11-29.json),
// và các ca lỗi dữ liệu thật (Giăng 3:25-30 dính [note]; Đối Đáp 26 bị cắt hàng bằng "…"). Bỏ qua nếu chưa có data/tccd.db.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { SCRIPTS, HAS_DB, run, tempProgram, norm } = require("./helpers");

const golden = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures/golden-2026-11-29.json"), "utf8"));
const opt = { skip: HAS_DB ? false : "chưa có data/tccd.db (chạy extract-db.sh)" };

function pipeline(items) {
  const t = tempProgram("lookup", { type: "tho-phuong", date: "2026-01-01", title: "Thử", items });
  const lk = path.join(SCRIPTS, "lookup-db.js");
  run(path.join(SCRIPTS, "make-noi-dung.js"), [t.dir]);
  const l = run(lk, [t.dir]);
  const i = run(path.join(SCRIPTS, "import-noi-dung.js"), [t.dir]);
  const prog = JSON.parse(fs.readFileSync(path.join(t.dir, "program.json"), "utf8"));
  const md = fs.readFileSync(path.join(t.dir, "noi-dung.md"), "utf8");
  return { t, lookup: l.out, imp: i.out, prog, md };
}

test("lời Thánh ca từ CSDL khớp từng dòng với lời đã dán tay (52, 11, 674)", opt, () => {
  const items = golden.songs.map((s) => ({ kind: "song", label: s.label, title: s.title }));
  const { t, prog } = pipeline(items);
  try {
    for (const g of golden.songs) {
      const it = prog.items.find((x) => x.label === g.label);
      assert.ok(it && it.lyrics, `${g.label}: không điền được lời`);
      const got = it.lyrics.order.flatMap((k) => it.lyrics.sections[k]).filter((l) => l.trim()).map(norm);
      assert.deepStrictEqual(got, g.lines, `${g.label}: lời từ CSDL khác bản đã dán tay`);
    }
  } finally { t.cleanup(); }
});

test("Kinh Thánh Thi Thiên 77:11-15 (Bản Truyền Thống 1925) khớp bản đã dán tay", opt, () => {
  const { t, prog } = pipeline([{ kind: "scripture", title: "Đọc Kinh Thánh", ref: golden.scripture.ref }]);
  try {
    const it = prog.items[0];
    assert.strictEqual(it.version, golden.scripture.version);
    assert.deepStrictEqual(it.verses.map((v) => v.text), golden.scripture.verses.map((v) => v.text));
  } finally { t.cleanup(); }
});

test("Giăng 3:25-30: không còn chú thích [note] trong câu 28", opt, () => {
  const { t, prog, md } = pipeline([{ kind: "scripture", title: "Đọc Kinh Thánh", ref: "Giăng 3:25-30" }]);
  try {
    assert.ok(!/\[note\]|\[\/note\]/.test(md), "noi-dung.md còn [note]");
    const c28 = prog.items[0].verses.find((v) => v.n === 28).text;
    assert.ok(c28.startsWith("Chính các ngươi làm chứng") && !c28.includes("["), c28);
    assert.strictEqual(prog.items[0].verses.length, 6);
  } finally { t.cleanup(); }
});

test("Đối Đáp số 26: câu bị cắt bằng … được ghép lại (không còn hàng mở đầu bằng …)", opt, () => {
  const id = "kinh-thanh-doi-dap-26";
  const t = tempProgram("dd", { type: "tho-phuong", date: "2026-01-01", title: "Thử", items: [{ kind: "reading", title: "Kinh Thánh đối đáp số 26", subtitle: "Phục Sự Chúa", content: id }] });
  try {
    run(path.join(SCRIPTS, "make-noi-dung.js"), [t.dir]);
    // make-noi-dung không tạo khối nếu thư viện đã có → tự thêm tiêu đề để thử lookup
    const mdFile = path.join(t.dir, "noi-dung.md");
    if (!fs.readFileSync(mdFile, "utf8").includes("## Thư viện: " + id)) fs.appendFileSync(mdFile, `\n## Thư viện: ${id} (Phục Sự Chúa)\n`);
    const r = run(path.join(SCRIPTS, "lookup-db.js"), [t.dir, "--only", "doi-dap-26"]);
    assert.ok(/Đối Đáp số 26/.test(r.out), r.out);
    const body = fs.readFileSync(mdFile, "utf8").split("## Thư viện: " + id)[1];
    const lines = body.split("\n").filter((l) => /^(HD|HT):/.test(l));
    assert.ok(lines.length >= 14, `quá ít dòng: ${lines.length}`);
    assert.ok(lines.every((l) => !/^(HD|HT):\s*(…|\.\.\.)/.test(l)), "còn hàng mở đầu bằng …");
    assert.ok(lines.some((l) => l.includes("luôn, vì biết rằng công khó")), "không thấy câu đã ghép");
  } finally { t.cleanup(); }
});

test("số bài không khớp tựa → không điền, báo ⚠️ (chống gõ nhầm số)", opt, () => {
  const { t, prog, lookup } = pipeline([{ kind: "song", label: "Thánh ca 26", title: "Một Bài Không Có Thật Xyz" }]);
  try {
    assert.ok(/không khớp tựa/.test(lookup), lookup);
    assert.ok(!prog.items[0].lyrics);
  } finally { t.cleanup(); }
});

test("nội dung đã dán/sửa tay không bao giờ bị CSDL ghi đè", opt, () => {
  const t = tempProgram("tay", { type: "tho-phuong", date: "2026-01-01", title: "Thử", items: [{ kind: "song", label: "Thánh ca 52", title: "Quanh Đêm Luôn Ngày" }] });
  try {
    run(path.join(SCRIPTS, "make-noi-dung.js"), [t.dir]);
    run(path.join(SCRIPTS, "lookup-db.js"), [t.dir]);
    const f = path.join(t.dir, "noi-dung.md");
    fs.writeFileSync(f, fs.readFileSync(f, "utf8").replace("Quanh đêm luôn ngày lạ thay Chúa dẫn dắt đây,", "Quanh đêm luôn ngày SỬA TAY,"));
    const r = run(path.join(SCRIPTS, "lookup-db.js"), [t.dir]);
    assert.ok(/giữ nguyên nội dung bạn đã dán/.test(r.out), r.out);
    assert.ok(fs.readFileSync(f, "utf8").includes("SỬA TAY"));
  } finally { t.cleanup(); }
});

test("lint-db: dữ liệu (bản 1925, bài hát, Đối Đáp) sạch sau khi làm sạch", opt, () => {
  const r = run(path.join(SCRIPTS, "lint-db.js"), ["--quick"]);
  assert.strictEqual(r.code, 0, r.out);
});
