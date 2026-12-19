// Quy tắc mục chuẩn (library/muc-chuan.yaml) áp lên kết quả AI / bộ tách dự phòng.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const yaml = require("js-yaml");
const { ROOT } = require("./helpers");
const { normalizeProgramAgainstRules } = require(path.join(ROOT, "server/ollama"));

const RULES = yaml.load(fs.readFileSync(path.join(ROOT, "library/muc-chuan.yaml"), "utf8"));
const prog = (items) => ({ type: "tho-phuong", date: "2026-12-20", title: "LỄ THỜ PHƯỢNG CHÚA", items });

test("Chúc phước luôn là slide tựa, kể cả khi AI đoán 'closing'", () => {
  const out = normalizeProgramAgainstRules(
    prog([
      { n: 1, kind: "closing", title: "Chúc phước", content: "chuc-phuoc", person: "Mục sư Quản nhiệm" },
      { n: 2, kind: "item", title: "Chúc phước" },
    ]),
    RULES
  );
  for (const it of out.items) {
    assert.strictEqual(it.kind, "item");
    assert.strictEqual(it.content, undefined);
  }
  assert.strictEqual(out.items[0].person, "Mục sư Quản nhiệm");
});

test("Giới thiệu và tôn vinh Chúa: bỏ slide tựa, chỉ giữ bài hát con; số Mục chuyển sang bài đầu", () => {
  const out = normalizeProgramAgainstRules(
    prog([
      { n: 4, kind: "item", title: "Cầu nguyện khai lễ" },
      { n: 5, kind: "item", title: "Giới thiệu và tôn vinh Chúa - Hướng dẫn" },
      { kind: "song", title: "Phước Cho Nhân Loại", number: "54" },
      { kind: "song", title: "Kỷ Nguyên Thanh Bình", number: "56" },
      { n: 6, kind: "reading", title: "Kinh Thánh đối đáp số 21", content: "kinh-thanh-doi-dap-21" },
    ]),
    RULES
  );
  assert.deepStrictEqual(
    out.items.map((it) => [it.n ?? null, it.title]),
    [
      [4, "Cầu nguyện khai lễ"],
      [5, "Phước Cho Nhân Loại"],
      [null, "Kỷ Nguyên Thanh Bình"],
      [6, "Kinh Thánh đối đáp số 21"],
    ]
  );
});

test("Tôn vinh Chúa viết kiểu khác vẫn bỏ; 'Cầu nguyện chung - Hát tôn vinh' và mục không có bài hát thì giữ", () => {
  const out = normalizeProgramAgainstRules(
    prog([
      { n: 5, kind: "item", title: "Tôn vinh Chúa" },
      { n: 6, kind: "song", title: "Ngợi Con Thánh", number: "71" },
      { n: 14, kind: "item", title: "Cầu nguyện chung - Hát tôn vinh" },
      { n: 15, kind: "song", title: "Ngài Thành Tín Thay" },
      { n: 20, kind: "item", title: "Giới thiệu và tôn vinh Chúa" },
      { n: 21, kind: "item", title: "Dâng hiến" },
    ]),
    RULES
  );
  assert.deepStrictEqual(
    out.items.map((it) => it.title),
    ["Ngợi Con Thánh", "Cầu nguyện chung - Hát tôn vinh", "Ngài Thành Tín Thay", "Giới thiệu và tôn vinh Chúa", "Dâng hiến"]
  );
});

test("01/11 cả luồng (quy tắc + căn theo PDF): không còn mục 'Giới thiệu và tôn vinh Chúa', bài 840 mang số 5", async () => {
  const { alignWithSource } = require(path.join(ROOT, "server/program-source"));
  const { extractPdfPages } = require(path.join(ROOT, "server/pdf-extract"));
  const dir = path.join(ROOT, "programs/2026-11-01_tho-phuong");
  const hand = JSON.parse(fs.readFileSync(path.join(dir, "program.json"), "utf8"));
  const r = await extractPdfPages(fs.readFileSync(path.join(dir, "chuong-trinh.pdf")));
  const text = r.pages.map((p) => p.text).join("\n\n");
  const ai = hand.items.map((it, i) => ({ ...it, n: i + 1 })); // AI đánh số liên tục
  const out = alignWithSource(normalizeProgramAgainstRules(prog(ai), RULES), text);
  const titles = out.items.map((it) => it.title);
  assert.ok(!titles.some((t) => /Giới thiệu và tôn vinh/i.test(t)));
  const i = titles.indexOf("Sẵn Lòng Hầu Việc");
  assert.strictEqual(out.items[i].n, 5);
  assert.strictEqual(out.items[i + 1].n, undefined);
  assert.strictEqual(out.items[i + 2].n, 6);
  assert.strictEqual(out.items.length, hand.items.length - 1);
});

test("Chúc Cho Đấng Ngồi Trên Ngôi mặc định chỉ slide tựa; bài khác không đổi", () => {
  const out = normalizeProgramAgainstRules(
    prog([
      { n: 2, kind: "song", title: "Chúc Cho Đấng Ngồi Trên Ngôi", number: "26" },
      { n: 3, kind: "song", title: "Phước Cho Nhân Loại", number: "54" },
    ]),
    RULES
  );
  assert.strictEqual(out.items[0].titleOnly, true);
  assert.notStrictEqual(out.items[1].titleOnly, true);
});
