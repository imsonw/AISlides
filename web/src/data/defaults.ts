import type { Program, ProgramType, StandardItemRule } from "../types";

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
export interface PalettePreset {
  name: string;
  /** dùng cho dịp / chủ đề nào — hiện khi rê chuột */
  hint: string;
  accent: string;
  base: string;
  /** dịp lễ (id trong library/mua-le.yaml) dùng bảng màu này */
  seasons?: string[];
  keywords?: string[];
  months?: number[];
}

/**
 * Bảng màu chọn lọc (màu nhấn vàng/ấm trên nền tối — chữ trắng và chữ vàng đều đọc rõ trên máy chiếu).
 * Mỗi bảng màu gắn với dịp / chủ đề; library/mua-le.yaml dùng đúng các cặp màu này.
 */
export const PALETTE_PRESETS: PalettePreset[] = [
  { name: "Đêm thẳm", hint: "Chúa nhật thường, Năm mới", accent: "E9C46A", base: "14213D", seasons: ["nam-moi"], keywords: ["nam moi", "tan nien", "giao thua", "khoi dau", "cuoi nam"], months: [1] },
  { name: "Nâu trầm", hint: "Trang nghiêm, Lời Chúa, Tín điều", accent: "F2C46D", base: "2A1A10", keywords: ["loi chua", "kinh thanh", "tin dieu", "trung tin", "thanh khiet", "kinh so"] },
  { name: "Xanh rêu", hint: "Bình an, chăn chiên, thiên nhiên", accent: "E6C27A", base: "162620", keywords: ["binh an", "chan chien", "chan giu", "dong co", "yen nghi", "sang tao", "vuon"] },
  { name: "Đỏ nhung", hint: "Giáng Sinh, Tiệc Thánh", accent: "F4D58D", base: "4A0E14", seasons: ["giang-sinh", "tiec-thanh"], keywords: ["giang sinh", "noel", "hai dong", "em ma nu en", "bet le hem", "dem thanh", "chua ra doi", "giang the", "tiec thanh", "banh", "chen", "ky niem chua"], months: [12] },
  { name: "Đỏ son", hint: "Tết", accent: "F7C948", base: "5A0F12", seasons: ["tet"], keywords: ["tet", "xuan", "dau nam", "mung xuan", "nam moi am lich"] },
  { name: "Tím sẫm", hint: "Thương khó, Mùa chay", accent: "D9B8F0", base: "24123A", seasons: ["thuong-kho"], keywords: ["thuong kho", "thap tu", "mua chay", "huyet", "ghet se ma ne"] },
  { name: "Bình minh", hint: "Phục Sinh, hy vọng", accent: "FFD9A0", base: "2B2340", seasons: ["phuc-sinh"], keywords: ["phuc sinh", "song lai", "mo trong", "binh minh", "hy vong", "trong cay", "chien thang"], months: [4] },
  { name: "Cam ấm", hint: "Tạ ơn, Ngũ Tuần, Thánh Linh", accent: "F5B865", base: "2E1A0E", seasons: ["ta-on", "ngu-tuan"], keywords: ["ta on", "cam ta", "mua gat", "on phuoc", "thanh linh", "ngu tuan", "quyen nang"], months: [11] },
  { name: "Xanh biển", hint: "Truyền giảng, Báp-têm", accent: "8FD3F4", base: "0D2236", seasons: ["truyen-giang", "bap-tem"], keywords: ["truyen giang", "tin lanh", "cuu roi", "tiep nhan", "keu goi", "song doi doi", "bap tem", "nuoc song"] },
];

const foldVi = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d").toLowerCase().replace(/[^a-z0-9]+/g, " ");

type PaletteProgram = { theme?: string; title?: string; date?: string; type?: string; items?: { title?: string }[] };

/**
 * Xếp hạng bảng màu theo nội dung buổi lễ: dịp lễ đang dùng (server nhận diện theo ngày + chủ đề) > từ khoá ở chủ đề,
 * tiêu đề, tên mục/bài hát > tháng > loại chương trình. Trả về các bảng màu có điểm, cao trước.
 */
