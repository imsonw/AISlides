// Câu gốc: tìm tham chiếu ở bất kỳ đâu trong tờ chương trình, gắn vào mục Kinh Thánh (scripture.keyVerse),
// rồi lấy chữ của câu gốc từ chính các câu của mục đó (đã tra CSDL hoặc dán tay). AI không viết lời Kinh Thánh.
// Lõi dựng slide (build.js) tự thêm slide "CÂU GỐC" khi mục có keyVerse.text; thiếu chữ thì báo ⚠️.
//
// Các cách ghi gặp trên tờ:
//   "Giăng 1:1-18; câu gốc: Giăng 1:14"   "Câu gốc: Giăng 1:14"   "CÂU GỐC (Giăng 1:14)"
//   "Câu gốc - Thi Thiên 77:11"           "Câu gốc:\nGiăng 1:14"   chữ PDF vỡ: "Câu g ốc: Giă ng 1 : 14"
//   "Câu gốc: c.14" / "câu 14" (cùng chương với phần đọc)
const path = require("path");
const { parseSpec, chaptersOf } = require(path.join(__dirname, "../.claude/skills/church-slides/scripts/scripture-ref"));

// Bỏ dấu từng ký tự, giữ nguyên độ dài chuỗi để vị trí trong bản bỏ dấu dùng được cho bản gốc.
const foldKeep = (s) =>
  Array.from(String(s || ""), (c) => {
    if (c === "đ" || c === "Đ") return "d";
    const f = c.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    return f.length === 1 ? f.toLowerCase() : c.length === 1 ? c.toLowerCase() : "?";
  }).join("");
const squash = (s) => foldKeep(s).replace(/[^a-z0-9]/g, "");

const MARKER = /c\s?a\s?u\s*(?:kinh\s*thanh\s*)?g\s?o\s?c/g;
const BOOK = String.raw`((?:[1-3]\s*)?\p{L}[\p{L}\-]*(?:\s+\p{L}[\p{L}\-]*){0,3})`;
const VERSES = String.raw`(\d{1,3}(?:\s*[-–,]\s*\d{1,3})*)`;
const FULL_REF = new RegExp(String.raw`^${BOOK}\s*(\d{1,3})\s*:\s*${VERSES}`, "u");
const VERSE_ONLY = new RegExp(String.raw`^(?:c(?:âu|\.)?\s*)${VERSES}(?!\s*:)`, "iu");

const BOOK_REST = new RegExp(String.raw`^${BOOK}\s*(\d{1,3}\s*:.*)$`, "u");

/**
 * "Giăng 1:1-18" → { book, chapter: 1, ranges: [{ chapter: 1, from: 1, to: 18 }] }
 * Phần đọc nhiều đoạn ("I Ti-mô-thê 3:8-13; 4:6-5:3") → nhiều khoảng; `chapter` là đoạn đầu.
 */
function parseRef(ref) {
  const s = String(ref || "").trim();
  const whole = BOOK_REST.exec(s);
  let m = whole, ranges = whole && parseSpec(whole[2]);
  if (!ranges) { // có chữ thừa phía sau: chỉ lấy phần đầu đọc được
    m = FULL_REF.exec(s);
    ranges = m && parseSpec(`${m[2]}:${m[3]}`);
  }
  return ranges ? { book: m[1].replace(/\s+/g, " ").trim(), chapter: ranges[0].chapter, ranges } : null;
}
const sameBook = (a, b) => squash(a.book) === squash(b.book);
const covers = (p, chapter, v) => p.ranges.some((r) => r.chapter === chapter && v >= r.from && v <= r.to);
/** mọi câu của tham chiếu dạng [{ chapter, v }]; có khoảng "đến hết đoạn" thì null (không biết câu cuối) */
function listVerses(p) {
  if (p.ranges.some((r) => r.to === Infinity)) return null;
  return p.ranges.flatMap((r) => Array.from({ length: r.to - r.from + 1 }, (_, i) => ({ chapter: r.chapter, v: r.from + i })));
}
function expand(spec) {
  const out = [];
  for (const part of String(spec).split(",")) {
    const [a, b] = part.split(/[-–]/).map((x) => parseInt(x, 10));
    if (!Number.isFinite(a)) continue;
    for (let v = a; v <= (Number.isFinite(b) && b >= a && b - a < 200 ? b : a); v++) out.push(v);
  }
  return out;
}
const fmtVerses = (vs) => {
  const parts = [];
  for (let i = 0; i < vs.length; i++) {
    let j = i;
    while (j + 1 < vs.length && vs[j + 1] === vs[j] + 1) j++;
    parts.push(j > i ? `${vs[i]}-${vs[j]}` : `${vs[i]}`);
    i = j;
  }
  return parts.join(", ");
};

