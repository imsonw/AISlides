/**
 * Ghép prompt vẽ ảnh nền theo khung cố định (SKILL.md "Prompt ảnh nền").
 * AI (nếu có) chỉ điền phần ý tưởng: cảnh chính, hậu cảnh, ánh sáng, cảm xúc. Các dòng bắt buộc
 * (không chữ, vùng đặt chữ, không vẽ mặt Chúa Giê-xu…) luôn do code thêm vào, nên không bao giờ bị rơi.
 */

const fs = require("fs");
const path = require("path");
const yaml = require("js-yaml");
const { openingStyleOf, baseDesignOf } = require("../.claude/skills/church-slides/scripts/opening-styles");

const SCENE_BANK_PATH = path.join(__dirname, "../library/canh-anh.yaml");

// Chất liệu ảnh theo phong cách slide người dùng chọn.
const IMAGE_STYLES = {
  "co-dien": {
    medium: "Luminous classical oil-painting style illustration",
    finish: "rich brushwork, radiant glazed light, airy bright tones, timeless sacred-art atmosphere",
    light: "Bright, radiant, warm golden light, joyful, hopeful, reverent",
    avoid: ["photographic look", "modern objects", "gloomy or murky atmosphere", "heavy dark shadows", "dull muddy colors"],
    ideaVi: "tranh sơn dầu cổ điển",
  },
  "hien-dai": {
    medium: "Modern cinematic fine-art photograph, minimalist composition",
    finish: "shallow depth of field, soft natural light, gentle film grain, clean negative space",
    light: "Soft natural light, calm, contemporary, reverent",
    avoid: ["HDR look", "stock-photo cliché", "heavy filters", "painting texture"],
    ideaVi: "ảnh chụp điện ảnh hiện đại, tối giản",
  },
};

// Vùng để đặt chữ, theo bố cục chữ của từng phong cách: co-dien căn giữa mọi khối chữ, hien-dai căn trái.
const isCentered = (design) => design !== "hien-dai";
/** Chất liệu ảnh của chương trình: phong cách sáng tạo lấy theo kiểu mở đầu (opening-styles.js của lõi). */
const imageStyleOf = (program = {}) => openingStyleOf(program)?.image || IMAGE_STYLES[program.design] || IMAGE_STYLES["co-dien"];
function textSpaceLine(design, coverOnly, style) {
  if (style?.space) return style.space;
  if (isCentered(design)) {
    return coverOnly
      ? "Keep a clean, calm area in the centre of the frame with soft, low-detail background so a centred title can be added later in PowerPoint."
      : "The CENTRE of the frame (the middle 60% of the width, from the upper third to the lower third) is calm, open and low-detail (open luminous sky, gentle haze, soft even tones) so centred overlaid text stays readable; detail and the main subject gather toward the edges and the bottom. The whole image stays bright and well lit.";
  }
  if (coverOnly) {
    return "Keep a clean, calm area in the centre-left of the frame with soft, low-detail background so a title can be added later in PowerPoint.";
  }
  return "The LEFT 55% of the frame is calm, low-detail and naturally darker (sky, mist, soft shadow) so overlaid text stays readable.";
}

const BASE_AVOID = ["depicting the face of Jesus", "gore", "kitsch", "oversaturated colors", "busy details"];
const NO_TEXT = "Absolutely no text, letters, words, numbers, watermarks or logos anywhere in the image.";
const CROP_LINE =
  "Include several distinct beautiful regions — the main figure, an expanse of luminous sky, textured ground or a path, and a softly detailed background — so the image can be cropped into multiple close-ups.";

