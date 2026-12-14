import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Flame,
  Loader2,
  Play,
  ShieldCheck,
  Sparkles,
  Target,
  Trophy,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { studentApi } from "@/components/kholasa/kholasa-api";

export interface StudentConceptStat {
  concept: string;
  unit?: string;
  lesson?: string;
  totalAnswered: number;
  correctCount: number;
  wrongCount: number;
  masteryPct: number;
}

export interface StudentLessonReport {
  unit: string;
  lesson: string;
  totalAnswered: number;
  correctCount: number;
  wrongCount: number;
  masteryPct: number;
  concepts: StudentConceptStat[];
}

export interface StudentLevelReportResponse {
  subject: string;
  track: "ar" | "en";
  summary: {
    totalAnswered: number;
    correctCount: number;
    wrongCount: number;
    masteryPct: number;
    avgTimeSec: number;
    totalRounds: number;
    winsCount: number;
    unresolvedMistakes: number;
    levelLabel: string;
  };
  lessons: StudentLessonReport[];
  allConcepts: StudentConceptStat[];
  nextStep: {
    recommendationText: string;
    weakestLesson: { unit: string; lesson: string; masteryPct: number } | null;
    weakConcepts: Array<{ concept: string; masteryPct: number; lesson: string }>;
  };
}

interface StudentLevelReportViewProps {
  subject: string;
  onBack: () => void;
  onStartTargetedLesson: (unit: string, lesson: string) => void;
  onOpenMistakes: () => void;
}

function isEnglishText(text?: string | null): boolean {
  if (!text) return false;
  const latin = (text.match(/[A-Za-z]/g) ?? []).length;
  const arabic = (text.match(/[\u0600-\u06FF]/g) ?? []).length;
  return latin > 0 && latin >= arabic;
}

function getMasteryTone(pct: number) {
  if (pct >= 80) {
    return {
      ring: "#16A34A",
      barBg: "bg-[#16A34A]",
      text: "text-[#15803D] dark:text-emerald-400",
      soft: "bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200/80 dark:border-emerald-500/30",
      dot: "bg-[#16A34A]",
    };
  }
  if (pct >= 60) {
    return {
      ring: "#F59E0B",
      barBg: "bg-[#F59E0B]",
      text: "text-amber-700 dark:text-amber-300",
      soft: "bg-amber-50 dark:bg-amber-500/15 border-amber-200/80 dark:border-amber-500/30",
      dot: "bg-[#F59E0B]",
    };
  }
  return {
    ring: "#EF4444",
    barBg: "bg-[#EF4444]",
    text: "text-rose-600 dark:text-rose-400",
    soft: "bg-rose-50 dark:bg-rose-500/15 border-rose-200/80 dark:border-rose-500/30",
    dot: "bg-[#EF4444]",
  };
}

function shortenLessonTitle(lesson: string): string {
  return lesson
    .replace(/^Lesson\s+(\d+-\d+)\s*:\s*/i, "$1: ")
    .replace(/^الدرس\s+الأول\s*:\s*/i, "1: ")
    .replace(/^الدرس\s+الثاني\s*:\s*/i, "2: ")
    .replace(/^الدرس\s+الثالث\s*:\s*/i, "3: ")
    .replace(/^الدرس\s+الرابع\s*:\s*/i, "4: ")
    .trim();
}

