// Câu gốc của mục Kinh Thánh: chữ lấy từ chính các câu của phần đọc (đã tra CSDL hoặc dán tay).
// Cùng quy tắc với server/key-verse.js (fillKeyVerseText); câu ngoài phần đọc thì để trống (Chỗ thiếu).
import type { ProgramItem } from "../types";

const squash = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d").toLowerCase().replace(/[^a-z0-9]/g, "");

function parseRef(ref: string) {
  const m = /^((?:[1-3]\s*)?\p{L}[\p{L}-]*(?:\s+\p{L}[\p{L}-]*){0,3})\s*(\d{1,3})\s*:\s*(\d{1,3}(?:\s*[-–,]\s*\d{1,3})*)/u.exec(ref.trim());
  if (!m) return null;
  const verses: number[] = [];
  for (const part of m[3].split(",")) {
    const [a, b] = part.split(/[-–]/).map((x) => parseInt(x, 10));
    if (!Number.isFinite(a)) continue;
    for (let v = a; v <= (Number.isFinite(b) && b >= a && b - a < 200 ? b : a); v++) verses.push(v);
  }
  return { book: squash(m[1]), chapter: +m[2], verses };
}

export function keyVerseText(item: ProgramItem, ref: string): string {
  const kv = parseRef(ref);
  const rd = parseRef(item.ref || "");
  if (!kv || !rd || kv.book !== rd.book || kv.chapter !== rd.chapter) return "";
  const byN = new Map((item.verses || []).map((v) => [Number(v.n), v.text]));
  if (!kv.verses.length || !kv.verses.every((v) => byN.has(v))) return "";
  return kv.verses.map((v) => String(byN.get(v)).trim()).join(" ").replace(/\s+/g, " ");
}
