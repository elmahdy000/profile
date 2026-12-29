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
    <section aria-label="معلومات البطولة" className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <div
            key={item.label}
            className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111D35] p-4 flex flex-col gap-2.5"
          >
            <div className="flex items-center gap-2">
              <span className="h-8 w-8 rounded-lg bg-slate-100 dark:bg-[#172541] border border-slate-200/80 dark:border-white/[0.06] text-[#2563EB] dark:text-[#60A5FA] grid place-items-center shrink-0">
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="text-xs font-medium text-slate-500 dark:text-[#94A3B8] leading-snug">
                {item.label}
              </span>
            </div>
            <div className="text-base sm:text-lg font-bold text-slate-900 dark:text-[#F8FAFC] leading-snug">
              {item.value}
            </div>
          </div>
        );
      })}
    </section>
  );
}
