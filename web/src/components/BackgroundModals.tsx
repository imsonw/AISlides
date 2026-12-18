import { useState } from "react";
import { X, Sparkles, Copy, Check, Loader2, Palette } from "lucide-react";
import { VI } from "../i18n/vi";
import type { BackgroundPromptResult, LibraryBackground } from "../types";
import { withAccessCodeUrl } from "../services/api";

interface LibraryModalProps {
  open: boolean;
  loading: boolean;
  slotLabel: string;
  items: LibraryBackground[];
  onClose: () => void;
  onSelect: (item: LibraryBackground, applyPalette: boolean) => void;
}

export function LibraryRecommendModal({
  open,
  loading,
  slotLabel,
  items,
  onClose,
  onSelect,
}: LibraryModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 backdrop-blur-xs sm:items-center sm:p-4">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col rounded-t-2xl border border-[var(--border-warm)] bg-[var(--bg-paper)] p-4 shadow-2xl sm:rounded-2xl sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-heading-classic flex items-center gap-2 text-lg font-bold sm:text-xl">
              <Sparkles className="h-5 w-5 text-[var(--gold-primary)]" />
              {VI.stage2.libraryModalTitle}
            </h3>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              {slotLabel} · {VI.stage2.libraryModalSub}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 hover:bg-[var(--bg-subtle)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 flex-1 overflow-y-auto pr-1">
          {loading ? (
            <div className="flex flex-col items-center justify-center gap-2 py-12 text-sm text-[var(--text-muted)]">
              <Loader2 className="h-6 w-6 animate-spin text-[var(--gold-primary)]" />
              <span>AI đang quét kho ảnh và chấm điểm hợp chủ đề...</span>
            </div>
          ) : items.length === 0 ? (
            <p className="py-10 text-center text-sm text-[var(--text-muted)]">
              Thư viện chưa có ảnh nào. Hãy tải ảnh lên và bấm “{VI.stage2.saveToLibraryBtn}”.
            </p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {items.map((item) => {
                const pal = item.suggestedPalette || item.palette;
                return (
                  <div
                    key={item.relKey}
                    className="flex flex-col overflow-hidden rounded-xl border border-[var(--border-warm)] bg-[var(--bg-cream)]"
                  >
                    <div className="relative aspect-video bg-black/20">
                      <img
                        src={withAccessCodeUrl(item.url)}
                        alt={item.name}
                        className="h-full w-full object-cover"
                      />
                      <span className="absolute top-2 left-2 rounded-full bg-black/65 px-2 py-0.5 text-[10px] font-semibold text-white">
                        {item.source === "chu-de"
                          ? "Thư viện chủ đề"
                          : item.source === "program"
                            ? `Tuần cũ (${item.category})`
                            : `Nhóm: ${item.category}`}
                      </span>
                    </div>
                    <div className="flex flex-1 flex-col justify-between gap-2.5 p-3">
                      <div className="space-y-1">
                        <p className="truncate text-xs font-bold">{item.name}</p>
                        {item.reason && (
                          <p className="text-xs leading-relaxed text-[var(--text-ink)]">
                            {item.reason}
                          </p>
                        )}
                        {item.tags?.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {item.tags.slice(0, 4).map((t) => (
                              <span
                                key={t}
                                className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)]"
                              >
                                {t}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() => onSelect(item, false)}
                          className="flex-1 rounded-xl bg-[var(--gold-primary)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--gold-hover)]"
                        >
                          {VI.stage2.applyBgBtn}
                        </button>
                        {pal?.accent && (
                          <button
                            type="button"
                            onClick={() => onSelect(item, true)}
                            title={`Màu nhấn #${pal.accent}`}
                            className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-paper)] px-2.5 py-1.5 text-xs font-semibold hover:border-[var(--gold-primary)]"
                          >
                            <span
                              className="h-3 w-3 rounded-full border border-black/20"
                              style={{ backgroundColor: `#${pal.accent}` }}
                            />
                            <Palette className="h-3.5 w-3.5 text-[var(--gold-primary)]" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface PromptModalProps {
  open: boolean;
  loading: boolean;
  slotLabel: string;
  data: BackgroundPromptResult | null;
  onClose: () => void;
  onApplyPalette?: (palette: { accent: string; base: string }) => void;
}

export function PromptModal({
  open,
  loading,
  slotLabel,
  data,
  onClose,
  onApplyPalette,
}: PromptModalProps) {
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const handleCopy = async () => {
    if (!data?.promptEn) return;
    try {
      await navigator.clipboard.writeText(data.promptEn);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 backdrop-blur-xs sm:items-center sm:p-4">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-t-2xl border border-[var(--border-warm)] bg-[var(--bg-paper)] p-4 shadow-2xl sm:rounded-2xl sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-heading-classic flex items-center gap-2 text-lg font-bold sm:text-xl">
              <Sparkles className="h-5 w-5 text-[var(--gold-primary)]" />
              {VI.stage2.promptModalTitle}
            </h3>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">{slotLabel}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 hover:bg-[var(--bg-subtle)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 flex-1 space-y-4 overflow-y-auto pr-1">
          {loading ? (
            <div className="flex flex-col items-center justify-center gap-2 py-12 text-sm text-[var(--text-muted)]">
              <Loader2 className="h-6 w-6 animate-spin text-[var(--gold-primary)]" />
              <span>Đang soạn Prompt chuẩn SKILL.md...</span>
            </div>
          ) : data ? (
            <>
              <div className="rounded-xl border border-[var(--border-warm)] bg-[var(--bg-cream)] p-3.5">
                <p className="text-xs font-bold text-[var(--gold-primary)]">{VI.stage2.ideaLabel}</p>
                <p className="mt-1 text-sm leading-relaxed">{data.ideaVi}</p>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <p className="text-xs font-bold">{VI.stage2.promptLabel}</p>
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--gold-primary)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--gold-hover)]"
                  >
                    {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? VI.stage2.copiedPromptBtn : VI.stage2.copyPromptBtn}
                  </button>
                </div>
                <textarea
                  readOnly
                  rows={8}
                  value={data.promptEn}
                  className="w-full rounded-xl border border-[var(--border-warm)] bg-[var(--bg-cream)] p-3 font-mono text-xs leading-relaxed"
                />
              </div>

              {data.palette && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-subtle)] p-3 text-xs">
                  <div className="flex items-center gap-3">
                    <span className="font-semibold">Bảng màu gợi ý:</span>
                    <span className="inline-flex items-center gap-1.5 font-mono">
                      <span
                        className="h-4 w-4 rounded-full border border-black/20"
                        style={{ backgroundColor: `#${data.palette.accent}` }}
                      />
                      #{data.palette.accent}
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-mono">
                      <span
                        className="h-4 w-4 rounded-full border border-black/20"
                        style={{ backgroundColor: `#${data.palette.base}` }}
                      />
                      #{data.palette.base}
                    </span>
                  </div>
                  {onApplyPalette && (
                    <button
                      type="button"
                      onClick={() => onApplyPalette(data.palette)}
                      className="rounded-lg border border-[var(--gold-primary)] bg-[var(--bg-paper)] px-3 py-1 font-semibold text-[var(--gold-primary)] hover:bg-[var(--gold-soft)]"
                    >
                      Áp dụng màu này
                    </button>
                  )}
                </div>
              )}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
