import { useEffect, useRef, useState } from "react";
import { Check, Loader2, X } from "lucide-react";
import { VI, fmt } from "../i18n/vi";

export interface StepView {
  key: string;
  label: string;
  state: "pending" | "active" | "done" | "error";
  note?: string;
  ai?: boolean;
  /** thời gian đã xong (ms) */
  ms?: number | null;
}

const seconds = (ms: number) => fmt(VI.steps.seconds, { n: Math.max(1, Math.round(ms / 1000)) });

/** Số giây của bước đang chạy, đếm từ lúc trình duyệt thấy bước đó (không phụ thuộc đồng hồ máy chủ). */
function Elapsed() {
  const [ms, setMs] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const id = setInterval(() => setMs(Date.now() - start), 1000);
    return () => clearInterval(id);
  }, []);
  return ms >= 1000 ? <>{seconds(ms)}</> : null;
}

/** Danh sách các bước đang làm: xong / đang chạy / đang chờ. follow = cuộn theo khi danh sách dài thêm (Chặng 1, nằm cuối trang). */
export function StepList({ title, steps, follow = false }: { title: string; steps: StepView[]; follow?: boolean }) {
  const ref = useRef<HTMLElement>(null);
  const progress = follow ? steps.map((s) => s.state + (s.note || "")).join("|") : "";
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [progress]);
  return (
    <section ref={ref} className="scroll-mt-36 scroll-mb-4 rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-paper)] px-4 py-3.5 sm:px-5">
      <h2 className="mb-1.5 text-sm font-semibold">{title}</h2>
      <ol aria-live="polite">
        {steps.map((s) => (
          <li key={s.key} aria-current={s.state === "active" ? "step" : undefined} className="flex items-start gap-3 py-1.5">
            <span
              className={`mt-px grid h-5 w-5 shrink-0 place-items-center rounded-full ${
                s.state === "done"
                  ? "bg-[var(--gold-primary)] text-white"
                  : s.state === "error"
                    ? "bg-red-600 text-white"
                    : s.state === "active"
                      ? "text-[var(--gold-primary)]"
                      : "border border-[var(--border-strong)]"
              }`}
            >
              {s.state === "done" && <Check className="h-3 w-3" strokeWidth={3} />}
              {s.state === "error" && <X className="h-3 w-3" strokeWidth={3} />}
              {s.state === "active" && <Loader2 className="h-5 w-5 animate-spin" />}
              <span className="sr-only">{VI.steps.state[s.state]}</span>
            </span>
            <span className="min-w-0 flex-1">
              <span className={`text-sm ${s.state === "active" ? "font-semibold" : s.state === "pending" ? "text-[var(--text-muted)]" : ""}`}>
                {s.label}
              </span>
              {s.note && s.state !== "pending" && <span className="block text-[12.5px] text-[var(--text-muted)]">{s.note}</span>}
            </span>
            <span className="shrink-0 text-[12.5px] tabular-nums text-[var(--text-muted)]">
              {s.state === "active" ? <Elapsed key={s.key} /> : s.state === "done" && s.ms ? seconds(s.ms) : null}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
