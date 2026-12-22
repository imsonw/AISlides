// Thư viện ảnh nền: lưu không gọi AI, từ chối ảnh có chữ in sẵn và ảnh trùng (không ghi file khi từ chối).
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const sharp = require("sharp");
const { ROOT } = require("./helpers");
const lib = require(path.join(ROOT, "server/bg-library"));

const gradient = (a, b) =>
  sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080"><defs><linearGradient id="g" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="1920" height="1080" fill="url(#g)"/><circle cx="1400" cy="300" r="200" fill="${b}"/></svg>`)).png().toBuffer();

test("dấu vân ảnh: cùng ảnh đổi cỡ / nén JPEG vẫn trùng", async () => {
  const a = await gradient("#102040", "#c08030");
  const b = await sharp(a).resize(1280, 720).jpeg({ quality: 70 }).toBuffer();
  assert.strictEqual(await lib.imageHash(a), await lib.imageHash(b));
});

test("detectText: bỏ qua nhiễu, bắt chữ thật, OCR lỗi thì coi như không kiểm được", async () => {
  assert.strictEqual(await lib.detectText(Buffer.alloc(0), async () => "SỐNG TRONG NIỀM VUI"), "SỐNG TRONG NIỀM VUI");
  assert.strictEqual(await lib.detectText(Buffer.alloc(0), async () => "| . 1"), null);
  assert.strictEqual(await lib.detectText(Buffer.alloc(0), async () => { throw new Error("không nhận diện được chữ"); }), null);
  assert.strictEqual(await lib.detectText(Buffer.alloc(0)), null);
});

const countFiles = () => fs.readdirSync(path.join(lib.BG_DIR, "chu-de")).length;

test("lưu ảnh có chữ in sẵn → từ chối, không ghi file", async () => {
  const before = countFiles();
  await assert.rejects(
    lib.saveUploadedToLibrary({ buffer: await gradient("#301020", "#e0b060"), filename: "x.png", ocrFn: async () => "LỄ THỜ PHƯỢNG CHÚA" }),
    (e) => e.code === "has-text"
  );
  assert.strictEqual(countFiles(), before);
});

test("lưu ảnh đã có trong thư viện → từ chối là trùng, không ghi file", async (t) => {
  const existing = lib.listLibraryImages().find((x) => x.source !== "program");
  if (!existing) return t.skip("thư viện trống");
  const before = countFiles();
  const buf = await sharp(path.join(lib.BG_DIR, existing.relKey)).resize(1600, 900).jpeg().toBuffer();
  await assert.rejects(
    lib.saveUploadedToLibrary({ buffer: buf, filename: "copy.jpg", ocrFn: async () => "" }),
    (e) => e.code === "duplicate" && e.relKey === existing.relKey
  );
  assert.strictEqual(countFiles(), before);
});

test("chọn từ thư viện không cần AI: xếp theo từ khoá chủ đề", () => {
  const items = [
    { relKey: "a", name: "a.png", category: "chung", source: "group", tags: [], mood: "" },
    { relKey: "b", name: "b.png", category: "chu-de", source: "chu-de", tags: ["giang-sinh"], mood: "Giáng Sinh", sourceTheme: "Giáng Sinh" },
  ];
  assert.strictEqual(lib.fallbackRecommend(items, "Mừng Chúa Giáng Sinh", 5)[0].relKey, "b");
});

// Bảng màu (web/src/data/defaults.ts): chữ nhấn phải đọc rõ trên nền — tương phản ≥ 4.5 (WCAG AA)
test("mọi bảng màu đủ tương phản giữa màu nhấn và nền", () => {
  const src = fs.readFileSync(path.join(ROOT, "web/src/data/defaults.ts"), "utf8");
  const start = src.indexOf("export const PALETTE_PRESETS");
  const block = src.slice(start, src.indexOf("\n];", start));
  const pairs = [...block.matchAll(/name: "([^"]+)",[^}]*?accent: "([0-9A-F]{6})", base: "([0-9A-F]{6})"/g)];
  assert.ok(pairs.length >= 6, `có ${pairs.length} bảng màu`);
  const lum = (hex) => {
    const c = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  for (const [, name, a, b] of pairs) {
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    const ratio = (hi + 0.05) / (lo + 0.05);
    assert.ok(ratio >= 4.5, `${name}: tương phản ${ratio.toFixed(2)}`);
  }
});
