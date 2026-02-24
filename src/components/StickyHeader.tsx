import type { DrawPersisted, StudentData } from "../types";
import { RefreshCw, Shuffle } from "lucide-react";

interface StickyHeaderProps {
  isCoordinator: boolean;
  hasSelectedStudent: boolean;
  studentData: StudentData;
  studentsEvaluatedCount: number;
  totalStudentsCount: number;
  drawEnabled: boolean;
  drawPersisted: DrawPersisted | null;
  onDrawQuestion: () => void;
  onResetEvaluation: () => void;
  examDurationMinutes: number;
  elapsedMs: number;
  remainingMs: number;
  isOvertime: boolean;
  isTimerRunning: boolean;
  onStartTimer: () => void;
}

export function StickyHeader({
  isCoordinator,
  hasSelectedStudent,
  studentData,
  studentsEvaluatedCount,
  totalStudentsCount,
  drawEnabled,
  drawPersisted,
  onDrawQuestion,
  onResetEvaluation,
  examDurationMinutes,
  elapsedMs,
  remainingMs,
  isOvertime,
  isTimerRunning,
  onStartTimer,
}: StickyHeaderProps) {
  if (isCoordinator || !hasSelectedStudent) return null;

  const formatMs = (ms: number) => {
    const isNegative = ms < 0;
    const totalSeconds = Math.floor(Math.abs(ms) / 1000);
    const minutes = Math.floor(totalSeconds / 60)
      .toString()
      .padStart(2, "0");
    const seconds = (totalSeconds % 60).toString().padStart(2, "0");
    const base = `${minutes}:${seconds}`;
    return isNegative ? `-${base}` : base;
  };

  const durationMs = examDurationMinutes > 0 ? examDurationMinutes * 60_000 : 0;

  const isWarning =
    durationMs > 0 &&
    !isOvertime &&
    elapsedMs >= (durationMs * 4) / 5 &&
    elapsedMs < durationMs;

  let bgClass = "from-indigo-600 to-indigo-700";
  let extraClasses = "";

  if (isOvertime) {
    bgClass = "from-red-600 to-red-700";
    extraClasses = "animate-pulse";
  } else if (isWarning) {
    bgClass = "from-orange-500 to-amber-500";
    extraClasses = "animate-pulse";
  }

  return (
    <div
      className={`sticky top-0 z-50 px-4 py-3 text-white shadow-xl print:hidden bg-gradient-to-r ${bgClass} ${extraClasses}`}
    >
      <div className="mx-auto flex w-full flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="text-xl font-black tracking-tight">
            {studentData.civilite ? `${studentData.civilite} ` : ""}
            {studentData.nom} {studentData.prenom}
          </span>
          <span className="text-sm font-semibold text-indigo-100/90">
            ({studentsEvaluatedCount}/{totalStudentsCount} évalués)
          </span>
        </div>

        <div className="flex-1 flex flex-col items-center justify-center gap-1">
          {examDurationMinutes > 0 && (
            <div className="rounded-full bg-black/40 px-6 py-2 text-3xl font-black tracking-widest shadow-sm md:text-4xl">
              ⏱ {formatMs(remainingMs)}
            </div>
          )}

          {!drawEnabled && examDurationMinutes > 0 && !isTimerRunning && (
            <button
              type="button"
              onClick={onStartTimer}
              className="rounded-full bg-white/20 px-3 py-1 text-[10px] font-bold uppercase text-white hover:bg-emerald-500"
            >
              Démarrer le chrono
            </button>
          )}
        </div>

        <div className="flex flex-col items-end gap-1">
          <div className="flex flex-wrap items-center justify-end gap-2">
            {drawEnabled && drawPersisted && (
              <div className="max-w-md max-h-40 overflow-y-auto rounded-lg bg-white/95 px-3 py-2 text-xs text-slate-900 shadow-sm">
                <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                  Question tirée
                </div>
                {drawPersisted.mode === "group" ? (
                  <div className="mt-0.5">
                    <div className="text-xs font-extrabold uppercase text-indigo-700">
                      {drawPersisted.group.title}
                    </div>
                    <ul className="mt-1 ml-4 list-disc space-y-0.5">
                      {drawPersisted.group.questions.map((q, idx) => (
                        <li key={idx} className="text-[11px] leading-snug">
                          {q}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <div className="mt-0.5 text-sm font-extrabold text-indigo-800">
                    {drawPersisted.question}
                  </div>
                )}
              </div>
            )}

            {drawEnabled && !drawPersisted && (
              <button
                type="button"
                onClick={onDrawQuestion}
                className="flex items-center gap-2 rounded-full bg-amber-400 px-4 py-2 text-sm font-extrabold uppercase text-slate-900 shadow-xl ring-2 ring-amber-300 hover:bg-amber-500 hover:ring-amber-400 transition animate-pulse"
              >
                <Shuffle size={18} /> Tirer une question
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                const ok = window.confirm(
                  "⚠️ Réinitialiser l'évaluation en cours ?\n\nToutes les notes, remarques et la signature seront effacées.",
                );
                if (ok) {
                  onResetEvaluation();
                }
              }}
              className="flex items-center gap-1 rounded-lg bg-white/20 px-3 py-1 text-xs font-bold text-white transition-colors hover:bg-red-500"
            >
              <RefreshCw size={14} /> Réinitialiser
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