export function StudentLevelReportView({
  subject,
  onBack,
  onStartTargetedLesson,
  onOpenMistakes,
}: StudentLevelReportViewProps) {
  const [data, setData] = useState<StudentLevelReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedLessonKey, setSelectedLessonKey] = useState<string>("ALL");
  const [showAllConcepts, setShowAllConcepts] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    studentApi<StudentLevelReportResponse>(
      `/api/learning/duels/my-report?subject=${encodeURIComponent(subject || "")}`,
    )
      .then((res) => {
        if (!active) return;
        setData(res);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "تعذر تحميل تقرير مستواك حاليًا.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [subject]);

  const activeLesson = useMemo(() => {
    if (!data || selectedLessonKey === "ALL") return null;
    return data.lessons.find((l) => `${l.unit}|||${l.lesson}` === selectedLessonKey) || null;
  }, [data, selectedLessonKey]);

  const displayStats = useMemo(() => {
    if (!data) {
      return {
        masteryPct: 0,
        correctCount: 0,
        wrongCount: 0,
        totalAnswered: 0,
        concepts: [] as StudentConceptStat[],
        recommendationText: "",
        targetLesson: null as { unit: string; lesson: string; masteryPct: number } | null,
      };
    }

    if (activeLesson) {
      const weak = [...activeLesson.concepts]
        .filter((c) => c.masteryPct < 80)
        .sort((a, b) => a.masteryPct - b.masteryPct || b.wrongCount - a.wrongCount);
      let rec = "عاش يا بطل! مستواك ممتاز في كل مفاهيم الدرس ده — جرّب درس تاني أو تحدّى زمايلك لايف!";
      if (weak.length >= 2) {
        rec = `محتاج تراجع «${weak[0].concept}» و«${weak[1].concept}»، وبعدها تدخل تحدي مخصص للدرس ده عشان تقفّل النقط دي.`;
      } else if (weak.length === 1) {
        rec = `قربت تقفّل الدرس! راجع «${weak[0].concept}»، وبعدها ادخل تحدي سريع تتأكد إنك أتقنتها 100%.`;
      }
      return {
        masteryPct: activeLesson.masteryPct,
        correctCount: activeLesson.correctCount,
        wrongCount: activeLesson.wrongCount,
        totalAnswered: activeLesson.totalAnswered,
        concepts: activeLesson.concepts,
        recommendationText: rec,
        targetLesson: {
          unit: activeLesson.unit,
          lesson: activeLesson.lesson,
          masteryPct: activeLesson.masteryPct,
        },
      };
    }

    return {
      masteryPct: data.summary.masteryPct,
      correctCount: data.summary.correctCount,
      wrongCount: data.summary.wrongCount,
      totalAnswered: data.summary.totalAnswered,
      concepts: data.allConcepts,
      recommendationText: data.nextStep.recommendationText,
      targetLesson: data.nextStep.weakestLesson,
    };
  }, [data, activeLesson]);

  const tone = getMasteryTone(displayStats.masteryPct);
  const ringRadius = 46;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - Math.min(100, Math.max(0, displayStats.masteryPct)) / 100);
  const visibleConcepts = showAllConcepts ? displayStats.concepts : displayStats.concepts.slice(0, 8);

  return (
    <motion.div
      dir="rtl"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
      className="max-w-3xl mx-auto space-y-4 pb-8"
    >
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-muted-foreground hover:text-foreground transition cursor-pointer"
        >
          <ArrowRight className="h-4 w-4" />
          رجوع لساحة الألعاب
        </button>
        {data && data.summary.totalAnswered > 0 && (
          <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-extrabold ${tone.soft} ${tone.text}`}>
            <Sparkles className="h-3.5 w-3.5" />
            {data.summary.levelLabel}
          </span>
        )}
      </div>

      {loading ? (
        <div className="rounded-3xl border border-border/70 bg-card p-12 flex flex-col items-center justify-center gap-3 text-center">
          <Loader2 className="h-8 w-8 animate-spin text-[#2563EB]" />
          <p className="text-sm font-bold text-muted-foreground">جاري تحليل مستواك ومفاهيم الدروس...</p>
        </div>
      ) : error ? (
        <div className="rounded-3xl border border-rose-200 dark:border-rose-500/30 bg-rose-50/70 dark:bg-rose-500/10 p-6 text-center space-y-3">
          <p className="text-sm font-bold text-rose-700 dark:text-rose-300">{error}</p>
          <Button size="sm" variant="outline" onClick={onBack} className="rounded-xl">
            العودة لساحة الألعاب
          </Button>
        </div>
      ) : !data || data.summary.totalAnswered === 0 ? (
        <div className="rounded-3xl border border-border/70 bg-card p-8 sm:p-10 text-center space-y-4 shadow-xs">
          <div className="mx-auto h-14 w-14 rounded-2xl bg-[#EFF6FF] dark:bg-[#2563EB]/20 text-[#2563EB] grid place-items-center">
            <BarChart3 className="h-7 w-7" />
          </div>
          <div className="space-y-1.5 max-w-md mx-auto">
            <h2 className="text-lg font-black text-foreground">تقرير مستواك هيتفتح بعد أول جولة!</h2>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              العب أي جولة في ساحة الألعاب (فردي، 3 قلوب، أو 1 ضد 1) وهنطلعلك هنا تحليل كامل لنسبة إتقانك في كل مفهوم وخطوة المراجعة الأنسب ليك.
            </p>
          </div>
          <Button
            onClick={onBack}
            className="rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold px-6"
          >
            ابدأ أول جولة دلوقتي
          </Button>
        </div>
      ) : (
        <div className="rounded-3xl border border-border/70 bg-card shadow-sm overflow-hidden">
          {/* Section 1: Main Level Report Card (Matching Clean Editorial Ring Style) */}
          <div className="p-5 sm:p-7 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
              <div className="space-y-1.5">
                <h2 className="text-xl sm:text-2xl font-black tracking-tight text-foreground">
                  تقرير مستواك
                </h2>
                <p className="text-xs sm:text-sm text-muted-foreground">
                  {activeLesson
                    ? `تحليل أدائك التفصيلي في: ${activeLesson.lesson}`
                    : "تحليل شامل لأدائك ومستوى إتقانك عبر كل الدروس اللي لعبتها"}
                </p>
              </div>

              {/* Circular Mastery Ring + Correct / Wrong summary */}
              <div className="flex items-center gap-4 sm:gap-5 self-start sm:self-auto">
                <div className="text-right space-y-1">
                  <p className="text-sm sm:text-base font-extrabold text-foreground">أداء الطالب</p>
                  <p className="text-xs sm:text-sm font-bold text-[#16A34A] dark:text-emerald-400 flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    {displayStats.correctCount} إجابة صحيحة
                  </p>
                  <p className="text-xs sm:text-sm font-bold text-[#EF4444] dark:text-rose-400 flex items-center gap-1.5">
                    <XCircle className="h-3.5 w-3.5 shrink-0" />
                    {displayStats.wrongCount} إجابة خاطئة
                  </p>
                </div>

                {/* Animated SVG Donut Ring */}
                <div className="relative h-28 w-28 shrink-0">
                  <svg className="h-28 w-28 -rotate-90" viewBox="0 0 112 112" aria-label={`نسبة الإتقان ${displayStats.masteryPct}%`}>
                    <circle
                      cx="56"
                      cy="56"
                      r={ringRadius}
                      fill="none"
                      stroke="currentColor"
                      className="text-muted/40"
                      strokeWidth="10"
                    />
                    <motion.circle
                      cx="56"
                      cy="56"
                      r={ringRadius}
                      fill="none"
                      stroke={tone.ring}
                      strokeWidth="10"
                      strokeLinecap="round"
                      strokeDasharray={ringCircumference}
                      initial={{ strokeDashoffset: ringCircumference }}
                      animate={{ strokeDashoffset: ringOffset }}
                      transition={{ duration: 0.7, ease: "easeOut" }}
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-2xl font-black text-foreground leading-none">
                      {displayStats.masteryPct}%
                    </span>
                    <span className="text-[11px] font-bold text-muted-foreground mt-1">
                      الإتقان
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Compact Activity Pills */}
            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-2xl bg-muted/40 border border-border/50 px-3 py-2.5 flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-xl bg-blue-500/10 text-[#2563EB] grid place-items-center shrink-0">
                  <Flame className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] text-muted-foreground font-semibold">جولات مكتملة</p>
                  <p className="text-sm font-black text-foreground">{data.summary.totalRounds}</p>
                </div>
              </div>
              <div className="rounded-2xl bg-muted/40 border border-border/50 px-3 py-2.5 flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-xl bg-amber-500/10 text-amber-600 grid place-items-center shrink-0">
                  <Clock className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] text-muted-foreground font-semibold">متوسط السرعة</p>
                  <p className="text-sm font-black text-foreground">
                    {data.summary.avgTimeSec > 0 ? `${data.summary.avgTimeSec} ث` : "—"}
                  </p>
                </div>
              </div>
              <div className="rounded-2xl bg-muted/40 border border-border/50 px-3 py-2.5 flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-xl bg-emerald-500/10 text-emerald-600 grid place-items-center shrink-0">
                  <Trophy className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] text-muted-foreground font-semibold">انتصارات</p>
                  <p className="text-sm font-black text-foreground">{data.summary.winsCount}</p>
                </div>
              </div>
            </div>

            {/* Lesson Filter Strip (when student played 1+ lessons) */}
            {data.lessons.length > 0 && (
              <div className="space-y-2 pt-1">
                <p className="text-xs font-extrabold text-muted-foreground flex items-center gap-1.5">
                  <BookOpen className="h-3.5 w-3.5" />
                  اختر درس عشان تشوف تحليل مفاهيمه:
                </p>
                <div className="flex items-center gap-2 overflow-x-auto pb-1.5 no-scrollbar">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedLessonKey("ALL");
                      setShowAllConcepts(false);
                    }}
                    className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-extrabold border transition cursor-pointer ${
                      selectedLessonKey === "ALL"
                        ? "bg-[#2563EB] text-white border-[#2563EB] shadow-xs"
                        : "bg-background text-foreground border-border hover:bg-muted/60"
                    }`}
                  >
                    المنهج كله ({data.summary.totalAnswered})
                  </button>
                  {data.lessons.map((l) => {
                    const key = `${l.unit}|||${l.lesson}`;
                    const lTone = getMasteryTone(l.masteryPct);
                    const isSelected = selectedLessonKey === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => {
                          setSelectedLessonKey(key);
                          setShowAllConcepts(false);
                        }}
                        className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold border transition cursor-pointer ${
                          isSelected
                            ? "bg-[#2563EB] text-white border-[#2563EB] shadow-xs"
                            : "bg-background text-foreground border-border hover:bg-muted/60"
                        }`}
                      >
                        <span className={`h-2 w-2 rounded-full ${isSelected ? "bg-white" : lTone.dot}`} />
                        <span dir={isEnglishText(l.lesson) ? "ltr" : "rtl"} className="max-w-[200px] truncate">
                          {shortenLessonTitle(l.lesson)}
                        </span>
                        <span className={`text-[11px] font-black ${isSelected ? "text-white/90" : "text-muted-foreground"}`}>
                          {l.masteryPct}%
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="border-t border-border/70" />

          {/* Section 2: Concept Mastery Bars («مستواك في مفاهيم الدرس») */}
          <div className="p-5 sm:p-7 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base sm:text-lg font-black text-foreground">
                {activeLesson ? "مستواك في مفاهيم الدرس" : "مستواك في مفاهيم المنهج"}
              </h3>
              <span className="text-xs font-bold text-muted-foreground">
                {displayStats.concepts.length} مفهوم
              </span>
            </div>

            {displayStats.concepts.length === 0 ? (
              <p className="text-xs text-muted-foreground py-3">
                العب أسئلة أكتر في الدرس ده عشان يظهر تحليل كل مفهوم بالتفصيل.
              </p>
            ) : (
              <div className="space-y-4">
                {visibleConcepts.map((item, idx) => {
                  const cTone = getMasteryTone(item.masteryPct);
                  const isEn = isEnglishText(item.concept);
                  return (
                    <div key={`${item.concept}-${idx}`} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0 flex items-center gap-2">
                          <span
                            dir={isEn ? "ltr" : "rtl"}
                            className="text-xs sm:text-sm font-bold text-foreground truncate"
                          >
                            {item.concept}
                          </span>
                          <span className="shrink-0 text-[11px] font-semibold text-muted-foreground">
                            ({item.correctCount}/{item.totalAnswered})
                          </span>
                        </div>
                        <span className="shrink-0 text-xs sm:text-sm font-black text-foreground tabular-nums">
                          {item.masteryPct}%
                        </span>
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-muted/60 overflow-hidden">
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${Math.max(4, item.masteryPct)}%` }}
                          transition={{ duration: 0.55, delay: Math.min(idx * 0.04, 0.3), ease: "easeOut" }}
                          className={`h-full rounded-full ${cTone.barBg}`}
                        />
                      </div>
                    </div>
                  );
                })}

                {displayStats.concepts.length > 8 && (
                  <button
                    type="button"
                    onClick={() => setShowAllConcepts((v) => !v)}
                    className="w-full pt-1 inline-flex items-center justify-center gap-1.5 text-xs font-extrabold text-[#2563EB] hover:underline cursor-pointer"
                  >
                    {showAllConcepts ? (
                      <>
                        عرض أقل
                        <ChevronUp className="h-4 w-4" />
                      </>
                    ) : (
                      <>
                        عرض كل المفاهيم ({displayStats.concepts.length})
                        <ChevronDown className="h-4 w-4" />
                      </>
                    )}
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="border-t border-border/70" />

          {/* Section 3: Next Revision Step («خطوة المراجعة التالية») */}
          <div className="p-5 sm:p-7 bg-muted/20 space-y-4">
            <div className="flex items-start gap-3">
              <div className="h-10 w-10 rounded-2xl bg-[#2563EB]/10 text-[#2563EB] grid place-items-center shrink-0">
                <Target className="h-5 w-5" />
              </div>
              <div className="space-y-1 min-w-0">
                <h3 className="text-base font-black text-foreground">خطوة المراجعة التالية</h3>
                <p className="text-xs sm:text-sm text-foreground/85 leading-relaxed">
                  {displayStats.recommendationText}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              {displayStats.targetLesson && (
                <Button
                  size="sm"
                  onClick={() =>
                    onStartTargetedLesson(
                      displayStats.targetLesson!.unit,
                      displayStats.targetLesson!.lesson,
                    )
                  }
                  className="rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-extrabold text-xs px-4 h-9 gap-1.5 cursor-pointer"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  ابدأ تحدي مخصص على {shortenLessonTitle(displayStats.targetLesson.lesson)}
                </Button>
              )}
              {data.summary.unresolvedMistakes > 0 && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={onOpenMistakes}
                  className="rounded-xl font-extrabold text-xs px-4 h-9 gap-1.5 border-amber-300 text-amber-800 dark:text-amber-200 hover:bg-amber-50 dark:hover:bg-amber-500/10 cursor-pointer"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  راجع غلطاتك ({data.summary.unresolvedMistakes})
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
    </motion.div>
  );
}
