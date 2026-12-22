// Chia lời Kinh Thánh Đối Đáp thành slide: nhiều chữ trên mỗi slide, ưu tiên 4–5 dòng.
//   • KHÔNG BAO GIỜ để phần Hướng dẫn (HD, chữ trắng) và phần Hội Thánh (HT, chữ vàng) chung một slide (người dùng chốt):
//     mỗi lượt được chia thành các chuỗi câu liền nhau cùng người đọc, rồi mới xếp từng chuỗi.
//   • Dồn các câu cùng người đọc vào chung slide khi còn ≤ 5 dòng.
//   • Thêm câu kế làm slide vượt 5 dòng → tách câu đó ở một dấu câu để slide đủ 4 dòng (không được thì 5),
//     phần còn lại sang slide sau; hai mảnh nối bằng "…".
//   • Slide đã có ≥ 4 dòng thì câu kế sang slide mới (không tách để thêm 1 dòng).
//   • Không tách nếu phần còn lại chỉ là mẩu 1 dòng ở cuối lượt (không còn câu nào để ghép) — slide cụt khó đọc.
//   • Không có dấu câu nào hợp → tách theo từ (splitWords), như cũ.
// Đo đạc do build.js truyền vào (để module này không phụ thuộc font):
//   lines(text)        số dòng của 1 câu ở cỡ chữ dùng để xếp
//   fits(texts, extra) true nếu các câu vừa 1 slide (extra = chiều cao chừa cho dòng tham chiếu)
//   splitWords(text)   tách câu quá dài theo từ, trả về các mảnh (đã có "…")
const ELL = "…";
const MAX_LINES = 5;
const TARGET = 4;

// vị trí có thể tách: ngay sau dấu câu (, ; : . ! ? …) và trước khoảng trắng, phần sau còn ≥ 2 từ
function splitPoints(text) {
  const out = [];
  const re = /[,;:.!?…](?=\s)/g;
  let m;
  while ((m = re.exec(text))) {
    const head = text.slice(0, m.index + 1).trim();
    const tail = text.slice(m.index + 1).trim();
    if (head.split(/\s+/).length >= 2 && tail.split(/\s+/).length >= 2) out.push({ head, tail });
  }
  return out;
}

const withEnd = (t) => `${t} ${ELL}`;
const withStart = (t) => `${ELL} ${t}`;

/**
 * rows: [{ role, text }] của một lượt đọc; extraLast: chiều cao chừa cho dòng tham chiếu ở slide cuối.
 * Trả về [[{ role, text }]] — mỗi phần tử là một slide.
 */
function packRows(rows, opts) {
  // chia theo người đọc: HD | HT | (không nhãn) — mỗi chuỗi xếp riêng, slide không trộn hai người đọc
  const runs = [];
  for (const r of rows) {
    const last = runs[runs.length - 1];
    if (last && last[0].role === r.role) last.push(r);
    else runs.push([r]);
  }
  return runs
    .flatMap((run, i) => packRun(run, { ...opts, extraLast: i === runs.length - 1 ? opts.extraLast || 0 : 0 }))
    .map(joinCuts);
}

// Câu dài bị cắt làm hai hàng nối bằng "…" (CSDL, hoặc do tách ở trên): nếu cả hai nằm chung slide
// thì nối lại thành một câu — "…" chỉ để báo câu còn tiếp ở slide khác.
const CUT_END = /\s*(…|\.\.\.)\s*$/;
const CUT_START = /^\s*(…|\.\.\.)\s*/;
function joinCuts(group) {
  const out = [];
  for (const r of group) {
    const prev = out[out.length - 1];
    if (prev && prev.role === r.role && CUT_END.test(prev.text) && CUT_START.test(r.text)) {
      out[out.length - 1] = { ...prev, text: `${prev.text.replace(CUT_END, "")} ${r.text.replace(CUT_START, "")}` };
    } else out.push({ ...r });
  }
  return out;
}

function packRun(rows, { lines, fits, splitWords, extraLast = 0 }) {
  const slides = [];
  const queue = rows.map((r) => ({ ...r }));
  let cur = [];
  const count = (items) => items.reduce((a, r) => a + lines(r.text), 0);
  const ok = (items, last) => count(items) <= MAX_LINES && fits(items.map((r) => r.text), last ? extraLast : 0);
  const flush = () => {
    if (cur.length) slides.push(cur);
    cur = [];
  };
  while (queue.length) {
    const r = queue.shift();
    const isLast = queue.length === 0;
    if (ok([...cur, r], isLast)) {
      cur.push(r);
      continue;
    }
    const curLines = count(cur);
    if (curLines >= TARGET) {
      flush();
      queue.unshift(r);
      continue;
    }
    // tách câu r ở dấu câu để slide hiện tại đủ 4 dòng (không được thì 5; slide trống thì lấy mảnh dài nhất vừa)
    let best = null;
    for (const p of splitPoints(r.text)) {
      const head = { role: r.role, text: withEnd(p.head) };
      if (!ok([...cur, head], false)) continue;
      if (queue.length === 0 && lines(withStart(p.tail)) < 2) continue; // mẩu cụt 1 dòng ở cuối lượt
      const total = curLines + lines(head.text);
      const rank = total === TARGET ? 3 : total === MAX_LINES ? 2 : cur.length === 0 ? 1 : 0;
      if (!rank) continue;
      // cùng hạng → lấy mảnh đầu dài hơn (nhiều chữ hơn)
      if (!best || rank > best.rank || (rank === best.rank && p.head.length > best.p.head.length)) best = { rank, p, head };
    }
    if (best) {
      cur.push(best.head);
      flush();
      queue.unshift({ role: r.role, text: withStart(best.p.tail) });
      continue;
    }
    if (cur.length) {
      flush();
      queue.unshift(r);
      continue;
    }
    // một câu dài không có dấu câu hợp → tách theo từ
    for (const t of splitWords(r.text)) slides.push([{ role: r.role, text: t }]);
  }
  flush();
  return slides;
}

module.exports = { packRows, splitPoints, MAX_LINES, TARGET, joinCuts };
