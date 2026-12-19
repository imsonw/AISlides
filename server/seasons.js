/**
 * Mùa lễ / dịp đặc biệt cho ảnh nền: đọc library/mua-le.yaml, tự nhận diện theo ngày + từ khoá.
 * Không gọi AI — kết quả ổn định, dùng chung cho prompt ảnh và giao diện.
 */
const fs = require("fs");
const path = require("path");
const yaml = require("js-yaml");

const SEASONS_PATH = path.join(__dirname, "../library/mua-le.yaml");

// bỏ dấu nhưng GIỮ ranh giới từ ("tết" không được khớp "chi tiết")
const fold = (s) =>
  " " +
  String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim() +
  " ";

function loadSeasonConfig(file = SEASONS_PATH) {
  try {
    const raw = yaml.load(fs.readFileSync(file, "utf8")) || {};
    const seasons = (raw.seasons || []).filter((s) => s && s.id && s.name);
    const tetDates = (raw.tetDates || []).map((d) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d)));
    return { seasons, tetDates };
  } catch {
    return { seasons: [], tetDates: [] };
  }
}

/** Chúa nhật Phục Sinh (lịch Gregory) — thuật toán Meeus/Jones/Butcher. */
function easterDate(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}

const DAY = 86400000;
const parseDate = (s) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || ""));
  return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null;
};
const daysBetween = (a, b) => Math.round((a - b) / DAY);

function dateMatches(season, date, tetDates) {
  if (!date) return false;
  const y = date.getUTCFullYear();
  for (const r of season.dates || []) {
    if (r.month) {
      if (date.getUTCMonth() + 1 === r.month && date.getUTCDate() >= (r.from || 1) && date.getUTCDate() <= (r.to || 31)) return true;
    } else if (Array.isArray(r.easter)) {
      // xét Phục Sinh năm nay (đủ cho mọi khoảng hợp lý)
      const off = daysBetween(date, easterDate(y));
      if (off >= r.easter[0] && off <= r.easter[1]) return true;
    } else if (Array.isArray(r.tet)) {
      for (const t of tetDates) {
        const td = parseDate(t);
        if (!td) continue;
        const off = daysBetween(date, td);
        if (off >= r.tet[0] && off <= r.tet[1]) return true;
      }
    }
  }
  return false;
}

/** Chữ dùng để dò từ khoá: chủ đề, tiêu đề, câu gốc, tựa bài giảng, các tựa mục và bài hát. Không lấy tên người. */
function programHaystack(program = {}) {
  const parts = [program.theme, program.title, program.keyVerseRef];
  for (const it of program.items || []) {
    if (["sermon", "song", "reading", "scripture"].includes(it.kind)) parts.push(it.title, it.subtitle, it.sermonTitle);
  }
  return fold(parts.filter(Boolean).join(" . "));
}

/**
 * Nhận diện dịp của chương trình. Trả về { id, score, reasons } hoặc null.
 * Điểm: mỗi từ khoá khớp +3, đúng khoảng ngày +2, chương trình truyền giảng +3 cho dịp truyền giảng. Cần ≥ 2.
 */
function detectSeason(program = {}, cfg = loadSeasonConfig()) {
  const hay = programHaystack(program);
  const date = parseDate(program.date);
  let best = null;
  cfg.seasons.forEach((s, order) => {
    let score = 0;
    const reasons = [];
    const hits = new Set();
    for (const k of s.keywords || []) {
      const fk = fold(k);
      if (fk.trim() && hay.includes(fk) && !hits.has(fk)) {
        hits.add(fk);
        score += 3;
        reasons.push(String(k));
      }
    }
    if (dateMatches(s, date, cfg.tetDates)) {
      score += 2;
      reasons.push("ngày");
    }
    if (s.id === "truyen-giang" && program.type === "truyen-giang") {
      score += 3;
      reasons.push("chương trình truyền giảng");
    }
    if (score >= 2 && (!best || score > best.score || (score === best.score && order < best.order))) {
      best = { id: s.id, score, reasons, order };
    }
  });
  if (!best) return null;
  const { order, ...rest } = best;
  return rest;
}

/**
 * Dịp dùng cho ảnh: program.season = "none" → không; một id → id đó; trống/"auto" → tự nhận diện.
 * Trả về object mùa lễ đầy đủ hoặc null.
 */
function resolveSeason(program = {}, cfg = loadSeasonConfig()) {
  const pick = String(program.season || "auto");
  if (pick === "none") return null;
  if (pick !== "auto") return cfg.seasons.find((s) => s.id === pick) || null;
  const d = detectSeason(program, cfg);
  return d ? cfg.seasons.find((s) => s.id === d.id) || null : null;
}

module.exports = { loadSeasonConfig, detectSeason, resolveSeason, easterDate, fold, SEASONS_PATH };