/**
 * Tìm tham chiếu câu gốc trong văn bản. `readings` = các ref của mục Kinh Thánh, dùng để sửa tên sách bị vỡ
 * ("Giă ng" → "Giăng") và hiểu cách ghi chỉ có số câu ("câu gốc: c.14").
 */
function findKeyVerseRef(text, readings = []) {
  const src = String(text || "").replace(/\r/g, "");
  const folded = foldKeep(src);
  const parsed = readings.map(parseRef).filter(Boolean);
  MARKER.lastIndex = 0;
  let m;
  while ((m = MARKER.exec(folded))) {
    const rest = src.slice(m.index + m[0].length, m.index + m[0].length + 120).replace(/^[\s:：\-–—(\[“"]+/, "");
    const full = FULL_REF.exec(rest);
    if (full) {
      let book = full[1].replace(/\s+/g, " ").trim();
      const same = parsed.find((p) => squash(p.book) === squash(book));
      if (same) book = same.book;
      else if (/\s/.test(book)) {
        // tên sách vỡ khoảng trắng mà không trùng phần đọc: chỉ ghép khi các mảnh rất ngắn (vd "Giă ng")
        const bits = book.split(" ");
        if (bits.every((b) => b.length <= 4) && !/^[1-3]$/.test(bits[0])) book = bits.join("");
      }
      return `${book} ${+full[2]}:${fmtVerses(expand(full[3]))}`;
    }
    const only = VERSE_ONLY.exec(rest);
    if (only && parsed[0]) {
      const vs = expand(only[1]);
      const hit = parsed[0].ranges.find((r) => vs.every((v) => covers(parsed[0], r.chapter, v)));
      return `${parsed[0].book} ${hit ? hit.chapter : parsed[0].chapter}:${fmtVerses(vs)}`;
    }
  }
  return null;
}

/** Mục Kinh Thánh chứa câu gốc; không có thì mục đọc Kinh Thánh cuối cùng trước bài giảng, rồi mục đầu tiên. */
function hostScripture(items, kv) {
  const sc = items.filter((it) => it.kind === "scripture" && it.ref);
  if (!sc.length) return null;
  const want = listVerses(kv);
  const inside = want && sc.find((it) => {
    const p = parseRef(it.ref);
    return p && sameBook(p, kv) && want.every((w) => covers(p, w.chapter, w.v));
  });
  if (inside) return inside;
  const si = items.findIndex((it) => it.kind === "sermon");
  const before = si >= 0 ? sc.filter((it) => items.indexOf(it) < si) : [];
  return before[before.length - 1] || sc[0];
}

/** Bỏ phần "câu gốc …" AI lỡ dồn vào ref của mục Kinh Thánh ("Giăng 1:1-18; câu gốc: Giăng 1:14"). */
function cleanScriptureRef(ref) {
  const s = String(ref || "");
  const f = foldKeep(s);
  MARKER.lastIndex = 0;
  const m = MARKER.exec(f);
  return m ? s.slice(0, m.index).replace(/[\s;,.(–—\-]+$/, "").trim() : s;
}

/**
 * Gắn câu gốc vào chương trình sau khi AI phân tích.
 * Nguồn: văn bản gốc (đáng tin nhất) → keyVerseRef AI đọc được (chỉ khi khác hẳn phần đọc, tức AI thật sự thấy câu gốc).
 */
function applyKeyVerse(program, text, { aiKeyVerseRef, logger } = {}) {
  if (!program?.items) return program;
  // AI có thể dồn "câu gốc: …" vào ref của mục Kinh Thánh / bài giảng: vẫn tìm trong đó, rồi bỏ khỏi ref
  const rawRefs = program.items.filter((it) => (it.kind === "scripture" || it.kind === "sermon") && it.ref).map((it) => it.ref);
  for (const it of program.items) if ((it.kind === "scripture" || it.kind === "sermon") && it.ref) it.ref = cleanScriptureRef(it.ref);
  const readings = program.items.filter((it) => it.kind === "scripture" && it.ref).map((it) => it.ref);
  let ref = findKeyVerseRef(text, readings) || findKeyVerseRef(rawRefs.join("\n"), readings);
  if (!ref && aiKeyVerseRef) {
    const p = parseRef(cleanScriptureRef(aiKeyVerseRef));
    const isReading = readings.some((r) => squash(r) === squash(aiKeyVerseRef));
    if (p && !isReading) {
      const vs = listVerses(p);
      ref = vs && p.ranges.every((r) => r.chapter === p.chapter)
        ? `${p.book} ${p.chapter}:${fmtVerses(vs.map((x) => x.v))}`
        : cleanScriptureRef(aiKeyVerseRef);
    }
  }
  if (!ref) return program;
  const kv = parseRef(ref);
  program.keyVerseRef = ref;
  const host = kv && hostScripture(program.items, kv);
  if (host) {
    host.keyVerse = { ref, text: host.keyVerse?.ref === ref ? host.keyVerse.text || "" : "" };
    fillKeyVerseText(program);
    logger?.info?.(`Câu gốc: ${ref} → thêm slide câu gốc sau phần đọc ${host.ref}.`);
  } else {
    logger?.warn?.(`Câu gốc: ${ref} — chưa có mục Đọc Kinh Thánh để gắn slide câu gốc.`);
  }
  return program;
}

/**
 * Điền chữ câu gốc từ các câu của mục Kinh Thánh (verses đến từ CSDL hoặc dán tay).
 * Câu gốc nằm ngoài phần đọc thì để trống (⚠️ Chỗ thiếu) — không tự viết.
 * @returns số mục đã đổi
 */
function fillKeyVerseText(program) {
  let changed = 0;
  for (const it of program?.items || []) {
    if (it.kind !== "scripture" || !it.keyVerse?.ref) continue;
    const kv = parseRef(it.keyVerse.ref);
    const rd = parseRef(it.ref);
    const want = kv && listVerses(kv);
    if (!want || !rd || !sameBook(kv, rd)) continue;
    // số câu lặp lại giữa các đoạn (3:8 và 4:8) nên phải so cả đoạn lẫn câu
    const verses = it.verses || [];
    const chapters = chaptersOf(rd.ranges, verses.map((v) => +v.n));
    const byKey = new Map(verses.map((v, i) => [`${chapters[i]}:${+v.n}`, v.text]));
    const keys = want.map((w) => `${w.chapter}:${w.v}`);
    if (!keys.every((k) => byKey.has(k))) continue;
    const text = keys.map((k) => String(byKey.get(k)).trim()).join(" ").replace(/\s+/g, " ");
    if (text && it.keyVerse.text !== text) {
      it.keyVerse = { ...it.keyVerse, text };
      changed++;
    }
  }
  return changed;
}

module.exports = { findKeyVerseRef, applyKeyVerse, fillKeyVerseText, cleanScriptureRef, parseRef };
