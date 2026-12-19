import { useEffect, useRef, useState } from "react";
import { FileText, FileUp, Sparkles, ClipboardPaste } from "lucide-react";
import { VI } from "../i18n/vi";
import { SAMPLE_WORSHIP_TEXT } from "../data/defaults";
import type { ProgramJob, SlideDesign } from "../types";
import { DebugLogPanel } from "./DebugLogPanel";

type InputMode = "file" | "text";

interface Props {
  busy: boolean;
  job: ProgramJob | null;
  logText: string;
  onSubmit: (payload: {
    inputType: "text" | "pdf" | "image";
    text?: string;
    file?: File;
    design: SlideDesign;
  }) => void;
}

const isPdf = (f: File) => /\.pdf$/i.test(f.name) || f.type === "application/pdf";
const isImage = (f: File) => f.type.startsWith("image/") || /\.(heic|heif|jpe?g|png|webp)$/i.test(f.name);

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
        localStorage.setItem(DURATION_KEY, String(Date.now() - startRef.current));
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
      setPct(Math.min(95, t <= 1 ? 2 + 88 * (1 - Math.pow(1 - t, 2)) : 90 + 5 * (1 - Math.exp(-(t - 1)))));
    }, 200);
    return () => clearInterval(id);
  }, [running, done]);
  return pct;
}

export function Stage1Input({ busy, job, logText, onSubmit }: Props) {
  const [inputMode, setInputMode] = useState<InputMode>("file");
  const [text, setText] = useState("");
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
    setImagePreviewUrl(isImage(f) && !/\.heic|\.heif$/i.test(f.name) ? URL.createObjectURL(f) : "");
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError("");
    if (inputMode === "text") {
      if (!text.trim()) return setLocalError("Vui lòng dán nội dung Chương trình.");
      return onSubmit({ inputType: "text", text, design: "co-dien" });
    }
    if (!file) return setLocalError(VI.stage1.fileMissing);
    // phong cách chọn ở Chặng 2 (Giao diện & ảnh nền); mặc định Cổ điển
    onSubmit({ inputType: isPdf(file) ? "pdf" : "image", file, design: "co-dien" });
  };

  const tabCls = (on: boolean) =>
    `flex items-center justify-center gap-1.5 rounded-lg px-2 py-2.5 text-xs font-semibold transition sm:text-sm ${
      on ? "bg-[var(--bg-paper)] text-[var(--text-ink)] shadow-xs" : "text-[var(--text-muted)] hover:text-[var(--text-ink)]"
    }`;

  return (
    <form onSubmit={handleSubmit} className="mx-auto max-w-3xl space-y-6">
      <div className="text-center sm:text-left">
        <h2 className="font-heading-classic text-2xl font-bold sm:text-3xl">{VI.stage1.heading}</h2>
        <p className="mt-1.5 text-sm text-[var(--text-muted)]">{VI.stage1.subheading}</p>
      </div>

      <div className="rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-paper)] p-4 shadow-xs sm:p-5">
        <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[var(--bg-subtle)] p-1">
          <button type="button" disabled={busy} onClick={() => setInputMode("file")} className={tabCls(inputMode === "file")}>
            <FileUp className="h-4 w-4 shrink-0 text-[var(--gold-primary)]" />
            <span className="truncate">{VI.stage1.tabFile}</span>
          </button>
          <button type="button" disabled={busy} onClick={() => setInputMode("text")} className={tabCls(inputMode === "text")}>
            <FileText className="h-4 w-4 shrink-0 text-[var(--gold-primary)]" />
            <span className="truncate">{VI.stage1.tabText}</span>
          </button>
        </div>

        {inputMode === "file" && (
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
            <p className="text-sm font-semibold">{file ? file.name : VI.stage1.fileDropLabel}</p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              {file ? `${(file.size / 1024).toFixed(0)} KB · ${VI.stage1.fileChange}` : VI.stage1.fileHint}
            </p>
          </div>
        )}

        {inputMode === "text" && (
          <div className="mt-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--text-muted)]">Hỗ trợ copy thẳng từ Zalo / Messenger</span>
              <button
                type="button"
                disabled={busy}
                onClick={() => setText(SAMPLE_WORSHIP_TEXT)}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-warm)] bg-[var(--bg-cream)] px-2.5 py-1 text-xs font-semibold hover:border-[var(--gold-primary)]"
              >
                <ClipboardPaste className="h-3.5 w-3.5 text-[var(--gold-primary)]" />
                {VI.stage1.loadSample}
              </button>
            </div>
            <textarea
              rows={9}
              disabled={busy}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={VI.stage1.textPlaceholder}
              className="w-full rounded-xl border border-[var(--border-warm)] bg-[var(--bg-cream)] p-3.5 text-sm leading-relaxed focus:border-[var(--gold-primary)] focus:outline-none"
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
      {job?.status === "error" && logText && <DebugLogPanel logText={logText} defaultOpen={false} />}
    </form>
  );
}
