import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  Flame,
  Layers,
  Loader2,
  Play,
  Printer,
  RotateCcw,
  Share2,
  ShieldCheck,
  Sparkles,
  Swords,
  Target,
  TrendingUp,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { studentApi } from "@/components/kholasa/kholasa-api";
import { FormattedDuelOption, FormattedDuelPrompt } from "@/components/duels/FormattedDuelQuestion";

interface DiagnosticQuestionClient {
  index: number;
  questionBankId: number;
  unit: string;
  lesson: string;
  concept: string;
  slotRole: string;
  questionType: "mcq" | "true_false";
  prompt: string;
  options: string[];
  difficulty?: string;
}

interface DiagnosticAnswerEntry {
  selectedIndex: number;
  timeMs: number;
  answeredAt: string;
}

interface DiagnosticReportData {
  readinessPct: number;
  readinessLevel: "ready" | "strong" | "rescue" | "foundation";
  readinessLabel: string;
  totalQuestions: number;
  correctCount: number;
  wrongCount: number;
  avgTimeSec: number;
  rushedWrongCount: number;
  diagnosisSummary: string;
  unitScores: Array<{
    unit: string;
    total: number;
    correct: number;
    pct: number;
    status: "mastered" | "moderate" | "weak";
  }>;
  lessonScores: Array<{
    unit: string;
    lesson: string;
    total: number;
    correct: number;
    pct: number;
    status: "mastered" | "moderate" | "weak";
    concepts: Array<{
      concept: string;
      isCorrect: boolean;
      slotRole: string;
    }>;
  }>;
  weakConcepts: Array<{
    concept: string;
    unit: string;
    lesson: string;
    wrongCount: number;
  }>;
}

interface StudyPlanDayTask {
  dayNumber: number;
  title: string;
  unit: string;
  lesson: string;
  currentPct: number;
  priority: "urgent" | "medium" | "review";
  weakConcepts: string[];
  clusterLabel?: string;
  reasonNote?: string;
  estimatedMinutes: number;
  steps: Array<{
    id: string;
    kind: "kholasa" | "mistakes" | "practice" | "essay";
    label: string;
    minutes: number;
    done: boolean;
    doneAt?: string | null;
    scorePct?: number | null;
  }>;
  completed: boolean;
}

interface StudentStudyPlan {
  id: number;
  assessmentId: number;
  track: string;
  durationDays: number;
  planLabel: string;
  tasks: StudyPlanDayTask[];
  progressPct: number;
  status: string;
}

interface DiagnosticOverviewResponse {
  track: "ar" | "en";
  questionsPerLesson: number;
  totalLessons: number;
  fullExamQuestionCount: number;
  units: Array<{ unit: string; lessonCount: number; questionCount: number }>;
  inProgress: {
    id: number;
    mode: string;
    targetUnit: string | null;
    totalQuestions: number;
    answeredCount: number;
    startedAt: string;
    questions: DiagnosticQuestionClient[];
    answers: Record<string, DiagnosticAnswerEntry>;
  } | null;
  latestCompleted: {
    id: number;
    mode: string;
    targetUnit: string | null;
    attemptNumber: number;
    readinessPct: number;
    correctCount: number;
    totalQuestions: number;
    completedAt: string;
    report: DiagnosticReportData | null;
    wrongReview?: Array<{
      index: number;
      unit: string;
      lesson: string;
      concept: string;
      prompt: string;
      yourAnswerText: string | null;
      correctAnswerText: string;
      explanation: string | null;
    }>;
  } | null;
  comparison: {
    previousAttemptNumber: number;
    previousReadinessPct: number;
    currentReadinessPct: number;
    deltaPct: number;
  } | null;
  activePlan: StudentStudyPlan | null;
  completedAttemptsCount: number;
}

interface DiagnosticAssessmentTabProps {
  studentName: string;
  onOpenKholasaLesson: (unit: string, lesson: string) => void;
  onOpenMistakes: () => void;
  onOpenDuels: () => void;
  onOpenEssayCoach?: (unit: string, lesson: string) => void;
}

function isEnglishText(text?: string | null): boolean {
  if (!text) return false;
  const latin = (text.match(/[A-Za-z]/g) ?? []).length;
  const arabic = (text.match(/[\u0600-\u06FF]/g) ?? []).length;
  return latin > 0 && latin >= arabic;
}

function getTone(pct: number) {
  if (pct >= 80) {
    return {
      ring: "#16A34A",
      bar: "bg-[#16A34A]",
      text: "text-emerald-700 dark:text-emerald-400",
      badge: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30",
    };
  }
  if (pct >= 60) {
    return {
      ring: "#F59E0B",
      bar: "bg-[#F59E0B]",
      text: "text-amber-700 dark:text-amber-300",
      badge: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30",
    };
  }
  return {
    ring: "#DC2626",
    bar: "bg-[#DC2626]",
    text: "text-rose-700 dark:text-rose-400",
    badge: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30",
  };
}

const AR_LETTERS = ["أ", "ب", "ج", "د"];
const EN_LETTERS = ["A", "B", "C", "D"];

