import { useState, useRef } from "react";
import {
  FileText,
  FileUp,
  Camera,
  Sparkles,
  Loader2,
  ClipboardPaste,
  CheckCircle2,
} from "lucide-react";
import { VI } from "../i18n/vi";
import { SAMPLE_WORSHIP_TEXT } from "../data/defaults";
import type { ProgramJob, SlideDesign } from "../types";
import { DebugLogPanel } from "./DebugLogPanel";

type InputMode = "text" | "pdf" | "image";

interface Props {
  busy: boolean;
  job: ProgramJob | null;
  logText: string;
  onSubmit: (payload: {
    inputType: InputMode;
    text?: string;
    file?: File;
    design: SlideDesign;
  }) => void;
}

export function Stage1Input({ busy, job, logText, onSubmit }: Props) {
  const [inputMode, setInputMode] = useState<InputMode>("text");
  const [text, setText] = useState("");
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string>("");
  const [design, setDesign] = useState<SlideDesign>("co-dien");
  const [localError, setLocalError] = useState("");

  const pdfInputRef = useRef<HTMLInputElement>(null);
  const imgInputRef = useRef<HTMLInputElement>(null);

  const handlePickImage = (file: File | undefined) => {
    setLocalError("");
    if (!file) return;
    setImageFile(file);
    if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
    if (/\.heic|\.heif$/i.test(file.name)) {
      setImagePreviewUrl("");
    } else {
      setImagePreviewUrl(URL.createObjectURL(file));
    }
  };

  const handlePickPdf = (file: File | undefined) => {
    setLocalError("");
    if (!file) return;
    if (!/\.pdf$/i.test(file.name)) {
      setLocalError("Vui lòng chọn tệp định dạng .pdf");
      return;
    }
    setPdfFile(file);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError("");
    if (inputMode === "text" && !text.trim()) {
      setLocalError("Vui lòng dán nội dung Chương trình.");
      return;
    }
    if (inputMode === "pdf" && !pdfFile) {
      setLocalError("Vui lòng chọn file PDF Chương trình.");
      return;
    }
    if (inputMode === "image" && !imageFile) {
      setLocalError("Vui lòng chọn hoặc chụp ảnh tờ Chương trình.");
      return;
    }

    onSubmit({
      inputType: inputMode,
      text: inputMode === "text" ? text : undefined,
      file: inputMode === "pdf" ? pdfFile! : inputMode === "image" ? imageFile! : undefined,
      design,
    });
  };

  const stageSteps: Array<{ key: ProgramJob["status"]; label: string }> = [
    { key: "queued", label: VI.stage1.stages.queued },
    { key: "extracting", label: VI.stage1.stages.extracting },
    { key: "analyzing", label: VI.stage1.stages.analyzing },
    { key: "lookup", label: VI.stage1.stages.lookup },
  ];

  return (
    <form onSubmit={handleSubmit} className="mx-auto max-w-3xl space-y-6">
      <div className="text-center sm:text-left">
        <h2 className="font-heading-classic text-2xl font-bold sm:text-3xl">
          {VI.stage1.heading}
        </h2>
        <p className="mt-1.5 text-sm text-[var(--text-muted)]">
          {VI.stage1.subheading}
        </p>
      </div>

      {/* Input mode tabs */}
      <div className="rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-paper)] p-4 shadow-xs sm:p-5">
        <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[var(--bg-subtle)] p-1">
          <button
            type="button"
            disabled={busy}
            onClick={() => setInputMode("text")}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2.5 text-xs font-semibold transition sm:text-sm ${
              inputMode === "text"
                ? "bg-[var(--bg-paper)] text-[var(--text-ink)] shadow-xs"
                : "text-[var(--text-muted)] hover:text-[var(--text-ink)]"
            }`}
          >
            <FileText className="h-4 w-4 shrink-0 text-[var(--gold-primary)]" />
            <span className="truncate">{VI.stage1.tabText}</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => setInputMode("pdf")}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2.5 text-xs font-semibold transition sm:text-sm ${
              inputMode === "pdf"
                ? "bg-[var(--bg-paper)] text-[var(--text-ink)] shadow-xs"
                : "text-[var(--text-muted)] hover:text-[var(--text-ink)]"
            }`}
          >
            <FileUp className="h-4 w-4 shrink-0 text-[var(--gold-primary)]" />
            <span className="truncate">{VI.stage1.tabPdf}</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => setInputMode("image")}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2.5 text-xs font-semibold transition sm:text-sm ${
              inputMode === "image"
                ? "bg-[var(--bg-paper)] text-[var(--text-ink)] shadow-xs"
                : "text-[var(--text-muted)] hover:text-[var(--text-ink)]"
            }`}
          >
            <Camera className="h-4 w-4 shrink-0 text-[var(--gold-primary)]" />
            <span className="truncate">{VI.stage1.tabImage}</span>
          </button>
        </div>

        {/* Mode 1: Text */}
        {inputMode === "text" && (
          <div className="mt-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--text-muted)]">
                Hỗ trợ copy thẳng từ Zalo / Messenger
              </span>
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

        {/* Mode 2: PDF */}
        {inputMode === "pdf" && (
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              handlePickPdf(e.dataTransfer.files?.[0]);
            }}
            onClick={() => !busy && pdfInputRef.current?.click()}
            className="mt-4 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[var(--border-warm)] bg-[var(--bg-cream)] px-4 py-10 text-center transition hover:border-[var(--gold-primary)]"
          >
            <input
              ref={pdfInputRef}
              type="file"
              accept=".pdf,application/pdf"
              className="hidden"
              onChange={(e) => handlePickPdf(e.target.files?.[0])}
            />
            <FileUp className="mb-2 h-8 w-8 text-[var(--gold-primary)]" />
            <p className="text-sm font-semibold">
              {pdfFile ? pdfFile.name : VI.stage1.pdfDropLabel}
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              {pdfFile
                ? `${(pdfFile.size / 1024).toFixed(0)} KB · Bấm để chọn file khác`
                : VI.stage1.pdfHint}
            </p>
          </div>
        )}

        {/* Mode 3: Image / Camera */}
        {inputMode === "image" && (
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              handlePickImage(e.dataTransfer.files?.[0]);
            }}
            onClick={() => !busy && imgInputRef.current?.click()}
            className="mt-4 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[var(--border-warm)] bg-[var(--bg-cream)] px-4 py-8 text-center transition hover:border-[var(--gold-primary)]"
          >
            <input
              ref={imgInputRef}
              type="file"
              accept="image/*,.heic,.heif"
              className="hidden"
              onChange={(e) => handlePickImage(e.target.files?.[0])}
            />
            {imagePreviewUrl ? (
              <img
                src={imagePreviewUrl}
                alt="Tờ chương trình"
                className="mb-3 max-h-48 rounded-xl border border-[var(--border-warm)] object-contain shadow-xs"
              />
            ) : (
              <Camera className="mb-2 h-8 w-8 text-[var(--gold-primary)]" />
            )}
            <p className="text-sm font-semibold">
              {imageFile ? imageFile.name : VI.stage1.imageDropLabel}
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              {imageFile
                ? `${(imageFile.size / 1024).toFixed(0)} KB · Bấm để đổi ảnh`
                : VI.stage1.imageHint}
            </p>
          </div>
        )}
      </div>

      {/* Style selector */}
      <div className="rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-paper)] p-4 shadow-xs sm:p-5">
        <p className="mb-3 text-sm font-bold">{VI.stage1.styleTitle}</p>
        <div className="grid gap-2.5 sm:grid-cols-3">
          {(["co-dien", "hien-dai", "pha-cach"] as SlideDesign[]).map((mode) => {
            const info = VI.stage1.styles[mode];
            const active = design === mode;
            return (
              <button
                key={mode}
                type="button"
                disabled={busy}
                onClick={() => setDesign(mode)}
                className={`rounded-xl border p-3.5 text-left transition ${
                  active
                    ? "border-[var(--gold-primary)] bg-[var(--gold-soft)] ring-1 ring-[var(--gold-primary)]"
                    : "border-[var(--border-warm)] bg-[var(--bg-cream)] hover:border-[var(--gold-primary)]/60"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold">{info.name}</span>
                  {active && <CheckCircle2 className="h-4 w-4 text-[var(--gold-primary)]" />}
                </div>
                <p className="mt-1 text-xs leading-snug text-[var(--text-muted)]">
                  {info.desc}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {localError && (
        <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          {localError}
        </div>
      )}

      {/* Primary CTA */}
      <button
        type="submit"
        disabled={busy}
        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--gold-primary)] px-6 py-3.5 text-base font-bold text-white shadow-md transition hover:bg-[var(--gold-hover)] disabled:opacity-60"
      >
        {busy ? (
          <>
            <Loader2 className="h-5 w-5 animate-spin" />
            {VI.stage1.submittingBtn}
          </>
        ) : (
          <>
            <Sparkles className="h-5 w-5" />
            {VI.stage1.submitBtn}
          </>
        )}
      </button>

      {/* Live queue progress & logs */}
      {job && (
        <div className="space-y-3 rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-paper)] p-4">
          <div className="grid grid-cols-4 gap-2 text-center text-[11px] font-semibold">
            {stageSteps.map((st) => {
              const active = job.status === st.key;
              return (
                <div
                  key={st.key}
                  className={`rounded-lg px-2 py-1.5 ${
                    active
                      ? "bg-[var(--gold-primary)] text-white"
                      : "bg-[var(--bg-subtle)] text-[var(--text-muted)]"
                  }`}
                >
                  {st.label}
                </div>
              );
            })}
          </div>
          <p className="text-center text-xs font-medium text-[var(--text-ink)]">
            {job.status === "queued" && job.position > 0
              ? VI.stage1.queueWaiting.replace("{pos}", String(job.position))
              : job.message}
          </p>
          {logText && <DebugLogPanel logText={logText} defaultOpen={false} />}
        </div>
      )}
    </form>
  );
}
