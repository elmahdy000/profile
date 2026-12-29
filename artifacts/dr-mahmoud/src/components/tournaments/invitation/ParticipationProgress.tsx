import { Users } from "lucide-react";

interface ParticipationProgressProps {
  registeredCount: number;
  maxParticipants: number;
}

export function ParticipationProgress({
  registeredCount,
  maxParticipants,
}: ParticipationProgressProps) {
  const hasLimit = Number.isFinite(maxParticipants) && maxParticipants > 0;
  const pct = hasLimit
    ? Math.min(100, Math.max(0, Math.round((registeredCount / maxParticipants) * 100)))
    : 0;
  const isFull = hasLimit && registeredCount >= maxParticipants;
  const remaining = hasLimit ? Math.max(0, maxParticipants - registeredCount) : null;

  return (
    <section
      aria-label="المشاركون في البطولة"
      className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111D35] p-4 sm:p-5 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="h-8 w-8 rounded-lg bg-[#2563EB]/10 text-[#2563EB] dark:text-[#60A5FA] grid place-items-center">
            <Users className="h-4 w-4" aria-hidden="true" />
          </span>
          <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
            المشاركون في البطولة
          </h2>
        </div>

        <div className="text-xs sm:text-sm font-semibold tabular-nums">
          {hasLimit ? (
            <span className={isFull ? "text-amber-600 dark:text-[#FBBF24]" : "text-slate-700 dark:text-[#B4C2D9]"}>
              <strong className="text-slate-900 dark:text-[#F8FAFC]">{registeredCount}</strong> من{" "}
              <strong className="text-slate-900 dark:text-[#F8FAFC]">{maxParticipants}</strong> طالب
            </span>
          ) : (
            <span className="text-slate-700 dark:text-[#B4C2D9]">
              <strong className="text-slate-900 dark:text-[#F8FAFC]">{registeredCount}</strong> طالب مسجّل
            </span>
          )}
        </div>
      </div>

      {hasLimit && (
        <>
          <div
            role="progressbar"
            aria-valuenow={pct}
            aria-valuemin={0}
            aria-valuemax={100}
            className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-[#060D1B] overflow-hidden border border-slate-200/70 dark:border-white/[0.06]"
          >
            <div
              className={`h-full rounded-full transition-all duration-700 ease-out ${
                isFull ? "bg-[#FBBF24]" : "bg-[#2563EB]"
              }`}
              style={{ width: `${pct}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-[#94A3B8]">
            {isFull ? (
              <span className="font-semibold text-amber-600 dark:text-[#FBBF24]">
                اكتمل عدد المشاركين
              </span>
            ) : (
              <span>متبقي {remaining} مقعد متاح</span>
            )}
            <span className="tabular-nums" dir="ltr">
              {pct}%
            </span>
          </div>
        </>
      )}
    </section>
  );
}