// ---- Biến thể: mỗi chương trình / mỗi lần "Tạo lại" một tổ hợp khác, để ảnh các tuần không na ná nhau ----
// Bố cục: hien-dai đặt chủ thể bên phải (vùng trái để chữ); co-dien chừa vùng giữa, chủ thể thấp / sát mép.
// Cảnh có người / không người dùng bộ khác nhau.
const COMPOSITIONS_PERSON = [
  "Main figure placed in the right 40% of the frame; any person is seen from behind or in gentle profile, face not visible",
  "A small figure within a wide landscape, placed in the right 40% of the frame and seen from behind, the landscape dominating the scene",
  "The figure stands in the right 40% of the frame at a three-quarter back view, face not visible, with generous open space around",
];
const COMPOSITIONS_OBJECT = [
  "Main symbol or landscape feature placed in the right 40% of the frame; no people in the scene",
  "The main subject sits in the right 40% of the frame as a close, intimate still life; no people in the scene",
  "A wide scene whose focal point lies in the right 40% of the frame; no people in the scene",
];
const COMPOSITIONS_CENTER_PERSON = [
  "Symmetrical composition framed by scenery at the left and right edges; a small figure stands near the bottom edge, slightly off-centre, seen from behind, face not visible",
  "A small figure placed near the left or right edge of the frame, seen from behind, face not visible, the open landscape and sky spreading calmly across the centre",
  "Wide panoramic view with small figures near the bottom edge seen from behind, a vast calm sky filling the centre and the upper part of the frame",
];
const COMPOSITIONS_CENTER_OBJECT = [
  "Symmetrical composition: the main symbol sits low in the bottom quarter of the frame, framed by elements at the left and right edges; no people in the scene",
  "Main subjects placed toward both sides of the frame, leaving the centre open and calm; no people in the scene",
  "A wide scene whose focal point lies low near the horizon, a vast calm sky across the centre of the frame; no people in the scene",
];
const VIEWS = [
  "Wide establishing view",
  "Eye-level medium view",
  "Low-angle view looking up toward the sky",
  "Elevated view from a nearby hillside",
  "Close view with gentle depth of field",
];
const LIGHTS_OUT = [
  "Soft dawn light rising behind the hills, the first rays touching the scene",
  "Warm golden-hour light from a low sun, long soft shadows",
  "Gentle overcast light with luminous clouds, calm and even",
  "Clear morning light with fresh air and soft blue shadows",
  "Light breaking through clouds after rain, a few bright rays falling on the scene",
  "Quiet blue-hour twilight with a soft glow on the horizon",
  "Soft moonlight and scattered stars in a deep night sky",
];
const LIGHTS_IN = [
  "Warm lamplight from a single oil lamp, deep soft shadows",
  "Soft window light falling across the room in a gentle beam",
  "Candle glow mixed with cool evening light from a small window",
];
const BACKGROUNDS_OUT = [
  "Distant soft misty hills in the background",
  "Ancient olive groves fading into the distance",
  "A far sea horizon under a wide sky",
  "Low clouds drifting over distant valleys",
  "Old stone walls and terraced fields softly blurred behind",
  "Rolling green countryside and a winding river in the distance",
];
const BACKGROUNDS_IN = [
  "Softly blurred stone walls and wooden beams behind",
  "An open window revealing a distant landscape",
  "Plain plaster walls with simple clay vessels in soft focus",
];

const HAS_PERSON = /\b(figure|traveller|traveler|shepherd|woman|women|man|men|person|people|crowd|disciple|fisherm[ae]n|family|son|father|child|children|workers?|watchman|sower|farmer|runner|congregation|hands?|seen from behind)\b/i;
const IS_INDOOR = /\b(room|table|stable|house interior|inside|indoor|workshop|upper room|sanctuary)\b/i;
// cảnh đã tự nói ánh sáng / thời điểm → không ghép thêm ánh sáng luân phiên
const HAS_LIGHT = /\b(dawn|sunrise|sunset|night|morning|evening|twilight|moon|moonlit|starry|lamp|lamplight|candle|glow|glowing|light|lit)\b/i;

/** băm chuỗi → số nguyên dương ổn định (FNV-1a) */
function hashStr(s) {
  let h = 2166136261;
  for (const ch of String(s)) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}
const pick = (arr, n) => arr[((n % arr.length) + arr.length) % arr.length];
const foldVi = (s) =>
  " " +
  String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim() +
  " ";
const normScene = (s) => String(s || "").toLowerCase().replace(/[^a-z]+/g, " ").trim();

function loadSceneBank(file = SCENE_BANK_PATH) {
  try {
    return (yaml.load(fs.readFileSync(file, "utf8")) || {}).groups || [];
  } catch {
    return [];
  }
}

