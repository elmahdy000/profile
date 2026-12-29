import { Award, ListChecks, Network, Timer } from "lucide-react";
import type { PublicTournamentInfo } from "./types";

interface TournamentStatsProps {
  tournament: PublicTournamentInfo;
}

export function TournamentStats({ tournament }: TournamentStatsProps) {
  const items = [
    {
      icon: ListChecks,
      label: "عدد الأسئلة",
      value: `${tournament.questionsPerRound} سؤالًا`,
    },
    {
      icon: Timer,
      label: "وقت السؤال",
      value: `${tournament.perQuestionSec} ثانية`,
    },
    {
      icon: Network,
      label: "المتأهلون للنهائيات",
      value: `أفضل ${tournament.bracketSize} طالبًا`,
    },
    {
      icon: Award,
      label: "لقب البطولة",
      value: tournament.rewardTitle || "بطل البطولة",
    },
  ];

  return (
    <section
      aria-label="معلومات البطولة"
      className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111D35] overflow-hidden"
    >
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-x divide-x-reverse divide-y lg:divide-y-0 divide-slate-100 dark:divide-white/[0.08]">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.label} className="p-4 sm:p-5 flex items-center gap-3">
              <span className="h-9 w-9 rounded-xl bg-amber-500/10 border border-amber-500/20 dark:border-[#FFB800]/24 text-amber-600 dark:text-[#FFB800] grid place-items-center shrink-0">
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-[#94A3B8] truncate">
                  {item.label}
                </div>
                <div className="text-sm sm:text-base font-bold text-slate-900 dark:text-[#F8FAFC] leading-snug mt-0.5">
                  {item.value}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
