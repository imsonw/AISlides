import {
  DEFAULT_CHURCH,
  DEFAULT_STANDARD_ITEMS,
} from "../data/defaults";
import type {
  DbSongHit,
  BackgroundPromptResult,
  SeasonInfo,
  LibraryBackground,
  LogEntry,
  Program,
  ProgramDetail,
  ProgramJob,
  SlideDesign,
  SystemHealth,
} from "../types";

const LS_ACCESS_CODE_KEY = "autoslides_access_code";

export function getSavedAccessCode(): string {
  return localStorage.getItem(LS_ACCESS_CODE_KEY) || "";
}

export function setSavedAccessCode(code: string) {
  if (code) localStorage.setItem(LS_ACCESS_CODE_KEY, code);
  else localStorage.removeItem(LS_ACCESS_CODE_KEY);
}

export function withAccessCodeUrl(url: string): string {
  const code = getSavedAccessCode();
  if (!code) return url;
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}code=${encodeURIComponent(code)}`;
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const code = getSavedAccessCode();
  const res = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(code ? { "X-Access-Code": code } : {}),
      ...(init?.headers || {}),
    },
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || data.report || data.logs || `Lỗi HTTP ${res.status}`);
  }
  return data as T;
}

export async function checkHealth(): Promise<SystemHealth> {
  try {
    const res = await fetch("/api/health", { signal: AbortSignal.timeout(2500) });
    if (res.ok) {
      const data = await res.json();
      if (data?.mode === "local") {
        return {
          mode: "local",
          requiresAccessCode: Boolean(data.requiresAccessCode),
          limits: data.limits,
          ollamaInfo: data.ai || data.ollama,
          checks: {
            db: Boolean(data.checks?.db),
            ffmpeg: Boolean(data.checks?.ffmpeg),
            keynote: Boolean(data.checks?.keynote),
            claude: Boolean(data.checks?.claude),
            sqlite3: Boolean(data.checks?.sqlite3),
            ollama: Boolean(data.checks?.ollama),
            ai: Boolean(data.checks?.ai),
          },
          church: data.config?.church || DEFAULT_CHURCH,
          standardItems: data.standardItems || DEFAULT_STANDARD_ITEMS,
        };
      }
    }
  } catch {
    // Offline / static browser mode
  }
  return {
    mode: "cloud",
    checks: { db: false, ffmpeg: false, keynote: false, claude: false, sqlite3: false, ollama: false, ai: false },
    church: DEFAULT_CHURCH,
    standardItems: DEFAULT_STANDARD_ITEMS,
  };
}

export async function verifyAccessCode(code: string): Promise<boolean> {
  const res = await fetch("/api/auth/verify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code }),
  });
  if (res.ok) {
    setSavedAccessCode(code);
    return true;
  }
  return false;
}

export async function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Không đọc được tệp đã chọn."));
    reader.readAsDataURL(file);
  });
}

// ---- Stage 1: Submit Program Intake Job ----
export async function submitProgramJob(payload: {
  inputType: "text" | "pdf" | "image";
  text?: string;
  fileName?: string;
  base64?: string;
  design: SlideDesign;
}): Promise<ProgramJob> {
  const data = await fetchJson<{ job: ProgramJob }>("/api/program-jobs", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return data.job;
}

export function subscribeProgramJobEvents(
  jobId: string,
  onJob: (job: ProgramJob) => void,
  onError?: () => void
): () => void {
  const es = new EventSource(withAccessCodeUrl(`/api/program-jobs/${encodeURIComponent(jobId)}/events`));
  es.onmessage = (ev) => {
    try {
      const parsed = JSON.parse(ev.data) as ProgramJob;
      onJob(parsed);
      if (parsed.status === "done" || parsed.status === "error") {
        es.close();
      }
    } catch {
      // ignore malformed event
    }
  };
  es.onerror = () => {
    es.close();
    if (onError) onError();
  };
  return () => es.close();
}

export function subscribeJobLogs(
  jobId: string,
  onEntry: (entry: LogEntry) => void
): () => void {
  const es = new EventSource(withAccessCodeUrl(`/api/program-jobs/${encodeURIComponent(jobId)}/logs?stream=1`));
  es.onmessage = (ev) => {
    try {
      onEntry(JSON.parse(ev.data) as LogEntry);
    } catch {
      // ignore
    }
  };
  return () => es.close();
}

export function subscribeProgramLogs(
  programId: string,
  onEntry: (entry: LogEntry) => void
): () => void {
  const es = new EventSource(withAccessCodeUrl(`/api/programs/${encodeURIComponent(programId)}/logs?stream=1`));
  es.onmessage = (ev) => {
    try {
      onEntry(JSON.parse(ev.data) as LogEntry);
    } catch {
      // ignore
    }
  };
  return () => es.close();
}

export async function getProgramLogs(programId: string): Promise<{ entries: LogEntry[]; text: string }> {
  return fetchJson<{ entries: LogEntry[]; text: string }>(
    `/api/programs/${encodeURIComponent(programId)}/logs`
  );
}

// ---- Stage 2: Program edits, CSDL lookup, Backgrounds, Rebuild ----
export async function saveProgram(id: string, program: Program): Promise<ProgramDetail> {
  return fetchJson<ProgramDetail>(`/api/programs/${encodeURIComponent(id)}`, {
    method: "PUT",
    body: JSON.stringify({ program }),
  });
}

export async function lookupDbForProgram(
  id: string,
  opts: { only?: string; so?: number; ban?: string; override?: boolean; autoImport?: boolean } = {}
) {
  return fetchJson<{ ok: boolean; report: string; importReport: string | null; detail: ProgramDetail }>(
    `/api/programs/${encodeURIComponent(id)}/lookup-db`,
    { method: "POST", body: JSON.stringify({ autoImport: true, ...opts }) }
  );
}

export async function searchSongs(q: string): Promise<DbSongHit[]> {
  const res = await fetchJson<{ results: DbSongHit[]; error?: string }>(
    `/api/db/search?type=song&q=${encodeURIComponent(q)}`
  );
  return res.results || [];
}

export async function searchDb(type: "song" | "doidap" | "bible-versions", q: string) {
  return fetchJson<{ results: Array<Record<string, unknown>>; error?: string }>(
    `/api/db/search?type=${encodeURIComponent(type)}&q=${encodeURIComponent(q)}`
  );
}

export interface BibleBook {
  TenSach: string;
  so: number;
  chapters: number;
}
export interface BibleVerseHint {
  n: number;
  text: string;
}
const chapterCache = new Map<string, Promise<BibleVerseHint[]>>();
/** Các câu của một đoạn (Bản Truyền Thống 1925) để gợi ý số câu kèm vài chữ đầu — tải một lần mỗi đoạn. */
export function getBibleChapter(book: string, chapter: number): Promise<BibleVerseHint[]> {
  const key = `${book}|${chapter}`;
  if (!chapterCache.has(key)) {
    chapterCache.set(
      key,
      fetchJson<{ results: BibleVerseHint[] }>(`/api/db/search?type=bible-chapter&q=${encodeURIComponent(key)}`)
        .then((r) => r.results || [])
        .catch(() => {
          chapterCache.delete(key);
          return [];
        })
    );
  }
  return chapterCache.get(key)!;
}

let bibleBooksCache: Promise<BibleBook[]> | null = null;
/** Danh sách 66 sách (Bản Truyền Thống 1925) kèm số đoạn — tải một lần. */
export function getBibleBooks(): Promise<BibleBook[]> {
  bibleBooksCache ||= fetchJson<{ results: BibleBook[] }>("/api/db/search?type=bible-books")
    .then((r) => r.results || [])
    .catch(() => {
      bibleBooksCache = null;
      return [];
    });
  return bibleBooksCache;
}

export async function searchDoiDap(q: string): Promise<Array<{ ID: number; So: number; Ten: string }>> {
  const res = await fetchJson<{ results: Array<{ ID: number; So: number; Ten: string }> }>(
    `/api/db/search?type=doidap&q=${encodeURIComponent(q)}`
  );
  return res.results || [];
}


export async function uploadProgramBackground(
  id: string,
  slot: string,
  dataUrl: string,
  fileName?: string
): Promise<ProgramDetail> {
  return fetchJson<ProgramDetail>(`/api/programs/${encodeURIComponent(id)}/backgrounds`, {
    method: "POST",
    body: JSON.stringify({ slot, dataUrl, fileName }),
  });
}

export async function applyLibraryBackground(
  id: string,
  slot: string,
  libraryRelKey: string
): Promise<ProgramDetail> {
  return fetchJson<ProgramDetail>(`/api/programs/${encodeURIComponent(id)}/backgrounds`, {
    method: "POST",
    body: JSON.stringify({ slot, libraryRelKey }),
  });
}

export async function removeProgramBackground(id: string, slot: string): Promise<ProgramDetail> {
  return fetchJson<ProgramDetail>(
    `/api/programs/${encodeURIComponent(id)}/backgrounds?slot=${encodeURIComponent(slot)}`,
    { method: "DELETE" }
  );
}

export async function recommendBackgrounds(params: {
  theme: string;
  slotIndex: number;
  programId?: string;
  limit?: number;
  /** false: chỉ xếp theo từ khoá chủ đề, không gọi AI (mở tức thì) */
  ai?: boolean;
}): Promise<LibraryBackground[]> {
  const data = await fetchJson<{ items: LibraryBackground[] }>("/api/backgrounds/recommend", {
    method: "POST",
    body: JSON.stringify(params),
  });
  return data.items;
}

/** Lưu ảnh vào thư viện: từ một ô của chương trình (programId + slot) hoặc ảnh tải lên (dataUrl).
 *  Server từ chối (lỗi 422) ảnh có chữ in sẵn và ảnh đã có trong thư viện. */
export async function saveBackgroundToLibrary(params: {
  programId?: string;
  slot?: string;
  dataUrl?: string;
  fileName?: string;
  category?: string;
  theme?: string;
  openingHasText?: boolean;
}): Promise<LibraryBackground> {
  const data = await fetchJson<{ item: LibraryBackground }>("/api/backgrounds/save", {
    method: "POST",
    body: JSON.stringify(params),
  });
  return data.item;
}

export async function detectSeasons(program: Program): Promise<SeasonInfo> {
  return fetchJson<SeasonInfo>("/api/seasons", { method: "POST", body: JSON.stringify({ program }) });
}

export async function generateBackgroundPrompt(params: {
  program: Program;
  programId?: string;
  slotIndex: number;
  openingHasText?: boolean;
  /** số lần "Tạo lại" trong lần mở popup này: mỗi số một biến thể cảnh / ánh sáng / góc máy */
  variant?: number;
}): Promise<BackgroundPromptResult> {
  return fetchJson<BackgroundPromptResult>("/api/backgrounds/prompt", {
    method: "POST",
    body: JSON.stringify(params),
  });
}

export async function rebuildProgram(
  id: string,
  program: Program,
  design?: SlideDesign
): Promise<{ ok: boolean; logs: string; detail: ProgramDetail }> {
  return fetchJson<{ ok: boolean; logs: string; detail: ProgramDetail }>(
    `/api/programs/${encodeURIComponent(id)}/rebuild`,
    { method: "POST", body: JSON.stringify({ program, design }) }
  );
}
