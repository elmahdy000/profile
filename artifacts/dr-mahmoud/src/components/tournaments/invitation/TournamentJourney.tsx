import { Check, Flag, Swords, Trophy, UserCheck } from "lucide-react";
import { buildTournamentStages, type PublicTournamentInfo } from "./types";

interface TournamentJourneyProps {
  tournament: PublicTournamentInfo;
  currentRoundCode?: string | null;
}

export function TournamentJourney({ tournament, currentRoundCode }: TournamentJourneyProps) {
  const stages = buildTournamentStages(tournament, currentRoundCode);

  const getStageIcon = (key: string, isLast: boolean) => {
    if (isLast || key === "crowning") return Trophy;
    if (key === "registration") return UserCheck;
    if (key === "qualifiers") return Flag;
    return Swords;
  };

  return (
    <section
      aria-label="رحلة البطولة"
      className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111D35] p-5 sm:p-6 space-y-5"
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-[#F8FAFC]">
            رحلة البطولة
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-[#94A3B8] mt-0.5">
            مراحل المنافسة الرسمية حتى منصة التتويج
          </p>
        </div>
      </div>

      {/* Desktop: Horizontal connected timeline */}
      <div className="hidden md:flex items-start justify-between gap-2 relative">
        {stages.map((stage, idx) => {
          const isLast = idx === stages.length - 1;
          const Icon = getStageIcon(stage.key, isLast);
          const isDone = stage.state === "completed";
          const isCurrent = stage.state === "current";

          return (
            <div key={stage.key} className="flex-1 flex flex-col items-center text-center relative">
              {/* Connector line */}
              {!isLast && (
                <div
                  aria-hidden="true"
                  className={`absolute top-5 right-[55%] left-[-45%] h-0.5 ${
                    isDone ? "bg-[#34D399]" : "bg-slate-200 dark:bg-white/[0.1]"
                  }`}
                />
              )}

              <div
                className={`relative z-10 h-10 w-10 rounded-full grid place-items-center border transition-colors ${
                  isLast
                    ? "bg-amber-500/15 border-[#FFB800]/50 text-amber-600 dark:text-[#FFB800]"
                    : isDone
                      ? "bg-emerald-500/15 border-[#34D399]/50 text-emerald-600 dark:text-[#34D399]"
                      : isCurrent
                        ? "bg-[#2563EB] border-[#60A5FA] text-white shadow-md"
                        : "bg-slate-100 dark:bg-[#172541] border-slate-200 dark:border-white/[0.08] text-slate-400 dark:text-[#94A3B8]"
                }`}
              >
                {isDone && !isLast ? (
                  <Check className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Icon className="h-4 w-4" aria-hidden="true" />
                )}
              </div>

              <span
                className={`mt-2.5 text-xs font-semibold leading-snug ${
                  isCurrent
                    ? "text-[#2563EB] dark:text-[#60A5FA]"
                    : isDone
                      ? "text-emerald-700 dark:text-[#34D399]"
                      : isLast
                        ? "text-amber-700 dark:text-[#FFE09A]"
                        : "text-slate-500 dark:text-[#94A3B8]"
                }`}
              >
                {stage.label}
              </span>
            </div>
          );
        })}
      </div>

      {/* Mobile: Compact vertical timeline */}
      <ol className="md:hidden space-y-3">
        {stages.map((stage, idx) => {
          const isLast = idx === stages.length - 1;
          const Icon = getStageIcon(stage.key, isLast);
          const isDone = stage.state === "completed";
          const isCurrent = stage.state === "current";

          return (
            <li key={stage.key} className="flex items-center gap-3">
              <div
                className={`h-9 w-9 rounded-full grid place-items-center border shrink-0 ${
                  isLast
                    ? "bg-amber-500/15 border-[#FFB800]/50 text-amber-600 dark:text-[#FFB800]"
                    : isDone
                      ? "bg-emerald-500/15 border-[#34D399]/50 text-emerald-600 dark:text-[#34D399]"
                      : isCurrent
                        ? "bg-[#2563EB] border-[#60A5FA] text-white"
                        : "bg-slate-100 dark:bg-[#172541] border-slate-200 dark:border-white/[0.08] text-slate-400 dark:text-[#94A3B8]"
                }`}
              >
                {isDone && !isLast ? (
                  <Check className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Icon className="h-4 w-4" aria-hidden="true" />
                )}
              </div>
              <div className="flex-1 flex items-center justify-between gap-2 border-b border-slate-100 dark:border-white/[0.06] pb-2.5">
                <span
                  className={`text-sm font-semibold ${
                    isCurrent
                      ? "text-[#2563EB] dark:text-[#60A5FA]"
                      : isDone
                        ? "text-emerald-700 dark:text-[#34D399]"
                        : "text-slate-800 dark:text-[#F8FAFC]"
                  }`}
                >
                  {stage.label}
                </span>
                <span className="text-[11px] text-slate-400 dark:text-[#94A3B8]">
                  {isDone ? "مكتملة" : isCurrent ? "المرحلة الحالية" : "قادمة"}
                </span>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
