import { useState } from "react";
import { Check, Copy, Download, Loader2, Package, Terminal } from "lucide-react";
import { VI, fmt } from "../../i18n/vi";

interface Props {
  itemCount: number;
  missingNames: string[];
  hasAnyBg: boolean;
  buildError: string;
  pptxUrl?: string;
  zipUrl?: string;
  missingReport?: string;
  logText: string;
  logOpen: boolean;
  onToggleLog: () => void;
  onFixMissing: () => void;
  onPickBg: () => void;
  onRelookup?: () => void;
  busyLookup?: boolean;
}

const ROW = "flex items-center gap-2.5 text-[13px]";
const DOT = "grid h-[22px] w-[22px] shrink-0 place-items-center rounded-full text-xs font-bold";
const SMALL_BTN =
  "h-8 shrink-0 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-paper)] px-3 text-[12.5px] font-semibold text-[var(--gold-primary)] hover:border-[var(--gold-primary)]";

export function CheckPanel({
  itemCount,
  missingNames,
  hasAnyBg,
  buildError,
  pptxUrl,
  zipUrl,
  missingReport,
  logText,
  logOpen,
  onToggleLog,
  onFixMissing,
  onPickBg,
  onRelookup,
  busyLookup,
}: Props) {
  const W = VI.ws;
  const [copied, setCopied] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(logText || "");
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // bỏ qua lỗi clipboard
    }
  };

  return (
    <div className="flex flex-col gap-2.5 rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-paper)] p-4">
      <span className="text-sm font-semibold">{W.checkTitle}</span>

      <div className={ROW}>
        <span className={`${DOT} bg-[var(--ok-bg)] text-[var(--ok-text)]`}>
          <Check className="h-3 w-3" strokeWidth={3} />
        </span>
        {fmt(W.okLine, { ok: itemCount - missingNames.length, n: itemCount })}
      </div>

      {missingNames.length > 0 && (
        <div className={ROW}>
          <span className={`${DOT} bg-[var(--warn-bg)] text-[var(--warn-text)]`}>!</span>
          <span className="flex-1">{fmt(W.missLine, { names: missingNames.join(", ") })}</span>
          {onRelookup && (
            <button type="button" disabled={busyLookup} onClick={onRelookup} className={`${SMALL_BTN} inline-flex items-center gap-1.5 disabled:opacity-50`}>
              {busyLookup && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {W.relookupDb}
            </button>
          )}
          <button type="button" onClick={onFixMissing} className={SMALL_BTN}>
            {W.fix}
          </button>
        </div>
      )}

      {!hasAnyBg && (
        <div className={ROW}>
          <span className={`${DOT} bg-[var(--neutral-bg)] text-[var(--neutral-text)]`}>i</span>
          <span className="flex-1">{W.noBgLine}</span>
          <button type="button" onClick={onPickBg} className={SMALL_BTN}>
            {W.pickBg}
          </button>
        </div>
      )}

      {buildError && (
        <div className="rounded-[10px] border border-red-300 bg-red-50 px-3 py-2 text-[12.5px] font-medium text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          {buildError}
        </div>
      )}

      {pptxUrl && (
        <div className={`${ROW} flex-wrap`}>
          <span className={`${DOT} bg-[var(--ok-bg)] text-[var(--ok-text)]`}>
            <Check className="h-3 w-3" strokeWidth={3} />
          </span>
          <span className="flex-1">{W.builtLine}</span>
          <a href={pptxUrl} className={`${SMALL_BTN} inline-flex items-center gap-1.5`}>
            <Download className="h-3.5 w-3.5" />
            {VI.stage2.downloadPptx}
          </a>
          {zipUrl && (
            <a href={zipUrl} className={`${SMALL_BTN} inline-flex items-center gap-1.5`}>
              <Package className="h-3.5 w-3.5" />
              {W.downloadZip}
            </a>
          )}
        </div>
      )}

      {missingReport && (
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => setReportOpen((o) => !o)}
            aria-expanded={reportOpen}
            className="self-start text-[12.5px] font-semibold text-[var(--text-muted)] hover:text-[var(--text-ink)]"
          >
            {reportOpen ? "▾" : "▸"} {W.missingReport}
          </button>
          {reportOpen && (
            <pre className="max-h-44 overflow-auto rounded-lg bg-[var(--bg-tint)] p-3 text-xs whitespace-pre-wrap text-[var(--text-muted)]">
              {missingReport}
            </pre>
          )}
        </div>
      )}

      <div className="flex flex-col gap-2 border-t border-[var(--border-soft)] pt-2.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleLog}
            aria-expanded={logOpen}
            className="flex h-8 items-center gap-1.5 text-[12.5px] font-semibold text-[var(--text-muted)] hover:text-[var(--text-ink)]"
          >
            <Terminal className="h-3.5 w-3.5" />
            {W.logTitle}
          </button>
          <button
            type="button"
            disabled={!logText}
            onClick={copy}
            className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-paper)] px-2.5 text-xs font-medium text-[var(--text-body)] disabled:opacity-40"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-[var(--ok-text)]" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? W.copiedLog : W.copyLog}
          </button>
        </div>
        {logOpen && (
          <pre className="max-h-72 overflow-auto rounded-lg bg-[var(--log-bg)] px-3 py-2.5 font-mono text-xs leading-relaxed whitespace-pre-wrap text-[var(--log-text)]">
            {logText || W.logEmpty}
          </pre>
        )}
      </div>
    </div>
  );
}
