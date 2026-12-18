import { useState } from "react";
import { ChevronDown, ChevronUp, Copy, Check, Terminal } from "lucide-react";
import { VI } from "../i18n/vi";

interface Props {
  logText: string;
  defaultOpen?: boolean;
}

export function DebugLogPanel({ logText, defaultOpen = false }: Props) {
  const [open, setOpen] = useState(defaultOpen);
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(logText || "");
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="overflow-hidden rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-paper)]">
      <div className="flex items-center justify-between gap-2 px-4 py-3">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="flex flex-1 items-center gap-2 text-left text-sm font-bold"
        >
          <Terminal className="h-4 w-4 text-[var(--gold-primary)]" />
          <span>{VI.stage2.debugLogTitle}</span>
          {open ? (
            <ChevronUp className="h-4 w-4 text-[var(--text-muted)]" />
          ) : (
            <ChevronDown className="h-4 w-4 text-[var(--text-muted)]" />
          )}
        </button>
        <button
          type="button"
          disabled={!logText}
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-cream)] px-3 py-1.5 text-xs font-semibold hover:border-[var(--gold-primary)] disabled:opacity-40"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? VI.stage2.copiedLogBtn : VI.stage2.copyLogBtn}
        </button>
      </div>

      {open && (
        <pre className="max-h-64 overflow-auto border-t border-[var(--border-warm)] bg-zinc-950 p-4 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-zinc-100">
          {logText || "(Chưa có nhật ký xử lý)"}
        </pre>
      )}
    </div>
  );
}
