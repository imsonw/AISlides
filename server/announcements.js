// Lấy NGUYÊN VĂN khối "Thông báo - Cảm tạ - Cầu thay" từ văn bản gốc (chữ dán / chữ trích PDF / OCR).
// AI chỉ phân loại mục nào là Thông báo; chữ trên slide lấy đúng từ nguồn (CLAUDE.md: AI không viết nội dung).
//
// Thực tế chữ trích PDF bản tin: các ý thông báo có thể đứng TRƯỚC tiêu đề "Thông báo...", còn ngay sau tiêu đề
// lại là lịch sinh hoạt hằng tuần cũng gạch đầu dòng. Vì vậy không cắt theo tiêu đề mà chọn khối gạch đầu dòng
// có nhiều dấu hiệu thông báo nhất (ngày dd/mm/yyyy, giờ 19h30/8g00, Cảm tạ, Cầu thay, Bài đọc Kinh Thánh).
// Chỉ sửa trình bày: nối dòng bị PDF ngắt, bỏ khoảng trắng thừa trước dấu câu, đổi dấu phẩy sau mốc thời gian
// thành dấu hai chấm (lõi dựng tách "nhãn: nội dung" ở dấu hai chấm). Không đổi chữ nào.

const BULLET = /^\s*[-–•+*]\s*(.*)$/;
const SEPARATOR = /^\s*(?:[-–*_]\s*){3,}$/; // "- - -", "---", "***"
const NUMBERED = /^\s*\d{1,2}\s*[.)]\s*\S/;
const HEADING = /th[oô]ng\s*b[aá]o|l[iị]ch\s+sinh\s+ho[aạ]t/i;
// chữ viết tắt hay đứng cuối dòng mà câu chưa hết ("Cs.\nNguyễn Trung Đạt")
const ABBREV_END = /(?:^|\s)(?:Cs|CS|Ms|MS|Bs|Ts|Th|P|Q|TP|Tp|ĐC|Đc|St|TĐ|Mt)\.$/;

const isUpperLine = (l) => {
  const letters = l.replace(/[^\p{L}]/gu, "");
  return letters.length >= 4 && letters === letters.toLocaleUpperCase("vi");
};

/** Các khối gạch đầu dòng liền nhau; mỗi khối là mảng ý (đã nối dòng ngắt). */
function bulletRuns(text) {
  const lines = String(text || "").replace(/\r/g, "").split("\n");
  const runs = [];
  let run = null;
  let cur = null;
  const endRun = () => {
    if (cur !== null) run.push(cur);
    if (run && run.length) runs.push(run);
    run = null;
    cur = null;
  };
  for (const raw of lines) {
    const line = raw.trim();
    if (SEPARATOR.test(line)) {
      // dấu ngăn nhóm trong cùng khối thông báo: kết thúc ý hiện tại, giữ khối
      if (run) {
        if (cur !== null) run.push(cur);
        cur = null;
      }
      continue;
    }
    const b = BULLET.exec(line);
    if (b && b[1].trim()) {
      if (!run) run = [];
      if (cur !== null) run.push(cur);
      cur = b[1].trim();
      continue;
    }
    if (!run) continue;
    const stop =
      !line ||
      NUMBERED.test(line) ||
      HEADING.test(line) ||
      isUpperLine(line) ||
      cur === null ||
      (/[.!?]$/.test(cur) && !ABBREV_END.test(cur));
    if (stop) {
      endRun();
      continue;
    }
    cur += " " + line;
  }
  if (run) endRun();
  return runs;
}

const DATE = /\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/;
const TIME = /\b\d{1,2}\s*[hg]\s*\d{0,2}\b/i;
const KEYWORD = /c[aả]m\s*t[aạ]|c[aầ]u\s*thay|c[aầ]u\s*nguy[eệ]n|b[aà]i\s*đ[oọ]c\s*kinh\s*th[aá]nh/i;

function scoreRun(run) {
  return run.reduce((acc, t) => acc + (DATE.test(t) ? 2 : 0) + (TIME.test(t) ? 1 : 0) + (KEYWORD.test(t) ? 2 : 0), 0);
}

// "15h00 Chúa nhật 20/12/2026, chương trình…" → "15h00 Chúa nhật 20/12/2026: chương trình…"
const TIME_LABEL =
  /^((?:\d{1,2}\s*[hg]\s*\d{0,2}\s+)?(?:(?:chúa\s+nhật|chủ\s+nhật|thứ\s+\S+)\s+)?(?:ngày\s+)?\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\s*,\s*/i;

/** Sửa trình bày một ý, giữ nguyên chữ. */
function tidy(t) {
  let s = t.replace(/\s+/g, " ").trim();
  s = s.replace(/\s+([,;:!?)]|\.(?!\.))/g, "$1"); // "01/11/2026 , điểm" → "01/11/2026, điểm"; giữ " ..." (chỗ trống)
  s = s.replace(/(\p{L}) -(\p{Ll})/gu, "$1-$2"); // "Anh -rê" → "Anh-rê" (PDF tách dấu nối)
  s = s.replace(TIME_LABEL, "$1: ");
  return s;
}

/** Danh sách thông báo nguyên văn, hoặc [] nếu không thấy khối nào đủ giống thông báo. */
function extractAnnouncements(text) {
  let best = null;
  let bestScore = 0;
  for (const run of bulletRuns(text)) {
    const sc = scoreRun(run);
    if (sc > bestScore) {
      best = run;
      bestScore = sc;
    }
  }
  if (!best || best.length < 2 || bestScore < 4) return [];
  return best.map(tidy).filter(Boolean);
}

/** Thay announcements AI viết lại bằng bản nguyên văn từ nguồn (nếu tìm được). */
function applyVerbatimAnnouncements(program, sourceText, logger) {
  const items = program?.items || [];
  const target = items.find((it) => it.kind === "announcements");
  if (!target) return program;
  const verbatim = extractAnnouncements(sourceText);
  if (!verbatim.length) {
    if (sourceText) logger?.warn?.("Không tìm thấy khối Thông báo trong văn bản gốc — giữ kết quả AI, cần kiểm tra lại.");
    return program;
  }
  target.announcements = verbatim;
  logger?.info?.(`Thông báo: lấy nguyên văn ${verbatim.length} ý từ văn bản gốc.`);
  return program;
}

module.exports = { extractAnnouncements, applyVerbatimAnnouncements, bulletRuns, tidy };
