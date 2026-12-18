const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");

const { ROOT } = require("./helpers");
const { SequentialQueue } = require(path.join(ROOT, "server/queue"));
const { extractPdfPages } = require(path.join(ROOT, "server/pdf-extract"));
const { chunkPages, normalizeSlideDeck } = require(path.join(ROOT, "server/ollama"));
const { renderPdfDeckToPptx } = require(path.join(ROOT, "server/render-pdf-deck"));

test("SequentialQueue chạy tuần tự 1 job/lần và báo đúng vị trí chờ", async () => {
  const q = new SequentialQueue();
  const events = [];
  let releaseFirst;
  const firstGate = new Promise((r) => {
    releaseFirst = r;
  });

  const j1 = q.enqueue({ n: 1 }, async () => {
    events.push("start-1");
    await firstGate;
    events.push("end-1");
    return { ok: 1 };
  });

  const j2 = q.enqueue({ n: 2 }, async () => {
    events.push("start-2");
    events.push("end-2");
    return { ok: 2 };
  });

  assert.strictEqual(q.get(j2.id).position, 1);
  releaseFirst();

  await new Promise((r) => setTimeout(r, 50));
  assert.deepStrictEqual(events, ["start-1", "end-1", "start-2", "end-2"]);
  assert.strictEqual(q.get(j1.id).status, "done");
  assert.strictEqual(q.get(j2.id).status, "done");
});

test("extractPdfPages đọc được text từ file PDF thật và chặn file sai định dạng", async () => {
  await assert.rejects(() => extractPdfPages(Buffer.from("not a pdf")), /không đúng định dạng PDF/);

  const pdfPath = path.join(ROOT, "programs/2026-11-29_tho-phuong/chuong-trinh.pdf");
  const res = await extractPdfPages(fs.readFileSync(pdfPath));
  assert.ok(res.numPages >= 1);
  assert.ok(res.totalChars > 100);
  assert.ok(res.pages.length >= 1);
});

test("chunkPages và normalizeSlideDeck chuẩn hóa JSON đúng cấu trúc", () => {
  const pages = [
    { page: 1, text: "A".repeat(4000) },
    { page: 2, text: "B".repeat(4000) },
  ];
  const chunks = chunkPages(pages, 5000);
  assert.strictEqual(chunks.length, 2);

  const deck = normalizeSlideDeck({
    title: "Bài học thử",
    slides: [
      { layout: "section", title: "Phần 1" },
      { layout: "bullets", title: "Ý chính", bullets: ["Ý A", "Ý B"] },
      { layout: "quote", quote: "Câu trích dẫn", source: "Trang 2" },
    ],
  });
  assert.strictEqual(deck.slides.length, 3);
  assert.strictEqual(deck.slides[0].layout, "section");
  assert.strictEqual(deck.slides[1].bullets.length, 2);
  assert.strictEqual(deck.slides[2].layout, "quote");
});

test("renderPdfDeckToPptx dựng được .pptx và .zip sạch lỗi bố cục", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pdf-deck-"));
  const deck = normalizeSlideDeck({
    title: "Tài liệu Tổng kết Năm 2026",
    subtitle: "Bản tóm tắt tự động từ PDF",
    slides: [
      { layout: "section", title: "Phần I: Tổng quan", subtitle: "Các điểm chính" },
      {
        layout: "bullets",
        title: "Kết quả đạt được",
        bullets: [
          "Hoàn thành các mục tiêu trọng tâm trong quý.",
          "Tối ưu quy trình vận hành và giảm thời gian chuẩn bị.",
          "Đào tạo đội ngũ sử dụng công cụ mới hiệu quả.",
          "Chuẩn bị kế hoạch mở rộng cho năm tiếp theo.",
          "Tăng cường phối hợp giữa các ban ngành.",
        ],
      },
      { layout: "quote", title: "Thông điệp chính", quote: "Chuẩn bị kỹ lưỡng tạo nên sự vững vàng.", source: "Trang 5" },
    ],
  });

  const out = await renderPdfDeckToPptx(deck, tmpDir, { design: "hien-dai", fileBase: "tong-ket" });
  assert.ok(fs.existsSync(out.pptxPath));
  assert.ok(fs.existsSync(out.zipPath));
  assert.strictEqual(out.check.errors.length, 0);
  assert.ok(out.slideCount >= 5);
  fs.rmSync(tmpDir, { recursive: true, force: true });
});
