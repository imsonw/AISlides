import type { LibraryItem, Program, ProgramType, StandardItemRule } from "../types";

export const DEFAULT_CHURCH = {
  denomination: "HỘI THÁNH TIN LÀNH VIỆT NAM",
  branch: "CHI HỘI HẢI CHÂU",
  address: "308/12 Hoàng Diệu, P. Hải Châu, TP. Đà Nẵng",
};

export const DEFAULT_PALETTE = {
  accent: "E9C46A",
  text: "FFFFFF",
  ivory: "F6EFDF",
  muted: "D9CBA8",
  response: "F4D58D",
  base: "14213D",
};

// Bảng màu theo dịp / nội dung. Nền (base) luôn tối để chữ ngà đọc rõ trên máy chiếu; màu nhấn sáng, đủ tương phản.
// keywords: từ khoá (bỏ dấu) trong chủ đề / tiêu đề / tên bài hát để gợi ý; months: tháng hay dùng.
export const PALETTE_PRESETS: { name: string; accent: string; base: string; keywords?: string[]; months?: number[] }[] = [
  { name: "Vàng ấm · Đêm thẳm", accent: "E9C46A", base: "14213D" },
  { name: "Vàng kim · Nâu trầm", accent: "F2C46D", base: "2A1A10" },
  { name: "Kem sáng · Tím đêm", accent: "F2C46D", base: "1E1B3A" },
  { name: "Vàng đồng · Xanh rêu", accent: "E6C27A", base: "162620" },
  { name: "Giáng Sinh · Đỏ nhung", accent: "F4D58D", base: "4A0E14", keywords: ["giang sinh", "noel", "hai dong", "em manuen", "con tre", "thien su", "bethlehem", "bet le hem", "dem thanh", "con thanh", "chua ra doi", "giang the"], months: [12] },
  { name: "Giáng Sinh · Xanh thông", accent: "F1C75B", base: "0F2A1D", keywords: ["giang sinh", "noel", "mua vong", "cho doi"], months: [12] },
  { name: "Phục Sinh · Bình minh", accent: "FFD9A0", base: "2B2340", keywords: ["phuc sinh", "song lai", "mo trong", "bình minh", "chien thang su chet"], months: [3, 4] },
  { name: "Thương khó · Tím sẫm", accent: "D9B8F0", base: "24123A", keywords: ["thuong kho", "thap tu", "mua chay", "tiec thanh", "huyet", "gethsemane", "ghet se ma nê"], months: [3, 4] },
  { name: "Tiệc Thánh · Đỏ rượu", accent: "EBC98A", base: "3A0F1C", keywords: ["tiec thanh", "banh", "chen", "huyet bao", "ky niem chua"] },
  { name: "Tạ ơn · Cam thu", accent: "F5B865", base: "2E1A0E", keywords: ["ta on", "cam ta", "mua gat", "phuoc hanh", "on phuoc"], months: [11] },
  { name: "Truyền giảng · Xanh biển", accent: "8FD3F4", base: "0D2236", keywords: ["truyen giang", "tin lanh", "cuu roi", "tiep nhan", "keu goi", "song doi doi", "niem tin"] },
  { name: "Thánh Linh · Lửa hồng", accent: "FFB37A", base: "2A1216", keywords: ["thanh linh", "ngu tuan", "lua", "quyen nang", "dau xuc"], months: [5, 6] },
  { name: "Niềm vui · Xanh ngọc", accent: "9FE3C6", base: "0E2A2A", keywords: ["niem vui", "vui mung", "ngoi khen", "hat mung", "thieu nhi", "tre em"] },
  { name: "Năm mới · Vàng sâm panh", accent: "F7DFA5", base: "1A1F2E", keywords: ["nam moi", "tan nien", "giao thua", "khoi dau", "cuoi nam", "tat nien"], months: [1, 2] },
  { name: "Hôn lễ · Hồng kem", accent: "F6C9C9", base: "2E1C24", keywords: ["hon le", "thanh hon", "co dau", "chu re", "gia dinh", "tinh yeu"] },
  { name: "Tưởng niệm · Xám bạc", accent: "D8DEE6", base: "1C2026", keywords: ["tang le", "tuong niem", "an tang", "yen nghi", "tien dua", "thien dang"] },
];

