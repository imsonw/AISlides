const test = require("node:test");
const assert = require("node:assert");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const { loadSeasonConfig, detectSeason, resolveSeason, easterDate } = require(path.join(ROOT, "server/seasons"));
const { assembleBackgroundPrompt, fallbackFields, colorName, NO_TEXT } = require(path.join(ROOT, "server/image-prompt"));
const { buildFallbackBackgroundPrompt } = require(path.join(ROOT, "server/ollama"));

const cfg = loadSeasonConfig();
const prog = (over = {}) => ({ type: "tho-phuong", date: "2026-07-12", theme: "", title: "LỄ THỜ PHƯỢNG CHÚA", items: [], ...over });

test("mua-le.yaml: đủ trường bắt buộc, id không trùng", () => {
  assert.ok(cfg.seasons.length >= 8);
  const ids = new Set();
  for (const s of cfg.seasons) {
    assert.ok(/^[a-z0-9-]+$/.test(s.id), s.id);
    assert.ok(!ids.has(s.id), `trùng id ${s.id}`);
    ids.add(s.id);
    for (const k of ["name", "nameEn"]) assert.ok(s[k], `${s.id} thiếu ${k}`);
    assert.ok(Array.isArray(s.scenes) && s.scenes.length >= 4, `${s.id}: cần ≥ 4 cảnh (scenes) để không lặp`);
    assert.ok(/^[0-9A-F]{6}$/i.test(s.palette?.accent || "") && /^[0-9A-F]{6}$/i.test(s.palette?.base || ""), `${s.id} palette`);
  }
  assert.ok(cfg.tetDates.includes("2027-02-06"));
});

test("Phục Sinh tính đúng", () => {
  assert.strictEqual(easterDate(2026).toISOString().slice(0, 10), "2026-04-05");
  assert.strictEqual(easterDate(2027).toISOString().slice(0, 10), "2027-03-28");
});

test("nhận diện theo ngày", () => {
  assert.strictEqual(detectSeason(prog({ date: "2026-12-20" }), cfg).id, "giang-sinh");
  assert.strictEqual(detectSeason(prog({ date: "2027-02-07" }), cfg).id, "tet");
  assert.strictEqual(detectSeason(prog({ date: "2026-03-29" }), cfg).id, "thuong-kho");
  assert.strictEqual(detectSeason(prog({ date: "2026-04-05" }), cfg).id, "phuc-sinh");
  assert.strictEqual(detectSeason(prog({ date: "2026-11-29" }), cfg).id, "ta-on");
  assert.strictEqual(detectSeason(prog({ date: "2026-07-12" }), cfg), null);
});

test("từ khoá thắng ngày; không khớp nhầm giữa từ", () => {
  // cuối tháng 12 nhưng chủ đề năm mới
  assert.strictEqual(detectSeason(prog({ date: "2026-12-27", theme: "Khởi đầu mới cùng Chúa, Năm mới" }), cfg).id, "nam-moi");
  // "chi tiết" không được hiểu là "tết"
  assert.strictEqual(detectSeason(prog({ theme: "Sống chi tiết trong ơn Chúa" }), cfg), null);
  // tên bài hát gợi Thập tự
  const p = prog({ items: [{ kind: "song", title: "Dưới Chân Thập Tự" }] });
  assert.strictEqual(detectSeason(p, cfg).id, "thuong-kho");
  // tên người không tính (diễn giả tên Xuân)
  assert.strictEqual(detectSeason(prog({ speaker: "Mục sư Nguyễn Xuân" }), cfg), null);
  // chương trình truyền giảng
  assert.strictEqual(detectSeason(prog({ type: "truyen-giang" }), cfg).id, "truyen-giang");
});

test("resolveSeason: auto / none / chọn tay", () => {
  assert.strictEqual(resolveSeason(prog({ date: "2026-12-20" }), cfg).id, "giang-sinh");
  assert.strictEqual(resolveSeason(prog({ date: "2026-12-20", season: "none" }), cfg), null);
  assert.strictEqual(resolveSeason(prog({ season: "tet" }), cfg).id, "tet");
});

test("tên màu từ mã hex", () => {
  assert.strictEqual(colorName("14213D"), "deep navy blue");
  assert.strictEqual(colorName("F2C46D"), "warm gold");
  assert.strictEqual(colorName("4A0E14"), "deep burgundy");
});

