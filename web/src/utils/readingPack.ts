/**
 * Xem trước cách chia slide Kinh Thánh Đối Đáp — cùng quy tắc với lõi (.claude/skills/church-slides/scripts/reading-pack.js):
 * không bao giờ để HD (chữ trắng) và HT (chữ vàng) chung slide; dồn các câu cùng người đọc tới 4–5 dòng; câu làm slide vượt 5 dòng thì tách ở dấu câu để slide đủ 4 dòng
 * (không được thì 5), nối "…"; không để mẩu cụt 1 dòng ở cuối lượt. Số dòng ở đây là ƯỚC LƯỢNG (≈ 26 ký tự/dòng ở 60pt);
 * bản dựng thật đo bằng font nên có thể lệch chút ít.
 */
const ELL = "…";
const MAX_LINES = 5;
const TARGET = 4;
const CHARS_PER_LINE = 26;

interface Row {
  role: string; // "HD" | "HT" | ""
  text: string;
}

/** số dòng ước lượng: ngắt theo từ ở CHARS_PER_LINE ký tự */
export function estLines(text: string): number {
  let lines = 1;
  let cur = 0;
  for (const w of text.split(/\s+/).filter(Boolean)) {
    if (cur === 0) cur = w.length;
    else if (cur + 1 + w.length <= CHARS_PER_LINE) cur += 1 + w.length;
    else {
      lines++;
      cur = w.length;
    }
  }
  return lines;
}

function splitPoints(text: string) {
  const out: { head: string; tail: string }[] = [];
  const re = /[,;:.!?…](?=\s)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const head = text.slice(0, m.index + 1).trim();
    const tail = text.slice(m.index + 1).trim();
    if (head.split(/\s+/).length >= 2 && tail.split(/\s+/).length >= 2) out.push({ head, tail });
  }
  return out;
}

function splitWords(text: string, maxLines = MAX_LINES): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const parts: string[] = [];
  let cur: string[] = [];
  for (const w of words) {
    if (cur.length && estLines([...cur, w, ELL].join(" ")) > maxLines) {
      parts.push(cur.join(" "));
      cur = [];
    }
    cur.push(w);
  }
  if (cur.length) parts.push(cur.join(" "));
  return parts.map((t, i) => (i > 0 ? `${ELL} ` : "") + t + (i < parts.length - 1 ? ` ${ELL}` : ""));
}

/** rows của một lượt đọc → các slide; extraLast = slide cuối có dòng tham chiếu (bớt 1 dòng). */
export function packRows(rows: Row[], extraLast = false): Row[][] {
  // chia theo người đọc (HD | HT | không nhãn), xếp riêng từng chuỗi — slide không trộn hai người đọc
  const runs: Row[][] = [];
  for (const r of rows) {
    const last = runs[runs.length - 1];
    if (last && last[0].role === r.role) last.push(r);
    else runs.push([r]);
  }
  return runs.flatMap((run, i) => packRun(run, extraLast && i === runs.length - 1)).map(joinCuts);
}

// Câu bị cắt làm hai hàng nối bằng "…": nằm chung slide thì nối lại (giống reading-pack.js)
const CUT_END = /\s*(…|\.\.\.)\s*$/;
const CUT_START = /^\s*(…|\.\.\.)\s*/;
function joinCuts(group: Row[]): Row[] {
  const out: Row[] = [];
  for (const r of group) {
    const prev = out[out.length - 1];
    if (prev && prev.role === r.role && CUT_END.test(prev.text) && CUT_START.test(r.text)) {
      out[out.length - 1] = { ...prev, text: `${prev.text.replace(CUT_END, "")} ${r.text.replace(CUT_START, "")}` };
    } else out.push({ ...r });
  }
  return out;
}

function packRun(rows: Row[], extraLast: boolean): Row[][] {
  const slides: Row[][] = [];
  const queue = rows.map((r) => ({ ...r }));
  let cur: Row[] = [];
  const count = (items: Row[]) => items.reduce((a, r) => a + estLines(r.text), 0);
  const ok = (items: Row[], last: boolean) => count(items) <= MAX_LINES - (last && extraLast ? 1 : 0);
  const flush = () => {
    if (cur.length) slides.push(cur);
    cur = [];
  };
  while (queue.length) {
    const r = queue.shift()!;
    if (ok([...cur, r], queue.length === 0)) {
      cur.push(r);
      continue;
    }
    const curLines = count(cur);
    if (curLines >= TARGET) {
      flush();
      queue.unshift(r);
      continue;
    }
    let best: { rank: number; head: Row; tail: string; len: number } | null = null;
    for (const p of splitPoints(r.text)) {
      const head = { role: r.role, text: `${p.head} ${ELL}` };
      if (!ok([...cur, head], false)) continue;
      if (queue.length === 0 && estLines(`${ELL} ${p.tail}`) < 2) continue;
      const total = curLines + estLines(head.text);
      const rank = total === TARGET ? 3 : total === MAX_LINES ? 2 : cur.length === 0 ? 1 : 0;
      if (!rank) continue;
      if (!best || rank > best.rank || (rank === best.rank && p.head.length > best.len)) best = { rank, head, tail: p.tail, len: p.head.length };
    }
    if (best) {
      cur.push(best.head);
      flush();
      queue.unshift({ role: r.role, text: `${ELL} ${best.tail}` });
      continue;
    }
    if (cur.length) {
      flush();
      queue.unshift(r);
      continue;
    }
    for (const t of splitWords(r.text)) slides.push([{ role: r.role, text: t }]);
  }
  flush();
  return slides;
}
