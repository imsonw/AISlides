/**
 * Background image library manager across 3 sources:
 * 1) assets/backgrounds/chu-de/
 * 2) assets/backgrounds/<group>/
 * 3) programs/<saved-program>/background*.png|jpg|jpeg|webp
 * Reads library-index.json + catalog.yaml, supports saving new images and AI recommendation.
 */
const fs = require("fs");
const path = require("path");
const yaml = require("js-yaml");
const sharp = require("sharp");

const ROOT = path.resolve(__dirname, "..");
const BG_DIR = path.join(ROOT, "assets/backgrounds");
const CHU_DE_DIR = path.join(BG_DIR, "chu-de");
const PROGRAMS_DIR = path.join(ROOT, "programs");
const INDEX_PATH = path.join(BG_DIR, "library-index.json");
const CATALOG_PATH = path.join(BG_DIR, "catalog.yaml");
const IMG_EXT_RE = /\.(png|jpe?g|webp)$/i;

function readLibraryIndex() {
  try {
    if (fs.existsSync(INDEX_PATH)) {
      const raw = JSON.parse(fs.readFileSync(INDEX_PATH, "utf8"));
      return raw && typeof raw === "object" ? raw : {};
    }
  } catch {
    // ignore malformed index
  }
  return {};
}

function writeLibraryIndex(index) {
  fs.mkdirSync(BG_DIR, { recursive: true });
  fs.writeFileSync(INDEX_PATH, JSON.stringify(index, null, 2) + "\n", "utf8");
}

function readCatalogYaml() {
  try {
    if (fs.existsSync(CATALOG_PATH)) {
      return yaml.load(fs.readFileSync(CATALOG_PATH, "utf8")) || {};
    }
  } catch {
    // ignore
  }
  return {};
}

function slugify(s) {
  return (
    String(s || "bg")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[đĐ]/g, "d")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "bg"
  );
}

function makeFileUrl(relKey) {
  return `/api/backgrounds/file/${relKey.split("/").map(encodeURIComponent).join("/")}`;
}

