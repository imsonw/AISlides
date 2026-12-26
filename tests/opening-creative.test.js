// Phong cách "sáng tạo": slide mở đầu theo kiểu, slide khác cùng tông; prompt ảnh theo kiểu; web khớp lõi.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const JSZip = require("jszip");
const sharp = require("sharp");
const { ROOT, SCRIPTS, run, tempProgram } = require("./helpers");
const { OPENING_STYLES, DEFAULT_OPENING_STYLE, openingStyleOf, baseDesignOf } = require(path.join(SCRIPTS, "opening-styles"));
const { colorsOf, measureCalm, CALM, followLook, contrast, dateVi, titleCase } = require(path.join(SCRIPTS, "opening-creative"));
const { assembleBackgroundPrompt, fallbackFields, NO_TEXT } = require(path.join(ROOT, "server/image-prompt"));

const VERSE = "Ngôi Lời đã trở nên xác thịt, ở giữa chúng ta, đầy ơn và lẽ thật; chúng ta đã ngắm xem sự vinh hiển của Ngài, thật như vinh hiển của Con một đến từ nơi Cha.";
const program = (over = {}) => ({
  type: "tho-phuong", date: "2026-12-25", title: "LỄ KỶ NIỆM ĐỨC CHÚA JÊSUS GIÁNG SINH", theme: "Ngôi Lời trở nên xác thịt", keyVerseRef: "Giăng 1:14",
  host: "Chấp sự Nguyễn Văn A – Thư ký Hội Thánh", speakerLabel: "Chủ lễ", speaker: "Mục sư Trần Văn B – Quản nhiệm Hội Thánh", design: "sang-tao",
  items: [{ kind: "scripture", title: "Đọc Kinh Thánh", ref: "Giăng 1:14", verses: [{ n: 14, text: VERSE }], keyVerse: { ref: "Giăng 1:14", text: VERSE } }],
  ...over,
});

for (const id of Object.keys(OPENING_STYLES)) {
  test(`dựng kiểu ${id}: đủ chữ, không lỗi bố cục, chữ đọc được trên ảnh sai tông`, async () => {
    const t = tempProgram(`creative-${id}`, program({ openingStyle: id }));
    try {
      const light = OPENING_STYLES[id].tone === "light";
      const v = light ? 20 : 240; // ảnh ngược tông với kiểu
      await sharp({ create: { width: 1920, height: 1080, channels: 3, background: { r: v, g: v, b: v } } }).png().toFile(path.join(t.dir, "background.png"));
      const r = run(path.join(SCRIPTS, "build.js"), [t.dir]);
      assert.strictEqual(r.code, 0, r.out);
      const z = await JSZip.loadAsync(fs.readFileSync(path.join(t.dir, "output", `${path.basename(t.dir)}.pptx`)));
      const texts = async (n) => [...(await z.file(`ppt/slides/slide${n}.xml`).async("string")).matchAll(/<a:t>([^<]*)/g)].map((m) => m[1]);
      const one = (await texts(1)).join(" ").replace(/\s+/g, " ");
      for (const s of ["CHI HỘI", "GIÁNG SINH", "Thứ sáu, ngày 25 tháng 12 năm 2026", "NGÔI LỜI", "TRỞ NÊN", "XÁC THỊT", "đến từ nơi Cha.”", "Giăng 1:14", "Nguyễn Văn A", "Quản nhiệm Hội Thánh"])
        assert.ok(one.toLocaleLowerCase("vi").includes(s.toLocaleLowerCase("vi")), `thiếu "${s}": ${one}`);
      // stats() bỏ qua extract trong cùng một chuỗi lệnh → cắt ra buffer trước
      const patch = await sharp(path.join(t.dir, "output/_bg/bg-opening-sang-tao.jpg")).extract({ left: Math.round(((OPENING_STYLES[id].column?.x ?? 2.6) + 0.2) * 144), top: 350, width: 500, height: 330 }).toBuffer();
      const { channels } = await sharp(patch).stats();
      const back = channels.slice(0, 3).map((k) => Math.round(k.mean).toString(16).padStart(2, "0")).join("");
      const c = colorsOf(OPENING_STYLES[id]);
      for (const k of ["ink", "theme", "theme2", "soft"]) assert.ok(contrast(c[k], back) >= (k === "ink" ? 4.5 : 3), `${k} #${c[k]} trên nền #${back}`);
    } finally { t.cleanup(); }
  });

  test(`prompt kiểu ${id}: đúng chất liệu, vùng chữ và dòng bắt buộc`, () => {
    const p = program({ openingStyle: id });
    const text = assembleBackgroundPrompt({ program: p, slotIndex: 0, fields: fallbackFields({ program: p }) });
    const im = OPENING_STYLES[id].image;
    for (const s of [im.medium, im.space, NO_TEXT, "face of Jesus"]) assert.ok(text.includes(s), s);
    assert.doesNotMatch(text, /Luminous classical oil-painting|Modern cinematic fine-art photograph|naturally darker/);
  });
}

