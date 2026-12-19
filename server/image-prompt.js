/**
 * Ghép prompt vẽ ảnh nền theo khung cố định (SKILL.md "Prompt ảnh nền").
 * AI (nếu có) chỉ điền phần ý tưởng: cảnh chính, hậu cảnh, ánh sáng, cảm xúc. Các dòng bắt buộc
 * (không chữ, vùng đặt chữ, không vẽ mặt Chúa Giê-xu…) luôn do code thêm vào, nên không bao giờ bị rơi.
 */

// Chất liệu ảnh theo phong cách slide người dùng chọn.
const IMAGE_STYLES = {
  "co-dien": {
    medium: "Cinematic classical oil-painting style illustration",
    finish: "rich brushwork, soft glazed light, timeless sacred-art atmosphere",
    light: "Soft light, reverent, warm, solemn",
    avoid: ["photographic look", "modern objects"],
    ideaVi: "tranh sơn dầu cổ điển",
  },
  "hien-dai": {
    medium: "Modern cinematic fine-art photograph, minimalist composition",
    finish: "shallow depth of field, soft natural light, gentle film grain, clean negative space",
    light: "Soft natural light, calm, contemporary, reverent",
    avoid: ["HDR look", "stock-photo cliché", "heavy filters", "painting texture"],
    ideaVi: "ảnh chụp điện ảnh hiện đại, tối giản",
  },
  "pha-cach": {
    medium: "Contemporary textured gouache and watercolor illustration, artistic editorial style",
    finish: "visible paper grain, bold simplified shapes, layered translucent washes, expressive brush edges",
    light: "Luminous, expressive, uplifting, reverent",
    avoid: ["cartoonish or childish style", "flat vector clip-art", "photographic look"],
    ideaVi: "tranh màu nước/bột màu nghệ thuật, phá cách",
  },
};

// Vùng để đặt chữ, theo bố cục chữ của từng phong cách.
function textSpaceLine(design, coverOnly) {
  if (coverOnly) {
    return "Keep a clean, calm area in the centre-left of the frame with soft, low-detail background so a title can be added later in PowerPoint.";
  }
  if (design === "pha-cach") {
    return "The LEFT half and the BOTTOM third of the frame are calm, low-detail and naturally darker (sky, mist, soft shadow) so overlaid text stays readable.";
  }
  return "The LEFT 55% of the frame is calm, low-detail and naturally darker (sky, mist, soft shadow) so overlaid text stays readable.";
}

const BASE_AVOID = ["depicting the face of Jesus", "gore", "kitsch", "oversaturated colors", "busy details"];
const NO_TEXT = "Absolutely no text, letters, words, numbers, watermarks or logos anywhere in the image.";
const CROP_LINE =
  "Include several distinct beautiful regions — the main figure, an expanse of luminous sky, textured ground or a path, and a softly detailed background — so the image can be cropped into multiple close-ups.";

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
  const design = IMAGE_STYLES[program.design] ? program.design : "co-dien";
  const style = IMAGE_STYLES[design];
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

  const placement = coverOnly
    ? "Balanced composition with the main subject slightly right of centre"
    : "Main figure or symbol placed in the right 40% of the frame; any person is seen from behind or in gentle profile, face not visible";
  lines.push(`Theme: "${themeEn}"${ref}. ${sentence(fields.scene)} ${placement}.`.replace(/\s+/g, " "));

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
  lines.push(`Color palette: ${paletteWords(program.palette, season).join(", ")}. ${style.light}${mood.length ? `, ${mood.join(", ")}` : ""}, uncluttered.`);
  lines.push(textSpaceLine(design, coverOnly));
  if (!coverOnly) lines.push(CROP_LINE);
  lines.push(NO_TEXT);
  const avoid = [...new Set([...BASE_AVOID, ...(season?.avoid || []), ...style.avoid])];
  lines.push(`Avoid: ${avoid.join(", ")}.`);
  return lines.join("\n");
}

/** Phần ý tưởng khi không có AI: lấy từ dịp lễ, hoặc cảnh chung theo chủ đề. */
function fallbackFields({ program = {}, slotIndex = 0, season = null }) {
  const role = slotRole(slotIndex);
  const scene = season?.scene
    ? slotIndex === 0
      ? season.scene
      : `${role.en.charAt(0).toUpperCase() + role.en.slice(1)}: ${season.scene}`
    : slotIndex === 0
      ? "A reverent biblical figure or symbolic scene inspired by the theme, standing in a quiet landscape"
      : `${role.en.charAt(0).toUpperCase() + role.en.slice(1)}, with the same figure and symbols as the main image`;
  return {
    themeEn: program.theme || program.title || "Christian worship",
    scene,
    background: "Distant soft misty hills in the background",
    light: "Warm light rays breaking through clouds from above, symbolizing God's grace",
    mood: [],
    noteEn: program.imageNote ? String(program.imageNote) : "",
  };
}

module.exports = {
  IMAGE_STYLES,
  assembleBackgroundPrompt,
  fallbackFields,
  paletteWords,
  colorName,
  slotRole,
  NO_TEXT,
};
