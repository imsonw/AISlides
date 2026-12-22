import { VI } from "../i18n/vi";

/** Thông tin buổi lễ nhập ở form riêng của Chặng 1 (tab Dán Text). */
export interface ProgramInfo {
  title: string;
  theme: string;
  keyVerse: string;
  speaker: string;
  host: string;
  /** YYYY-MM-DD (ô chọn ngày) */
  date: string;
}

export const INFO_KEYS = ["title", "theme", "keyVerse", "speaker", "host", "date"] as const;

export const EMPTY_INFO: ProgramInfo = { title: "", theme: "", keyVerse: "", speaker: "", host: "", date: "" };

// Nhãn đầu dòng mà bộ phân tách cục bộ hiểu (server/ollama.js · parseProgramFallback). Dòng có số thứ tự là Mục, không lấy.
const LINE_RE: Record<keyof ProgramInfo, RegExp> = {
  title: /^Tiêu đề\s*:\s*(.*)$/i,
  theme: /^Chủ đề\s*:\s*(.*)$/i,
  keyVerse: /^Câu gốc\s*:\s*(.*)$/i,
  speaker: /^Diễn giả\s*:\s*(.*)$/i,
  host: /^Hướng dẫn\s*:\s*(.*)$/i,
  date: /^Ngày\s*:\s*(.*)$/i,
};

/** "27/12/2026", "27-12-2026", "2026-12-27" → "2026-12-27"; không đọc được thì "" */
function toIsoDate(s: string): string {
  const iso = /(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  const dmy = /(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/.exec(s);
  const parts = iso ? [iso[1], iso[2], iso[3]] : dmy ? [dmy[3], dmy[2], dmy[1]] : null;
  if (!parts) return "";
  const [y, m, d] = parts;
  return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
}

/**
 * Tách các dòng thông tin chung ("Chủ đề: …", "Câu gốc: …") ra khỏi văn bản dán vào.
 * Trả về các trường đọc được và phần văn bản còn lại (chỉ các Mục).
 */
export function liftInfo(text: string): { found: Partial<ProgramInfo>; rest: string } {
  const found: Partial<ProgramInfo> = {};
  const keep: string[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    let taken = false;
    for (const k of INFO_KEYS) {
      if (found[k] !== undefined) continue;
      const m = LINE_RE[k].exec(line);
      if (!m) continue;
      const v = k === "date" ? toIsoDate(m[1]) : m[1].trim();
      if (!v) break; // "Ngày: Chúa nhật" không đọc được → giữ nguyên dòng
      found[k] = v;
      taken = true;
      break;
    }
    if (!taken) keep.push(raw);
  }
  return { found, rest: keep.join("\n").replace(/^\s*\n/, "") };
}

/** Ghép form + các Mục thành văn bản gửi server: dòng "Nhãn: giá trị" đứng đầu (Ngày trống = ngày mai). */
export function composeProgramText(info: ProgramInfo, items: string): string {
  const F = VI.stage1.info.fields;
  // Ngày để trống → mặc định ngày mai (thường soạn slide trước buổi lễ một ngày)
  const filled: ProgramInfo = { ...info, date: info.date.trim() || tomorrowIso() };
  const head = INFO_KEYS.filter((k) => filled[k].trim()).map((k) => `${F[k].prefix}: ${filled[k].trim()}`);
  return [...head, items.trim()].filter(Boolean).join("\n");
}

/** Ngày mai theo giờ máy (YYYY-MM-DD): mặc định khi chưa chọn Ngày. */
export function tomorrowIso(now = new Date()): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// ---- Ô "Kinh Thánh" của form gắn với dòng Đọc Kinh Thánh đầu tiên trong Các Mục (một nguồn duy nhất là văn bản) ----
const SCRIPTURE_LINE = /^(\s*(?:\d+[.)]\s*)?(?:Đọc\s+)?Kinh Thánh\s*[:–-]\s*)(.*)$/i;
const SERMON_LINE = /^\s*(\d+)[.)]\s*(?:Giảng lời Chúa|Giảng luận|Giảng Tin Lành|Chia sẻ lời Chúa|Chia sẻ niềm tin)/i;
const NUM = /^(\s*)(\d+)([.)])/;

const findScripture = (lines: string[]) => lines.findIndex((l) => SCRIPTURE_LINE.test(l) && !/đối đáp/i.test(l));

/** Tham chiếu của dòng Đọc Kinh Thánh đầu tiên ("" nếu chưa có). */
export function readingRef(text: string): string {
  const lines = text.split("\n");
  const i = findScripture(lines);
  return i < 0 ? "" : SCRIPTURE_LINE.exec(lines[i])![2];
}

/** cộng `delta` vào số thứ tự của các dòng từ vị trí `from` trở đi */
const shiftNumbers = (lines: string[], from: number, delta: number) => {
  for (let k = from; k < lines.length; k++) {
    lines[k] = lines[k].replace(NUM, (_m, sp: string, n: string, p: string) => `${sp}${+n + delta}${p}`);
  }
};

/**
 * Đặt tham chiếu cho dòng Đọc Kinh Thánh:
 * - đã có dòng → sửa tham chiếu; xoá trắng → bỏ dòng (đánh lại số các dòng sau);
 * - chưa có → thêm "N. Đọc Kinh Thánh: …" ngay trước Mục giảng (đẩy số các dòng sau lên 1), không có Mục giảng thì thêm cuối.
 */
export function setReadingRef(text: string, ref: string): string {
  const lines = text ? text.split("\n") : [];
  const i = findScripture(lines);
  if (i >= 0) {
    if (ref.trim()) {
      lines[i] = lines[i].replace(SCRIPTURE_LINE, (_m, head: string) => head + ref);
      return lines.join("\n");
    }
    const wasNumbered = NUM.test(lines[i]);
    lines.splice(i, 1);
    if (wasNumbered) shiftNumbers(lines, i, -1);
    return lines.join("\n");
  }
  if (!ref.trim()) return text;
  const s = lines.findIndex((l) => SERMON_LINE.test(l));
  if (s >= 0) {
    const n = +SERMON_LINE.exec(lines[s])![1];
    shiftNumbers(lines, s, 1);
    lines.splice(s, 0, `${n}. Đọc Kinh Thánh: ${ref}`);
    return lines.join("\n");
  }
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  const last = lines.reduce((m, l) => Math.max(m, +(NUM.exec(l)?.[2] || 0)), 0);
  lines.push(`${last || !lines.length ? `${last + 1}. ` : ""}Đọc Kinh Thánh: ${ref}`);
  return lines.join("\n");
}
