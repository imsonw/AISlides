// Tự tra CSDL: so với "bản chuẩn" là lời người dùng đã dán tay ở chương trình 29/11 (tests/fixtures/golden-2026-11-29.json),
// và các ca lỗi dữ liệu thật (Giăng 3:25-30 dính [note]). Đối Đáp: xem doi-dap.test.js. Bỏ qua nếu chưa có data/tccd.db.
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

// Thiếu số thứ tự sách → mặc định sách thứ nhất (người dùng chọn quy tắc này); sai tham chiếu → báo kèm "Gợi ý: ..."
test("Kinh Thánh 'Cô-rinh-tô 13:4-7' thiếu I/II → mặc định I Cô-rinh-tô, sửa tham chiếu (cả câu gốc), điền đủ câu", opt, () => {
  const { t, prog, lookup } = pipeline([
    { kind: "scripture", title: "Đọc Kinh Thánh", ref: "Cô rinh tô 13:4-7", keyVerse: { ref: "Cô-rinh-tô 13:4", text: "" } },
  ]);
  try {
    const it = prog.items[0];
    assert.strictEqual(it.ref, "I Cô-rinh-tô 13:4-7");
    assert.strictEqual(it.keyVerse.ref, "I Cô-rinh-tô 13:4");
    assert.deepStrictEqual(it.verses.map((v) => v.n), [4, 5, 6, 7]);
    assert.match(lookup, /MẶC ĐỊNH.*"II Cô-rinh-tô 13:4-7"/);
  } finally { t.cleanup(); }
});

test("Kinh Thánh sai tham chiếu → báo lỗi kèm gợi ý tham chiếu đúng", opt, () => {
  const cases = [
    ["Giăng 3", /thiếu số câu.*Gợi ý: "Giăng 3:1"/],
    ["Giăng 3.16", /Gợi ý: "Giăng 3:16"/],
    ["Ê-phê-xô 2:8", /không tìm thấy sách "Ê-phê-xô".*Gợi ý: "Ê-phê-sô 2:8"/],
    ["Giăng 30:1", /không có đoạn 30 \(sách có 21 đoạn\).*Gợi ý: "Giăng 21:1"/],
    ["Giăng 3:99", /chỉ có câu 1–36/],
  ];
  const { t, lookup } = pipeline(cases.map(([ref]) => ({ kind: "scripture", title: "Đọc Kinh Thánh", ref })));
  try {
    for (const [ref, re] of cases) {
      const line = lookup.split("\n").find((l) => l.includes(`Kinh Thánh ${ref}:`));
      assert.ok(line, `${ref}: không thấy dòng báo`);
      assert.match(line, re, `${ref}: ${line}`);
    }
  } finally { t.cleanup(); }
});

// "4:6-5:3" = 4:6 đến hết đoạn 4 (16 câu), nối tiếp 5:1-3
const seq = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
test("Kinh Thánh nhiều đoạn 'I Ti-mô-thê 3:8-13; 4:6-5:3' → đủ câu, đúng thứ tự, câu gốc đúng đoạn", opt, () => {
  const { fillKeyVerseText } = require("../server/key-verse");
  const ref = "I Ti-mô-thê 3:8-13; 4:6-5:3";
  const { t, prog, lookup } = pipeline([
    { kind: "scripture", title: "Đọc Kinh Thánh", ref },
    ...["I Ti-mô-thê 3:8-13", "I Ti-mô-thê 4:6-16", "I Ti-mô-thê 5:1-3"].map((r) => ({ kind: "scripture", title: "Đọc Kinh Thánh", ref: r })),
  ]);
  try {
    const [it, ...parts] = prog.items;
    assert.ok(!/^⚠️|THIẾU/m.test(lookup), lookup);
    assert.deepStrictEqual(it.verses.map((v) => v.n), [...seq(8, 13), ...seq(6, 16), ...seq(1, 3)]);
    assert.deepStrictEqual(it.verses, parts.flatMap((p) => p.verses));
    // câu 8 có ở cả đoạn 3 lẫn đoạn 4
    for (const [kv, i] of [["3:8", 0], ["4:8", 8], ["5:1", 17]]) {
      it.keyVerse = { ref: `I Ti-mô-thê ${kv}`, text: "" };
      fillKeyVerseText({ items: [it] });
      assert.strictEqual(it.keyVerse.text, it.verses[i].text, kv);
    }
  } finally { t.cleanup(); }
});

test("Kinh Thánh nhiều đoạn: đoạn không có trong sách → không điền; thiếu câu → báo rõ đoạn", opt, () => {
  const { t, prog, lookup } = pipeline(["I Ti-mô-thê 6:20-7:2", "I Ti-mô-thê 3:15-20; 4:1"].map((ref) => ({ kind: "scripture", title: "Đọc Kinh Thánh", ref })));
  try {
    assert.match(lookup, /không có đoạn 7 \(sách có 6 đoạn\)/);
    assert.ok(!prog.items[0].verses);
    assert.match(lookup, /THIẾU đoạn 3 câu 17, 18, 19, 20/);
  } finally { t.cleanup(); }
});