function listLibraryImages() {
  const index = readLibraryIndex();
  const catalog = readCatalogYaml();
  const items = [];

  // 1 & 2: assets/backgrounds/<dir>/
  if (fs.existsSync(BG_DIR)) {
    for (const entry of fs.readdirSync(BG_DIR, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const category = entry.name;
      const subDir = path.join(BG_DIR, category);
      for (const file of fs.readdirSync(subDir).sort()) {
        if (!IMG_EXT_RE.test(file)) continue;
        const relKey = `${category}/${file}`;
        const idxMeta = index[relKey] || {};
        if (idxMeta.hasText) continue; // ảnh có chữ in sẵn: không dùng làm nền chung
        const catMeta = catalog[relKey] || {};
        const tags = Array.isArray(idxMeta.tags) ? idxMeta.tags : [];
        const mood = idxMeta.mood || catMeta.mood || "";
        const side = idxMeta.side || catMeta.side || "left";
        const palette = idxMeta.palette || (catMeta.accent ? { accent: catMeta.accent, base: "14213D" } : null);
        items.push({
          id: relKey,
          relKey,
          name: file,
          source: category === "chu-de" ? "chu-de" : "group",
          category,
          url: makeFileUrl(relKey),
          tags,
          mood,
          side,
          palette,
          sourceTheme: idxMeta.sourceTheme || "",
        });
      }
    }
  }

  // 3: programs/<saved-program>/background*.png|jpg|jpeg|webp
  if (fs.existsSync(PROGRAMS_DIR)) {
    for (const entry of fs.readdirSync(PROGRAMS_DIR, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith("_") || entry.name.startsWith(".")) continue;
      const pDir = path.join(PROGRAMS_DIR, entry.name);
      let progTheme = "";
      let mainHasText = false;
      try {
        const pj = path.join(pDir, "program.json");
        if (fs.existsSync(pj)) {
          const prog = JSON.parse(fs.readFileSync(pj, "utf8"));
          progTheme = prog.theme || "";
          mainHasText = Boolean(prog.openingHasText);
        }
      } catch {
        // ignore
      }
      for (const file of fs.readdirSync(pDir).sort()) {
        if (!/^background(?:-\d+)?\.(png|jpe?g|webp)$/i.test(file)) continue;
        // ảnh chính của chương trình đã đánh dấu "ảnh có chữ sẵn" → không đưa vào thư viện
        if (mainHasText && /^background\./i.test(file)) continue;
        const relKey = `programs/${entry.name}/${file}`;
        const idxMeta = index[relKey] || {};
        const catMeta = catalog[relKey] || {};
        items.push({
          id: relKey,
          relKey,
          name: `${entry.name} · ${file}`,
          source: "program",
          category: entry.name,
          url: makeFileUrl(relKey),
          tags: Array.isArray(idxMeta.tags) ? idxMeta.tags : ["chu-de", entry.name],
          mood: idxMeta.mood || catMeta.mood || (progTheme ? `Chủ đề: ${progTheme}` : "Ảnh chương trình cũ"),
          side: idxMeta.side || catMeta.side || "left",
          palette: idxMeta.palette || null,
          sourceTheme: idxMeta.sourceTheme || progTheme,
        });
      }
    }
  }

  return items;
}

function resolveLibraryFile(relKey) {
  const clean = String(relKey || "").replace(/^\/+/, "");
  if (!clean || clean.includes("..")) return null;
  if (clean.startsWith("programs/")) {
    const rest = clean.slice("programs/".length);
    const full = path.resolve(PROGRAMS_DIR, rest);
    if (!full.startsWith(PROGRAMS_DIR + path.sep) || !fs.existsSync(full)) return null;
    return full;
  }
  const full = path.resolve(BG_DIR, clean);
  if (!full.startsWith(BG_DIR + path.sep) || !fs.existsSync(full)) return null;
  return full;
}

// Dấu vân ảnh (average hash 8×8): ảnh giống nhau dù khác cỡ / nén lại vẫn ra cùng dấu (sai khác vài bit).
async function imageHash(buffer) {
  const px = await sharp(buffer).rotate().resize(8, 8, { fit: "fill" }).greyscale().raw().toBuffer();
  const mean = px.reduce((a, v) => a + v, 0) / px.length;
  let bits = "";
  for (const v of px) bits += v > mean ? "1" : "0";
  return BigInt("0b" + bits).toString(16).padStart(16, "0");
}
const hamming = (a, b) => {
  let x = BigInt("0x" + a) ^ BigInt("0x" + b), n = 0;
  while (x) { n += Number(x & 1n); x >>= 1n; }
  return n;
};

/** Ảnh đã có trong thư viện (assets/backgrounds) chưa — so dấu vân ảnh. Ảnh cũ chưa có dấu thì tính tạm (nhớ trong RAM),
 *  không ghi vào library-index.json khi chỉ kiểm. */
const hashCache = new Map(); // relKey → { mtimeMs, hash }
async function findDuplicate(hash) {
  const index = readLibraryIndex();
  for (const item of listLibraryImages()) {
    if (item.source === "program") continue;
    let h = index[item.relKey]?.hash;
    if (!h) {
      const file = path.join(BG_DIR, item.relKey);
      try {
        const mtimeMs = fs.statSync(file).mtimeMs;
        const c = hashCache.get(item.relKey);
        h = c && c.mtimeMs === mtimeMs ? c.hash : await imageHash(fs.readFileSync(file));
        hashCache.set(item.relKey, { mtimeMs, hash: h });
      } catch {
        continue;
      }
    }
    if (hamming(h, hash) <= 4) return item;
  }
  return null;
}

/** Bỏ ảnh lặp (cùng một ảnh nằm ở chu-de/ và ở chương trình cũ…): giữ bản đầu tiên — thư mục thư viện đứng trước "tuần trước". */
async function uniqueImages(items) {
  const index = readLibraryIndex();
  const seen = [];
  const out = [];
  for (const item of items) {
    let h = index[item.relKey]?.hash;
    if (!h) {
      const file = resolveLibraryFile(item.relKey);
      if (!file) continue;
      try {
        const mtimeMs = fs.statSync(file).mtimeMs;
        const c = hashCache.get(item.relKey);
        h = c && c.mtimeMs === mtimeMs ? c.hash : await imageHash(fs.readFileSync(file));
        hashCache.set(item.relKey, { mtimeMs, hash: h });
      } catch {
        out.push(item);
        continue;
      }
    }
    if (seen.some((x) => hamming(x, h) <= 4)) continue;
    seen.push(h);
    out.push(item);
  }
  return out;
}

/**
 * Chữ in sẵn trong ảnh (OCR). Trả về đoạn chữ thấy được, hoặc null nếu không có / không kiểm được.
 * Bỏ qua vệt nhiễu: cần ít nhất 2 từ có chữ cái, tổng ≥ 6 chữ cái.
 */
async function detectText(buffer, ocrFn) {
  if (typeof ocrFn !== "function") return null;
  let text = "";
  try {
    text = String((await ocrFn(buffer)) || "");
  } catch {
    return null; // OCR báo "không nhận diện được chữ" hoặc máy không có OCR
  }
  const words = text.split(/\s+/).filter((w) => /\p{L}{2,}/u.test(w));
  const letters = words.join("").replace(/[^\p{L}]/gu, "").length;
  return words.length >= 2 && letters >= 6 ? words.slice(0, 8).join(" ") : null;
}

class LibraryRejectError extends Error {
  constructor(code, message, extra = {}) {
    super(message);
    this.code = code;
    Object.assign(this, extra);
  }
}

/**
 * Lưu ảnh vào thư viện: assets/backgrounds/<category>/ (mặc định chu-de) + 1 dòng trong library-index.json.
 * Không gọi AI (lưu tức thì). Từ chối: ảnh có chữ in sẵn (OCR), ảnh đã có trong thư viện.
 */
async function saveUploadedToLibrary({ buffer, filename, theme, tags, mood, side, palette, category, ocrFn, logger }) {
  const cat = /^[a-z0-9-]+$/.test(String(category || "")) ? String(category) : "chu-de";
  const dir = path.join(BG_DIR, cat);
  const pngBuffer = await sharp(buffer).rotate().resize(1920, 1080, { fit: "cover" }).png().toBuffer();

  const hash = await imageHash(pngBuffer);
  const dup = await findDuplicate(hash);
  if (dup) throw new LibraryRejectError("duplicate", `Ảnh này đã có trong thư viện (${dup.relKey}).`, { relKey: dup.relKey });

  const text = await detectText(pngBuffer, ocrFn);
  if (text) throw new LibraryRejectError("has-text", `Ảnh có chữ in sẵn ("${text}") — không lưu làm nền chung.`);

  fs.mkdirSync(dir, { recursive: true });
  const baseSlug = slugify(theme || path.basename(filename || "background", path.extname(filename || "")));
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  let fileName = `${stamp}-${baseSlug}.png`;
  let n = 2;
  while (fs.existsSync(path.join(dir, fileName))) fileName = `${stamp}-${baseSlug}-${n++}.png`;
  fs.writeFileSync(path.join(dir, fileName), pngBuffer);

  const relKey = `${cat}/${fileName}`;
  const index = readLibraryIndex();
  index[relKey] = {
    tags: Array.isArray(tags) && tags.length ? tags : [baseSlug],
    mood: mood || (theme ? `Hợp chủ đề ${theme}` : ""),
    side: side || "left",
    ...(palette ? { palette } : {}),
    sourceTheme: theme || "",
    hash,
    addedAt: new Date().toISOString(),
  };
  writeLibraryIndex(index);
  logger?.info(`Đã lưu ảnh mới vào thư viện: ${relKey}`);
  return listLibraryImages().find((x) => x.relKey === relKey);
}

function normSearch(s) {
  return String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase();
}

const STOP_WORDS = new Set("va cua cho trong la voi tu den nhung cac duoc de mot nguoi chua duc hoi thanh le tho phuong tai theo ve khi".split(" "));

function fallbackRecommend(allImages, theme = "", limit = 6) {
  const words = normSearch(theme)
    .split(/[^a-z0-9]+/)
    // từ nối và từ chủ đề nào cũng có ("trong", "Chúa") không nói lên ảnh có hợp hay không
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));

  const scored = allImages.map((img) => {
    const hay = normSearch([img.name, img.category, img.mood, img.sourceTheme, ...(img.tags || [])].join(" "));
    let score = img.source === "chu-de" ? 4 : img.source === "program" ? 3 : 1;
    let hits = 0;
    for (const w of words) {
      if (hay.includes(w)) {
        score += 5;
        hits++;
      }
    }
    const reason =
      hits > 0
        ? `Khớp chủ đề "${theme}" (${img.mood || img.sourceTheme || img.category}).`
        : img.sourceTheme
          ? `Ảnh chủ đề "${img.sourceTheme}", tông màu trang nghiêm dễ đọc chữ.`
          : `Ảnh nền sẵn có (${img.category}), phù hợp trình chiếu Hội Thánh.`;
    return {
      ...img,
      score,
      reason,
      suggestedPalette: img.palette || { accent: "F2C46D", base: "14213D" },
    };
  });

  return scored.sort((a, b) => b.score - a.score).slice(0, limit);
}

