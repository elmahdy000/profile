import { Award, Medal, ShieldCheck } from "lucide-react";

interface TournamentRewardsProps {
  rewardTitle: string;
  thirdPlaceEnabled: boolean;
}

export function TournamentRewards({ rewardTitle, thirdPlaceEnabled }: TournamentRewardsProps) {
  if (!rewardTitle) return null;

  return (
    <section
      aria-label="جوائز البطولة"
      className="relative overflow-hidden rounded-2xl border border-amber-500/30 dark:border-[#FFB800]/24 bg-gradient-to-l from-amber-50 via-white to-amber-50/40 dark:from-[#172541] dark:via-[#111D35] dark:to-[#0B1529] p-5 sm:p-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="h-12 w-12 rounded-2xl bg-amber-500/15 border border-amber-500/35 dark:border-[#FFB800]/30 text-amber-600 dark:text-[#FFB800] grid place-items-center shrink-0">
            <Medal className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-semibold text-amber-700 dark:text-[#FFE09A]">
              لقب ينتظر البطل
            </p>
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-[#F8FAFC] mt-0.5">
              {rewardTitle}
            </h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-700 dark:text-[#B4C2D9]">
          <span className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/20 dark:border-[#FFB800]/20 bg-white/80 dark:bg-[#060D1B]/60 px-3 py-1.5">
            <Award className="h-3.5 w-3.5 text-amber-600 dark:text-[#FFB800]" aria-hidden="true" />
            شهادة تتويج رقمية
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/20 dark:border-[#FFB800]/20 bg-white/80 dark:bg-[#060D1B]/60 px-3 py-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-amber-600 dark:text-[#FFB800]" aria-hidden="true" />
            توثيق في لوحة الشرف{thirdPlaceEnabled ? " (المراكز الثلاثة)" : ""}
          </span>
        </div>
      </div>
    </section>
  );
}
