import { useEffect, useState, useCallback } from "react";
import {
  Activity,
  ArrowUpLeft,
  Award,
  BookCheck,
  CalendarCheck2,
  CheckCircle2,
  ClipboardCheck,
  History,
  Play,
  ShieldCheck,
  Target,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { studentApi } from "@/components/kholasa/kholasa-api";

export interface StudentProgressCountersData {
  trackingStartAt: string;
  elapsedDays: number;
  isDayOne: boolean;
  overallScore: number;
  tier: "ready" | "strong" | "progressing" | "needs_attention" | "new_cycle";
  tierLabel: string;
  weights: { exams: number; homework: number; activity: number };
  homework: {
    completedCount: number;
    availableCount: number;
    completionPct: number;
    avgScore: number | null;
    nextPending: { id: number; title: string } | null;
  };
  activity: {
    activeDays: number;
    elapsedDays: number;
    consistencyPct: number;
    currentStreak: number;
    lastLoginAt: string | null;
    daysSinceLastLogin: number | null;
    heatmap14Days: Array<{ date: string; level: 0 | 1 | 2 }>;
  };
  exams: {
    completedCount: number;
    availableCount: number;
    pendingCount?: number;
    latestPendingTitle?: string | null;
    avgScore: number | null;
    bestScore: number | null;
    bestExamTitle: string | null;
    trendDelta: number | null;
    weakestLesson: string | null;
  };
  lessonPractice: {
    solvedCount: number;
    correctCount: number;
    accuracyPct: number | null;
    lastLesson: {
      materialId: number;
      unit: string;
      lesson: string;
      solvedCount: number;
    } | null;
  };
}

interface Props {
  onOpenHomework?: () => void;
  onOpenQuizzes?: () => void;
  onOpenSolvedArchive?: () => void;
  onResumeLesson?: (materialId: number) => void;
}

const CIRC = 2 * Math.PI * 42;

function PrecisionArcGauge({
  pct,
  primaryText,
  secondaryText,
  strokeClass,
  trackClass = "stroke-border",
}: {
  pct: number;
  primaryText: string;
  secondaryText: string;
  strokeClass: string;
  trackClass?: string;
}) {
  const safePct = Math.max(0, Math.min(100, pct));
  const dashOffset = CIRC * (1 - safePct / 100);
  return (
    <div className="relative w-28 h-28 flex items-center justify-center shrink-0">
      <svg className="w-28 h-28 -rotate-90" viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r="42" fill="none" strokeWidth="8" className={trackClass} />
        <circle
          cx="50"
          cy="50"
          r="42"
          fill="none"
          strokeWidth="8"
          strokeLinecap="butt"
          strokeDasharray={CIRC}
          strokeDashoffset={dashOffset}
          className={`${strokeClass} transition-all duration-700 ease-out`}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2">
        <span className="text-lg font-black tabular-nums tracking-tight text-foreground leading-none">
          {primaryText}
        </span>
        <span className="text-[10.5px] font-bold text-muted-foreground mt-1 leading-tight">
          {secondaryText}
        </span>
      </div>
    </div>
  );
}

function formatArabicDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("ar-EG", {
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

export function StudentProgressCountersCard({
  onOpenHomework,
  onOpenQuizzes,
  onOpenSolvedArchive,
  onResumeLesson,
}: Props) {
  const [data, setData] = useState<StudentProgressCountersData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const res = await studentApi<StudentProgressCountersData>(
        "/api/learning/student/progress-counters",
      );
      setData(res);
    } catch {
      // keep silent on dashboard
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const onSolved = () => void load();
    window.addEventListener("kholasa:solved-updated", onSolved);
    return () => window.removeEventListener("kholasa:solved-updated", onSolved);
  }, [load]);

  if (loading) {
    return (
      <div
        dir="rtl"
        className="rounded-2xl border border-border bg-card p-5 animate-pulse space-y-4"
      >
        <div className="h-5 w-48 rounded bg-muted" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="h-44 rounded-xl bg-muted/60" />
          <div className="h-44 rounded-xl bg-muted/60" />
          <div className="h-44 rounded-xl bg-muted/60" />
        </div>
      </div>
    );
  }

  if (!data) return null;

  const tierStyles: Record<
    StudentProgressCountersData["tier"],
    { badge: string; bar: string }
  > = {
    ready: {
      badge: "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
      bar: "bg-emerald-600 dark:bg-emerald-500",
    },
    strong: {
      badge: "border-blue-500/40 bg-blue-500/10 text-blue-600 dark:text-blue-400",
      bar: "bg-blue-600 dark:bg-blue-500",
    },
    progressing: {
      badge: "border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400",
      bar: "bg-amber-500",
    },
    needs_attention: {
      badge: "border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-400",
      bar: "bg-rose-600",
    },
    new_cycle: {
      badge: "border-primary/40 bg-primary/10 text-primary",
      bar: "bg-primary",
    },
  };

  const style = tierStyles[data.tier] || tierStyles.progressing;
  const lastLoginText =
    data.activity.daysSinceLastLogin === null
      ? "اليوم"
      : data.activity.daysSinceLastLogin === 0
        ? "نشط اليوم"
        : data.activity.daysSinceLastLogin === 1
          ? "آخر دخول: أمس"
          : `آخر دخول: منذ ${data.activity.daysSinceLastLogin} أيام`;

  const examsGaugePct =
    data.exams.completedCount > 0
      ? data.exams.avgScore ?? 100
      : data.exams.availableCount > 0
        ? 0
        : 0;

  return (
    <section
      dir="rtl"
      className="rounded-2xl border border-border bg-card shadow-sm overflow-hidden"
    >
      {/* Top Executive Header Strip */}
      <div className="px-5 py-4 border-b border-border bg-muted/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-0.5 rounded-md border border-border bg-background text-muted-foreground">
              <CalendarCheck2 className="h-3.5 w-3.5 text-primary" />
              الاحتساب منذ {formatArabicDate(data.trackingStartAt)}
            </span>
            <span
              className={`inline-flex items-center gap-1 text-[11px] font-extrabold px-2.5 py-0.5 rounded-md border ${style.badge}`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              {data.tierLabel}
            </span>
          </div>
          <h2 className="text-base sm:text-lg font-black text-foreground tracking-tight">
            مؤشر القدرة والانضباط الدراسي
          </h2>
        </div>

        <div className="flex items-center gap-4 shrink-0">
          <div className="text-left">
            <div className="text-[11px] font-bold text-muted-foreground">التقييم العام</div>
            <div className="text-3xl font-black tabular-nums text-foreground leading-none mt-0.5">
              {data.isDayOne ? "جديد" : `${data.overallScore}%`}
            </div>
          </div>
        </div>
      </div>

      {/* Precision Progress Bar */}
      <div className="px-5 pt-3.5 pb-1">
        <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-700 ${style.bar}`}
            style={{ width: `${data.isDayOne ? Math.max(8, data.activity.consistencyPct > 0 ? 15 : 0) : data.overallScore}%` }}
          />
        </div>
        <div className="flex items-center justify-between text-[10.5px] font-semibold text-muted-foreground mt-1.5">
          <span>بداية الدورة</span>
          <span>تقدّم مستمر</span>
          <span>جاهز للامتحان</span>
        </div>
      </div>

      {/* 3 Executive Precision Counters */}
      <div className="p-5 grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* 1. Homework Counter */}
        <div className="rounded-xl border border-border bg-background p-4 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-foreground">
                <BookCheck className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                عداد حل الواجب
              </div>
              <p className="text-[11px] text-muted-foreground mt-0.5">إنجاز الواجبات المتاحة</p>
            </div>
            <span className="text-[11px] font-bold tabular-nums px-2 py-0.5 rounded-md bg-muted text-foreground border border-border">
              {data.homework.avgScore !== null ? `متوسط ${data.homework.avgScore}%` : "بدون تقييم بعد"}
            </span>
          </div>

          <div className="flex items-center justify-center py-1">
            <PrecisionArcGauge
              pct={data.homework.completionPct}
              primaryText={`${data.homework.completedCount} / ${data.homework.availableCount}`}
              secondaryText={
                data.homework.availableCount > 0
                  ? `إنجاز ${data.homework.completionPct}%`
                  : "بانتظار أول واجب"
              }
              strokeClass="stroke-blue-600 dark:stroke-blue-400"
            />
          </div>

          <div className="pt-2.5 border-t border-border space-y-2">
            <div className="text-[11px] text-muted-foreground truncate">
              {data.homework.nextPending
                ? `التالي: ${data.homework.nextPending.title}`
                : data.homework.availableCount > 0
                  ? "أتممت جميع الواجبات المتاحة"
                  : "لا توجد واجبات معلقة حالياً"}
            </div>
            {onOpenHomework && (
              <button
                type="button"
                onClick={onOpenHomework}
                className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg text-xs font-bold border border-border bg-card hover:border-blue-500/50 hover:text-blue-600 dark:hover:text-blue-400 transition cursor-pointer"
              >
                <span>الانتقال للواجبات</span>
                <ArrowUpLeft className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* 2. Platform Activity & Login Counter */}
        <div className="rounded-xl border border-border bg-background p-4 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-foreground">
                <Activity className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                عداد الدخول والانتظام
              </div>
              <p className="text-[11px] text-muted-foreground mt-0.5">أيام الحضور الفعلية</p>
            </div>
            <span className="text-[11px] font-bold tabular-nums px-2 py-0.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              {data.activity.currentStreak} يوم متتالي
            </span>
          </div>

          <div className="flex items-center justify-center py-1">
            <PrecisionArcGauge
              pct={data.activity.consistencyPct}
              primaryText={`${data.activity.activeDays} يوم`}
              secondaryText={`من أصل ${data.activity.elapsedDays} يوم`}
              strokeClass="stroke-emerald-600 dark:stroke-emerald-400"
            />
          </div>

          <div className="pt-2.5 border-t border-border space-y-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-muted-foreground">سجل آخر 14 يوم</span>
              <span className="font-bold text-foreground">{lastLoginText}</span>
            </div>
            <div
              className="grid gap-1"
              style={{ gridTemplateColumns: "repeat(14, minmax(0, 1fr))" }}
              aria-label="خريطة نشاط آخر 14 يوم"
            >
              {data.activity.heatmap14Days.map((cell) => (
                <div
                  key={cell.date}
                  title={`${cell.date}: ${
                    cell.level === 2 ? "دخول + حل ومذاكرة" : cell.level === 1 ? "دخول للمنصة" : "غير نشط"
                  }`}
                  className={`h-3.5 rounded-[3px] border border-border/60 ${
                    cell.level === 2
                      ? "bg-emerald-600 dark:bg-emerald-500 border-emerald-600/40"
                      : cell.level === 1
                        ? "bg-emerald-500/35 border-emerald-500/30"
                        : "bg-muted/60"
                  }`}
                />
              ))}
            </div>
          </div>
        </div>

        {/* 3. Exams Counter (Since Start Date) with Glowing Beacon when New Exam is Available */}
        <div
          className={`relative rounded-xl border p-4 flex flex-col justify-between gap-3 transition ${
            (data.exams.pendingCount ?? 0) > 0
              ? "border-amber-500/60 bg-amber-500/[0.04] ring-1 ring-amber-500/25 shadow-sm"
              : "border-border bg-background"
          }`}
        >
          {(data.exams.pendingCount ?? 0) > 0 && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1.5 text-[11px] font-extrabold text-amber-700 dark:text-amber-300">
              <span className="inline-flex items-center gap-2 min-w-0">
                <span className="relative flex h-2.5 w-2.5 shrink-0">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-500 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-amber-500" />
                </span>
                <span className="truncate">
                  {data.exams.pendingCount === 1
                    ? "امتحان جديد متاح للحل الآن"
                    : `${data.exams.pendingCount} امتحانات جديدة متاحة الآن`}
                </span>
              </span>
            </div>
          )}

          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-foreground">
                <Target className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                عداد الاختبارات (منذ البداية)
              </div>
              <p className="text-[11px] text-muted-foreground mt-0.5">الاختبارات المنجزة في الدورة</p>
            </div>
            {data.exams.trendDelta !== null ? (
              <span
                className={`inline-flex items-center gap-1 text-[11px] font-bold tabular-nums px-2 py-0.5 rounded-md border ${
                  data.exams.trendDelta >= 0
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                    : "border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400"
                }`}
              >
                {data.exams.trendDelta >= 0 ? (
                  <TrendingUp className="h-3 w-3" />
                ) : (
                  <TrendingDown className="h-3 w-3" />
                )}
                {data.exams.trendDelta >= 0 ? `+${data.exams.trendDelta}%` : `${data.exams.trendDelta}%`}
              </span>
            ) : (
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-muted text-muted-foreground border border-border">
                {data.exams.bestScore !== null ? `أعلى درجة ${data.exams.bestScore}%` : "جاهز للبدء"}
              </span>
            )}
          </div>

          <div className="flex items-center justify-center py-1">
            <PrecisionArcGauge
              pct={examsGaugePct}
              primaryText={`${data.exams.completedCount}`}
              secondaryText={
                data.exams.avgScore !== null
                  ? `اختبار • متوسط ${data.exams.avgScore}%`
                  : "اختبار منذ البداية"
              }
              strokeClass="stroke-amber-600 dark:stroke-amber-400"
            />
          </div>

          <div className="pt-2.5 border-t border-border space-y-2">
            <div className="text-[11px] text-muted-foreground truncate">
              {data.exams.latestPendingTitle
                ? `المتاح الآن: ${data.exams.latestPendingTitle}`
                : data.exams.weakestLesson
                  ? `نقطة تركيز: ${data.exams.weakestLesson}`
                  : data.exams.bestExamTitle
                    ? `أفضل أداء: ${data.exams.bestExamTitle}`
                    : "أدِّ أول اختبار لقياس تطور مستواك"}
            </div>
            {onOpenQuizzes && (
              <button
                type="button"
                onClick={onOpenQuizzes}
                className={`w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg text-xs font-bold border transition cursor-pointer ${
                  (data.exams.pendingCount ?? 0) > 0
                    ? "border-amber-500 bg-amber-500 text-slate-950 hover:bg-amber-400 font-extrabold"
                    : "border-border bg-card hover:border-amber-500/50 hover:text-amber-600 dark:hover:text-amber-400"
                }`}
              >
                <span>{(data.exams.pendingCount ?? 0) > 0 ? "ابدأ الامتحان المتاح الآن" : "دخول الاختبارات"}</span>
                <ArrowUpLeft className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Bar: Lesson Solved Questions Archive & Instant Resume */}
      <div className="px-5 py-3 border-t border-border bg-muted/25 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="inline-flex items-center gap-1.5 font-extrabold text-foreground">
            <ClipboardCheck className="h-4 w-4 text-primary" />
            تدريبات الدروس:
          </span>
          <span className="font-bold tabular-nums text-foreground">
            {data.lessonPractice.solvedCount} سؤال محلول
          </span>
          {data.lessonPractice.accuracyPct !== null && (
            <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25">
              <CheckCircle2 className="h-3 w-3" />
              دقة {data.lessonPractice.accuracyPct}%
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {data.lessonPractice.lastLesson && onResumeLesson && (
            <button
              type="button"
              onClick={() => onResumeLesson(data.lessonPractice.lastLesson!.materialId)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold bg-primary text-primary-foreground hover:opacity-90 transition cursor-pointer"
            >
              <Play className="h-3.5 w-3.5" />
              <span>أكمل من هنا: {data.lessonPractice.lastLesson.lesson.slice(0, 32)}</span>
            </button>
          )}
          {onOpenSolvedArchive && (
            <button
              type="button"
              onClick={onOpenSolvedArchive}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border border-border bg-background hover:border-primary/50 text-foreground transition cursor-pointer"
            >
              <History className="h-3.5 w-3.5 text-primary" />
              <span>صفحة ما تم حله</span>
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