export function suggestPalettes(program: PaletteProgram, seasonId?: string | null, max = 3) {
  const hay = ` ${foldVi([program.theme, program.title, ...(program.items || []).map((i) => i.title)].filter(Boolean).join(" | "))} `;
  const month = Number((program.date || "").slice(5, 7)) || 0;
  return PALETTE_PRESETS.map((p) => {
    let score = 0;
    if (seasonId && p.seasons?.includes(seasonId)) score += 10;
    for (const k of p.keywords || []) if (hay.includes(` ${foldVi(k).trim()} `)) score += 3;
    if (month && p.months?.includes(month)) score += 2;
    if (program.type === "truyen-giang" && p.seasons?.includes("truyen-giang")) score += 2;
    return { p, score };
  })
    .filter((x) => x.score >= 2)
    .sort((a, b) => b.score - a.score)
    .slice(0, max)
    .map((x) => x.p);
}

/** Bảng màu tự động: gợi ý đứng đầu, không có thì "Đêm thẳm". */
export function autoPalette(program: PaletteProgram, seasonId?: string | null): PalettePreset {
  return suggestPalettes(program, seasonId, 1)[0] || PALETTE_PRESETS[0];
}

// bảng màu server gán sẵn khi tạo chương trình (server/ollama.js) — coi như "chưa chọn"
const DEFAULT_PAIRS = ["E9C46A/14213D", "F2C46D/1E1B3A"];
/** Bảng màu đang theo chế độ Tự động: bật rõ (paletteAuto) hoặc chương trình chưa từng chọn màu (vẫn là màu mặc định). */
export function isPaletteAuto(program: { paletteAuto?: boolean; palette?: { accent?: string; base?: string } }): boolean {
  if (program.paletteAuto !== undefined) return program.paletteAuto;
  const pair = `${(program.palette?.accent || "").toUpperCase()}/${(program.palette?.base || "").toUpperCase()}`;
  return !program.palette?.accent || DEFAULT_PAIRS.includes(pair);
}

export const DEFAULT_STANDARD_ITEMS: StandardItemRule[] = [
  { name: "Lời mời thờ phượng", kind: "item", bg: "chao-mung" },
  { name: "Giới thiệu chào mừng", aliases: ["Chào mừng"], kind: "item", bg: "chao-mung" },
  {
    name: "Xác quyết niềm tin",
    aliases: ["Bài Tín Điều Các Sứ Đồ", "Tín điều các sứ đồ"],
    kind: "reading",
    content: "tin-dieu-cac-su-do",
    titleOnly: true,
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


export function createBlankProgram(type: ProgramType): Program {
  const today = new Date().toISOString().slice(0, 10);
  if (type === "truyen-giang") {
    return {
      type: "truyen-giang",
      date: today,
      title: DEFAULT_TITLE["truyen-giang"],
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
    title: DEFAULT_TITLE["tho-phuong"],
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

/** Tiêu đề mặc định theo Loại chương trình (người dùng đã chọn). */
export const DEFAULT_TITLE: Record<"tho-phuong" | "truyen-giang", string> = {
  "tho-phuong": "LỄ THỜ PHƯỢNG CHÚA",
  "truyen-giang": "Chương trình Thánh nhạc & Chia sẻ niềm tin",
};

export const SAMPLE_WORSHIP_TEXT = `Tiêu đề: LỄ THỜ PHƯỢNG CHÚA
Chủ đề: Tạ ơn Chúa
Câu gốc: Thi Thiên 77:11
Diễn giả: Mục sư Trần Văn Hoàng
Hướng dẫn: Chấp sự Nguyễn Hữu Nghĩa
1. Lời mời thờ phượng - Hướng dẫn
2. Thánh ca 26: Chúc Cho Đấng Ngồi Trên Ngôi
3. Xác quyết niềm tin: Bài Tín Điều Các Sứ Đồ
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