const foldVi = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d").toLowerCase();

/** Bảng màu hợp nội dung buổi lễ: chấm điểm theo từ khoá ở chủ đề, tiêu đề, tên bài hát và tháng. */
export function suggestPalettes(program: { theme?: string; title?: string; date?: string; type?: string; items?: { title?: string }[] }, max = 3) {
  const hay = foldVi([program.theme, program.title, ...(program.items || []).map((i) => i.title)].filter(Boolean).join(" | "));
  const month = Number((program.date || "").slice(5, 7)) || 0;
  return PALETTE_PRESETS.map((p) => {
    let score = 0;
    for (const k of p.keywords || []) if (hay.includes(foldVi(k))) score += 3;
    if (month && p.months?.includes(month)) score += 2; // mùa trong năm (Giáng Sinh tháng 12, Tạ ơn tháng 11…)
    if (program.type === "truyen-giang" && p.name.startsWith("Truyền giảng")) score += 2;
    return { p, score };
  })
    .filter((x) => x.score >= 2)
    .sort((a, b) => b.score - a.score)
    .slice(0, max)
    .map((x) => x.p);
}

export const DEFAULT_STANDARD_ITEMS: StandardItemRule[] = [
  { name: "Lời mời thờ phượng", kind: "item", bg: "chao-mung" },
  { name: "Giới thiệu chào mừng", aliases: ["Chào mừng"], kind: "item", bg: "chao-mung" },
  {
    name: "Xác quyết niềm tin",
    aliases: ["Bài Tín Điều Các Sứ Đồ", "Tín điều các sứ đồ"],
    kind: "reading",
    content: "tin-dieu-cac-su-do",
    bg: "kinh-thanh",
  },
  {
    name: "Cầu nguyện",
    aliases: ["Cầu nguyện khai lễ", "Cầu nguyện kết thúc", "Cầu nguyện đáp ứng lời Chúa", "Cầu nguyện chung"],
    kind: "item",
    bg: "cau-nguyen",
  },
  { name: "Chúc Cho Đấng Ngồi Trên Ngôi", kind: "song", titleOnly: true },
  { name: "Giới thiệu và tôn vinh Chúa", aliases: ["Tôn vinh Chúa", "Ca ngợi tôn vinh Chúa", "Hát tôn vinh Chúa"], kind: "item", bg: "chao-mung", songsOnly: true },
  {
    name: "Kinh Thánh đối đáp",
    kind: "reading",
    content: "kinh-thanh-doi-dap-{so}",
    bg: "kinh-thanh",
  },
  {
    name: "Thông báo",
    aliases: ["Thông báo, cảm tạ và cầu thay", "Thông báo – Cảm tạ – Cầu thay"],
    kind: "announcements",
    bg: "thong-bao",
  },
  { name: "Dâng hiến", kind: "item", bg: "dang-hien" },
  { name: "Đọc Kinh Thánh", kind: "scripture", bg: "kinh-thanh" },
  { name: "Giảng lời Chúa", aliases: ["Giảng luận", "Giảng Tin Lành"], kind: "sermon" },
  { name: "Lời kêu gọi tiếp nhận Chúa", aliases: ["Kêu gọi"], kind: "item", bg: "keu-goi" },
  { name: "Chúc phước", kind: "item", bg: "ket-thuc" },
  { name: "Lễ chung", kind: "item", bg: "ket-thuc" },
  { name: "Thông công", kind: "closing", bg: "ket-thuc" },
  { name: "Tiệc Thánh", kind: "item", bg: "cau-nguyen" },
];

export const DEFAULT_LIBRARY_ITEMS: LibraryItem[] = [
  {
    id: "tin-dieu-cac-su-do",
    title: "Bài Tín Điều Các Sứ Đồ",
    isMissing: true,
    body: "",
  },
  {
    id: "chuc-phuoc",
    title: "Chúc phước",
    isMissing: true,
    body: "",
  },
];