/** Nhóm cảnh cho Chúa nhật thường: từ khoá chủ đề → sách của đoạn đọc → "chung". */
function sceneGroupFor(program = {}, bank = loadSceneBank()) {
  const items = program.items || [];
  const sermon = items.find((i) => i.kind === "sermon");
  const reading = items.find((i) => i.kind === "scripture" && i.ref);
  const text = foldVi(
    [program.theme, program.title, sermon?.title, sermon?.keyVerseText, reading?.keyVerse?.text, program.imageNote].filter(Boolean).join(" ")
  );
  let best = null;
  let bestHits = 0;
  for (const g of bank) {
    const hits = (g.keywords || []).filter((k) => text.includes(foldVi(k))).length;
    if (hits > bestHits) {
      best = g;
      bestHits = hits;
    }
  }
  if (best) return best;
  for (const ref of [reading?.ref, program.keyVerseRef]) {
    const r = foldVi(ref);
    if (r.trim()) {
      // sách dài nhất khớp đầu tham chiếu ("I Giăng" trước "Giăng")
      const hit = bank
        .flatMap((g) => (g.books || []).map((b) => ({ g, b: foldVi(b) })))
        .filter((x) => r.startsWith(x.b))
        .sort((a, b) => b.b.length - a.b.length)[0];
      if (hit) return hit.g;
    }
  }
  return bank.find((g) => g.id === "chung") || null;
}

/**
 * Chọn biến thể cho prompt: cảnh (khi không có AI), góc máy, ánh sáng, hậu cảnh, bố cục.
 * seed = ngày + chủ đề của chương trình (mỗi chương trình khác nhau, mở lại vẫn như cũ); variant = số lần "Tạo lại".
 * recentScenes: cảnh các chương trình gần đây đã dùng — bỏ qua nếu nhóm còn cảnh khác.
 */
function pickVariation({ program = {}, season = null, variant = 0, recentScenes = [] } = {}) {
  const seed = hashStr(`${program.date || ""}|${program.theme || program.title || ""}`);
  const v = Math.max(0, Math.floor(Number(variant) || 0));
  const group = season ? null : sceneGroupFor(program);
  const scenes = season ? season.scenes || (season.scene ? [season.scene] : []) : group?.scenes || [];
  const recent = new Set(recentScenes.map(normScene));
  // thứ tự cảnh theo seed, cảnh dùng gần đây xuống cuối; "Tạo lại" đi tiếp trong thứ tự đó
  const order = scenes.map((_, i) => pick(scenes, seed + i)).filter((x, i, a) => a.indexOf(x) === i);
  const fresh = order.filter((x) => !recent.has(normScene(x)));
  const ranked = [...fresh, ...order.filter((x) => recent.has(normScene(x)))];
  const scene = ranked.length ? pick(ranked, v) : "";
  const mix = (k) => seed + v * k + Math.floor(seed / (k + 1));
  const indoor = IS_INDOOR.test(scene);
  return {
    scene,
    group: season ? `dip:${season.id}` : group?.id || "",
    view: pick(VIEWS, mix(7)),
    light: pick(imageStyleOf(program).lights || (indoor ? LIGHTS_IN : LIGHTS_OUT), mix(3)),
    background: pick(indoor ? BACKGROUNDS_IN : BACKGROUNDS_OUT, mix(5)),
    compositionSeed: mix(11),
  };
}

/** Bố cục theo cảnh có người hay không (cảnh có người: luôn nhìn từ phía sau) và theo phong cách (vùng đặt chữ). */
function compositionFor(scene, n = 0, design = "co-dien") {
  const person = HAS_PERSON.test(scene || "");
  if (isCentered(design)) return pick(person ? COMPOSITIONS_CENTER_PERSON : COMPOSITIONS_CENTER_OBJECT, n);
  return pick(person ? COMPOSITIONS_PERSON : COMPOSITIONS_OBJECT, n);
}

// ---- Mã màu → tên màu tiếng Anh (để AI vẽ ảnh hiểu) ----
function hexToHsl(hex) {
  const n = parseInt(String(hex).replace("#", ""), 16);
  if (!Number.isFinite(n)) return null;
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
  else if (max === g) h = ((b - r) / d + 2) * 60;
  else h = ((r - g) / d + 4) * 60;
  return { h, s, l };
}

