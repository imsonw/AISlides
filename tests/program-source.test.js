// Căn khung Chương trình AI trả về theo đúng tờ chương trình (server/program-source.js).
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { ROOT } = require("./helpers");
const { alignWithSource } = require(path.join(ROOT, "server/program-source"));

// Bố cục như chữ trích từ PDF 20/12 (201226.pdf), rút gọn.
const TEXT_20_12 = `1. Lời mời thờ phượng
Thi Thiên 100
2. Thánh ca 5 Kíp Đến Tôn Thờ
7. Thánh ca 120 Đêm Thánh Vô Cùng
8. Kinh Thánh đối đáp số 21
Tình Yêu Thương Của Đức Chúa Trời
9. Thông báo - Cảm tạ - Cầu thay
10. Dâng hiến`;

test("20/12: 'Kinh Thánh đối đáp 21' + 'Tình Yêu Thương Của Đức Chúa Trời' là một mục", () => {
  const out = alignWithSource(
    {
      items: [
        { n: 1, kind: "item", title: "Lời mời thờ phượng" },
        { n: 2, kind: "song", title: "Kíp Đến Tôn Thờ", number: "5" },
        { n: 3, kind: "song", title: "Đêm Thánh Vô Cùng", number: "120" },
        { n: 4, kind: "reading", title: "Kinh Thánh đối đáp 21", content: "kinh-thanh-doi-dap-21" },
        { n: 5, kind: "item", title: "Tình Yêu Thương Của Đức Chúa Trời" },
        { n: 6, kind: "announcements", title: "Thông báo – Cảm tạ – Cầu thay", announcements: [] },
        { n: 7, kind: "item", title: "Dâng hiến" },
      ],
    },
    TEXT_20_12
  );
  const titles = out.items.map((it) => it.title);
  assert.ok(!titles.includes("Tình Yêu Thương Của Đức Chúa Trời"), "không còn mục tựa riêng");
  const dd = out.items.find((it) => it.kind === "reading");
  assert.strictEqual(dd.subtitle, "Tình Yêu Thương Của Đức Chúa Trời");
  assert.deepStrictEqual(out.items.map((it) => it.n), [1, 2, 7, 8, 9, 10]);
  assert.strictEqual(out.items[1].label, "Thánh ca 5");
});

test("gộp nhờ tựa trong thư viện / CSDL khi văn bản gốc không khớp (ảnh, OCR lệch)", () => {
  const out = alignWithSource(
    {
      items: [
        { n: 1, kind: "reading", title: "Kinh Thánh đối đáp 21", content: "kinh-thanh-doi-dap-21" },
        { n: 2, kind: "item", title: "Tình yêu thương của Đức Chúa Trời" },
        { n: 3, kind: "item", title: "Dâng hiến" },
      ],
    },
    "ghi chú không có danh sách mục",
    { doiDapTitle: (n) => (n === 21 ? "Tình Yêu Thương Của Đức Chúa Trời" : null) }
  );
  assert.strictEqual(out.items.length, 2);
  assert.strictEqual(out.items[0].subtitle, "Tình Yêu Thương Của Đức Chúa Trời");
});

test("không gộp mục thường đứng sau bài đối đáp", () => {
  const out = alignWithSource(
    {
      items: [
        { n: 6, kind: "reading", title: "Kinh Thánh đối đáp số 26", content: "kinh-thanh-doi-dap-26" },
        { n: 7, kind: "item", title: "Cầu nguyện" },
      ],
    },
    "6. Kinh Thánh đối đáp số 26\n7. Cầu nguyện",
    { doiDapTitle: () => "Phục Sự Chúa" }
  );
  assert.strictEqual(out.items.length, 2);
});

// Bản làm tay 01/11 là đáp án: giả lập các lỗi AI hay mắc rồi căn theo PDF thật.
test("01/11: căn theo PDF thật cho ra đúng số Mục, nhãn và tựa đối đáp của bản làm tay", async () => {
  const { extractPdfPages } = require(path.join(ROOT, "server/pdf-extract"));
  const dir = path.join(ROOT, "programs/2026-11-01_tho-phuong");
  const hand = JSON.parse(fs.readFileSync(path.join(dir, "program.json"), "utf8"));
  const r = await extractPdfPages(fs.readFileSync(path.join(dir, "chuong-trinh.pdf")));
  const text = r.pages.map((p) => p.text).join("\n\n");

  const ai = [];
  for (const it of hand.items) {
    const c = { ...it };
    delete c.n;
    delete c.label;
    if (c.kind === "reading" && /doi-dap/.test(c.content || "")) {
      const st = c.subtitle;
      delete c.subtitle;
      ai.push(c, { kind: "item", title: st }); // AI tách tựa thành mục riêng
      continue;
    }
    ai.push(c);
  }
  ai.forEach((x, i) => (x.n = i + 1)); // AI đánh số liên tục

  const out = alignWithSource({ items: ai }, text);
  const pick = (xs) => xs.map((x) => [x.n ?? null, x.kind, x.title, x.subtitle || null, x.label || null]);
  const want = pick(hand.items).map((r) => (r[4] ? [...r.slice(0, 4), r[4].replace(/ca 0+/, "ca ")] : r));
  assert.deepStrictEqual(pick(out.items), want);
});

