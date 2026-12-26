export type ProgramType = "tho-phuong" | "truyen-giang";
export type SlideDesign = "co-dien" | "hien-dai" | "sang-tao";
/** kiểu slide mở đầu của phong cách "sang-tao" (danh sách gốc: opening-styles.js của lõi) */
export type OpeningStyle = "minh-hoa-sang" | "hinh-bong-dem" | "cat-giay" | "mau-nuoc"
  | "vet-co" | "dong-que" | "troi-song" | "mang-cheo" | "khung-bo" | "vong-cung" | "luc-giac" | "khoi-dat" | "chuyen-sac";
export type ItemKind =
  | "item"
  | "song"
  | "scripture"
  | "reading"
  | "sermon"
  | "announcements"
  | "closing";

export type ContentSource = "manual" | "db" | "missing" | "titleOnly" | "none";

export interface SongLyrics {
  order: string[];
  sections: Record<string, string[]>;
}

export interface ScriptureVerse {
  n: number;
  text: string;
}

export interface SermonPoint {
  marker?: string;
  text: string;
  ref?: string;
}

export interface ProgramItem {
  n?: number;
  kind: ItemKind;
  title: string;
  subtitle?: string;
  label?: string;
  number?: string;
  performer?: string;
  performerRole?: string;
  person?: string;
  showPerson?: boolean;
  notes?: string;
  titleOnly?: boolean;
  // Song
  lyrics?: SongLyrics;
  pptx?: string;
  // Scripture
  ref?: string;
  version?: string;
  verses?: ScriptureVerse[];
  keyVerse?: { ref: string; text: string };
  // Reading / Closing
  content?: string;
  lines?: string[];
  text?: string;
  // Sermon
  kicker?: string;
  keyVerseText?: string;
  keyVerseRef?: string;
  points?: SermonPoint[];
  // Announcements
  announcements?: string[];
  // Optional metadata for UI tracking (Manual vs DB)
  _source?: "manual" | "db";
  _dbInfo?: string;
}

export interface ProgramPalette {
  accent?: string;
  base?: string;
  text?: string;
  ivory?: string;
  muted?: string;
  response?: string;
}

export interface Program {
  type: ProgramType;
  date: string;
  title: string;
  theme?: string;
  keyVerseRef?: string;
  speakerLabel?: string;
  speaker?: string;
  host?: string;
  design?: SlideDesign;
  openingStyle?: OpeningStyle;
  /** kiểu mở đầu do hệ thống tự chọn khi tạo chương trình; người dùng đổi kiểu thì bỏ */
  openingAuto?: { by: "ai" | "rules"; reason: string; image: "ai" | "library" | "own" | "none" };
  openingHasText?: boolean;
  palette?: ProgramPalette;
  /** dịp cho ảnh nền: trống/"auto" = tự nhận diện, "none" = không, hoặc id trong library/mua-le.yaml */
  season?: string;
  /** bảng màu tự chọn theo chủ đề / dịp (false = người dùng đã chọn tay) */
  paletteAuto?: boolean;
  /** ý thêm của người dùng cho prompt vẽ ảnh */
  imageNote?: string;
  items: ProgramItem[];
}

export interface ProgramSummary {
  id: string;
  isReference?: boolean;
  type: ProgramType;
  date: string;
  title: string;
  theme?: string;
  speaker?: string;
  host?: string;
  design?: SlideDesign;
  itemCount: number;
  bgFiles: string[];
  hasPptx?: boolean;
  hasZip?: boolean;
}

export interface ProgramDetail {
  id: string;
  isReference?: boolean;
  program: Program;
  noiDungMd?: string;
  bgFiles: string[];
  missingReport?: string;
  pptxFile?: string | null;
  zipFile?: string | null;
  previewImages?: string[];
  runLog?: string;
  localBackgroundUrls?: Record<string, string>;
}