function colorName(hex) {
  const c = hexToHsl(hex);
  if (!c) return null;
  const { h, s, l } = c;
  if (s < 0.12) {
    if (l < 0.15) return "near-black charcoal";
    if (l < 0.45) return "slate grey";
    if (l < 0.8) return "silver grey";
    return "ivory white";
  }
  const dark = l < 0.2;
  const deep = l < 0.38;
  const pale = l > 0.78;
  if (h < 15 || h >= 345) return dark ? "deep burgundy" : deep ? "wine red" : pale ? "soft blush pink" : "crimson red";
  if (h < 36) return dark ? "deep wood brown" : deep ? "warm chestnut brown" : pale ? "soft peach" : "amber orange";
  if (h < 65) return dark ? "dark olive bronze" : deep ? "antique bronze" : pale ? "soft cream" : "warm gold";
  if (h < 160) return dark ? "deep forest green" : deep ? "evergreen" : pale ? "pale sage green" : "fresh green";
  if (h < 200) return dark ? "deep teal" : deep ? "dark teal" : pale ? "pale aqua" : "turquoise";
  if (h < 250) return dark ? "deep navy blue" : deep ? "midnight blue" : pale ? "pale sky blue" : "sky blue";
  if (h < 290) return dark ? "deep indigo violet" : deep ? "royal purple" : pale ? "soft lavender" : "violet";
  return dark ? "deep plum" : deep ? "dark magenta" : pale ? "soft rose" : "rose";
}

/** Bảng màu cho prompt: màu nền + màu nhấn của slide, thêm màu đặc trưng của dịp (không trùng). */
function paletteWords(palette, season) {
  const out = [];
  const push = (w) => {
    if (w && !out.includes(w)) out.push(w);
  };
  push(colorName(palette?.base));
  push(colorName(palette?.accent));
  // bảng màu người dùng chọn là chính; dịp lễ thêm tối đa 2 màu
  for (const c of (season?.colors || []).slice(0, 2)) push(c);
  if (!season) push("soft cream");
  return out.slice(0, 4);
}

const sentence = (s) => {
  const t = String(s || "").trim().replace(/\s+/g, " ");
  if (!t) return "";
  return /[.!?]$/.test(t) ? t : `${t}.`;
};

/** Vai trò của từng ô ảnh, để ảnh phụ khác ảnh chính nhưng vẫn cùng một bộ. */
function slotRole(slotIndex) {
  if (slotIndex === 0) return { en: "main establishing scene", vi: "cảnh chính" };
  const roles = [
    { en: "a closer view of symbolic objects from the same scene", vi: "cận cảnh biểu tượng trong cùng cảnh" },
    { en: "a wide panoramic view of the same setting at a different moment", vi: "toàn cảnh rộng, khoảnh khắc khác" },
    { en: "a quiet detail of the landscape and light from the same setting", vi: "chi tiết phong cảnh và ánh sáng" },
  ];
  return roles[(slotIndex - 1) % roles.length];
}

/**
 * Ghép prompt hoàn chỉnh.
 * fields (từ AI hoặc mặc định): { themeEn, scene, background, light, mood[], noteEn }
 */
