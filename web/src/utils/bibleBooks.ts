import type { BibleBook } from "../services/api";

/** bỏ dấu để so khớp: "Cầu nguyện" ~ "cau nguyen" */
export const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

export interface BookHit {
  book: BibleBook;
  /** tham chiếu điền vào: "Giăng " hoặc "Giăng 3:" nếu đã gõ số đoạn hợp lệ */
  fill: string;
}

/**
 * Gợi ý tên sách cho chữ đang gõ ("co rinh", "giăng 3"): bỏ dấu và gạch nối, mỗi từ gõ khớp đầu một từ trong tên sách.
 * Đã gõ tới "đoạn:câu" thì không gợi ý nữa.
 */
export function matchBooks(books: BibleBook[], typed: string, limit = 7): BookHit[] {
  const q = typed.trim();
  if (!q || /\d+\s*:/.test(q)) return [];
  const chap = /\s(\d+)$/.exec(q)?.[1];
  const want = fold(q.replace(/\s+\d+$/, "").replace(/-/g, " "))
    .split(" ")
    .filter(Boolean)
    .map((x) => ({ "1": "i", "2": "ii", "3": "iii" })[x] || x); // "1 cô rinh" ~ "I Cô-rinh-tô"
  if (!want.length) return [];
  return books
    .filter((b) => {
      const w = fold(b.TenSach.replace(/-/g, " ")).split(" ");
      return want.every((x) => w.some((y) => (/^i+$/.test(x) ? y === x : y.startsWith(x))));
    })
    .slice(0, limit)
    .map((book) => ({ book, fill: `${book.TenSach} ${chap && +chap <= book.chapters ? `${chap}:` : ""}` }));
}

/** "Giăng 3:16-18" → sách (tên đúng theo CSDL), đoạn, câu đầu/cuối đã gõ; `dash` = đã gõ "-" (đang gõ câu cuối). */
export interface RefParts {
  book: BibleBook;
  chapter: number;
  start: string;
  end: string;
  dash: boolean;
}
export function parseRef(books: BibleBook[], typed: string): RefParts | null {
  const m = /^(.+?)\s+(\d+)\s*:\s*(\d*)\s*(-?)\s*(\d*)$/.exec(typed.trim());
  if (!m) return null;
  const name = fold(m[1].replace(/-/g, " ")).replace(/^(1|2|3)\s/, (d) => ({ "1": "i ", "2": "ii ", "3": "iii " })[d.trim()] || d);
  const book = books.find((b) => fold(b.TenSach.replace(/-/g, " ")) === name);
  const chapter = Number(m[2]);
  if (!book || chapter < 1 || chapter > book.chapters) return null;
  return { book, chapter, start: m[3], end: m[5], dash: m[4] === "-" };
}