export interface StandardItemRule {
  name: string;
  aliases?: string[];
  kind: ItemKind;
  content?: string;
  bg?: string;
  showPerson?: boolean;
  /** Không dựng slide tựa, chỉ giữ các bài hát ngay dưới mục. */
  songsOnly?: boolean;
  /** Mặc định chỉ 1 slide tựa (không chiếu lời). */
  titleOnly?: boolean;
}

export interface AiProfileInfo {
  model: string;
  family: string;
  supportsVision: boolean;
  stripThought: boolean;
  numCtx: number;
}

export interface SystemHealth {
  mode: "local" | "cloud";
  requiresAccessCode?: boolean;
  limits?: {
    maxPdfMb: number;
    maxPdfPages: number;
  };
  ollamaInfo?: {
    provider?: "local" | "api";
    ready?: boolean;
    configured?: boolean;
    hasKey?: boolean;
    baseUrl?: string;
    reason?: string;
    running: boolean;
    hasModel: boolean;
    model: string;
    profile?: AiProfileInfo;
  };
  checks: {
    db: boolean;
    ffmpeg: boolean;
    keynote: boolean;
    claude: boolean;
    sqlite3: boolean;
    ollama: boolean;
    ai: boolean;
  };
  church: {
    denomination: string;
    branch: string;
    address: string;
  };
  standardItems: StandardItemRule[];
}

/** Một bước của phiên phân tích (server/job-steps.js) */
export interface JobStep {
  id: "read" | "analyze" | "lookup" | "style" | "image";
  ai: boolean;
  state: "pending" | "active" | "done";
  note: string;
  ms: number | null;
}

export interface ProgramJob {
  steps?: JobStep[];
  id: string;
  status: "queued" | "extracting" | "analyzing" | "lookup" | "done" | "error";
  stage: string;
  position: number;
  message: string;
  error?: string | null;
  result?: {
    programId: string;
    detail: ProgramDetail;
    lookupReport?: string;
    importReport?: string;
  } | null;
}

export interface LibraryBackground {
  id: string;
  relKey: string;
  name: string;
  source: "chu-de" | "group" | "program";
  category: string;
  url: string;
  tags: string[];
  mood: string;
  side: "left" | "right" | "center";
  palette?: { accent?: string; base?: string } | null;
  sourceTheme?: string;
  reason?: string;
  suggestedPalette?: { accent: string; base: string };
}

export interface BackgroundPromptResult {
  ideaVi: string;
  promptEn: string;
  palette: { accent: string; base: string };
  season?: { id: string; name: string } | null;
}

export interface SeasonOption {
  id: string;
  name: string;
  palette?: { accent: string; base: string } | null;
}

export interface SeasonInfo {
  seasons: SeasonOption[];
  detected: { id: string; score: number; reasons: string[] } | null;
}

export interface LogEntry {
  ts: string;
  level: string;
  message: string;
  line: string;
}

export interface PdfDeckSlide {
  layout: "section" | "bullets" | "quote";
  title: string;
  subtitle?: string;
  bullets?: string[];
  quote?: string;
  source?: string;
  notes?: string;
}

export interface PdfDeck {
  title: string;
  subtitle?: string;
  slides: PdfDeckSlide[];
}

export interface PdfJob {
  id: string;
  status: "queued" | "extracting" | "summarizing" | "rendering" | "done" | "error";
  stage: string;
  position: number;
  message: string;
  currentChunk: number;
  totalChunks: number;
  error?: string | null;
  result?: {
    fileName: string;
    design: SlideDesign;
    numPages: number;
    totalChars: number;
    deck: PdfDeck;
    slideCount: number;
    pptxName: string;
    zipName: string;
    layoutWarnings: number;
    layoutErrors: number;
  } | null;
}

/** Một kết quả tìm bài trong CSDL (server/song-search.js). */
export interface DbSongHit {
  ID: number;
  So: number;
  Ten: string;
  cat: number;
  TheLoai: string;
  match: "so" | "ten" | "dau" | "chua" | "loi";
  Lines: string[];
}