function assembleBackgroundPrompt({ program = {}, slotIndex = 0, openingHasText = false, season = null, fields = {} }) {
  const design = baseDesignOf(program); // bố cục (chữ giữa / chữ trái)
  const style = imageStyleOf(program);
  const isMain = slotIndex === 0;
  const coverOnly = isMain && openingHasText;
  const themeEn = String(fields.themeEn || program.theme || program.title || "Christian worship")
    .trim()
    .replace(/[\s.]+$/, "");
  // AI hay tự ghi tham chiếu (vd "John 1:14") trong themeEn — khi đó không ghép thêm
  const ref = program.keyVerseRef && !/\d+:\d+/.test(themeEn) ? ` (${program.keyVerseRef})` : "";

  const lines = [];
  lines.push(
    `${style.medium}, 16:9 landscape, high resolution${isMain ? "" : ", same style, palette and characters as the previous image"}.`,
  );
  lines.push(sentence(style.finish.charAt(0).toUpperCase() + style.finish.slice(1)));

  const centered = isCentered(design);
  const placement = style.composition && !coverOnly
    ? style.composition
    : coverOnly
    ? centered
      ? "Balanced, symmetrical composition with the main subject low in the frame or toward the edges"
      : "Balanced composition with the main subject slightly right of centre"
    : fields.composition ||
      (centered
        ? "Main figure or symbol placed low in the frame or toward the left and right edges, leaving the centre calm; any person is seen from behind or in gentle profile, face not visible"
        : "Main figure or symbol placed in the right 40% of the frame; any person is seen from behind or in gentle profile, face not visible");
  // góc máy chỉ cho ảnh chính (ảnh phụ đã có vai trò riêng: cận cảnh / toàn cảnh / chi tiết)
  const view = isMain && fields.view ? `${fields.view}. ` : "";
  lines.push(`Theme: "${themeEn}"${ref}. ${view}${sentence(fields.scene)} ${placement}.`.replace(/\s+/g, " "));

  const bg = [sentence(fields.background), sentence(fields.light)].filter(Boolean).join(" ");
  if (bg) lines.push(bg);
  if (season) {
    const motifs = (season.motifs || []).slice(0, 3).join("; ");
    lines.push(`Seasonal atmosphere: ${season.nameEn || season.name}${motifs ? ` — subtle touches such as ${motifs}` : ""}.`);
  }
  if (fields.noteEn) lines.push(`Additional request: ${sentence(fields.noteEn)}`);

  const lightWords = style.light.toLowerCase().split(/,\s*/);
  const mood = [...new Set([...(fields.mood || []), ...(season?.mood || [])].map((m) => String(m).trim().toLowerCase()).filter(Boolean))]
    .filter((m) => !lightWords.includes(m))
    .slice(0, 3);
  lines.push(`Color palette: ${(style.palette ? [...style.palette, ...(season?.colors || []).slice(0, 1)] : paletteWords(program.palette, season)).join(", ")}. ${style.light}${mood.length ? `, ${mood.join(", ")}` : ""}, uncluttered.`);
  lines.push(textSpaceLine(design, coverOnly, style));
  if (!coverOnly) lines.push(CROP_LINE);
  lines.push(NO_TEXT);
  const avoid = [...new Set([...BASE_AVOID, ...(season?.avoid || []), ...style.avoid])];
  lines.push(`Avoid: ${avoid.join(", ")}.`);
  return lines.join("\n");
}

/**
 * Phần ý tưởng khi không có AI: cảnh lấy từ dịp lễ (library/mua-le.yaml) hoặc kho cảnh theo chủ đề / sách
 * (library/canh-anh.yaml), cộng ánh sáng, góc máy, hậu cảnh, bố cục luân phiên theo chương trình và lần "Tạo lại".
 */
function fallbackFields({ program = {}, slotIndex = 0, season = null, variant = 0, recentScenes = [] }) {
  const role = slotRole(slotIndex);
  const vr = pickVariation({ program, season, variant, recentScenes });
  const base = vr.scene || "A quiet landscape with a simple symbol inspired by the theme";
  const scene = slotIndex === 0 ? base : `${role.en.charAt(0).toUpperCase() + role.en.slice(1)}: ${base}`;
  return {
    themeEn: program.theme || program.title || "Christian worship",
    scene,
    sceneBase: base,
    view: vr.view,
    background: vr.background,
    // kiểu sáng tạo có ánh sáng đặc trưng riêng → luôn ghi
    light: HAS_LIGHT.test(base) && !openingStyleOf(program) ? "" : vr.light,
    composition: compositionFor(base, vr.compositionSeed, baseDesignOf(program)),
    mood: [],
    noteEn: program.imageNote ? String(program.imageNote) : "",
  };
}

module.exports = {
  IMAGE_STYLES,
  imageStyleOf,
  pickVariation,
  compositionFor,
  sceneGroupFor,
  loadSceneBank,
  HAS_LIGHT,
  assembleBackgroundPrompt,
  fallbackFields,
  paletteWords,
  colorName,
  slotRole,
  NO_TEXT,
};