export function DiagnosticAssessmentTab({
  studentName,
  onOpenKholasaLesson,
  onOpenMistakes,
  onOpenDuels,
  onOpenEssayCoach,
}: DiagnosticAssessmentTabProps) {
  const { toast } = useToast();
  const [overview, setOverview] = useState<DiagnosticOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [activeSection, setActiveSection] = useState<"hub" | "report" | "plan">("hub");

  // Active exam state
  const [examSession, setExamSession] = useState<{
    id: number;
    mode: string;
    targetUnit: string | null;
    questions: DiagnosticQuestionClient[];
    answers: Record<string, DiagnosticAnswerEntry>;
  } | null>(null);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [showNavGrid, setShowNavGrid] = useState(false);
  const [autoAdvance, setAutoAdvance] = useState(true);
  const [showWrongReview, setShowWrongReview] = useState(false);
  const [expandedLessonKey, setExpandedLessonKey] = useState<string | null>(null);
  const [togglingStepId, setTogglingStepId] = useState<string | null>(null);
  const questionStartRef = useRef<number>(Date.now());
  const autoAdvanceTimerRef = useRef<number | null>(null);

  const loadOverview = useCallback(async (preferredTab?: "hub" | "report" | "plan") => {
    setLoading(true);
    try {
      const data = await studentApi<DiagnosticOverviewResponse>("/api/learning/diagnostic/overview");
      setOverview(data);
      if (preferredTab) {
        setActiveSection(preferredTab);
      } else if (data.latestCompleted?.report && !data.inProgress) {
        setActiveSection("report");
      } else {
        setActiveSection("hub");
      }
    } catch (err: unknown) {
      toast({
        variant: "destructive",
        title: "تعذر تحميل التقييم الشامل",
        description: err instanceof Error ? err.message : "حاول مرة أخرى.",
      });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    window.dispatchEvent(new CustomEvent("edu:busy", { detail: { busy: Boolean(examSession) } }));
    return () => {
      window.dispatchEvent(new CustomEvent("edu:busy", { detail: { busy: false } }));
    };
  }, [examSession]);

  useEffect(() => {
    questionStartRef.current = Date.now();
    return () => {
      if (autoAdvanceTimerRef.current) {
        window.clearTimeout(autoAdvanceTimerRef.current);
        autoAdvanceTimerRef.current = null;
      }
    };
  }, [currentIdx, examSession?.id]);

  const handleStartExam = async (mode: "full_70" | "unit_focus", targetUnit?: string, forceNew = false) => {
    if (starting) return;
    if (forceNew && overview?.inProgress && overview.inProgress.answeredCount > 0) {
      const ok = window.confirm(
        `عندك تقييم مفتوح محفوظ فيه ${overview.inProgress.answeredCount} إجابة. لو بدأت تقييم جديد هتبدأ من الأول — هل متأكد؟`,
      );
      if (!ok) return;
    }
    setStarting(true);
    try {
      const res = await studentApi<{
        id: number;
        resumed: boolean;
        mode: string;
        targetUnit: string | null;
        questions: DiagnosticQuestionClient[];
        answers: Record<string, DiagnosticAnswerEntry>;
      }>("/api/learning/diagnostic/start", {
        method: "POST",
        body: JSON.stringify({ mode, targetUnit, forceNew }),
      });

      setExamSession({
        id: res.id,
        mode: res.mode,
        targetUnit: res.targetUnit,
        questions: res.questions,
        answers: res.answers || {},
      });

      // Jump to first unanswered question when resuming
      const firstUnanswered = res.questions.findIndex((_, idx) => !res.answers?.[String(idx)]);
      setCurrentIdx(firstUnanswered >= 0 ? firstUnanswered : 0);
      setShowNavGrid(false);
      if (res.resumed) {
        toast({ title: "تم استكمال اختبارك من نفس النقطة التي توقفت عندها ✓" });
      }
    } catch (err: unknown) {
      toast({
        variant: "destructive",
        title: "تعذر بدء التقييم",
        description: err instanceof Error ? err.message : "حاول مرة أخرى.",
      });
    } finally {
      setStarting(false);
    }
  };

  const handleSelectOption = (optionIndex: number) => {
    if (!examSession) return;
    const elapsedMs = Math.max(500, Math.min(300_000, Date.now() - questionStartRef.current));
    const entry: DiagnosticAnswerEntry = {
      selectedIndex: optionIndex,
      timeMs: elapsedMs,
      answeredAt: new Date().toISOString(),
    };

    setExamSession((prev) =>
      prev
        ? {
            ...prev,
            answers: { ...prev.answers, [String(currentIdx)]: entry },
          }
        : prev,
    );

    // Fire-and-forget auto-save so student never loses progress
    void studentApi(`/api/learning/diagnostic/${examSession.id}/answer`, {
      method: "PATCH",
      body: JSON.stringify({
        questionIndex: currentIdx,
        selectedIndex: optionIndex,
        timeMs: elapsedMs,
      }),
    }).catch(() => {});

    // Smooth auto-advance to next question for effortless 70-question flow
    if (autoAdvance && currentIdx < examSession.questions.length - 1) {
      if (autoAdvanceTimerRef.current) window.clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = window.setTimeout(() => {
        setCurrentIdx((i) => Math.min(examSession.questions.length - 1, i + 1));
      }, 340);
    }
  };

  const handleSubmitExam = async () => {
    if (!examSession || submitting) return;
    const answeredCount = Object.keys(examSession.answers).length;
    const total = examSession.questions.length;
    if (answeredCount < total) {
      const ok = window.confirm(
        `أنت جاوبت ${answeredCount} من ${total} سؤال. هل متأكد إنك عاوز تسلم الاختبار دلوقتي؟ (الأسئلة الفاضية هتتحسب خطأ).`,
      );
      if (!ok) return;
    }

    setSubmitting(true);
    try {
      await studentApi(`/api/learning/diagnostic/${examSession.id}/submit`, {
        method: "POST",
        body: JSON.stringify({ answers: examSession.answers }),
      });
      setExamSession(null);
      toast({
        title: "تم إصدار تقرير مستواك وخطة المذاكرة بنجاح! 🎯",
        description: "شوف تحليل كل وحدة ودرس وابدأ خطة التحسين فوراً.",
      });
      window.dispatchEvent(
        new CustomEvent("edu:celebrate", {
          detail: {
            title: "جامد يا بطل! 🎯",
            message: "خلّصت التقييم الشامل وخطة مذاكرتك جاهزة!",
            tone: "happy",
          },
        }),
      );
      await loadOverview("report");
    } catch (err: unknown) {
      toast({
        variant: "destructive",
        title: "تعذر تسليم الاختبار",
        description: err instanceof Error ? err.message : "حاول مرة أخرى.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleTogglePlanStep = async (dayNumber: number, stepId: string, nextDone: boolean) => {
    if (!overview?.activePlan || togglingStepId) return;
    setTogglingStepId(stepId);
    try {
      const res = await studentApi<{ ok: boolean; studyPlan: StudentStudyPlan }>(
        `/api/learning/diagnostic/plan/${overview.activePlan.id}/step`,
        {
          method: "PATCH",
          body: JSON.stringify({ dayNumber, stepId, done: nextDone }),
        },
      );
      setOverview((prev) => (prev ? { ...prev, activePlan: res.studyPlan } : prev));
      const updatedDay = res.studyPlan.tasks.find((d) => d.dayNumber === dayNumber);
      if (nextDone && updatedDay?.completed) {
        window.dispatchEvent(
          new CustomEvent("edu:celebrate", {
            detail: {
              title: `جامد يا بطل! قفّلت اليوم ${dayNumber} 🎉`,
              message: `إنجازك في الخطة وصل ${res.studyPlan.progressPct}% — استمر كده!`,
              tone: "happy",
            },
          }),
        );
      } else if (nextDone) {
        window.dispatchEvent(
          new CustomEvent("edu:celebrate", {
            detail: {
              title: "جامد! خطوة اتقفلت ✓",
              message: `إنجازك في خطة المذاكرة وصل ${res.studyPlan.progressPct}% — كمّل!`,
              tone: "happy",
            },
          }),
        );
      }
    } catch (err: unknown) {
      toast({
        variant: "destructive",
        description: err instanceof Error ? err.message : "تعذر تحديث الخطوة.",
      });
    } finally {
      setTogglingStepId(null);
    }
  };

  const handleShareReportWhatsApp = () => {
    const rep = overview?.latestCompleted?.report;
    if (!rep) return;
    const unitLines = rep.unitScores.map((u) => `• ${u.unit}: ${u.pct}%`).join("\n");
    const msg = [
      `📊 تقرير التقييم التشخيصي الشامل — ${studentName}`,
      `🎯 نسبة الجاهزية للامتحان: ${rep.readinessPct}% (${rep.readinessLabel})`,
      `✅ صح: ${rep.correctCount} | ❌ خطأ: ${rep.wrongCount} من ${rep.totalQuestions} سؤال`,
      "",
      "تفصيل الوحدات:",
      unitLines,
      "",
      "منصة د. محمود المهدي — https://drelmahdy.com",
    ].join("\n");
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, "_blank", "noopener,noreferrer");
  };

  const answeredInExam = useMemo(
    () => (examSession ? Object.keys(examSession.answers).length : 0),
    [examSession],
  );

  // ═══════════════════════════════════════════════════════════════════════════
  // SCREEN A: LOADING
  // ═══════════════════════════════════════════════════════════════════════════
  if (loading && !overview) {
    return (
      <div className="grid place-items-center py-20" dir="rtl">
        <div className="flex flex-col items-center gap-3 text-muted-foreground">
          <Loader2 className="h-8 w-8 animate-spin text-[#2563EB]" />
          <span className="text-sm font-bold">جاري تجهيز التقييم الشامل وخطة مذاكرتك...</span>
        </div>
      </div>
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // SCREEN B: ACTIVE DIAGNOSTIC EXAM (AUTO-SAVED PER QUESTION)
  // ═══════════════════════════════════════════════════════════════════════════
  if (examSession) {
    const q = examSession.questions[currentIdx];
    const total = examSession.questions.length;
    const selectedIdx = examSession.answers[String(currentIdx)]?.selectedIndex;
    const pctDone = total > 0 ? Math.round((answeredInExam / total) * 100) : 0;
    const isEn = isEnglishText(q?.prompt);
    const letters = isEn ? EN_LETTERS : AR_LETTERS;

    return (
      <div dir="rtl" className="max-w-3xl mx-auto space-y-4 pb-10">
        {/* Top Exam Header */}
        <div className="rounded-2xl border border-blue-200/80 dark:border-blue-500/30 bg-card p-4 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="inline-flex items-center gap-1 rounded-full bg-[#2563EB] text-white px-2.5 py-1 text-xs font-black">
                سؤال {currentIdx + 1} / {total}
              </span>
              <span className="text-xs font-bold text-muted-foreground truncate">
                محفوظ تلقائياً ({answeredInExam} إجابة)
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setAutoAdvance((v) => !v)}
                className={`h-8 rounded-xl px-2.5 text-[11px] font-extrabold border transition cursor-pointer ${
                  autoAdvance
                    ? "bg-blue-50 dark:bg-blue-500/15 text-[#1D4ED8] dark:text-blue-300 border-blue-200 dark:border-blue-500/30"
                    : "bg-background text-muted-foreground border-border"
                }`}
                title="ينتقل تلقائياً للسؤال التالي بعد اختيار الإجابة"
              >
                انتقال تلقائي: {autoAdvance ? "شغّال" : "متوقف"}
              </button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setShowNavGrid((v) => !v)}
                className="h-8 rounded-xl text-xs font-bold cursor-pointer"
              >
                خريطة الأسئلة
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setExamSession(null);
                  void loadOverview("hub");
                }}
                className="h-8 rounded-xl text-xs font-bold text-muted-foreground cursor-pointer"
              >
                حفظ وخروج
              </Button>
            </div>
          </div>

          <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-l from-[#2563EB] to-indigo-500 transition-all duration-300"
              style={{ width: `${Math.max(2, pctDone)}%` }}
            />
          </div>

          {q && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
              <span className="rounded-lg bg-muted px-2 py-0.5 text-muted-foreground">{q.unit}</span>
              <span className="rounded-lg bg-blue-50 dark:bg-blue-500/15 text-[#1D4ED8] dark:text-blue-300 px-2 py-0.5">
                {q.lesson}
              </span>
            </div>
          )}

          {showNavGrid && (
            <div className="pt-2 border-t border-border/60 grid grid-cols-7 sm:grid-cols-10 gap-1.5 max-h-48 overflow-y-auto">
              {examSession.questions.map((_, idx) => {
                const isAns = Boolean(examSession.answers[String(idx)]);
                const isCur = idx === currentIdx;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setCurrentIdx(idx);
                      setShowNavGrid(false);
                    }}
                    className={`h-8 rounded-lg text-xs font-extrabold border transition cursor-pointer ${
                      isCur
                        ? "bg-[#2563EB] text-white border-[#2563EB] ring-2 ring-blue-300"
                        : isAns
                          ? "bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-500/40"
                          : "bg-background text-muted-foreground border-border hover:bg-muted"
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Question Card */}
        {q && (
          <motion.div
            key={currentIdx}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18 }}
            className="rounded-3xl border border-border/80 bg-card p-5 sm:p-7 shadow-sm space-y-5"
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-200/70 dark:border-blue-500/30 px-2.5 py-0.5 font-bold">
                <Target className="h-3 w-3" />
                {q.concept}
              </span>
              <span className="text-muted-foreground font-semibold">
                {q.questionType === "true_false" ? "صح / غلط" : "اختيار من متعدد"}
              </span>
            </div>

            <div dir={isEn ? "ltr" : "rtl"} className={isEn ? "text-left" : "text-right"}>
              <FormattedDuelPrompt text={q.prompt} isEn={isEn} />
            </div>

            <div className="space-y-2.5">
              {q.options.map((opt, optIdx) => {
                const isSelected = selectedIdx === optIdx;
                return (
                  <button
                    key={optIdx}
                    type="button"
                    onClick={() => handleSelectOption(optIdx)}
                    dir={isEn ? "ltr" : "rtl"}
                    className={`w-full rounded-2xl border p-3.5 sm:p-4 flex items-center gap-3 transition-all cursor-pointer ${
                      isEn ? "text-left" : "text-right"
                    } ${
                      isSelected
                        ? "border-[#2563EB] bg-[#EFF6FF]/90 dark:bg-[#2563EB]/15 ring-2 ring-blue-500/20"
                        : "border-border/80 bg-background hover:border-blue-300 hover:bg-muted/30"
                    }`}
                  >
                    <span
                      className={`h-8 w-8 rounded-xl shrink-0 grid place-items-center text-xs font-black transition ${
                        isSelected
                          ? "bg-[#2563EB] text-white"
                          : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {letters[optIdx] || optIdx + 1}
                    </span>
                    <div className="flex-1 min-w-0 text-sm font-bold text-foreground">
                      <FormattedDuelOption text={opt} isEn={isEn} />
                    </div>
                    {isSelected && <CheckCircle2 className="h-5 w-5 text-[#2563EB] shrink-0" />}
                  </button>
                );
              })}
            </div>

            {/* Navigation Footer */}
            <div className="flex items-center justify-between gap-3 pt-3 border-t border-border/60">
              <Button
                type="button"
                variant="outline"
                disabled={currentIdx === 0}
                onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                className="rounded-xl font-bold text-xs h-10 px-4 gap-1.5 cursor-pointer"
              >
                <ArrowRight className="h-4 w-4" />
                السابق
              </Button>

              {currentIdx < total - 1 ? (
                <Button
                  type="button"
                  onClick={() => setCurrentIdx((i) => Math.min(total - 1, i + 1))}
                  className="rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-extrabold text-xs h-10 px-5 gap-1.5 cursor-pointer"
                >
                  السؤال التالي
                  <ArrowLeft className="h-4 w-4" />
                </Button>
              ) : (
                <Button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleSubmitExam()}
                  className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs h-10 px-5 gap-1.5 cursor-pointer"
                >
                  {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                  تسليم وإصدار التقرير وخطة المذاكرة
                </Button>
              )}
            </div>

            {answeredInExam === total && currentIdx < total - 1 && (
              <div className="pt-2">
                <Button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleSubmitExam()}
                  className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm h-11 gap-2 cursor-pointer"
                >
                  {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                  خلّصت كل الـ {total} سؤال — اضغط لإصدار تقريرك وخطة مذاكرتك الآن!
                </Button>
              </div>
            )}
          </motion.div>
        )}
      </div>
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // SCREEN C: MAIN DIAGNOSTIC HUB + REPORT + INTERACTIVE STUDY PLAN
  // ═══════════════════════════════════════════════════════════════════════════
  const report = overview?.latestCompleted?.report || null;
  const activePlan = overview?.activePlan || null;
  const comparison = overview?.comparison || null;

  return (
    <div dir="rtl" className="max-w-4xl mx-auto space-y-5 pb-10">
      {/* Clean Royal Blue Header Banner */}
      <div className="rounded-3xl bg-gradient-to-l from-[#2563EB] via-[#1D4ED8] to-indigo-700 p-5 sm:p-6 text-white shadow-lg shadow-blue-600/20">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 border border-white/20 px-3 py-1 text-[11px] font-extrabold">
              <Target className="h-3.5 w-3.5" />
              بوصلة مذاكرتك الذكية · 5 مفاهيم أساسية لكل درس
            </div>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight">
              التقييم التشخيصي الشامل وخطة المذاكرة
            </h1>
            <p className="text-xs sm:text-sm text-white/90 max-w-2xl leading-relaxed">
              اكتشف مستواك الحقيقي في كل الوحدات والـ {overview?.totalLessons ?? 14} درس، واعرف أضعف المفاهيم بالاسم، واستلم خطة مذاكرة يومية منظمة توصلك للدرجة النهائية.
            </p>
          </div>
        </div>

        {/* Section Switcher Pills (when student has a report/plan) */}
        {(report || activePlan) && (
          <div className="flex flex-wrap items-center gap-2 mt-4 pt-3 border-t border-white/15">
            {report && (
              <button
                type="button"
                onClick={() => setActiveSection("report")}
                className={`rounded-xl px-4 py-2 text-xs font-extrabold transition cursor-pointer ${
                  activeSection === "report"
                    ? "bg-white text-[#1D4ED8] shadow-xs"
                    : "bg-white/15 text-white hover:bg-white/25"
                }`}
              >
                📊 تقرير مستواي ({report.readinessPct}%)
              </button>
            )}
            {activePlan && (
              <button
                type="button"
                onClick={() => setActiveSection("plan")}
                className={`rounded-xl px-4 py-2 text-xs font-extrabold transition cursor-pointer ${
                  activeSection === "plan"
                    ? "bg-white text-[#1D4ED8] shadow-xs"
                    : "bg-white/15 text-white hover:bg-white/25"
                }`}
              >
                🗓️ خطة مذاكرتي ({activePlan.progressPct}%)
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveSection("hub")}
              className={`rounded-xl px-4 py-2 text-xs font-extrabold transition cursor-pointer ${
                activeSection === "hub"
                  ? "bg-white text-[#1D4ED8] shadow-xs"
                  : "bg-white/15 text-white hover:bg-white/25"
              }`}
            >
              🎯 بدء تقييم جديد / إعادة التقييم
            </button>
          </div>
        )}
      </div>

      {/* Resume In-Progress Banner */}
      {overview?.inProgress && (
        <div className="rounded-2xl border-2 border-blue-300 dark:border-blue-500/40 bg-[#EFF6FF]/90 dark:bg-blue-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="h-10 w-10 rounded-xl bg-[#2563EB] text-white grid place-items-center shrink-0">
              <Clock className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-black text-blue-950 dark:text-blue-200">
                عندك تقييم مفتوح محفوظ تلقائياً!
              </p>
              <p className="text-xs text-blue-900/80 dark:text-blue-200/80">
                جاوبت {overview.inProgress.answeredCount} من {overview.inProgress.totalQuestions} سؤال — كمل من نفس مكانك بدون ما تعيد من الأول.
              </p>
            </div>
          </div>
          <Button
            size="sm"
            disabled={starting}
            onClick={() =>
              void handleStartExam(
                overview.inProgress!.mode === "unit_focus" ? "unit_focus" : "full_70",
                overview.inProgress!.targetUnit || undefined,
                false,
              )
            }
            className="rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-extrabold text-xs px-4 h-9 cursor-pointer shrink-0"
          >
            استكمل التقييم الآن
          </Button>
        </div>
      )}

      {/* ─── VIEW 1: START / NEW EXAM HUB ─────────────────────────────────── */}
      {activeSection === "hub" && overview && (
        <div className="space-y-4">
          {/* Primary Full 70-Question Comprehensive Exam Card */}
          <div className="rounded-3xl border border-blue-200/80 dark:border-blue-500/30 bg-card p-5 sm:p-6 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 dark:bg-blue-500/20 text-[#1D4ED8] dark:text-blue-300 px-2.5 py-0.5 text-[11px] font-black">
                  الأقوى والأدق للتشخيص
                </span>
                <h2 className="text-lg sm:text-xl font-black text-foreground">
                  التقييم الشامل لكل الوحدات ({overview.fullExamQuestionCount} سؤال)
                </h2>
                <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                  5 أسئلة منتقاة بعناية على كل درس من الـ {overview.totalLessons} درس (تقييمات الوزارة + مفاهيم الكتاب الأساسية + أعلى أسئلة الأخطاء) مع حفظ تلقائي لكل إجابة.
                </p>
              </div>
              <Button
                disabled={starting}
                onClick={() => void handleStartExam("full_70", undefined, true)}
                className="rounded-2xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-black text-sm h-12 px-6 gap-2 shadow-md shadow-blue-600/20 cursor-pointer shrink-0"
              >
                {starting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4 fill-current" />}
                {overview.completedAttemptsCount > 0 ? "ابدأ إعادة التقييم الشامل" : "ابدأ التقييم الشامل الآن"}
              </Button>
            </div>

            <div className="grid grid-cols-3 gap-2.5 pt-1 text-center">
              <div className="rounded-xl bg-muted/50 p-2.5">
                <p className="text-xs font-black text-foreground">{overview.fullExamQuestionCount} سؤال</p>
                <p className="text-[11px] text-muted-foreground">5 مفاهيم لكل درس</p>
              </div>
              <div className="rounded-xl bg-muted/50 p-2.5">
                <p className="text-xs font-black text-foreground">حفظ تلقائي</p>
                <p className="text-[11px] text-muted-foreground">تقدر ترتاح وتكمل</p>
              </div>
              <div className="rounded-xl bg-muted/50 p-2.5">
                <p className="text-xs font-black text-foreground">خطة فورية</p>
                <p className="text-[11px] text-muted-foreground">يوم بيوم حسب مستواك</p>
              </div>
            </div>
          </div>

          {/* Single-Unit Diagnostic Cards */}
          <div className="space-y-2.5">
            <h3 className="text-sm font-black text-foreground flex items-center gap-1.5">
              <Layers className="h-4 w-4 text-[#2563EB]" />
              أو قيّم وحدة محددة بسرعة (5 أسئلة على كل درس في الوحدة):
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {overview.units.map((u) => (
                <div
                  key={u.unit}
                  className="rounded-2xl border border-border/80 bg-card p-4 flex items-center justify-between gap-3 hover:border-blue-300 transition"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-sm font-extrabold text-foreground truncate">{u.unit}</p>
                    <p className="text-xs text-muted-foreground font-semibold">
                      {u.lessonCount} دروس · {u.questionCount} سؤال مفاهيمي
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={starting}
                    onClick={() => void handleStartExam("unit_focus", u.unit, true)}
                    className="rounded-xl border-blue-200 dark:border-blue-500/30 text-[#1D4ED8] dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-500/10 font-extrabold text-xs shrink-0 cursor-pointer"
                  >
                    قيّم الوحدة
                  </Button>
                </div>
              ))}
            </div>
          </div>

          {/* Wrong Answers Instant Review («اعرف الصح وليه») */}
          {overview?.latestCompleted?.wrongReview && overview.latestCompleted.wrongReview.length > 0 && (
            <div className="rounded-3xl border border-border/80 bg-card p-5 sm:p-6 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-black text-foreground">
                    مراجعة الأسئلة الخاطئة ({overview.latestCompleted.wrongReview.length} سؤال)
                  </h3>
                  <p className="text-xs text-muted-foreground">اعرف إجابتك الصح وليه مباشرة، وكلهم اتحفظوا تلقائياً في «ركن غلطاتي».</p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setShowWrongReview((v) => !v)}
                  className="rounded-xl text-xs font-extrabold cursor-pointer shrink-0"
                >
                  {showWrongReview ? "إخفاء الأسئلة" : "اعرض الأسئلة والشرح"}
                </Button>
              </div>

              {showWrongReview && (
                <div className="space-y-3 pt-2">
                  {overview.latestCompleted.wrongReview.map((item) => {
                    const isEnItem = isEnglishText(item.prompt);
                    return (
                      <div key={item.index} className="rounded-2xl border border-border/70 bg-background p-4 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] font-bold">
                          <span className="rounded-lg bg-muted px-2 py-0.5 text-muted-foreground">سؤال #{item.index} · {item.lesson}</span>
                          <span className="rounded-lg bg-blue-50 dark:bg-blue-500/15 text-[#1D4ED8] dark:text-blue-300 px-2 py-0.5">{item.concept}</span>
                        </div>
                        <div dir={isEnItem ? "ltr" : "rtl"} className={`text-sm font-bold ${isEnItem ? "text-left" : "text-right"}`}>
                          <FormattedDuelPrompt text={item.prompt} isEn={isEnItem} />
                        </div>
                        <div className="space-y-1.5 text-xs">
                          <div dir={isEnItem ? "ltr" : "rtl"} className="rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200/70 px-3 py-2 text-rose-700 dark:text-rose-300 font-bold">
                            {isEnItem ? "Your answer: " : "إجابتك: "}
                            {item.yourAnswerText || (isEnItem ? "Not answered" : "لم تُجب")}
                          </div>
                          <div dir={isEnItem ? "ltr" : "rtl"} className="rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200/70 px-3 py-2 text-emerald-700 dark:text-emerald-300 font-bold">
                            {isEnItem ? "Correct answer: " : "الإجابة الصحيحة: "}
                            {item.correctAnswerText}
                          </div>
                          {item.explanation && (
                            <div dir={isEnglishText(item.explanation) ? "ltr" : "rtl"} className="rounded-xl bg-blue-50/70 dark:bg-blue-500/10 border border-blue-200/60 px-3 py-2 text-foreground/90 leading-relaxed">
                              <span className="font-extrabold text-[#1D4ED8] dark:text-blue-300">{isEnglishText(item.explanation) ? "Why: " : "الشرح: "}</span>
                              {item.explanation}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ─── VIEW 2: COMPREHENSIVE DIAGNOSTIC REPORT ──────────────────────── */}
      {activeSection === "report" && report && (
        <div className="space-y-4">
          {/* Before vs After Delta Banner */}
          {comparison && (
            <div className="rounded-2xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/80 dark:bg-emerald-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <TrendingUp className="h-5 w-5 text-emerald-600" />
                <p className="text-xs sm:text-sm font-extrabold text-emerald-900 dark:text-emerald-200">
                  مقارنة تطورك: المحاولة السابقة {comparison.previousReadinessPct}% ← الآن {comparison.currentReadinessPct}%{" "}
                  <span className="inline-block rounded-full bg-emerald-600 text-white px-2 py-0.5 text-[11px] font-black">
                    {comparison.deltaPct >= 0 ? `+${comparison.deltaPct}%` : `${comparison.deltaPct}%`}
                  </span>
                </p>
              </div>
            </div>
          )}

          {/* Main Readiness Card */}
          <div className="rounded-3xl border border-border/80 bg-card p-5 sm:p-7 shadow-xs space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
              <div className="space-y-2 max-w-xl">
                <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-black ${getTone(report.readinessPct).badge}`}>
                  <Award className="h-3.5 w-3.5" />
                  {report.readinessLabel}
                </span>
                <h2 className="text-xl font-black text-foreground">تقرير الجاهزية الشامل للامتحان</h2>
                <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                  {report.diagnosisSummary}
                </p>
              </div>

              {/* Animated Readiness Ring */}
              {(() => {
                const rTone = getTone(report.readinessPct);
                const r = 46;
                const circ = 2 * Math.PI * r;
                const offset = circ * (1 - report.readinessPct / 100);
                return (
                  <div className="flex items-center gap-4 shrink-0">
                    <div className="space-y-1 text-right">
                      <p className="text-xs sm:text-sm font-bold text-emerald-600 flex items-center gap-1.5">
                        <CheckCircle2 className="h-4 w-4" />
                        {report.correctCount} صح
                      </p>
                      <p className="text-xs sm:text-sm font-bold text-rose-600 flex items-center gap-1.5">
                        <XCircle className="h-4 w-4" />
                        {report.wrongCount} خطأ
                      </p>
                      <p className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5" />
                        متوسط {report.avgTimeSec} ث/سؤال
                      </p>
                    </div>
                    <div className="relative h-28 w-28">
                      <svg className="h-28 w-28 -rotate-90" viewBox="0 0 112 112">
                        <circle cx="56" cy="56" r={r} fill="none" stroke="currentColor" className="text-muted/40" strokeWidth="10" />
                        <motion.circle
                          cx="56"
                          cy="56"
                          r={r}
                          fill="none"
                          stroke={rTone.ring}
                          strokeWidth="10"
                          strokeLinecap="round"
                          strokeDasharray={circ}
                          initial={{ strokeDashoffset: circ }}
                          animate={{ strokeDashoffset: offset }}
                          transition={{ duration: 0.75, ease: "easeOut" }}
                        />
                      </svg>
                      <div className="absolute inset-0 flex flex-col items-center justify-center">
                        <span className="text-2xl font-black text-foreground">{report.readinessPct}%</span>
                        <span className="text-[11px] font-bold text-muted-foreground">الجاهزية</span>
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-border/60">
              {activePlan && (
                <Button
                  onClick={() => setActiveSection("plan")}
                  className="rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-black text-xs h-10 px-5 gap-1.5 cursor-pointer"
                >
                  <Calendar className="h-4 w-4" />
                  افتح خطة مذاكرتك ({activePlan.durationDays} أيام)
                </Button>
              )}
              <Button
                variant="outline"
                onClick={handleShareReportWhatsApp}
                className="rounded-xl font-bold text-xs h-10 px-4 gap-1.5 cursor-pointer"
              >
                <Share2 className="h-4 w-4 text-emerald-600" />
                شارك التقرير مع ولي الأمر
              </Button>
              <Button
                variant="outline"
                onClick={() => window.print()}
                className="rounded-xl font-bold text-xs h-10 px-4 gap-1.5 cursor-pointer print:hidden"
              >
                <Printer className="h-4 w-4 text-[#2563EB]" />
                طباعة / حفظ PDF
              </Button>
              <Button
                variant="outline"
                onClick={onOpenMistakes}
                className="rounded-xl font-bold text-xs h-10 px-4 gap-1.5 cursor-pointer"
              >
                <ShieldCheck className="h-4 w-4 text-amber-600" />
                راجع غلطاتك في ركن غلطاتي
              </Button>
            </div>
          </div>

          {/* Strengths vs Urgent Rescue Split Cards */}
          {report.lessonScores.length >= 2 && (() => {
            const sortedAsc = [...report.lessonScores].sort((a, b) => a.pct - b.pct);
            const urgentTop = sortedAsc.filter((l) => l.pct < 80).slice(0, 3);
            const strongTop = [...report.lessonScores].filter((l) => l.pct >= 80).sort((a, b) => b.pct - a.pct).slice(0, 3);
            return (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div className="rounded-2xl border border-emerald-200/80 dark:border-emerald-500/30 bg-emerald-50/50 dark:bg-emerald-500/5 p-4 space-y-2.5">
                  <h3 className="text-sm font-black text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4" />
                    أقوى دروسك (نقط القوة)
                  </h3>
                  {strongTop.length === 0 ? (
                    <p className="text-xs text-muted-foreground">ابدأ بخطة المذاكرة عشان توصل أول دروسك فوق 80%!</p>
                  ) : (
                    <div className="space-y-1.5">
                      {strongTop.map((l) => (
                        <div key={l.lesson} className="flex items-center justify-between gap-2 text-xs bg-card/80 rounded-xl px-3 py-2 border border-emerald-200/50">
                          <span className="font-bold text-foreground truncate">{l.lesson}</span>
                          <span className="font-black text-emerald-700 dark:text-emerald-400 shrink-0">{l.pct}%</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-2xl border border-amber-200/80 dark:border-amber-500/30 bg-amber-50/50 dark:bg-amber-500/5 p-4 space-y-2.5">
                  <h3 className="text-sm font-black text-amber-900 dark:text-amber-300 flex items-center gap-1.5">
                    <Target className="h-4 w-4" />
                    أهم دروس تبدأ بيها فوراً
                  </h3>
                  {urgentTop.length === 0 ? (
                    <p className="text-xs text-emerald-700 font-bold">ممتاز! كل دروسك فوق 80% — استمر في المراجعة الخفيفة.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {urgentTop.map((l) => (
                        <div key={l.lesson} className="flex items-center justify-between gap-2 text-xs bg-card/80 rounded-xl px-3 py-2 border border-amber-200/50">
                          <span className="font-bold text-foreground truncate flex-1">{l.lesson}</span>
                          <span className="font-black text-rose-600 shrink-0">{l.pct}%</span>
                          <button
                            type="button"
                            onClick={() => onOpenKholasaLesson(l.unit, l.lesson)}
                            className="shrink-0 rounded-lg bg-[#2563EB] text-white px-2 py-1 text-[10px] font-extrabold hover:bg-[#1D4ED8] cursor-pointer"
                          >
                            ذاكره الآن
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

          {/* 4-Unit Heatmap */}
          <div className="rounded-3xl border border-border/80 bg-card p-5 sm:p-6 space-y-4">
            <h3 className="text-base font-black text-foreground">مستواك في الوحدات</h3>
            <div className="space-y-3.5">
              {report.unitScores.map((u) => {
                const uTone = getTone(u.pct);
                return (
                  <div key={u.unit} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                      <span className="font-extrabold text-foreground">{u.unit}</span>
                      <span className={`font-black tabular-nums ${uTone.text}`}>
                        {u.pct}% ({u.correct}/{u.total})
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-muted/60 overflow-hidden">
                      <div className={`h-full rounded-full ${uTone.bar}`} style={{ width: `${Math.max(4, u.pct)}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 14-Lesson Concept Breakdown */}
          <div className="rounded-3xl border border-border/80 bg-card p-5 sm:p-6 space-y-3">
            <h3 className="text-base font-black text-foreground">تفصيل الـ {report.lessonScores.length} درس ومفاهيم كل درس</h3>
            <div className="space-y-2">
              {report.lessonScores.map((l) => {
                const lKey = `${l.unit}|||${l.lesson}`;
                const lTone = getTone(l.pct);
                const isOpen = expandedLessonKey === lKey;
                return (
                  <div key={lKey} className="rounded-2xl border border-border/70 bg-background overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setExpandedLessonKey(isOpen ? null : lKey)}
                      className="w-full p-3.5 flex items-center justify-between gap-3 text-right hover:bg-muted/30 transition cursor-pointer"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="text-xs sm:text-sm font-extrabold text-foreground truncate">{l.lesson}</p>
                        <div className="h-1.5 w-full max-w-xs rounded-full bg-muted overflow-hidden">
                          <div className={`h-full rounded-full ${lTone.bar}`} style={{ width: `${Math.max(5, l.pct)}%` }} />
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className={`rounded-full border px-2.5 py-0.5 text-xs font-black ${lTone.badge}`}>
                          {l.pct}% ({l.correct}/{l.total})
                        </span>
                        {isOpen ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
                      </div>
                    </button>
                    {isOpen && (
                      <div className="px-3.5 pb-3.5 pt-1 border-t border-border/50 space-y-1.5">
                        {l.concepts.map((c, ci) => (
                          <div key={ci} className="flex items-center justify-between gap-2 text-xs py-1">
                            <span dir={isEnglishText(c.concept) ? "ltr" : "rtl"} className="font-semibold text-foreground/90">
                              {c.concept}
                            </span>
                            {c.isCorrect ? (
                              <span className="shrink-0 text-emerald-600 font-bold flex items-center gap-1">
                                <CheckCircle2 className="h-3.5 w-3.5" /> متقَن
                              </span>
                            ) : (
                              <span className="shrink-0 text-rose-600 font-bold flex items-center gap-1">
                                <AlertTriangle className="h-3.5 w-3.5" /> يحتاج مراجعة
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Wrong Answers Instant Review («اعرف الصح وليه») */}
          {overview?.latestCompleted?.wrongReview && overview.latestCompleted.wrongReview.length > 0 && (
            <div className="rounded-3xl border border-border/80 bg-card p-5 sm:p-6 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-black text-foreground">
                    مراجعة الأسئلة الخاطئة ({overview.latestCompleted.wrongReview.length} سؤال)
                  </h3>
                  <p className="text-xs text-muted-foreground">اعرف إجابتك الصح وليه مباشرة، وكلهم اتحفظوا تلقائياً في «ركن غلطاتي».</p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setShowWrongReview((v) => !v)}
                  className="rounded-xl text-xs font-extrabold cursor-pointer shrink-0"
                >
                  {showWrongReview ? "إخفاء الأسئلة" : "اعرض الأسئلة والشرح"}
                </Button>
              </div>

              {showWrongReview && (
                <div className="space-y-3 pt-2">
                  {overview.latestCompleted.wrongReview.map((item) => {
                    const isEnItem = isEnglishText(item.prompt);
                    return (
                      <div key={item.index} className="rounded-2xl border border-border/70 bg-background p-4 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] font-bold">
                          <span className="rounded-lg bg-muted px-2 py-0.5 text-muted-foreground">سؤال #{item.index} · {item.lesson}</span>
                          <span className="rounded-lg bg-blue-50 dark:bg-blue-500/15 text-[#1D4ED8] dark:text-blue-300 px-2 py-0.5">{item.concept}</span>
                        </div>
                        <div dir={isEnItem ? "ltr" : "rtl"} className={`text-sm font-bold ${isEnItem ? "text-left" : "text-right"}`}>
                          <FormattedDuelPrompt text={item.prompt} isEn={isEnItem} />
                        </div>
                        <div className="space-y-1.5 text-xs">
                          <div dir={isEnItem ? "ltr" : "rtl"} className="rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200/70 px-3 py-2 text-rose-700 dark:text-rose-300 font-bold">
                            {isEnItem ? "Your answer: " : "إجابتك: "}
                            {item.yourAnswerText || (isEnItem ? "Not answered" : "لم تُجب")}
                          </div>
                          <div dir={isEnItem ? "ltr" : "rtl"} className="rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200/70 px-3 py-2 text-emerald-700 dark:text-emerald-300 font-bold">
                            {isEnItem ? "Correct answer: " : "الإجابة الصحيحة: "}
                            {item.correctAnswerText}
                          </div>
                          {item.explanation && (
                            <div dir={isEnglishText(item.explanation) ? "ltr" : "rtl"} className="rounded-xl bg-blue-50/70 dark:bg-blue-500/10 border border-blue-200/60 px-3 py-2 text-foreground/90 leading-relaxed">
                              <span className="font-extrabold text-[#1D4ED8] dark:text-blue-300">{isEnglishText(item.explanation) ? "Why: " : "الشرح: "}</span>
                              {item.explanation}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ─── VIEW 3: INTERACTIVE DAY-BY-DAY STUDY PLAN ────────────────────── */}
      {activeSection === "plan" && activePlan && (
        <div className="space-y-4">
          {/* Plan Progress Header */}
          <div className="rounded-3xl border border-border/80 bg-card p-5 sm:p-6 space-y-3 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-black text-foreground">{activePlan.planLabel}</h2>
                <p className="text-xs text-muted-foreground">
                  مرتّبة من أضعف الدروس أولاً — علّم على كل خطوة تخلصها وشوف تقدمك يوم بيوم.
                </p>
              </div>
              <span className="rounded-full bg-[#2563EB] text-white px-3.5 py-1.5 text-sm font-black">
                {activePlan.progressPct}% مكتمل
              </span>
            </div>
            <div className="h-3 w-full rounded-full bg-muted overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-l from-emerald-500 to-teal-500 transition-all duration-300"
                style={{ width: `${Math.max(3, activePlan.progressPct)}%` }}
              />
            </div>
            {activePlan.progressPct >= 100 && (
              <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 p-3.5 text-xs sm:text-sm font-black text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
                <Award className="h-5 w-5 text-emerald-600 shrink-0" />
                عاش يا بطل! خلّصت خطة مذاكرتك 100% — ادخل إعادة التقييم دلوقتي وشوف تطورك بالأرقام!
              </div>
            )}
          </div>

          {/* Days List */}
          <div className="space-y-3">
            {activePlan.tasks.map((day) => {
              const priorityBadge =
                day.priority === "urgent"
                  ? "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300"
                  : day.priority === "medium"
                    ? "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300"
                    : "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300";
              const priorityLabel =
                day.priority === "urgent" ? "أولوية عاجلة" : day.priority === "medium" ? "تثبيت" : "مراجعة سريعة";

              return (
                <div
                  key={day.dayNumber}
                  className={`rounded-2xl border p-4 sm:p-5 space-y-3 transition ${
                    day.completed
                      ? "border-emerald-300/80 bg-emerald-50/40 dark:bg-emerald-500/5"
                      : "border-border/80 bg-card"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`h-8 w-8 rounded-xl grid place-items-center text-xs font-black shrink-0 ${
                          day.completed ? "bg-emerald-600 text-white" : "bg-[#2563EB] text-white"
                        }`}
                      >
                        {day.completed ? <Check className="h-4 w-4" /> : day.dayNumber}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-black text-foreground truncate">{day.title}</p>
                        <p className="text-[11px] text-muted-foreground font-semibold">
                          مستواك الحالي: {day.currentPct}% · وقت مقترح: {day.estimatedMinutes} دقيقة
                        </p>
                      </div>
                    </div>
                    <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold ${priorityBadge}`}>
                      {day.completed ? "تم الإنجاز ✓" : priorityLabel}
                    </span>
                  </div>

                  {day.clusterLabel && (
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="rounded-lg bg-blue-50 dark:bg-blue-500/15 text-[#1D4ED8] dark:text-blue-300 px-2.5 py-0.5 font-extrabold">
                        {day.clusterLabel}
                      </span>
                      {day.reasonNote && (
                        <span className="text-muted-foreground font-semibold">{day.reasonNote}</span>
                      )}
                    </div>
                  )}

                  {day.weakConcepts.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-bold text-muted-foreground">المفاهيم المطلوب التركيز عليها:</span>
                      {day.weakConcepts.map((wc, idx) => (
                        <span
                          key={idx}
                          dir={isEnglishText(wc) ? "ltr" : "rtl"}
                          className="rounded-lg bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 px-2 py-0.5 text-[11px] font-bold"
                        >
                          {wc}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* 3 Actionable Steps */}
                  <div className="space-y-2 pt-1">
                    {day.steps.map((step) => (
                      <div
                        key={step.id}
                        className="rounded-xl border border-border/60 bg-background p-2.5 sm:p-3 flex flex-wrap items-center justify-between gap-2"
                      >
                        <button
                          type="button"
                          disabled={togglingStepId === step.id}
                          onClick={() => void handleTogglePlanStep(day.dayNumber, step.id, !step.done)}
                          className="flex items-center gap-2.5 text-right flex-1 min-w-[200px] cursor-pointer"
                        >
                          <span
                            className={`h-5 w-5 rounded-md border grid place-items-center shrink-0 transition ${
                              step.done
                                ? "bg-emerald-600 border-emerald-600 text-white"
                                : "border-muted-foreground/40 bg-background"
                            }`}
                          >
                            {step.done && <Check className="h-3.5 w-3.5" />}
                          </span>
                          <span
                            className={`text-xs font-bold ${
                              step.done ? "line-through text-muted-foreground" : "text-foreground"
                            }`}
                          >
                            {step.label}
                          </span>
                          <span className="text-[10px] font-semibold text-muted-foreground shrink-0">
                            ({step.minutes} د{typeof step.scorePct === "number" ? ` · ${step.scorePct}%` : ""})
                          </span>
                        </button>

                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            if (step.kind === "kholasa") onOpenKholasaLesson(day.unit, day.lesson);
                            else if (step.kind === "mistakes") onOpenMistakes();
                            else if (step.kind === "essay") {
                              if (onOpenEssayCoach) onOpenEssayCoach(day.unit, day.lesson);
                              else {
                                window.dispatchEvent(
                                  new CustomEvent("edu:launch-essay-coach", {
                                    detail: { unit: day.unit, lesson: day.lesson },
                                  }),
                                );
                              }
                            } else onOpenDuels();
                          }}
                          className="h-7 rounded-lg text-[11px] font-extrabold px-2.5 gap-1 cursor-pointer shrink-0"
                        >
                          {step.kind === "kholasa" ? (
                            <>
                              <BookOpen className="h-3 w-3 text-blue-600" />
                              الزتونة والملخص
                            </>
                          ) : step.kind === "mistakes" ? (
                            <>
                              <ShieldCheck className="h-3 w-3 text-amber-600" />
                              ركن غلطاتي
                            </>
                          ) : step.kind === "essay" ? (
                            <>
                              <Sparkles className="h-3 w-3 text-indigo-600" />
                              امتحان مقالي مع إيدو
                            </>
                          ) : (
                            <>
                              <Swords className="h-3 w-3 text-rose-600" />
                              تحدي الدرس
                            </>
                          )}
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Re-test CTA at Bottom of Plan */}
          <div className="rounded-3xl border border-blue-200 dark:border-blue-500/30 bg-[#EFF6FF]/70 dark:bg-blue-500/10 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <p className="text-sm font-black text-blue-950 dark:text-blue-200 flex items-center gap-1.5">
                <Flame className="h-4 w-4 text-[#2563EB]" />
                جاهز تقيس تطورك بعد المذاكرة؟
              </p>
              <p className="text-xs text-blue-900/80 dark:text-blue-200/80">
                اختبار إعادة التقييم هيسحبلك أسئلة جديدة تماماً ويقارن مستواك قبل الخطة وبعدها!
              </p>
            </div>
            <Button
              disabled={starting}
              onClick={() => void handleStartExam("full_70", undefined, true)}
              className="rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-black text-xs h-10 px-5 gap-1.5 cursor-pointer shrink-0"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              إعادة التقييم الشامل
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
