import { Fragment, useEffect, useState } from "react";
import { Clock } from "lucide-react";

interface TournamentCountdownProps {
  heading: string;
  targetIso: string;
  serverOffsetMs: number;
  onExpire?: () => void;
}

interface TimeParts {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

function splitTime(targetIso: string, serverOffsetMs: number): TimeParts {
  const nowSynced = Date.now() + serverOffsetMs;
  const diffMs = Math.max(0, new Date(targetIso).getTime() - nowSynced);
  const totalSec = Math.floor(diffMs / 1000);
  return {
    days: Math.floor(totalSec / 86400),
    hours: Math.floor((totalSec % 86400) / 3600),
    minutes: Math.floor((totalSec % 3600) / 60),
    seconds: totalSec % 60,
  };
}

export function TournamentCountdown({
  heading,
  targetIso,
  serverOffsetMs,
  onExpire,
}: TournamentCountdownProps) {
  const [parts, setParts] = useState<TimeParts>(() => splitTime(targetIso, serverOffsetMs));

  useEffect(() => {
    let expiredFired = false;
    const tick = () => {
      const next = splitTime(targetIso, serverOffsetMs);
      setParts(next);
      if (
        !expiredFired &&
        next.days === 0 &&
        next.hours === 0 &&
        next.minutes === 0 &&
        next.seconds === 0
      ) {
        expiredFired = true;
        onExpire?.();
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [targetIso, serverOffsetMs, onExpire]);

  const pad = (n: number) => String(n).padStart(2, "0");

  const units: Array<{ label: string; value: string }> = [];
  if (parts.days > 0) {
    units.push({ label: "يوم", value: pad(parts.days) });
  }
  units.push(
    { label: "ساعة", value: pad(parts.hours) },
    { label: "دقيقة", value: pad(parts.minutes) },
    { label: "ثانية", value: pad(parts.seconds) },
  );

  return (
    <section
      aria-label={heading}
      className="rounded-2xl border border-amber-500/25 dark:border-[#FFB800]/24 bg-white/95 dark:bg-[#0B1529]/90 p-4 sm:p-5 shadow-lg"
    >
      <div className="flex items-center justify-center sm:justify-start gap-2 mb-3">
        <Clock className="h-4 w-4 text-amber-600 dark:text-[#FFB800]" aria-hidden="true" />
        <h2 className="text-xs sm:text-sm font-semibold text-slate-700 dark:text-[#F8FAFC]">
          {heading}
        </h2>
      </div>

      {/* LTR sequence for numeric countdown units with subtle colon separators */}
      <div
        dir="ltr"
        aria-live="off"
        className="flex items-center justify-center gap-1.5 sm:gap-2.5"
      >
        {units.map((u, idx) => (
          <Fragment key={u.label}>
            <div className="flex-1 min-w-0 rounded-xl border border-amber-500/20 dark:border-[#FFB800]/24 bg-slate-50 dark:bg-[#111D35] px-2 py-3 sm:py-3.5 text-center">
              <div className="text-2xl sm:text-4xl font-extrabold tracking-tight tabular-nums text-amber-600 dark:text-[#FFB800] leading-none">
                {u.value}
              </div>
              <div className="mt-1.5 text-[11px] sm:text-xs font-medium text-slate-500 dark:text-[#94A3B8]">
                {u.label}
              </div>
            </div>
            {idx < units.length - 1 && (
              <span
                aria-hidden="true"
                className="text-lg sm:text-2xl font-bold text-slate-300 dark:text-white/30 pb-4 shrink-0"
              >
                :
              </span>
            )}
          </Fragment>
        ))}
      </div>
    </section>
  );
}
