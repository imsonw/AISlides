// Tự chọn kiểu mở đầu + ảnh nền khi tạo chương trình: AI vẽ → thư viện → nền vẽ sẵn. Không gọi mạng.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const yaml = require("js-yaml");
const sharp = require("sharp");
const { ROOT, SCRIPTS } = require("./helpers");
const { OPENING_STYLES } = require(path.join(SCRIPTS, "opening-styles"));
const { autoOpening, chooseStyle, chooseStyleByRules, pickLibraryImage } = require(path.join(ROOT, "server/opening-auto"));
const { getImageConfig, generateImage } = require(path.join(ROOT, "server/ai-image"));

const ids = Object.keys(OPENING_STYLES);
const png = (background = "#3366aa") => sharp({ create: { width: 1536, height: 1024, channels: 3, background } }).png().toBuffer();
const base = { type: "tho-phuong", date: "2026-08-16", theme: "Sẵn lòng dâng hiến cho Chúa", design: "sang-tao", items: [{ kind: "item", title: "Cầu nguyện" }] };
function setup(over = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "auto-"));
  const dir = path.join(root, "a");
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, "program.json"), JSON.stringify({ ...base, ...over }));
  return { root, dir, read: () => JSON.parse(fs.readFileSync(path.join(dir, "program.json"), "utf8")), done: () => fs.rmSync(root, { recursive: true, force: true }) };
}
const on = { configured: true, model: "gia" };
const off = { configured: false, reason: "chưa đặt AI_IMAGE_MODEL" };
const noAi = (p, o) => chooseStyle(p, { ...o, status: { ready: false } });

test("mọi kiểu có mô tả để tự chọn, dịp lễ trỏ đúng id", () => {
  const seasons = new Set(yaml.load(fs.readFileSync(path.join(ROOT, "library/mua-le.yaml"), "utf8")).seasons.map((s) => s.id));
  for (const id of ids) {
    assert.ok(OPENING_STYLES[id].match?.suits, id);
    for (const s of OPENING_STYLES[id].match.seasons) assert.ok(seasons.has(s), `${id}: không có dịp "${s}"`);
  }
});

test("không có AI: chọn theo từ khoá chủ đề, dịp lễ, và tránh kiểu vừa dùng", () => {
  const pick = (theme, o = {}) => chooseStyleByRules({ ...base, theme }, { ids, season: null, ...o }).id;
  assert.strictEqual(pick("Sẵn lòng dâng hiến cho Chúa"), "chuyen-sac");
  assert.strictEqual(pick("Đặc tính và kỹ năng của chấp sự, người phục vụ"), "khoi-dat");
  assert.strictEqual(pick("Hãy tỉnh thức cầu nguyện"), "luc-giac");
  const plain = pick("Chủ đề khác");
  assert.notStrictEqual(pick("Chủ đề khác", { recent: [plain] }), plain);
});

test("AI chọn kiểu; mã lạ hoặc lỗi → về quy tắc", async () => {
  const o = { ids, season: null, status: { ready: true } };
  const ok = await chooseStyle(base, { ...o, ask: async ({ validate }) => validate({ id: "vet-co", reason: "Hợp." }) });
  assert.deepStrictEqual(ok, { id: "vet-co", reason: "Hợp.", by: "ai" });
  const bad = await chooseStyle(base, { ...o, ask: async ({ validate }) => validate({ id: "khong-co" }) });
  assert.strictEqual(bad.by, "rules");
  assert.strictEqual(bad.id, "chuyen-sac");
});

test("có AI vẽ ảnh: prompt theo kiểu đã chọn, lưu background.png 1920×1080", async () => {
  const t = setup();
  try {
    let asked;
    const r = await autoOpening(t.dir, { deps: { chooseStyleFn: noAi, imageConfig: on, promptFn: async ({ program }) => ((asked = program.openingStyle), { promptEn: "p", sceneEn: "s" }), draw: () => png(), pick: () => assert.fail("không được lấy thư viện") } });
    assert.strictEqual(r.source, "ai");
    assert.strictEqual(asked, t.read().openingStyle);
    assert.strictEqual(t.read().openingAuto.image, "ai");
    const m = await sharp(path.join(t.dir, "background.png")).metadata();
    assert.deepStrictEqual([m.width, m.height], [1920, 1080]);
  } finally { t.done(); }
});