// Các kiểu AI trả sai cho cùng một mục "8. Kinh Thánh đối đáp số 21 / Tình Yêu Thương Của Đức Chúa Trời".
const TITLE = "Tình Yêu Thương Của Đức Chúa Trời";
const lib = { doiDapTitle: (n) => (n === 21 ? TITLE : null) };
const DD = { n: 8, kind: "reading", title: "Kinh Thánh đối đáp 21", content: "kinh-thanh-doi-dap-21" };
const NEXT = { n: 10, kind: "song", title: "Ngợi Con Thánh", number: "71" };
const CASES = {
  "tách thành item ngay sau": [DD, { n: 9, kind: "item", title: TITLE }, NEXT],
  "tách thành song không số": [DD, { n: 9, kind: "song", title: TITLE }, NEXT],
  "tách thành reading không content": [DD, { n: 9, kind: "reading", title: TITLE }, NEXT],
  "tách thành scripture không ref": [DD, { n: 9, kind: "scripture", title: TITLE }, NEXT],
  "mục tựa đứng trước": [{ n: 8, kind: "item", title: TITLE }, { ...DD, n: 9 }, NEXT],
  "tựa gộp trong title bằng dấu hai chấm": [{ ...DD, title: `Kinh Thánh đối đáp số 21: ${TITLE}` }, NEXT],
  "tựa gộp trong title bằng gạch ngang": [{ ...DD, title: `Kinh Thánh Đối Đáp 21 – ${TITLE}` }, NEXT],
  "đảo: title là tựa bài": [{ ...DD, title: TITLE }, NEXT],
  "AI để item, tựa có số": [{ n: 8, kind: "item", title: "Kinh Thánh đối đáp số 21" }, { n: 9, kind: "item", title: TITLE }, NEXT],
  "vừa có subtitle vừa có mục trùng": [{ ...DD, subtitle: TITLE }, { n: 9, kind: "item", title: TITLE.toUpperCase() }, NEXT],
  "chữ PDF vỡ khoảng trắng": [DD, { n: 9, kind: "item", title: "Tình Yêu Thương Củ a Đức C húa Trời" }, NEXT],
  "AI thêm chữ vào tựa": [DD, { n: 9, kind: "item", title: `Chủ đề: ${TITLE}` }, NEXT],
};
for (const [name, items] of Object.entries(CASES)) {
  for (const [src, text] of [
    ["có văn bản gốc", TEXT_20_12],
    ["chỉ có ảnh (không văn bản)", ""],
  ]) {
    test(`đối đáp – ${name} – ${src}`, () => {
      const prog = { items: JSON.parse(JSON.stringify(items)) };
      // không văn bản gốc thì alignWithSource bỏ qua: gọi thẳng bước gộp
      const out = text
        ? alignWithSource(prog, text, lib).items
        : require(path.join(ROOT, "server/program-source")).mergeDoiDapTitles(prog.items, [], lib.doiDapTitle);
      assert.strictEqual(out.length, 2, JSON.stringify(out));
      assert.strictEqual(out[0].kind, "reading");
      assert.strictEqual(out[0].title, "Kinh Thánh đối đáp số 21");
      assert.strictEqual(out[0].content, "kinh-thanh-doi-dap-21");
      assert.strictEqual(out[0].subtitle, TITLE); // tựa chuẩn của thư viện, không phải chữ vỡ / chữ AI thêm
      assert.strictEqual(out[1].title, "Ngợi Con Thánh");
    });
  }
}

test("không gộp mục có số riêng trên tờ dù tựa giống (vd bài giảng trùng tên bài đối đáp)", () => {
  const text = "8. Kinh Thánh đối đáp số 21\nTình Yêu Thương Của Đức Chúa Trời\n9. Tình Yêu Thương Của Đức Chúa Trời";
  const out = alignWithSource(
    { items: [DD, { n: 9, kind: "item", title: TITLE }] },
    text,
    lib
  ).items;
  assert.strictEqual(out.length, 2);
});

test("không gộp mục không liên quan khi không biết tựa bài (thư viện/CSDL trống, không văn bản)", () => {
  const { mergeDoiDapTitles } = require(path.join(ROOT, "server/program-source"));
  const out = mergeDoiDapTitles([DD, { n: 9, kind: "item", title: "Dâng hiến" }], [], () => null);
  assert.strictEqual(out.length, 2);
});