export function createBlankProgram(type: ProgramType): Program {
  const today = new Date().toISOString().slice(0, 10);
  if (type === "truyen-giang") {
    return {
      type: "truyen-giang",
      date: today,
      title: "CHƯƠNG TRÌNH THÁNH NHẠC VÀ CHIA SẺ NIỀM TIN",
      theme: "",
      keyVerseRef: "",
      speakerLabel: "Diễn giả",
      speaker: "",
      host: "",
      design: "co-dien",
      palette: { accent: "F2C46D", base: "1E1B3A" },
      items: [
        { n: 1, kind: "item", title: "Giới thiệu chào mừng", person: "Hướng dẫn" },
        { n: 2, kind: "item", title: "Cầu nguyện khai lễ", person: "Mục sư Quản nhiệm" },
        { n: 3, kind: "sermon", title: "Chia sẻ niềm tin", kicker: "Giảng Tin Lành" },
        { n: 4, kind: "item", title: "Lời kêu gọi tiếp nhận Chúa" },
        { n: 5, kind: "item", title: "Chúc phước" },
      ],
    };
  }
  return {
    type: "tho-phuong",
    date: today,
    title: "LỄ THỜ PHƯỢNG CHÚA",
    theme: "",
    keyVerseRef: "",
    speakerLabel: "Giảng lời Chúa",
    speaker: "",
    host: "",
    design: "co-dien",
    palette: { accent: "E9C46A", base: "14213D" },
    items: [
      { n: 1, kind: "item", title: "Lời mời thờ phượng", person: "Hướng dẫn" },
      { n: 2, kind: "reading", title: "Xác quyết niềm tin", subtitle: "Bài Tín Điều Các Sứ Đồ", content: "tin-dieu-cac-su-do", person: "Hội Thánh", titleOnly: true },
      { n: 3, kind: "item", title: "Cầu nguyện khai lễ", person: "Mục sư Quản nhiệm" },
      { n: 4, kind: "announcements", title: "Thông báo – Cảm tạ – Cầu thay", person: "Hướng dẫn", announcements: [] },
      { n: 5, kind: "item", title: "Dâng hiến", person: "Hội Thánh" },
      { n: 6, kind: "scripture", title: "Đọc Kinh Thánh", ref: "", version: "Bản Truyền Thống 1925", person: "Hướng dẫn" },
      { n: 7, kind: "sermon", title: "Giảng lời Chúa", kicker: "Giảng lời Chúa" },
      { n: 8, kind: "item", title: "Chúc phước", person: "Mục sư Quản nhiệm" },
    ],
  };
}

export const SAMPLE_WORSHIP_TEXT = `Tiêu đề: LỄ THỜ PHƯỢNG CHÚA
Chủ đề: Tạ ơn Chúa
Câu gốc: Thi Thiên 77:11
Diễn giả: Mục sư Trần Văn Hoàng
Hướng dẫn: Chấp sự Nguyễn Hữu Nghĩa
1. Lời mời thờ phượng - Hướng dẫn
2. Thánh ca 26: Chúc Cho Đấng Ngồi Trên Ngôi (hát theo sách)
3. Xác quyết niềm tin: Bài Tín Điều Các Sứ Đồ (đọc thuộc lòng)
4. Cầu nguyện khai lễ - Mục sư Quản nhiệm
5. Giới thiệu và tôn vinh Chúa - Hướng dẫn
6. Thánh ca 52: Quanh Đêm Luôn Ngày
7. Đơn ca: Sống Với Chúa - Ban Thiếu nhi ấu
8. Kinh Thánh đối đáp số 12: Sự Cảm Tạ
9. Thông báo – Cảm tạ – Cầu thay - Hướng dẫn
10. Dâng hiến - Hội Thánh
11. Đọc Kinh Thánh: Thi Thiên 77:11-15
12. Giảng lời Chúa: Tạ ơn Chúa - Mục sư Trần Văn Hoàng
13. Cầu nguyện đáp ứng lời Chúa
14. Chúc phước - Mục sư Quản nhiệm`;