test("AI vẽ hỏng hoặc chưa bật → ảnh thư viện, kiểu dùng được với ảnh có sẵn", async () => {
  const lib = require(path.join(ROOT, "server/bg-library")).listLibraryImages()[0];
  for (const imageConfig of [on, off]) {
    const t = setup({ theme: "Mùa gặt và người gieo" }); // từ khoá của "dong-que" — kiểu cần tranh vẽ riêng
    try {
      const bad = [], logger = { info() {}, warn: (m) => bad.push(m), error: (m) => bad.push(m) };
      const r = await autoOpening(t.dir, { logger, deps: { chooseStyleFn: noAi, imageConfig, promptFn: async () => ({ promptEn: "p" }), draw: async () => { throw new Error("hết tiền"); }, pick: async () => lib || null } });
      assert.strictEqual(r.source, lib ? "library" : "none");
      assert.deepStrictEqual(bad, [], "không vẽ được ảnh không phải là lỗi: người dùng tự thêm ảnh sau");
      assert.strictEqual(fs.existsSync(path.join(t.dir, "background.png")), Boolean(lib));
      if (lib) assert.ok(OPENING_STYLES[r.style.id].match.anyPhoto, r.style.id);
    } finally { t.done(); }
  }
});

test("giữ nguyên ảnh và kiểu người dùng đã có; phong cách khác không đụng tới", async () => {
  for (const over of [{ design: "co-dien" }, { openingStyle: "vet-co" }]) {
    const t = setup(over);
    try {
      assert.strictEqual(await autoOpening(t.dir), null);
      assert.deepStrictEqual(t.read(), { ...base, ...over });
    } finally { t.done(); }
  }
  const t = setup();
  try {
    const mine = await png("#112233");
    fs.writeFileSync(path.join(t.dir, "background.png"), mine);
    const r = await autoOpening(t.dir, { deps: { chooseStyleFn: noAi, imageConfig: on, draw: () => assert.fail("không được vẽ đè") } });
    assert.strictEqual(r.source, "own");
    assert.ok(fs.readFileSync(path.join(t.dir, "background.png")).equals(mine));
  } finally { t.done(); }
});

test("ảnh thư viện: AI trả mã lạ → theo từ khoá; từ chung như 'trong', 'Chúa' không tính là khớp", async () => {
  const images = [
    { relKey: "a", name: "a", source: "chu-de", category: "chu-de", sourceTheme: "Tạ ơn Chúa trong mọi sự", tags: [] },
    { relKey: "b", name: "b", source: "chu-de", category: "chu-de", sourceTheme: "Niềm vui", tags: [] },
  ];
  const p = { ...base, theme: "Niềm vui trong Chúa" };
  assert.strictEqual((await pickLibraryImage(p, { images, rank: async () => [{ relKey: "x" }] })).relKey, "b");
  assert.strictEqual((await pickLibraryImage(p, { images, rank: async () => [{ relKey: "a" }] })).relKey, "a");
  const none = { ...base, theme: "Chủ đề lạ", items: [] };
  const weeks = await Promise.all(["2026-08-16", "2026-08-23"].map((date) => pickLibraryImage({ ...none, date }, { images, rank: async () => null })));
  assert.notStrictEqual(weeks[0].relKey, weeks[1].relKey, "không ảnh nào khớp → luân phiên theo tuần");
  assert.strictEqual(await pickLibraryImage(p, { images: [], rank: async () => null }), null);
});

test("client vẽ ảnh: cấu hình, đổi cỡ khi bị từ chối, không lộ khóa", async () => {
  assert.strictEqual(getImageConfig({}).configured, false);
  const config = getImageConfig({ AI_IMAGE_MODEL: "m", AI_BASE_URL: "https://x/v1/", AI_API_KEY: "bi-mat" });
  assert.strictEqual(config.configured, true);
  const sizes = [];
  const reply = (status, body) => new Response(JSON.stringify(body), { status });
  const buf = await generateImage({ prompt: "p", config, fetchFn: async (url, o) => {
    assert.strictEqual(url, "https://x/v1/images/generations");
    const s = JSON.parse(o.body).size;
    sizes.push(s);
    return s === "1536x1024" ? reply(200, { data: [{ b64_json: Buffer.from("anh").toString("base64") }] }) : reply(400, { error: "invalid size" });
  } });
  assert.strictEqual(buf.toString(), "anh");
  assert.deepStrictEqual(sizes, ["1536x864", "1536x1024"]);
  let calls = 0;
  await assert.rejects(generateImage({ prompt: "p", config, fetchFn: async () => (calls++, reply(401, { error: "no" })) }), (e) => /401/.test(e.message) && !e.message.includes("bi-mat"));
  assert.strictEqual(calls, 1);
});
