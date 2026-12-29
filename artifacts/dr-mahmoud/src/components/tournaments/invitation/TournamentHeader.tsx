import { LogIn, Trophy } from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";
import type { AuthenticatedStudent } from "./types";

interface TournamentHeaderProps {
  student: AuthenticatedStudent | null;
  authResolved: boolean;
  onLoginClick: () => void;
  onHomeClick: () => void;
}

export function TournamentHeader({
  student,
  authResolved,
  onLoginClick,
  onHomeClick,
}: TournamentHeaderProps) {
  return (
    <header className="sticky top-0 z-40 w-full h-14 sm:h-16 border-b border-slate-200/80 dark:border-white/[0.08] bg-white/85 dark:bg-[#060D1B]/85 backdrop-blur-md">
      <div className="max-w-[1200px] mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-3">
        {/* Right side: Platform logo + name */}
        <button
          type="button"
          onClick={onHomeClick}
          className="flex items-center gap-2.5 min-w-0 cursor-pointer text-right focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] rounded-lg"
        >
          <img
            src="/logo.webp"
            alt="شعار منصة د. محمود المهدي"
            width={36}
            height={36}
            className="h-8 w-8 sm:h-9 sm:w-9 rounded-lg object-cover border border-slate-200 dark:border-[#FFB800]/30 shrink-0"
          />
          <span className="text-sm sm:text-base font-bold text-slate-900 dark:text-[#F8FAFC] truncate">
            منصة د. محمود المهدي
          </span>
        </button>

        {/* Center: ساحة الأبطال (desktop/tablet) */}
        <div className="hidden md:flex items-center gap-2 px-3 py-1 rounded-full border border-amber-500/25 dark:border-[#FFB800]/24 bg-amber-50/70 dark:bg-[#111D35]/80">
          <Trophy className="h-3.5 w-3.5 text-amber-600 dark:text-[#FFB800]" aria-hidden="true" />
          <span className="text-xs font-semibold text-amber-900 dark:text-[#FFE09A]">
            ساحة الأبطال
          </span>
        </div>

        {/* Left side: Theme switcher + Auth */}
        <div className="flex items-center gap-2 shrink-0">
          <ThemeToggle className="h-9 w-9 sm:h-10 sm:w-10 rounded-xl border-slate-200 dark:border-white/[0.08] bg-slate-100/80 dark:bg-[#111D35]" />

          {!authResolved ? (
            <div className="h-9 w-24 rounded-xl bg-slate-200/70 dark:bg-[#111D35] animate-pulse" />
          ) : student ? (
            <div className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#111D35] px-2.5 py-1.5 max-w-[180px] sm:max-w-[220px]">
              {student.avatarUrl ? (
                <img
                  src={student.avatarUrl}
                  alt={student.name}
                  width={26}
                  height={26}
                  className="h-6 w-6 rounded-full object-cover shrink-0"
                />
              ) : (
                <span className="h-6 w-6 rounded-full bg-[#2563EB]/15 text-[#2563EB] dark:text-[#60A5FA] text-xs font-bold grid place-items-center shrink-0">
                  {student.name.trim().charAt(0)}
                </span>
              )}
              <span className="text-xs font-semibold text-slate-800 dark:text-[#F8FAFC] truncate">
                {student.name}
              </span>
            </div>
          ) : (
            <button
              type="button"
              onClick={onLoginClick}
              className="inline-flex items-center gap-1.5 h-9 sm:h-10 px-3 sm:px-4 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#111D35] hover:bg-slate-50 dark:hover:bg-[#172541] text-xs font-semibold text-slate-800 dark:text-[#F8FAFC] transition cursor-pointer"
            >
              <LogIn className="h-3.5 w-3.5 text-[#2563EB] dark:text-[#60A5FA]" aria-hidden="true" />
              <span>تسجيل الدخول</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
