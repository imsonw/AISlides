const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");

const { spawnSync } = require("child_process");
const sharp = require("sharp");
const { ROOT } = require("./helpers");
const { getAiProfile, stripThoughtTags } = require(path.join(ROOT, "server/ai-profiles"));
const { extractJsonObject, validateProgramJson } = require(path.join(ROOT, "server/ai-adapter"));
const { LogStore } = require(path.join(ROOT, "server/logger"));
const { listLibraryImages, recommendLibraryImages } = require(path.join(ROOT, "server/bg-library"));
const { parseProgramFallback, buildFallbackBackgroundPrompt } = require(path.join(ROOT, "server/ollama"));
const { normalizeImageToPng } = require(path.join(ROOT, "server/ocr-mac"));

test("ai-profiles nhận diện đúng năng lực qwen2.5-coder:14b và gemma4:12b", () => {
  const qwen = getAiProfile("qwen2.5-coder:14b");
  assert.strictEqual(qwen.supportsVision, false);
  assert.strictEqual(qwen.stripThought, false);
  assert.strictEqual(qwen.think, undefined);

  const gemma = getAiProfile("gemma4:12b");
  assert.strictEqual(gemma.supportsVision, true);
  assert.strictEqual(gemma.stripThought, true);
  assert.strictEqual(gemma.think, false);
});

test("stripThoughtTags và extractJsonObject lọc sạch thẻ <thought> của Gemma 4", () => {
  const raw = `<thought>Đang suy nghĩ về JSON...</thought>\n\`\`\`json\n{"type":"tho-phuong","items":[{"kind":"item","title":"Lời mời thờ phượng"}]}\n\`\`\``;
  assert.strictEqual(stripThoughtTags(raw).startsWith("```json"), true);
  const parsed = extractJsonObject(raw);
  const validated = validateProgramJson(parsed);
  assert.strictEqual(validated.type, "tho-phuong");
  assert.strictEqual(validated.items[0].title, "Lời mời thờ phượng");
});

test("LogStore ghi nhật ký ra bộ nhớ và file run.log", () => {
  const store = new LogStore();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "log-test-"));
  const logFile = path.join(tmpDir, "run.log");
  const logger = store.forJob("job123", logFile);
  logger.info("Dòng thông tin 1");
  logger.warn("Cảnh báo thử");
  const txt = store.getText("job123");
  assert.match(txt, /Dòng thông tin 1/);
  assert.match(txt, /\[WARN\] Cảnh báo thử/);
  assert.ok(fs.existsSync(logFile));
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test("bg-library quét được ảnh từ thư viện nhóm và programs/", async () => {
  const all = listLibraryImages();
  assert.ok(all.some((img) => img.source === "program" && img.relKey.includes("2026-11-29_tho-phuong")));
  const recs = await recommendLibraryImages({ theme: "Tạ ơn Chúa", slotIndex: 0, limit: 3 });
  assert.ok(recs.length >= 1);
  assert.ok(recs[0].reason);
  assert.ok(recs[0].suggestedPalette?.accent);
});

test("parseProgramFallback và buildFallbackBackgroundPrompt hoạt động chuẩn", () => {
  const yaml = require("js-yaml");
  const stdItems = yaml.load(fs.readFileSync(path.join(ROOT, "library/muc-chuan.yaml"), "utf8"));
  const prog = parseProgramFallback(
    "Chủ đề: Tạ ơn Chúa\n1. Lời mời thờ phượng - Hướng dẫn\n2. Thánh ca 52: Quanh Đêm Luôn Ngày\n3. Xác quyết niềm tin: Bài Tín Điều Các Sứ Đồ\n4. Đọc Kinh Thánh: Thi Thiên 77:11-15",
    "hien-dai",
    stdItems
  );
  assert.strictEqual(prog.design, "hien-dai");
  assert.strictEqual(prog.theme, "Tạ ơn Chúa");
  assert.strictEqual(prog.items[1].kind, "song");
  assert.strictEqual(prog.items[2].titleOnly, true);
  assert.strictEqual(prog.items[3].kind, "scripture");

  const p1 = buildFallbackBackgroundPrompt({ program: prog, slotIndex: 0, openingHasText: false });
  assert.match(p1.promptEn, /LEFT 55%/);
  assert.match(p1.promptEn, /Absolutely no text/);

  const pPoster = buildFallbackBackgroundPrompt({ program: prog, slotIndex: 0, openingHasText: true });
  assert.ok(!/Absolutely no text/.test(pPoster.promptEn));

  const p2 = buildFallbackBackgroundPrompt({ program: prog, slotIndex: 1, openingHasText: false });
  assert.match(p2.promptEn, /same style, palette and character/);
});

test("cú pháp tất cả file trong server/ đều hợp lệ", () => {
  const srvDir = path.join(ROOT, "server");
  for (const f of fs.readdirSync(srvDir).filter((x) => x.endsWith(".js"))) {
    const r = spawnSync("node", ["--check", path.join(srvDir, f)], { encoding: "utf8" });
    assert.strictEqual(r.status, 0, `${f}: ${r.stderr}`);
  }
});

test("normalizeImageToPng chuẩn hóa được ảnh PNG đầu vào", async () => {
  const buf = await sharp({ create: { width: 400, height: 200, channels: 3, background: { r: 20, g: 30, b: 60 } } })
    .jpeg()
    .toBuffer();
  const out = await normalizeImageToPng(buf, "test.jpg");
  assert.ok(Buffer.isBuffer(out.pngBuffer));
  assert.ok(out.base64.length > 50);
  const meta = await sharp(out.pngBuffer).metadata();
  assert.strictEqual(meta.format, "png");
});

test("server HTTP API trả về /api/health và /api/backgrounds/library đúng cấu trúc", async () => {
  const { server } = require(path.join(ROOT, "server/index"));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  try {
    const healthRes = await fetch(`http://127.0.0.1:${port}/api/health`);
    assert.strictEqual(healthRes.status, 200);
    const health = await healthRes.json();
    assert.strictEqual(health.mode, "local");
    assert.ok(health.ai?.model);

    const libRes = await fetch(`http://127.0.0.1:${port}/api/backgrounds/library`);
    assert.strictEqual(libRes.status, 200);
    const lib = await libRes.json();
    assert.ok(Array.isArray(lib.items));
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
