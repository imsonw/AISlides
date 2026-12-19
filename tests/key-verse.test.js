// Câu gốc: tìm ở bất kỳ đâu trên tờ chương trình, gắn vào mục Kinh Thánh, lấy lời từ chính các câu đã tra/dán.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { ROOT } = require("./helpers");
const { findKeyVerseRef, applyKeyVerse, fillKeyVerseText, cleanScriptureRef } = require(path.join(ROOT, "server/key-verse"));

const READ = ["Giăng 1:1-18"];
const PATTERNS = {
  "cùng dòng phần đọc": ["11. Đọc Kinh Thánh\nGiăng 1:1-18; câu gốc: Giăng 1:14", "Giăng 1:14"],
  "viết hoa, trong ngoặc": ["CÂU GỐC (Giăng 1:14)", "Giăng 1:14"],
  "gạch ngang, sách 2 chữ": ["Câu gốc - Thi Thiên 77:11", "Thi Thiên 77:11"],
  "xuống dòng": ["Câu gốc:\nGiăng 1:14", "Giăng 1:14"],
  "chữ PDF vỡ khoảng trắng": ["Câu g ốc: Giă ng 1 : 14", "Giăng 1:14"],
  "chỉ số câu (c.14)": ["Câu gốc: c.14", "Giăng 1:14"],
  "chỉ số câu (câu 14)": ["câu gốc: câu 14", "Giăng 1:14"],
  "sách có số, nhiều câu": ["Câu gốc: 1 Cô-rinh-tô 13:4-7", "1 Cô-rinh-tô 13:4-7"],
  "Câu Kinh Thánh gốc": ["Chủ đề: Sống trong niềm vui\nCâu Kinh Thánh gốc: Giăng 3:16", "Giăng 3:16"],
  "đầu trang, trước danh sách mục": ["LỄ THỜ PHƯỢNG\nChủ đề: SỐNG TRONG NIỀM VUI — Câu gốc: Giăng 1:14\n1. Lời mời thờ phượng", "Giăng 1:14"],
  "câu rời": ["Câu gốc: Giăng 1:14, 16", "Giăng 1:14, 16"],
};
for (const [name, [text, want]] of Object.entries(PATTERNS)) {
  test(`tìm câu gốc – ${name}`, () => assert.strictEqual(findKeyVerseRef(text, READ), want));
}
test("không có câu gốc → null", () => assert.strictEqual(findKeyVerseRef("11. Đọc Kinh Thánh\nGiăng 1:1-18", READ), null));

test("bỏ phần câu gốc AI dồn vào ref", () => {
  assert.strictEqual(cleanScriptureRef("Giăng 1:1-18; câu gốc: Giăng 1:14"), "Giăng 1:1-18");
  assert.strictEqual(cleanScriptureRef("Giăng 1:1-18 (Câu gốc Giăng 1:14)"), "Giăng 1:1-18");
});

const VERSES = Array.from({ length: 18 }, (_, i) => ({ n: i + 1, text: `câu ${i + 1}.` }));
const prog = (extra = {}) => ({
  keyVerseRef: "Giăng 1:1-18",
  items: [
    { n: 10, kind: "scripture", title: "Đọc Kinh Thánh", ref: "Giăng 1:1-18", ...extra },
    { n: 12, kind: "sermon", title: "SỐNG TRONG NIỀM VUI" },
  ],
});

test("gắn câu gốc vào mục Kinh Thánh; lời lấy từ các câu đã tra", () => {
  const p = applyKeyVerse(prog({ verses: VERSES }), "Giăng 1:1-18; câu gốc: Giăng 1:14");
  assert.strictEqual(p.keyVerseRef, "Giăng 1:14");
  assert.deepStrictEqual(p.items[0].keyVerse, { ref: "Giăng 1:14", text: "câu 14." });
});

test("chưa tra câu → keyVerse chờ lời; tra xong thì fillKeyVerseText điền", () => {
  const p = applyKeyVerse(prog(), "câu gốc: Giăng 1:14");
  assert.deepStrictEqual(p.items[0].keyVerse, { ref: "Giăng 1:14", text: "" });
  p.items[0].verses = VERSES;
  assert.strictEqual(fillKeyVerseText(p), 1);
  assert.strictEqual(p.items[0].keyVerse.text, "câu 14.");
});

test("câu gốc ngoài phần đọc: không tự viết lời (Chỗ thiếu)", () => {
  const p = applyKeyVerse(prog({ verses: VERSES }), "Câu gốc: Giăng 3:16");
  assert.deepStrictEqual(p.items[0].keyVerse, { ref: "Giăng 3:16", text: "" });
});

test("AI trả keyVerseRef: dùng khi văn bản không có (đọc ảnh), bỏ qua khi chỉ là phần đọc", () => {
  const a = applyKeyVerse(prog({ verses: VERSES }), "", { aiKeyVerseRef: "Giăng 1:14" });
  assert.strictEqual(a.items[0].keyVerse.text, "câu 14.");
  const b = applyKeyVerse(prog({ verses: VERSES }), "", { aiKeyVerseRef: "Giăng 1:1-18" });
  assert.strictEqual(b.items[0].keyVerse, undefined);
});

test("AI dồn câu gốc vào ref của mục Kinh Thánh vẫn tách đúng", () => {
  const p = applyKeyVerse(prog({ ref: "Giăng 1:1-18; câu gốc: Giăng 1:14", verses: VERSES }), "");
  assert.strictEqual(p.items[0].ref, "Giăng 1:1-18");
  assert.strictEqual(p.items[0].keyVerse.ref, "Giăng 1:14");
});

// Bản làm tay 01/11 và 29/11: câu gốc đọc từ PDF thật + lời lấy từ các câu = đúng keyVerse của bản làm tay.
for (const d of ["2026-11-01_tho-phuong", "2026-11-29_tho-phuong"]) {
  test(`${d}: câu gốc từ PDF thật khớp bản làm tay`, async () => {
    const { extractPdfPages } = require(path.join(ROOT, "server/pdf-extract"));
    const dir = path.join(ROOT, "programs", d);
    const hand = JSON.parse(fs.readFileSync(path.join(dir, "program.json"), "utf8"));
    const r = await extractPdfPages(fs.readFileSync(path.join(dir, "chuong-trinh.pdf")));
    const text = r.pages.map((p) => p.text).join("\n");
    const p = JSON.parse(JSON.stringify(hand));
    p.keyVerseRef = "";
    for (const it of p.items) delete it.keyVerse;
    applyKeyVerse(p, text);
    const want = hand.items.find((it) => it.keyVerse);
    const got = p.items.find((it) => it.keyVerse);
    assert.strictEqual(p.keyVerseRef, hand.keyVerseRef);
    assert.strictEqual(got.ref, want.ref);
    assert.strictEqual(got.keyVerse.ref, want.keyVerse.ref);
    // bản làm tay có thể khác ở danh xưng/ngắt dòng: so sau khi gộp khoảng trắng
    assert.strictEqual(got.keyVerse.text.replace(/\s+/g, " "), want.keyVerse.text.replace(/\s+/g, " "));
  });
}