test("prompt theo phong cách, luôn đủ dòng bắt buộc", () => {
  const mediums = { "co-dien": /oil-painting/, "hien-dai": /photograph/ };
  for (const [design, re] of Object.entries(mediums)) {
    for (const slotIndex of [0, 1, 2]) {
      const p = prog({ design, theme: "Tạ ơn Chúa", palette: { accent: "F2C46D", base: "14213D" } });
      const text = assembleBackgroundPrompt({ program: p, slotIndex, fields: fallbackFields({ program: p, slotIndex }) });
      assert.match(text.split("\n")[0], re, `${design} slot ${slotIndex}`);
      assert.ok(text.includes(NO_TEXT));
      assert.match(text, /face of Jesus/);
      assert.match(text, /deep navy blue/);
      if (slotIndex > 0) assert.match(text, /same style, palette and characters/);
      // vùng đặt chữ theo bố cục: co-dien căn giữa (chừa vùng giữa), hien-dai căn trái (chủ thể bên phải)
      if (design === "co-dien") {
        assert.match(text, /CENTRE of the frame/);
        assert.doesNotMatch(text, /right 40%|LEFT 55%/);
      } else {
        assert.match(text, /right 40%/);
        assert.match(text, /LEFT 55%/);
      }
    }
  }
});

test("phong cách đã bỏ (pha-cach) → prompt theo co-dien", () => {
  const p = prog({ design: "pha-cach" });
  const text = assembleBackgroundPrompt({ program: p, slotIndex: 0, fields: fallbackFields({ program: p, slotIndex: 0 }) });
  assert.match(text, /oil-painting/);
  assert.match(text, /CENTRE of the frame/);
});

test("tham chiếu không lặp khi themeEn đã có", () => {
  const p = prog({ keyVerseRef: "Giăng 1:14" });
  const text = assembleBackgroundPrompt({ program: p, fields: { themeEn: "The Word became flesh (John 1:14).", scene: "A stone house", mood: ["Reverent", "Joyful"] } });
  assert.doesNotMatch(text, /Giăng/);
  assert.match(text, /\(John 1:14\)"/);
  assert.doesNotMatch(text, /Reverent/);
});

test("ảnh mở đầu có chữ: vẫn cấm vẽ chữ", () => {
  const { promptEn } = buildFallbackBackgroundPrompt({ program: prog(), slotIndex: 0, openingHasText: true });
  assert.ok(promptEn.includes(NO_TEXT));
  assert.doesNotMatch(promptEn, /right 40%/);
});

test("prompt Giáng Sinh: hình ảnh + điều cần tránh + màu của dịp; ý thêm của người dùng", () => {
  const r = buildFallbackBackgroundPrompt({
    program: prog({ date: "2026-12-20", theme: "Em-ma-nu-ên", imageNote: "có ánh nến" }),
    slotIndex: 0,
  });
  assert.strictEqual(r.season.id, "giang-sinh");
  assert.match(r.promptEn, /Christmas/);
  assert.match(r.promptEn, /Santa Claus/);
  assert.match(r.promptEn, /Additional request: có ánh nến/);
  assert.match(r.promptEn, /deep crimson/);
  assert.deepStrictEqual(r.palette, { accent: "F2C46D", base: "14213D" }); // giữ bảng màu slide (mặc định)
  assert.match(r.ideaVi, /Giáng Sinh/);
});

test("bảng màu: dịp lễ dùng đúng cặp màu chọn lọc của web, mỗi dịp có bảng màu nhận nó", () => {
  const fs = require("fs");
  const src = fs.readFileSync(path.join(ROOT, "web/src/data/defaults.ts"), "utf8");
  const block = src.slice(src.indexOf("export const PALETTE_PRESETS"), src.indexOf("];", src.indexOf("export const PALETTE_PRESETS")));
  const presets = [...block.matchAll(/accent: "([0-9A-F]{6})", base: "([0-9A-F]{6})"(?:, seasons: \[([^\]]*)\])?/g)].map((m) => ({
    pair: `${m[1]}/${m[2]}`,
    seasons: (m[3] || "").match(/[a-z-]+/g) || [],
  }));
  assert.ok(presets.length >= 6 && presets.length <= 10, `bảng màu gọn: ${presets.length}`);
  for (const s of cfg.seasons) {
    const pair = `${s.palette.accent}/${s.palette.base}`.toUpperCase();
    const p = presets.find((x) => x.seasons.includes(s.id));
    assert.ok(p, `${s.id}: không bảng màu nào nhận dịp này`);
    assert.strictEqual(pair, p.pair, `${s.id}: palette trong mua-le.yaml khác bảng màu web`);
  }
});