async function recommendLibraryImages({ theme = "", slotIndex = 0, limit = 6, rankFn, logger }) {
  const all = listLibraryImages();
  if (all.length === 0) return [];

  if (typeof rankFn === "function") {
    try {
      const ranked = await rankFn(all, { theme, slotIndex, limit });
      if (Array.isArray(ranked) && ranked.length > 0) {
        const byId = new Map(all.map((img) => [img.relKey, img]));
        const out = [];
        for (const r of ranked) {
          const item = byId.get(r.relKey);
          if (!item) continue;
          out.push({
            ...item,
            reason: r.reason || `Phù hợp chủ đề "${theme}".`,
            suggestedPalette: r.palette || item.palette || { accent: "F2C46D", base: "14213D" },
          });
        }
        if (out.length > 0) return out.slice(0, limit);
      }
    } catch (err) {
      logger?.warn(`AI đề xuất thư viện lỗi, chuyển sang xếp hạng theo từ khóa: ${err.message}`);
    }
  }

  return fallbackRecommend(all, theme, limit);
}

module.exports = {
  BG_DIR,
  CHU_DE_DIR,
  listLibraryImages,
  resolveLibraryFile,
  saveUploadedToLibrary,
  recommendLibraryImages,
  fallbackRecommend,
  uniqueImages,
  imageHash,
  detectText,
  LibraryRejectError,
};
