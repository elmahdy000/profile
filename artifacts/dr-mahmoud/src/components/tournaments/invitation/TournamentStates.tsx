import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

export function TournamentSkeleton() {
  return (
    <div
      className="min-h-screen bg-slate-50 dark:bg-[#060D1B] text-slate-900 dark:text-[#F8FAFC]"
      dir="rtl"
    >
      {/* Compact Header Skeleton */}
      <div className="h-14 sm:h-16 border-b border-slate-200/80 dark:border-white/[0.08] bg-white/80 dark:bg-[#060D1B]/80 px-4 sm:px-6">
        <div className="max-w-[1200px] mx-auto h-full flex items-center justify-between">
          <div className="h-8 w-40 rounded-xl bg-slate-200 dark:bg-[#111D35] animate-pulse" />
          <div className="h-9 w-28 rounded-xl bg-slate-200 dark:bg-[#111D35] animate-pulse" />
        </div>
      </div>

      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Hero Skeleton */}
        <div className="rounded-3xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0B1529] p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-5 flex justify-center">
            <div className="h-56 w-56 sm:h-72 sm:w-72 rounded-3xl bg-slate-200 dark:bg-[#111D35] animate-pulse" />
          </div>
          <div className="lg:col-span-7 space-y-4">
            <div className="h-6 w-28 rounded-full bg-slate-200 dark:bg-[#111D35] animate-pulse mx-auto lg:mx-0" />
            <div className="h-10 w-3/4 rounded-xl bg-slate-200 dark:bg-[#111D35] animate-pulse mx-auto lg:mx-0" />
            <div className="h-5 w-2/3 rounded-lg bg-slate-200 dark:bg-[#111D35] animate-pulse mx-auto lg:mx-0" />
            <div className="flex gap-2 justify-center lg:justify-start">
              <div className="h-7 w-24 rounded-full bg-slate-200 dark:bg-[#111D35] animate-pulse" />
              <div className="h-7 w-24 rounded-full bg-slate-200 dark:bg-[#111D35] animate-pulse" />
            </div>
          </div>
        </div>

        {/* Countdown & Stats Skeleton */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-24 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111D35] animate-pulse"
            />
          ))}
        </div>
      </div>
    </div>
  );
}

export function TournamentErrorState({
  message,
  onRetry,
  onGoPlatform,
}: {
  message: string;
  onRetry?: () => void;
  onGoPlatform: () => void;
}) {
  return (
    <div
      className="min-h-screen bg-slate-50 dark:bg-[#060D1B] text-slate-900 dark:text-[#F8FAFC] grid place-items-center p-4"
      dir="rtl"
    >
      <div className="max-w-md w-full rounded-3xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111D35] p-6 sm:p-8 text-center space-y-4 shadow-xl">
        <span className="h-14 w-14 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-600 dark:text-[#FBBF24] grid place-items-center mx-auto">
          <AlertTriangle className="h-7 w-7" aria-hidden="true" />
        </span>
        <h1 className="text-xl font-bold">تعذر فتح البطولة</h1>
        <p className="text-sm text-slate-600 dark:text-[#B4C2D9] leading-relaxed">
          {message}
        </p>
        <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
          {onRetry && (
            <Button
              type="button"
              variant="outline"
              onClick={onRetry}
              className="flex-1 h-11 rounded-xl border-slate-200 dark:border-white/[0.1] font-semibold cursor-pointer"
            >
              <RefreshCw className="h-4 w-4 ml-1.5" />
              إعادة المحاولة
            </Button>
          )}
          <Button
            type="button"
            onClick={onGoPlatform}
            className="flex-1 h-11 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold cursor-pointer"
          >
            الانتقال إلى المنصة
          </Button>
        </div>
      </div>
    </div>
  );
}
