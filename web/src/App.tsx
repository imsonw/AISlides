import { useEffect, useRef, useState } from "react";
import { Activity, Globe, Moon, Server, Sun } from "lucide-react";
import { VI } from "./i18n/vi";
import { DEFAULT_CHURCH, DEFAULT_STANDARD_ITEMS } from "./data/defaults";
import type {
  LogEntry,
  Program,
  ProgramDetail,
  ProgramJob,
  SlideDesign,
  SystemHealth,
} from "./types";
import * as api from "./services/api";
import { Stage1Input } from "./components/Stage1Input";
import { Stage2Workspace } from "./components/Stage2Workspace";
import { SystemCheckModal } from "./components/SystemCheckModal";

export function App() {
  const [dark, setDark] = useState(
    () => localStorage.getItem("autoslides_dark") === "1",
  );
  const [health, setHealth] = useState<SystemHealth>({
    mode: "cloud",
    checks: {
      db: false,
      ffmpeg: false,
      keynote: false,
      claude: false,
      sqlite3: false,
      ollama: false,
      ai: false,
    },
    church: DEFAULT_CHURCH,
    standardItems: DEFAULT_STANDARD_ITEMS,
  });
  const [healthLoaded, setHealthLoaded] = useState(false);
  const [showHealth, setShowHealth] = useState(false);
  const [needsPin, setNeedsPin] = useState(false);
  const [pinInput, setPinInput] = useState("");
  const [pinErr, setPinErr] = useState("");

  // 2-stage state
  const [stage, setStage] = useState<1 | 2>(1);
  const [submitting, setSubmitting] = useState(false);
  const [activeJob, setActiveJob] = useState<ProgramJob | null>(null);
  const [activeDetail, setActiveDetail] = useState<ProgramDetail | null>(null);
  const [draftProgram, setDraftProgram] = useState<Program | null>(null);
  const [logLines, setLogLines] = useState<string[]>([]);
  const [errorMsg, setErrorMsg] = useState("");

  const unsubRef = useRef<Array<() => void>>([]);

  const clearSubscriptions = () => {
    for (const fn of unsubRef.current) fn();
    unsubRef.current = [];
  };

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    localStorage.setItem("autoslides_dark", dark ? "1" : "0");
  }, [dark]);

  useEffect(() => () => clearSubscriptions(), []);

  useEffect(() => {
    (async () => {
      const h = await api.checkHealth();
      setHealth(h);
      setHealthLoaded(true);
      if (h.mode === "local" && h.requiresAccessCode) {
        const saved = api.getSavedAccessCode();
        const ok = saved ? await api.verifyAccessCode(saved) : false;
        if (!ok) {
          setNeedsPin(true);
          return;
        }
      }
    })();
  }, []);

  const handleVerifyPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinErr("");
    const ok = await api.verifyAccessCode(pinInput.trim());
    if (!ok) {
      setPinErr("Mã truy cập chưa đúng.");
      return;
    }
    setNeedsPin(false);
  };

  const appendLogEntry = (entry: LogEntry) => {
    setLogLines((prev) => {
      if (prev.includes(entry.line)) return prev;
      return [...prev, entry.line].slice(-400);
    });
  };

  const handleStage1Submit = async (payload: {
    inputType: "text" | "pdf" | "image";
    text?: string;
    file?: File;
    design: SlideDesign;
  }) => {
    if (health.mode !== "local") {
      setErrorMsg(
        "Chưa kết nối được máy chủ AutoSlides cục bộ (npm run server).",
      );
      return;
    }
    clearSubscriptions();
    setErrorMsg("");
    setLogLines([]);
    setSubmitting(true);
    setActiveJob(null);

    try {
      let base64: string | undefined;
      if (payload.file) {
        base64 = await api.fileToBase64(payload.file);
      }
      const job = await api.submitProgramJob({
        inputType: payload.inputType,
        text: payload.text,
        fileName: payload.file?.name,
        base64,
        design: payload.design,
      });
      setActiveJob(job);

      const unsubLogs = api.subscribeJobLogs(job.id, appendLogEntry);
      const unsubEvents = api.subscribeProgramJobEvents(
        job.id,
        (updatedJob) => {
          setActiveJob(updatedJob);
          if (updatedJob.status === "done" && updatedJob.result?.detail) {
            const det = updatedJob.result.detail;
            setActiveDetail(det);
            setDraftProgram(det.program);
            setSubmitting(false);
            setStage(2);
            window.scrollTo({ top: 0 }); // Chặng 1 đang cuộn xuống chỗ hiện các bước
            clearSubscriptions();
            // Re-subscribe to program logs channel for Stage 2 rebuilds
            const unsubProgLogs = api.subscribeProgramLogs(
              det.id,
              appendLogEntry,
            );
            unsubRef.current.push(unsubProgLogs);
          } else if (updatedJob.status === "error") {
            setErrorMsg(
              updatedJob.error ||
                updatedJob.message ||
                "Lỗi phân tích Chương trình.",
            );
            setSubmitting(false);
          }
        },
        () => {
          setSubmitting(false);
        },
      );
      unsubRef.current.push(unsubLogs, unsubEvents);
    } catch (err) {
      setErrorMsg((err as Error).message);
      setSubmitting(false);
    }
  };

  const handleResetToStage1 = () => {
    clearSubscriptions();
    setStage(1);
    setActiveJob(null);
    setActiveDetail(null);
    setDraftProgram(null);
    setLogLines([]);
    setErrorMsg("");
  };

  const logText = logLines.join("\n");

  const inStage2 = !needsPin && stage === 2 && activeDetail && draftProgram;

  // Chặng 1 luôn được giữ (chỉ ẩn) khi sang Chặng 2 → bấm quay lại vẫn còn nguyên văn bản / form / file đã nhập
  const stage2View = inStage2 && (
    <div className="min-h-screen bg-[var(--bg-cream)] text-[var(--text-ink)]">
      <Stage2Workspace
        detail={activeDetail}
        program={draftProgram}
        standardItems={health.standardItems}
        church={health.church}
        hasDb={health.checks.db}
        logText={logText}
        dark={dark}
        onChangeProgram={setDraftProgram}
        onUpdateDetail={setActiveDetail}
        onBack={handleResetToStage1}
        onOpenSystem={() => setShowHealth(true)}
        onToggleDark={() => setDark((d) => !d)}
      />
      <SystemCheckModal
        health={health}
        open={showHealth}
        onClose={() => setShowHealth(false)}
      />
    </div>
  );

  return (
    <>
      {stage2View}
      <div
        className="min-h-screen bg-[var(--bg-cream)] text-[var(--text-ink)]"
        hidden={!!inStage2}
      >
        {/* Compact Header */}
        <header className="sticky top-0 z-30 border-b border-[var(--border-warm)] bg-[var(--bg-paper)]/92 backdrop-blur-md">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <div className="flex items-center gap-2.5">
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="font-heading-classic text-lg font-bold tracking-tight sm:text-xl">
                    {VI.appName}
                  </h1>
                  {health.ollamaInfo?.model && (
                    <span className="hidden rounded-full border border-[var(--border-warm)] bg-[var(--bg-cream)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-muted)] sm:inline-block">
                      {health.ollamaInfo.model}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-[var(--text-muted)]">
                  {VI.nav.stage1Label}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowHealth(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-cream)] px-2.5 py-1.5 text-xs font-semibold hover:border-[var(--gold-primary)]"
              >
                {health.mode === "local" ? (
                  <Server className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Globe className="h-3.5 w-3.5 text-amber-600" />
                )}
                <Activity className="h-3.5 w-3.5 text-[var(--gold-primary)]" />
                <span className="hidden sm:inline">{VI.nav.systemCheck}</span>
              </button>

              <button
                type="button"
                onClick={() => setDark((d) => !d)}
                title={dark ? VI.theme.light : VI.theme.dark}
                className="rounded-xl border border-[var(--border-warm)] bg-[var(--bg-cream)] p-2 hover:border-[var(--gold-primary)]"
              >
                {dark ? (
                  <Sun className="h-4 w-4 text-[var(--gold-primary)]" />
                ) : (
                  <Moon className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>
        </header>

        {/* Main Content */}
        <main className="mx-auto max-w-5xl px-3 py-5 sm:px-6 sm:py-7">
          {errorMsg && (
            <div className="mb-5 rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
              {errorMsg}
            </div>
          )}

          {needsPin ? (
            <form
              onSubmit={handleVerifyPin}
              className="mx-auto mt-10 max-w-md space-y-4 rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-paper)] p-6 shadow-lg"
            >
              <h2 className="font-heading-classic text-xl font-bold">
                {VI.accessGate.title}
              </h2>
              <p className="text-sm text-[var(--text-muted)]">
                {VI.accessGate.desc}
              </p>
              <input
                type="password"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder={VI.accessGate.placeholder}
                className="w-full rounded-xl border border-[var(--border-warm)] bg-[var(--bg-cream)] px-3 py-2.5 text-sm"
              />
              {pinErr && (
                <p className="text-xs font-medium text-red-600">{pinErr}</p>
              )}
              <button
                type="submit"
                className="w-full rounded-xl bg-[var(--gold-primary)] py-2.5 text-sm font-semibold text-white hover:bg-[var(--gold-hover)]"
              >
                {VI.accessGate.submit}
              </button>
            </form>
          ) : (
            <Stage1Input
              busy={submitting}
              job={activeJob}
              logText={logText}
              aiReady={healthLoaded ? health.checks.ai : null}
              hasDb={health.checks.db}
              standardItems={health.standardItems}
              onSubmit={handleStage1Submit}
            />
          )}
        </main>

        <SystemCheckModal
          health={health}
          open={showHealth && !inStage2}
          onClose={() => setShowHealth(false)}
        />
      </div>
    </>
  );
}

export default App;