// nền (master) của slide n trong file .pptx, đã đưa về 1920×1080
async function backOf(z, n) {
  const lay = /slideLayouts\/(slideLayout\d+)/.exec(await z.file(`ppt/slides/_rels/slide${n}.xml.rels`).async("string"))[1];
  const img = /media\/([^"]+)/.exec(await z.file(`ppt/slideLayouts/_rels/${lay}.xml.rels`).async("string"))[1];
  return sharp(await z.file(`ppt/media/${img}`).async("nodebuffer")).resize(1920, 1080).toBuffer();
}

for (const id of Object.keys(OPENING_STYLES)) {
  test(`kiểu ${id}: slide tựa và slide chữ cùng tông với slide mở đầu, chữ đọc được trên ảnh ngược tông`, async () => {
    const t = tempProgram(`creative-tong-${id}`, program({ openingStyle: id }));
    try {
      const st = OPENING_STYLES[id], light = st.tone === "light", v = light ? 20 : 240;
      await sharp({ create: { width: 1920, height: 1080, channels: 3, background: { r: v, g: v, b: v } } }).png().toFile(path.join(t.dir, "background.png"));
      assert.strictEqual(run(path.join(SCRIPTS, "build.js"), [t.dir]).code, 0);
      const z = await JSZip.loadAsync(fs.readFileSync(path.join(t.dir, "output", `${path.basename(t.dir)}.pptx`)));
      const { palette } = followLook(st, colorsOf(st));
      for (const n of [3, 4, 5]) { // tựa · câu Kinh Thánh · câu gốc
        const xml = await z.file(`ppt/slides/slide${n}.xml`).async("string");
        const colors = [...new Set([...xml.matchAll(/<a:rPr[^>]*>[\s\S]*?srgbClr val="(\w{6})"/g)].map((m) => m[1]))];
        assert.ok(colors.length && colors.every((c) => Object.values(palette).includes(c)), `slide ${n}: màu lạ ${colors}`);
        if (light) assert.ok(!/outerShdw|<a:glow/.test(xml), `slide ${n}: chữ đậm trên giấy sáng không có bóng`);
        const patch = await sharp(await backOf(z, n)).extract({ left: 130, top: 330, width: 780, height: 400 }).toBuffer();
        const { channels } = await sharp(patch).stats();
        const back = channels.slice(0, 3).map((k) => Math.round(k.mean).toString(16).padStart(2, "0")).join("");
        assert.ok(contrast(palette.text, back) >= 4.5, `slide ${n}: chữ #${palette.text} trên nền #${back}`);
        assert.ok(contrast(palette.accent, back) >= 3, `slide ${n}: màu nhấn #${palette.accent} trên nền #${back}`);
      }
    } finally { t.cleanup(); }
  });
}

for (const id of Object.keys(OPENING_STYLES)) {
  test(`kiểu ${id}: slide 2 có đủ chủ đề + câu gốc trong dải trên cùng, nền lấy từ slide mở đầu`, async () => {
    const t = tempProgram(`creative-chu-de-${id}`, program({ openingStyle: id }));
    try {
      const v = OPENING_STYLES[id].tone === "light" ? 20 : 240;
      await sharp({ create: { width: 1920, height: 1080, channels: 3, background: { r: v, g: v, b: v } } }).png().toFile(path.join(t.dir, "background.png"));
      assert.strictEqual(run(path.join(SCRIPTS, "build.js"), [t.dir]).code, 0);
      const z = await JSZip.loadAsync(fs.readFileSync(path.join(t.dir, "output", `${path.basename(t.dir)}.pptx`)));
      const xml = await z.file("ppt/slides/slide2.xml").async("string");
      const all = [...xml.matchAll(/<a:t>([^<]*)/g)].map((m) => m[1]).join(" ").toLocaleLowerCase("vi");
      for (const s of ["ngôi lời", "xác thịt", "đến từ nơi cha.”", "(giăng 1:14)"]) assert.ok(all.includes(s), `thiếu "${s}": ${all}`);
      for (const m of xml.matchAll(/<p:sp>[\s\S]*?<a:off x="\d+" y="(\d+)"\/><a:ext cx="\d+" cy="(\d+)"/g)) assert.ok((+m[1] + +m[2]) / 914400 <= 1.6, "chữ phải nằm trong dải nhỏ trên cùng");
      const c = colorsOf(OPENING_STYLES[id]), back = await backOf(z, 2);
      const calm = await measureCalm(back, c); // đặt được nội dung bài giảng ở bất cứ đâu
      assert.ok(calm.contrast >= 6.5 && calm.spread <= CALM.spread, `nền còn rối: ${JSON.stringify(calm)}`);
      const { channels } = await sharp(await sharp(back).extract({ left: 60, top: 50, width: 1800, height: 160 }).toBuffer()).stats();
      const hex = channels.slice(0, 3).map((k) => Math.round(k.mean).toString(16).padStart(2, "0")).join("");
      for (const k of ["ink", "theme", "theme2", "soft"]) assert.ok(contrast(c[k], hex) >= (k === "ink" ? 4.5 : 3), `${k} #${c[k]} trên #${hex}`);
    } finally { t.cleanup(); }
  });
}

test("slide chủ đề: có ở mọi phong cách, kể cả ảnh chính có chữ sẵn; câu gốc rất dài vẫn giữ tham chiếu", async () => {
  const build = async (over) => {
    const t = tempProgram("creative-dai", program(over));
    try {
      const r = run(path.join(SCRIPTS, "build.js"), [t.dir]);
      assert.strictEqual(r.code, 0, r.out);
      const z = await JSZip.loadAsync(fs.readFileSync(path.join(t.dir, "output", `${path.basename(t.dir)}.pptx`)));
      return (await z.file("ppt/notesSlides/notesSlide2.xml").async("string")) + (await z.file("ppt/slides/slide2.xml").async("string"));
    } finally { t.cleanup(); }
  };
  for (const over of [{ design: "co-dien" }, { design: "hien-dai" }, { design: "hien-dai", openingHasText: true }, { openingHasText: true }]) {
    const s = await build(over);
    assert.match(s, /SLIDE CHỦ ĐỀ/);
    assert.match(s, /\(Giăng 1:14\)/);
  }
  assert.doesNotMatch(await build({ design: "co-dien", theme: "", keyVerseRef: "" }), /SLIDE CHỦ ĐỀ/);
  const long = { kind: "scripture", title: "Đọc Kinh Thánh", ref: "Giăng 1:14", verses: [{ n: 14, text: VERSE }], keyVerse: { ref: "Giăng 1:14", text: `${VERSE} ${VERSE} ${VERSE} ${VERSE} ${VERSE}` } };
  const x = await build({ items: [long] });
  assert.match(x, /SLIDE CHỦ ĐỀ/);
  assert.match(x, /\(Giăng 1:14\)/);
});

const ESBUILD = path.join(ROOT, "web/node_modules/esbuild");
test("web: màu các slide sau khớp lõi", { skip: !fs.existsSync(ESBUILD) && "chưa cài web/node_modules" }, () => {
  const src = fs.readFileSync(path.join(ROOT, "web/src/utils/followPalette.ts"), "utf8");
  const mod = { exports: {} };
  new Function("module", "exports", require(ESBUILD).transformSync(src, { loader: "ts", format: "cjs" }).code)(mod, mod.exports);
  for (const [id, st] of Object.entries(OPENING_STYLES)) assert.deepStrictEqual(mod.exports.followPalette(st.colors), followLook(st, st.colors).palette, id);
});

test("chữ luôn đủ tương phản, kể cả bảng màu người dùng chọn không hợp", () => {
  for (const st of Object.values(OPENING_STYLES))
    for (const pal of [{}, { base: "14213D", accent: "E9C46A" }, { base: "F5F5F5", accent: "FFFFFF" }, { base: "7A7A7A", accent: "101010" }]) {
      const c = colorsOf(st, pal);
      for (const k of ["ink", "theme", "theme2", "soft"]) assert.ok(contrast(c[k], c.paper) >= 4.5, `${st.layout} ${k} ${JSON.stringify(pal)}`);
      if (c.bandText) for (const k of ["bandText", "bandLabel"]) assert.ok(contrast(c[k], c.band) >= 4.5, k);
    }
});

test("kiểu chưa ghi hoặc sai → kiểu mặc định; phong cách khác không bị ảnh hưởng", () => {
  assert.strictEqual(openingStyleOf({ design: "sang-tao", openingStyle: "khong-co" }).id, DEFAULT_OPENING_STYLE);
  assert.strictEqual(openingStyleOf({ design: "co-dien", openingStyle: "mau-nuoc" }), null);
  assert.strictEqual(baseDesignOf({ design: "pha-cach" }), "co-dien");
  assert.strictEqual(dateVi("2026-12-27"), "Chúa nhật, ngày 27 tháng 12 năm 2026");
});

test("dòng chữ viết tay: chủ đề gõ toàn HOA → viết hoa từng từ", () => {
  assert.strictEqual(titleCase("SỐNG TRONG CHÚA JÊSUS ĐẤNG CHRIST"), "Sống Trong Chúa Jêsus Đấng Christ");
});

test("chữ trong nhãn màu đủ tương phản", () => {
  for (const [id, st] of Object.entries(OPENING_STYLES)) if (st.layout === "frame") {
    const c = st.colors, filled = /chip/.test(st.column.event || "") || st.column.ref === "pill";
    if (filled || st.column.event === "box") assert.ok(contrast(c.chipText, filled ? c.chip : c.paper) >= 4.5, id);
  }
});

test("chủ đề 'Loạt bài: Tựa bài' → phần trước dấu hai chấm thành dòng nhỏ riêng, không mất chữ", async () => {
  const t = tempProgram("creative-loat", program({ openingStyle: "mang-cheo", theme: "Vượt qua thử thách trong hôn nhân: Sống tha thứ" }));
  try {
    const r = run(path.join(SCRIPTS, "build.js"), [t.dir]);
    assert.strictEqual(r.code, 0, r.out);
    const z = await JSZip.loadAsync(fs.readFileSync(path.join(t.dir, "output", `${path.basename(t.dir)}.pptx`)));
    const xml = await z.file("ppt/slides/slide1.xml").async("string");
    const texts = [...xml.matchAll(/<a:t>([^<]*)/g)].map((m) => m[1]);
    assert.ok(texts.includes("Vượt qua thử thách trong hôn nhân:"), texts.join("|"));
    assert.ok(texts.join(" ").includes("SỐNG THA THỨ") || (texts.includes("SỐNG") && texts.includes("THA THỨ")), texts.join("|"));
    assert.ok(fs.existsSync(path.join(t.dir, "output/fonts/Anton-Regular.ttf")), "gói font phải kèm Anton");
  } finally { t.cleanup(); }
});

test("web: danh sách kiểu, bố cục và màu khớp lõi", () => {
  const src = fs.readFileSync(path.join(ROOT, "web/src/data/defaults.ts"), "utf8");
  const block = src.slice(src.indexOf("export const PAINTED_STYLES:"), src.indexOf("export const OPENING_STYLE_IDS"));
  const ids = [...block.matchAll(/^ {2}"([\w-]+)": \{/gm)].map((m) => m[1]);
  assert.deepStrictEqual(ids, Object.keys(OPENING_STYLES).filter((k) => OPENING_STYLES[k].layout !== "frame"));
  const [types, vi] = ["types.ts", "i18n/vi.ts"].map((f) => fs.readFileSync(path.join(ROOT, "web/src", f), "utf8"));
  for (const id of Object.keys(OPENING_STYLES)) {
    assert.ok(types.includes(`"${id}"`), `types.ts thiếu ${id}`);
    assert.match(vi, new RegExp(`"${id}": "`), `vi.ts thiếu tên ${id}`);
  }
  assert.strictEqual(ids[0], DEFAULT_OPENING_STYLE);
  for (const [i, id] of ids.entries()) {
    const part = block.slice(block.indexOf(`"${id}"`), ids[i + 1] ? block.indexOf(`"${ids[i + 1]}"`) : undefined);
    const st = OPENING_STYLES[id];
    assert.ok(part.includes(`base: "${st.base}"`) && part.includes(`layout: "${st.layout}"`), id);
    for (const [k, v] of Object.entries(st.colors)) assert.ok(part.includes(`${k}: "#${v}"`), `${id}.${k}`);
  }
});
