import { CheckCircle2, AlertTriangle, X, Server, Globe } from "lucide-react";
import { VI } from "../i18n/vi";
import type { SystemHealth } from "../types";

interface Props {
  health: SystemHealth;
  open: boolean;
  onClose: () => void;
}

export function SystemCheckModal({ health, open, onClose }: Props) {
  if (!open) return null;

  const isLocal = health.mode === "local";
  const ai = health.ollamaInfo;
  const aiModel = ai?.model;
  const aiVision = ai?.profile?.supportsVision;
  const isCloudAi = ai?.provider === "api";
  const aiName = isCloudAi ? VI.systemCheck.items.ollama.nameCloud : VI.systemCheck.items.ollama.nameLocal;
  const aiRow = {
    key: "ai",
    ok: health.checks.ai,
    info: {
      name: aiModel ? `${aiName} (${aiModel})` : aiName,
      ok: aiVision ? VI.systemCheck.items.ollama.okVision : VI.systemCheck.items.ollama.okOcr,
      fail: isCloudAi ? VI.systemCheck.items.ollama.failCloud : VI.systemCheck.items.ollama.fail,
    },
  };
  const rows = [
    aiRow,
    { key: "db", ok: health.checks.db, info: VI.systemCheck.items.db },
    { key: "keynote", ok: health.checks.keynote, info: VI.systemCheck.items.keynote },
  ] as const;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-xl rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-paper)] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-heading-classic text-2xl font-bold">{VI.systemCheck.title}</h2>
            <p className="mt-1 text-sm text-[var(--text-muted)]">{VI.systemCheck.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 flex items-center gap-3 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-subtle)] p-3.5 text-sm">
          {isLocal ? (
            <Server className="h-5 w-5 shrink-0 text-[var(--gold-primary)]" />
          ) : (
            <Globe className="h-5 w-5 shrink-0 text-[var(--gold-primary)]" />
          )}
          <div>
            <p className="font-semibold">
              {isLocal ? VI.modes.localLabel : VI.modes.cloudLabel}
            </p>
            <p className="text-xs text-[var(--text-muted)]">
              {isLocal ? VI.modes.localHint : VI.modes.cloudHint}
            </p>
          </div>
        </div>

        <div className="mt-4 space-y-2.5">
          {rows.map((r) => (
            <div
              key={r.key}
              className="flex items-start justify-between gap-3 rounded-xl border border-[var(--border-warm)] p-3"
            >
              <div className="flex items-start gap-2.5">
                {r.ok ? (
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
                )}
                <div>
                  <p className="text-sm font-semibold">{r.info.name}</p>
                  <p className="text-xs text-[var(--text-muted)]">
                    {r.ok ? r.info.ok : r.info.fail}
                  </p>
                </div>
              </div>
              <span
                className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                  r.ok
                    ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                    : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                }`}
              >
                {r.ok ? VI.systemCheck.ready : isLocal ? VI.systemCheck.missing : VI.systemCheck.cloudOnly}
              </span>
            </div>
          ))}
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-[var(--gold-primary)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--gold-hover)]"
          >
            {VI.systemCheck.close}
          </button>
        </div>
      </div>
    </div>
  );
}
