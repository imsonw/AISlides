import { useEffect, useRef, useState } from "react";
import {
  FileText,
  FileUp,
  Sparkles,
  ClipboardPaste,
  CircleHelp,
} from "lucide-react";
import { VI } from "../i18n/vi";
import { DEFAULT_TITLE, SAMPLE_WORSHIP_TEXT } from "../data/defaults";
import type { ProgramJob, ProgramType, SlideDesign, StandardItemRule } from "../types";
import { DebugLogPanel } from "./DebugLogPanel";
import { ProgramTextEditor } from "./ProgramTextEditor";
import { BibleRefInput } from "./BibleRefInput";
import {
  EMPTY_INFO,
  composeProgramText,
  liftInfo,
  readingRef,
  setReadingRef,
  tomorrowIso,
  type ProgramInfo,
} from "../utils/programInfo";

// Thứ tự ô trong form "Thông tin buổi lễ"; "reading" là ô Kinh Thánh, gắn với dòng Đọc Kinh Thánh trong Các Mục
const FORM_FIELDS = ["title", "theme", "reading", "keyVerse", "speaker", "host", "date"] as const;
const FIELD_INPUT =
  "h-9 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-white)] px-3 text-sm focus:border-[var(--gold-primary)] focus:outline-none";

type InputMode = "file" | "text";

interface Props {
  busy: boolean;
  job: ProgramJob | null;
  logText: string;
  /** null = đang kiểm tra hệ thống; false = không có AI → tắt tab File */
  aiReady: boolean | null;
  hasDb: boolean;
  standardItems: StandardItemRule[];
  onSubmit: (payload: {
    inputType: "text" | "pdf" | "image";
    text?: string;
    file?: File;
    design: SlideDesign;
  }) => void;
}

const isPdf = (f: File) =>
  /\.pdf$/i.test(f.name) || f.type === "application/pdf";
const isImage = (f: File) =>
  f.type.startsWith("image/") || /\.(heic|heif|jpe?g|png|webp)$/i.test(f.name);

// Thanh tiến trình trong nút. Không phải chờ đủ: server báo xong là chuyển sang Chặng 2 ngay.
// Tốc độ đầy theo thời gian của lần phân tích trước trên máy này (mặc định 30 giây), tối đa 95% cho tới khi xong.
const DURATION_KEY = "autoslides_analyze_ms";
const expectedMs = () => {
  const v = Number(localStorage.getItem(DURATION_KEY));
  return Number.isFinite(v) && v >= 5000 && v <= 300000 ? v : 30000;
};
function useFakeProgress(running: boolean, done: boolean) {
  const [pct, setPct] = useState(0);
  const startRef = useRef(0);
  useEffect(() => {
    if (!running) {
      if (startRef.current && done) {
        localStorage.setItem(
          DURATION_KEY,
          String(Date.now() - startRef.current),
        );
      }
      startRef.current = 0;
      setPct((p) => (p > 0 ? 100 : 0));
      const t = setTimeout(() => setPct(0), 400);
      return () => clearTimeout(t);
    }
    const start = (startRef.current = Date.now());
    const total = expectedMs();
    setPct(2);
    const id = setInterval(() => {
      const t = (Date.now() - start) / total;
      // nhanh lúc đầu, chậm dần; quá thời gian dự kiến vẫn nhích rất chậm tới tối đa 95%
      setPct(
        Math.min(
          95,
          t <= 1
            ? 2 + 88 * (1 - Math.pow(1 - t, 2))
            : 90 + 5 * (1 - Math.exp(-(t - 1))),
        ),
      );
    }, 200);
    return () => clearInterval(id);
  }, [running, done]);
  return pct;
}

