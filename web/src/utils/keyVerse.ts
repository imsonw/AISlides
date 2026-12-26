// Câu gốc của mục Kinh Thánh: chữ lấy từ chính các câu của phần đọc (đã tra CSDL hoặc dán tay).
// Cùng quy tắc với server/key-verse.js (fillKeyVerseText); câu ngoài phần đọc thì để trống (Chỗ thiếu).
import type { ProgramItem } from "../types";

const squash = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d").toLowerCase().replace(/[^a-z0-9]/g, "");

interface Range {
  chapter: number;
  from: number;
  /** Infinity = đến hết đoạn */
  to: number;
}

// Cùng quy tắc với .claude/skills/church-slides/scripts/scripture-ref.js (đổi một bên thì đổi cả bên kia).
const PART = /^(?:(\d{1,3})\s*:\s*)?(\d{1,3})(?:\s*[-–—]\s*(?:(\d{1,3})\s*:\s*)?(\d{1,3}))?$/;

/** "3:8-13; 4:6-5:3" → 3:8-13, 4:6 đến hết đoạn 4, 5:1-3 */
function parseSpec(spec: string): Range[] | null {
  const out: Range[] = [];
  let chapter: number | null = null;
  for (const part of spec.split(/[;,]/)) {
    const m = PART.exec(part.trim());
    if (!m) return null;
    if (m[1]) chapter = +m[1];
    if (chapter === null) return null;
    const first: number = chapter;
    const from = +m[2];
    const last: number = m[3] ? +m[3] : first;
    const to = m[4] ? +m[4] : from;
    if (last < first || last - first > 150 || (last === first && to < from)) return null;
    for (let c = first; c <= last; c++) out.push({ chapter: c, from: c === first ? from : 1, to: c === last ? to : Infinity });
    chapter = last;
  }
  for (let i = 0; i < out.length; ) {
    let j = i;
    while (j < out.length && out[j].chapter === out[i].chapter) j++;
    out.splice(i, j - i, ...out.slice(i, j).sort((a, b) => a.from - b.from));
    i = j;
  }
  return out;
}

/** Số đoạn của từng câu, suy theo thứ tự đọc (câu chỉ lưu số câu). */
function chaptersOf(ranges: Range[], numbers: number[]): number[] {
  if (ranges.every((r) => r.chapter === ranges[0].chapter)) return numbers.map(() => ranges[0].chapter);
  let i = 0;
  let prev = 0;
  return numbers.map((n) => {
    const j = ranges.findIndex((r, k) => k >= i && n >= r.from && n <= r.to && (n > prev || r.chapter !== ranges[i].chapter));
    if (j >= 0) i = j;
    else if (n <= prev) {
      const k = ranges.findIndex((r, x) => x > i && r.chapter !== ranges[i].chapter);
      if (k >= 0) i = k;
    }
    prev = n;
    return ranges[i].chapter;
  });
}

const BOOK = String.raw`((?:[1-3]\s*)?\p{L}[\p{L}-]*(?:\s+\p{L}[\p{L}-]*){0,3})`;
const BOOK_REST = new RegExp(String.raw`^${BOOK}\s*(\d{1,3}\s*:.*)$`, "u");
const FULL_REF = new RegExp(String.raw`^${BOOK}\s*(\d{1,3}\s*:\s*\d{1,3}(?:\s*[-–,]\s*\d{1,3})*)`, "u");

function parseRef(ref: string) {
  // cả tham chiếu; có chữ thừa phía sau thì chỉ lấy phần đầu đọc được
  for (const re of [BOOK_REST, FULL_REF]) {
    const m = re.exec(ref.trim());
    const ranges = m && parseSpec(m[2]);
    if (m && ranges) return { book: squash(m[1]), ranges };
  }
  return null;
}

export function keyVerseText(item: ProgramItem, ref: string): string {
  const kv = parseRef(ref);
  const rd = parseRef(item.ref || "");
  if (!kv || !rd || kv.book !== rd.book || kv.ranges.some((r) => r.to === Infinity)) return "";
  // số câu lặp lại giữa các đoạn (3:8 và 4:8) nên phải so cả đoạn lẫn câu
  const verses = item.verses || [];
  const chapters = chaptersOf(rd.ranges, verses.map((v) => Number(v.n)));
  const byKey = new Map(verses.map((v, i) => [`${chapters[i]}:${Number(v.n)}`, v.text]));
  const keys = kv.ranges.flatMap((r) => Array.from({ length: r.to - r.from + 1 }, (_, i) => `${r.chapter}:${r.from + i}`));
  if (!keys.every((k) => byKey.has(k))) return "";
  return keys.map((k) => String(byKey.get(k)).trim()).join(" ").replace(/\s+/g, " ");
}
