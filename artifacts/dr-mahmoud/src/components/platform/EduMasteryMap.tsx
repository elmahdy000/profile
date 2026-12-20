import { useMemo, useState } from "react";
import { BookOpen, ChevronDown, Loader2, Target, Zap } from "lucide-react";
import {
  canDrillRow,
  filterMasteryRows,
  formatMasteryPct,
  masteryStats,
  masteryTone,
  type MasteryFilter,
  type MasteryReport,
  type MasteryRow,
} from "./eduMastery";

type Props = {
  report: MasteryReport | null;
  loading?: boolean;
  error?: string;
  onRetry?: () => void;
  onStartDrill: (row: MasteryRow) => void;
  onOpenLesson?: (unit: string, lesson: string) => void;
  /** Shows fewer lessons and hides the extra summary chips. */
  compact?: boolean;
};

const FILTERS: Array<{ id: MasteryFilter; label: string }> = [
  { id: "review", label: "محتاج مراجعة" },
  { id: "all", label: "كل الدروس" },
  { id: "new", label: "لسه جديد" },
  { id: "strong", label: "متقن" },
];

export function EduMasteryMap({
  report,
  loading,
  error,
  onRetry,
  onStartDrill,
  onOpenLesson,
  compact = false,
}: Props) {
  const [filter, setFilter] = useState<MasteryFilter>("review");
  const [showAll, setShowAll] = useState(false);

  const rows = useMemo(() => (report?.rows ?? []), [report]);
  const stats = useMemo(() => masteryStats(rows), [rows]);
  const filtered = useMemo(() => filterMasteryRows(rows, filter), [rows, filter]);
  const visible = compact ? filtered.slice(0, 5) : showAll ? filtered : filtered.slice(0, 8);

  if (loading && !report) {
    return (
      <div className="rounded-2xl border border-border bg-card p-4 grid place-items-center gap-2" dir="rtl">
        <Loader2 className="h-5 w-5 animate-spin text-[#2563EB]" />
        <p className="text-xs font-bold text-muted-foreground">بقرأ مستواك في كل درس…</p>
      </div>
    );
  }

  if (error && !report) {
    return (
      <div className="rounded-2xl border border-border bg-card p-4 text-center space-y-2" dir="rtl">
        <p className="text-xs font-bold text-muted-foreground">{error}</p>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="rounded-xl border border-border bg-background px-3 py-1.5 text-[11px] font-extrabold cursor-pointer"
          >
            إعادة المحاولة
          </button>
        )}
      </div>
    );
  }

  const weekPct = report?.week ?? null;

  return (
    <section dir="rtl" aria-label="خريطة إتقانك" className="space-y-2.5">
      <div className="rounded-2xl border border-emerald-200 dark:border-emerald-500/30 bg-gradient-to-l from-emerald-50 via-teal-50/60 to-blue-50/40 dark:from-emerald-500/15 dark:via-teal-500/10 dark:to-blue-500/10 p-3 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs font-black text-emerald-800 dark:text-emerald-300">خريطة إتقانك 🗺️</p>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              كل درس بمقياس من محاور إجاباتك الحقيقية — والتدريب العلاجي بيختارلك الأسئلة اللي غلطتها.
            </p>
          </div>
          {weekPct !== null && (
            <div className="shrink-0 text-center rounded-xl bg-white/80 dark:bg-black/20 border border-white/70 px-2 py-1">
              <p className="text-sm font-black text-emerald-700 dark:text-emerald-300">{formatMasteryPct(weekPct)}</p>
              <p className="text-[9px] font-bold text-muted-foreground">متوسط الأسبوع</p>
            </div>
          )}
        </div>
        <div className={`grid ${compact ? "grid-cols-3" : "grid-cols-2 sm:grid-cols-4"} gap-1.5 text-center`}>
          <div className="rounded-xl border border-border/70 bg-background/80 px-2 py-1.5">
            <p className="text-sm font-black text-emerald-600 dark:text-emerald-400">{stats.strong}</p>
            <p className="text-[9px] font-bold text-muted-foreground">متقن</p>
          </div>
          <div className="rounded-xl border border-border/70 bg-background/80 px-2 py-1.5">
            <p className="text-sm font-black text-amber-600 dark:text-amber-400">{stats.weak}</p>
            <p className="text-[9px] font-bold text-muted-foreground">محتاج تدريب</p>
          </div>
          <div className="rounded-xl border border-border/70 bg-background/80 px-2 py-1.5">
            <p className="text-sm font-black text-slate-500 dark:text-slate-400">{stats.untouched}</p>
            <p className="text-[9px] font-bold text-muted-foreground">لسه جديد</p>
          </div>
          {!compact && (
            <div className="rounded-xl border border-border/70 bg-background/80 px-2 py-1.5">
              <p className="text-sm font-black text-[#1D4ED8] dark:text-blue-300">{stats.drillable}</p>
              <p className="text-[9px] font-bold text-muted-foreground">درس يتحدرّب</p>
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-1">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => {
              setFilter(f.id);
              setShowAll(false);
            }}
            className={`rounded-full px-2.5 py-1 text-[10px] font-extrabold border transition cursor-pointer ${
              filter === f.id
                ? "bg-[#2563EB] text-white border-[#2563EB]"
                : "bg-background text-muted-foreground border-border hover:bg-muted"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card p-4 text-center space-y-1">
          <Target className="h-5 w-5 mx-auto text-emerald-500" />
          <p className="text-xs font-black text-foreground">مفيش دروس في القسم ده</p>
          <p className="text-[11px] text-muted-foreground">جرب فلتر تاني أو ابدأ تدريب علاجي من أي درس.</p>
        </div>
      ) : (
        <div className="space-y-1.5">
          {visible.map((row) => {
            const tone = masteryTone(row.pct);
            const drillable = canDrillRow(row);
            return (
              <div
                key={row.key}
                className="rounded-2xl border border-border bg-card p-2.5 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold text-muted-foreground truncate">{row.unit}</p>
                    <p className="text-xs font-extrabold text-foreground truncate" dir="auto">
                      {row.lesson}
                    </p>
                  </div>
                  <span className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[9px] font-black ${tone.badge}`}>
                    {tone.label}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <div className="h-1.5 flex-1 rounded-full bg-muted overflow-hidden">
                    <div
                      className={`h-full rounded-full ${tone.bar}`}
                      style={{ width: `${Math.max(2, Math.min(100, Math.round(row.pct ?? 0)))}%` }}
                    />
                  </div>
                  <span className={`text-[11px] font-black tabular-nums ${tone.text}`}>
                    {formatMasteryPct(row.pct)}
                  </span>
                  <span className="text-[10px] font-bold text-muted-foreground">({row.count})</span>
                </div>

                {(row.focus || row.repeats > 0) && (
                  <p className="text-[10px] text-muted-foreground leading-snug">
                    {row.focus ? `ركز على: ${row.focus}` : ""}
                    {row.repeats > 0 ? `${row.focus ? " • " : ""}غلط ${row.repeats} مرة` : ""}
                  </p>
                )}

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    disabled={!drillable}
                    onClick={() => onStartDrill(row)}
                    title={drillable ? "ابدأ تدريب علاجي" : "مفيش أسئلة كفاية في الدرس ده لسه"}
                    className={`inline-flex items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-[11px] font-extrabold transition ${
                      drillable
                        ? "bg-[#2563EB] hover:bg-[#1D4ED8] text-white cursor-pointer"
                        : "bg-muted text-muted-foreground border border-border cursor-not-allowed opacity-70"
                    }`}
                  >
                    <Zap className="h-3 w-3" />
                    {drillable ? "تدريب علاجي" : "غير متاح"}
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenLesson?.(row.unit, row.lesson)}
                    className="inline-flex items-center justify-center gap-1 rounded-xl border border-border bg-background px-2 py-1.5 text-[11px] font-extrabold text-foreground hover:bg-muted transition cursor-pointer"
                  >
                    <BookOpen className="h-3 w-3" />
                    الزتونة
                  </button>
                </div>
              </div>
            );
          })}

          {!compact && filtered.length > visible.length && (
            <button
              type="button"
              onClick={() => setShowAll(true)}
              className="w-full inline-flex items-center justify-center gap-1 rounded-xl border border-border bg-background py-2 text-[11px] font-extrabold text-muted-foreground hover:text-foreground transition cursor-pointer"
            >
              <ChevronDown className="h-3.5 w-3.5" />
              عرض كل الدروس ({filtered.length})
            </button>
          )}
        </div>
      )}
    </section>
  );
}