export function Stage1Input({
  busy,
  job,
  logText,
  aiReady,
  hasDb,
  standardItems,
  onSubmit,
}: Props) {
  const [inputMode, setInputMode] = useState<InputMode>("file");
  const fileDisabled = aiReady === false;
  const [guideOpen, setGuideOpen] = useState(false);
  // Không có AI thì không đọc được file → chuyển sang Dán Text
  useEffect(() => {
    if (fileDisabled) setInputMode("text");
  }, [fileDisabled]);
  const [text, setText] = useState("");
  // Loại chương trình chọn trong form; Tiêu đề và Ngày điền sẵn (Tiêu đề theo Loại, Ngày = ngày mai)
  const [progType, setProgType] = useState<ProgramType>("tho-phuong");
  const freshInfo = (type: ProgramType = "tho-phuong"): ProgramInfo => ({
    ...EMPTY_INFO,
    title: DEFAULT_TITLE[type],
    date: tomorrowIso(),
  });
  const [info, setInfo] = useState<ProgramInfo>(() => freshInfo());
  /** đổi Loại: Tiêu đề đang là mặc định (hoặc trống) thì đổi theo; người dùng đã tự ghi thì giữ */
  const changeType = (t: ProgramType) => {
    setProgType(t);
    setInfo((cur) =>
      !cur.title.trim() || Object.values(DEFAULT_TITLE).includes(cur.title) ? { ...cur, title: DEFAULT_TITLE[t] } : cur
    );
  };
  /** Tiêu đề lấy từ văn bản dán vào → đoán Loại theo chữ (giống bộ phân tách: "truyền giảng", "thánh nhạc") */
  const typeFromTitle = (title?: string) =>
    title && /truyền\s*giảng|thánh\s*nhạc/i.test(title) ? "truyen-giang" : title ? "tho-phuong" : null;
  const [liftedNote, setLiftedNote] = useState(false);

  /** dán / nạp mẫu: chuyển các dòng "Chủ đề: …" lên form, ô văn bản chỉ còn các Mục */
  const liftFrom = (v: string) => {
    const { found, rest } = liftInfo(v);
    if (Object.keys(found).length === 0) return v;
    setInfo((cur) => ({ ...cur, ...found }));
    const t = typeFromTitle(found.title);
    if (t) setProgType(t);
    setLiftedNote(true);
    return rest;
  };
  const [file, setFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string>("");
  const [localError, setLocalError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pct = useFakeProgress(busy, job?.status === "done");

  const handlePickFile = (f: File | undefined) => {
    setLocalError("");
    if (!f) return;
    if (!isPdf(f) && !isImage(f)) {
      setLocalError(VI.stage1.fileTypeError);
      return;
    }
    setFile(f);
    if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
    setImagePreviewUrl(
      isImage(f) && !/\.heic|\.heif$/i.test(f.name)
        ? URL.createObjectURL(f)
        : "",
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError("");
    if (inputMode === "text") {
      if (!text.trim())
        return setLocalError("Vui lòng dán nội dung Chương trình.");
      return onSubmit({ inputType: "text", text: composeProgramText(info, text), design: "co-dien" });
    }
    if (fileDisabled) return;
    if (!file) return setLocalError(VI.stage1.fileMissing);
    // phong cách chọn ở Chặng 2 (Giao diện & ảnh nền); mặc định Cổ điển
    onSubmit({
      inputType: isPdf(file) ? "pdf" : "image",
      file,
      design: "co-dien",
    });
  };

  const tabCls = (on: boolean) =>
    `flex items-center justify-center gap-1.5 rounded-lg px-2 py-2.5 text-xs font-semibold transition sm:text-sm ${
      on
        ? "bg-[var(--bg-paper)] text-[var(--text-ink)] shadow-xs"
        : "text-[var(--text-muted)] hover:text-[var(--text-ink)]"
    }`;

  return (
    <form onSubmit={handleSubmit} className="mx-auto max-w-3xl space-y-6">
      <div className="text-center sm:text-left">
        <h2 className="font-heading-classic text-2xl font-bold sm:text-3xl">
          {VI.stage1.heading}
        </h2>
        <p className="mt-1.5 text-sm text-[var(--text-muted)]">
          {fileDisabled ? VI.stage1.subheadingNoAi : VI.stage1.subheading}
        </p>
      </div>

      <div className="rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-paper)] p-4 shadow-xs sm:p-5">
        <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[var(--bg-subtle)] p-1">
          <button
            type="button"
            disabled={busy || fileDisabled}
            onClick={() => setInputMode("file")}
            className={`${tabCls(inputMode === "file")} disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:text-[var(--text-muted)]`}
          >
            <FileUp className="h-4 w-4 shrink-0 text-[var(--gold-primary)]" />
            <span className="truncate">{VI.stage1.tabFile}</span>
            {fileDisabled && (
              <span className="shrink-0 rounded bg-[var(--bg-paper)] px-1.5 py-0.5 text-[10px] font-semibold">
                {VI.stage1.fileNeedsAi}
              </span>
            )}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => setInputMode("text")}
            className={tabCls(inputMode === "text")}
          >
            <FileText className="h-4 w-4 shrink-0 text-[var(--gold-primary)]" />
            <span className="truncate">{VI.stage1.tabText}</span>
          </button>
        </div>


        {inputMode === "file" && !fileDisabled && (
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (!busy) handlePickFile(e.dataTransfer.files?.[0]);
            }}
            onClick={() => !busy && fileInputRef.current?.click()}
            className="mt-4 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[var(--border-warm)] bg-[var(--bg-cream)] px-4 py-10 text-center transition hover:border-[var(--gold-primary)]"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,application/pdf,image/*,.heic,.heif"
              className="hidden"
              onChange={(e) => {
                handlePickFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            {imagePreviewUrl ? (
              <img
                src={imagePreviewUrl}
                alt="Tờ chương trình"
                className="mb-3 max-h-48 rounded-xl border border-[var(--border-warm)] object-contain shadow-xs"
              />
            ) : (
              <FileUp className="mb-2 h-8 w-8 text-[var(--gold-primary)]" />
            )}
            <p className="text-sm font-semibold">
              {file ? file.name : VI.stage1.fileDropLabel}
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              {file
                ? `${(file.size / 1024).toFixed(0)} KB · ${VI.stage1.fileChange}`
                : VI.stage1.fileHint}
            </p>
          </div>
        )}

        {inputMode === "text" && (
          <div className="mt-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--text-muted)]">
                Hỗ trợ copy thẳng từ Zalo / Messenger
              </span>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  aria-expanded={guideOpen}
                  aria-controls="program-format-guide"
                  onClick={() => setGuideOpen((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold hover:border-[var(--gold-primary)] ${
                    guideOpen
                      ? "border-[var(--gold-primary)] bg-[var(--bg-selected)]"
                      : "border-[var(--border-warm)] bg-[var(--bg-cream)]"
                  }`}
                >
                  <CircleHelp className="h-3.5 w-3.5 text-[var(--gold-primary)]" />
                  {VI.stage1.guide.button}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    const { found, rest } = liftInfo(SAMPLE_WORSHIP_TEXT);
                    setProgType("tho-phuong");
                    setInfo({ ...freshInfo(), ...found });
                    setText(rest);
                    setLiftedNote(false);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-warm)] bg-[var(--bg-cream)] px-2.5 py-1 text-xs font-semibold hover:border-[var(--gold-primary)]"
                >
                  <ClipboardPaste className="h-3.5 w-3.5 text-[var(--gold-primary)]" />
                  {VI.stage1.loadSample}
                </button>
              </div>
            </div>
            <fieldset className="rounded-xl border border-[var(--border-warm)] bg-[var(--bg-cream)] p-3 sm:p-3.5">
              <legend className="px-1 text-sm font-semibold">{VI.stage1.info.heading}</legend>
              <p className="-mt-1 mb-2.5 text-[11.5px] text-[var(--text-muted)]">{VI.stage1.info.hint}</p>
              <div className="mb-2.5 flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-semibold tracking-[.04em] text-[var(--text-muted)] uppercase">
                  {VI.stage1.info.typeLabel}
                </span>
                <div className="inline-flex rounded-lg bg-[var(--bg-subtle)] p-0.5">
                  {(["tho-phuong", "truyen-giang"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      disabled={busy}
                      aria-pressed={progType === t}
                      onClick={() => changeType(t)}
                      className={`rounded-md px-3 py-1 text-xs font-semibold transition ${
                        progType === t
                          ? "bg-[var(--bg-paper)] text-[var(--text-ink)] shadow-xs"
                          : "text-[var(--text-muted)] hover:text-[var(--text-ink)]"
                      }`}
                    >
                      {t === "tho-phuong" ? VI.stage2.typeWorship : VI.stage2.typeEvangelism}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {FORM_FIELDS.map((k) => {
                  const f = VI.stage1.info.fields[k];
                  return (
                    <label key={k} className={`flex flex-col gap-1 ${k === "title" ? "sm:col-span-2" : ""}`}>
                      <span className="text-[11px] font-semibold tracking-[.04em] text-[var(--text-muted)] uppercase">
                        {f.label}
                      </span>
                      {k === "reading" || k === "keyVerse" ? (
                        <BibleRefInput
                          value={k === "reading" ? readingRef(text) : info.keyVerse}
                          onChange={(v) => (k === "reading" ? setText(setReadingRef(text, v)) : setInfo({ ...info, keyVerse: v }))}
                          relatedRef={k === "keyVerse" ? readingRef(text) : undefined}
                          hasDb={hasDb}
                          disabled={busy}
                          placeholder={f.placeholder}
                          className={FIELD_INPUT}
                        />
                      ) : (
                        <input
                          type={k === "date" ? "date" : "text"}
                          disabled={busy}
                          value={info[k]}
                          onChange={(e) => setInfo({ ...info, [k]: e.target.value })}
                          placeholder={f.placeholder}
                          className={FIELD_INPUT}
                        />
                      )}
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <div className="pt-1">
              <span className="text-sm font-semibold">{VI.stage1.info.itemsHeading}</span>
              {liftedNote && <p className="mt-0.5 text-[11.5px] text-[var(--gold-primary)]">{VI.stage1.info.liftedNote}</p>}
            </div>
            <ProgramTextEditor
              value={text}
              onChange={setText}
              onPasteText={liftFrom}
              disabled={busy}
              hasDb={hasDb}
              standardItems={standardItems}
              placeholder={VI.stage1.textPlaceholder}
              guideOpen={guideOpen}
              onCloseGuide={() => setGuideOpen(false)}
            />
          </div>
        )}
      </div>

      {localError && (
        <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          {localError}
        </div>
      )}

      {/* Nút chính: khi chạy, nền vàng đầy dần từ trái sang phải */}
      <button
        type="submit"
        disabled={busy}
        aria-busy={busy}
        className="relative flex w-full items-center justify-center gap-2 overflow-hidden rounded-2xl bg-[var(--gold-primary)] px-6 py-3.5 text-base font-bold text-white shadow-md transition hover:bg-[var(--gold-hover)] disabled:cursor-progress disabled:bg-[var(--gold-primary)]/45 disabled:hover:bg-[var(--gold-primary)]/45"
      >
        {busy && (
          <span
            aria-hidden
            className="absolute inset-y-0 left-0 bg-[var(--gold-primary)] transition-[width] duration-200 ease-linear"
            style={{ width: `${pct}%` }}
          />
        )}
        <span className="relative flex items-center gap-2">
          {!busy && <Sparkles className="h-5 w-5" />}
          {busy
            ? job?.status === "queued" && job.position > 0
              ? VI.stage1.queueWaiting.replace("{pos}", String(job.position))
              : `${VI.stage1.submittingBtn} ${Math.round(pct)}%`
            : VI.stage1.submitBtn}
        </span>
      </button>

      {/* chỉ hiện nhật ký khi lỗi, để biết vì sao */}
      {job?.status === "error" && logText && (
        <DebugLogPanel logText={logText} defaultOpen={false} />
      )}
    </form>
  );
}
