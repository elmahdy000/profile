import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Home,
  Loader2,
  LogIn,
  ShieldCheck,
  Sparkles,
  Target,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";

type TaxonomyLesson = {
  unit: string;
  lesson: string;
  totalQuestions: number;
  mcqCount: number;
  tfCount: number;
};

type TaxonomyUnit = {
  unit: string;
  totalQuestions: number;
  mcqCount: number;
  tfCount: number;
  lessons: TaxonomyLesson[];
};

type QuestionItem = {
  index: number;
  unit: string;
  lesson: string;
  questionType: "mcq" | "true_false";
  prompt: string;
  options: string[];
};

type UnitScore = { unit: string; correct: number; total: number; pct: number };
type LessonScore = { unit: string; lesson: string; correct: number; total: number; pct: number };

type ReviewItem = {
  index: number;
  unit: string;
  lesson: string;
  questionType: "mcq" | "true_false";
  prompt: string;
  options: string[];
  selectedIndex: number | null;
  correctIndex: number;
  isCorrect: boolean;
  explanation: string | null;
};

type OnboardingReport = {
  scopeLabel: string;
  readinessPct: number;
  readinessLevel: string;
  correctCount: number;
  totalQuestions: number;
  unansweredCount: number;
  mcqStats: { correct: number; total: number };
  trueFalseStats: { correct: number; total: number };
  unitScores: UnitScore[];
  lessonScores: LessonScore[];
  weakLessons: LessonScore[];
  strongLessons: LessonScore[];
  recommendation: string;
  review: ReviewItem[];
};

type OverviewResponse = {
  student: {
    id: number;
    name: string;
    grade: string | null;
    status: string;
    paymentStatus: string;
    accessCode: string;
    track: "ar" | "en";
    isActivated: boolean;
  };
  taxonomy: TaxonomyUnit[];
  inProgress: {
    id: number;
    scopeLabel: string;
    totalQuestions: number;
    answeredCount: number;
    questions: QuestionItem[];
    answers: Record<string, { selectedIndex: number }>;
  } | null;
  completed: {
    id: number;
    scopeLabel: string;
    readinessPct: number;
    correctCount: number;
    totalQuestions: number;
    completedAt: string | null;
    report: OnboardingReport | null;
  } | null;
};

const TOKEN_KEY = "dr_mahmoud_student_token";
const CODE_KEY = "dr_mahmoud_student_code";
const DEVICE_KEY = "dr_mahmoud_device_id";

function getOrCreateDeviceId(): string {
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) {
      id = `dev_${Math.random().toString(36).slice(2)}_${Date.now().toString(36)}`;
      localStorage.setItem(DEVICE_KEY, id);
    }
    return id;
  } catch {
    return "";
  }
}

async function onboardingFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const token = (() => {
    try {
      return localStorage.getItem(TOKEN_KEY) || "";
    } catch {
      return "";
    }
  })();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}`, "x-student-token": token } : {}),
    ...(init?.headers as Record<string, string> | undefined),
  };
  const res = await fetch(url, {
    credentials: "include",
    ...init,
    headers,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error || "حدث خطأ غير متوقع") as Error & { status?: number; data?: any };
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data as T;
}

function isEnglishText(text: string): boolean {
  const latin = (text.match(/[A-Za-z]/g) ?? []).length;
  const arabic = (text.match(/[\u0600-\u06FF]/g) ?? []).length;
  return latin > 0 && latin >= arabic;
}

function barColor(pct: number): string {
  if (pct >= 80) return "bg-emerald-500";
  if (pct >= 60) return "bg-amber-500";
  return "bg-rose-500";
}

function textTone(pct: number): string {
  if (pct >= 80) return "text-emerald-600 dark:text-emerald-400";
  if (pct >= 60) return "text-amber-600 dark:text-amber-400";
  return "text-rose-600 dark:text-rose-400";
}

export default function OnboardingAssessmentPage() {
  const [loading, setLoading] = useState(true);
  const [needLogin, setNeedLogin] = useState(false);
  const [accessCodeInput, setAccessCodeInput] = useState("");
  const [loggingIn, setLoggingIn] = useState(false);
  const [error, setError] = useState("");

  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [expandedUnits, setExpandedUnits] = useState<Record<string, boolean>>({});
  const [selectedUnits, setSelectedUnits] = useState<string[]>([]);
  const [selectedLessons, setSelectedLessons] = useState<Array<{ unit: string; lesson: string }>>([]);
  const [starting, setStarting] = useState(false);

  // Active runner state
  const [sessionId, setSessionId] = useState<number | null>(null);
  const [scopeLabel, setScopeLabel] = useState("");
  const [questions, setQuestions] = useState<QuestionItem[]>([]);
  const [answers, setAnswers] = useState<Record<string, { selectedIndex: number }>>({});
  const [currentIndex, setCurrentIndex] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [savingIdx, setSavingIdx] = useState<number | null>(null);

  // Completed report state
  const [report, setReport] = useState<OnboardingReport | null>(null);
  const [showReview, setShowReview] = useState(true);

  useEffect(() => {
    document.title = "التقييم الشامل للطالب الجديد | د. محمود المهدي";
  }, []);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await onboardingFetch<OverviewResponse>("/api/learning/onboarding-assessment/overview");
      setOverview(data);
      setNeedLogin(false);

      if (data.taxonomy.length > 0) {
        setExpandedUnits({ [data.taxonomy[0].unit]: true });
      }
      if (data.inProgress) {
        setSessionId(data.inProgress.id);
        setScopeLabel(data.inProgress.scopeLabel);
        setQuestions(data.inProgress.questions);
        setAnswers(data.inProgress.answers || {});
        const firstUnanswered = data.inProgress.questions.findIndex(
          (q) => data.inProgress?.answers?.[String(q.index)]?.selectedIndex === undefined,
        );
        setCurrentIndex(firstUnanswered >= 0 ? firstUnanswered : 0);
        setReport(null);
      } else if (data.completed?.report && !data.student.isActivated) {
        setReport(data.completed.report);
        setSessionId(null);
        setQuestions([]);
      }
    } catch (e) {
      const err = e as Error & { status?: number };
      if (err.status === 401) {
        setNeedLogin(true);
      } else {
        setError(err.message || "تعذر تحميل بيانات التقييم.");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const loginWithCode = useCallback(
    async (rawCode: string) => {
      const code = rawCode.trim();
      if (!code) {
        setError("اكتب كود الدخول الخاص بك أولاً.");
        return;
      }
      setLoggingIn(true);
      setError("");
      try {
        const res = await fetch("/api/student/login", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            accessCode: code,
            deviceId: getOrCreateDeviceId(),
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data?.error || "كود الدخول غير صحيح.");
        }
        if (data?.token) {
          try {
            localStorage.setItem(TOKEN_KEY, data.token);
            localStorage.setItem(CODE_KEY, code.toUpperCase());
          } catch {
            // ignore storage errors
          }
        }
        await loadOverview();
      } catch (e) {
        setError((e as Error).message || "تعذر تسجيل الدخول.");
        setNeedLogin(true);
        setLoading(false);
      } finally {
        setLoggingIn(false);
      }
    },
    [loadOverview],
  );

  // Initial load: if ?code=... is present in URL, log in cleanly and strip from URL bar
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const codeParam = params.get("code")?.trim();
    if (codeParam) {
      setAccessCodeInput(codeParam);
      window.history.replaceState({}, "", window.location.pathname);
      void loginWithCode(codeParam);
    } else {
      void loadOverview();
    }
  }, [loginWithCode, loadOverview]);

  const toggleUnit = (unit: string) => {
    setSelectedUnits((prev) =>
      prev.includes(unit) ? prev.filter((u) => u !== unit) : [...prev, unit],
    );
    // Clear individual lessons inside this unit when toggling full unit
    setSelectedLessons((prev) => prev.filter((l) => l.unit !== unit));
  };

  const toggleLesson = (unit: string, lesson: string) => {
    // If whole unit was checked, uncheck it and switch to lesson-level picking
    setSelectedUnits((prev) => prev.filter((u) => u !== unit));
    setSelectedLessons((prev) => {
      const exists = prev.some((l) => l.unit === unit && l.lesson === lesson);
      return exists
        ? prev.filter((l) => !(l.unit === unit && l.lesson === lesson))
        : [...prev, { unit, lesson }];
    });
  };

  const selectionSummary = useMemo(() => {
    const taxonomy = overview?.taxonomy ?? [];
    const unitSet = new Set(selectedUnits);
    const lessonSet = new Set(selectedLessons.map((l) => `${l.unit}|||${l.lesson}`));
    let available = 0;
    let mcq = 0;
    let tf = 0;
    for (const u of taxonomy) {
      for (const l of u.lessons) {
        if (unitSet.has(u.unit) || lessonSet.has(`${u.unit}|||${l.lesson}`)) {
          available += l.totalQuestions;
          mcq += l.mcqCount;
          tf += l.tfCount;
        }
      }
    }
    const isSingleLesson = selectedUnits.length === 0 && selectedLessons.length === 1;
    const hasSelection = selectedUnits.length > 0 || selectedLessons.length > 0;
    const targetCount = hasSelection ? (isSingleLesson ? 20 : 30) : 0;
    return {
      hasSelection,
      isSingleLesson,
      targetCount,
      actualCount: Math.min(targetCount, available),
      available,
      mcq,
      tf,
    };
  }, [overview, selectedUnits, selectedLessons]);

  const handleStart = async () => {
    if (!selectionSummary.hasSelection || starting) return;
    setStarting(true);
    setError("");
    try {
      const res = await onboardingFetch<{
        id: number;
        scopeLabel: string;
        totalQuestions: number;
        questions: QuestionItem[];
        answers: Record<string, { selectedIndex: number }>;
      }>("/api/learning/onboarding-assessment/start", {
        method: "POST",
        body: JSON.stringify({
          units: selectedUnits,
          lessons: selectedLessons,
        }),
      });
      setSessionId(res.id);
      setScopeLabel(res.scopeLabel);
      setQuestions(res.questions);
      setAnswers(res.answers || {});
      setCurrentIndex(0);
      setReport(null);
    } catch (e) {
      const err = e as Error & { data?: { code?: string } };
      setError(err.message || "تعذر بدء التقييم.");
      if (err.data?.code === "ONBOARDING_ALREADY_COMPLETED") {
        void loadOverview();
      }
    } finally {
      setStarting(false);
    }
  };

  const handleSelectOption = async (qIndex: number, optionIndex: number) => {
    if (!sessionId || submitting) return;
    setAnswers((prev) => ({
      ...prev,
      [String(qIndex)]: { selectedIndex: optionIndex },
    }));
    setSavingIdx(qIndex);
    try {
      await onboardingFetch(`/api/learning/onboarding-assessment/${sessionId}/answer`, {
        method: "PATCH",
        body: JSON.stringify({ index: qIndex, selectedIndex: optionIndex }),
      });
    } catch {
      // Final submit merges local answers so a transient hiccup never loses work
    } finally {
      setSavingIdx((prev) => (prev === qIndex ? null : prev));
    }
  };

  const handleSubmit = async () => {
    if (!sessionId || submitting) return;
    const unanswered = questions.filter((q) => answers[String(q.index)]?.selectedIndex === undefined).length;
    if (
      unanswered > 0 &&
      !window.confirm(`لسه فيه ${unanswered} سؤال بدون إجابة. متأكد إنك عايز تسلّم التقييم دلوقتي؟`)
    ) {
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const res = await onboardingFetch<{ report: OnboardingReport }>(
        `/api/learning/onboarding-assessment/${sessionId}/submit`,
        {
          method: "POST",
          body: JSON.stringify({ answers }),
        },
      );
      setReport(res.report);
      setSessionId(null);
      setQuestions([]);
    } catch (e) {
      setError((e as Error).message || "تعذر تسليم التقييم.");
    } finally {
      setSubmitting(false);
    }
  };

  const currentQuestion = questions[currentIndex];
  const answeredCount = questions.filter(
    (q) => answers[String(q.index)]?.selectedIndex !== undefined,
  ).length;

  return (
    <div dir="rtl" className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-slate-900/85 backdrop-blur-md">
        <div className="max-w-4xl mx-auto px-4 h-16 flex items-center justify-between gap-2">
          <Link href="/" className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 shrink-0 rounded-xl bg-gradient-to-tr from-[#1677FF] to-indigo-600 flex items-center justify-center text-white shadow-sm">
              <Sparkles className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="font-black text-sm truncate leading-tight">د. محمود المهدي</p>
              <p className="text-[10px] font-bold text-[#1677FF] dark:text-blue-400 truncate">
                التقييم الشامل للطالب الجديد
              </p>
            </div>
          </Link>
          <div className="flex items-center gap-2 shrink-0">
            <Link href="/platform">
              <Button variant="outline" size="sm" className="rounded-xl text-xs font-bold">
                منصة الطالب
              </Button>
            </Link>
            <Link href="/">
              <Button size="sm" className="rounded-xl text-xs font-bold bg-[#1677FF] hover:bg-[#1267DB] text-white">
                <Home className="h-3.5 w-3.5 ml-1" />
                الرئيسية
              </Button>
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 py-6 sm:py-8 space-y-5">
        {loading && (
          <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 text-center space-y-3">
            <Loader2 className="h-8 w-8 animate-spin text-[#1677FF] mx-auto" />
            <p className="text-sm font-bold text-slate-500">جاري تجهيز تقييمك الشامل…</p>
          </div>
        )}

        {!loading && error && (
          <div className="rounded-2xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 p-4 flex items-center gap-2.5 text-rose-800 dark:text-rose-200">
            <AlertCircle className="h-5 w-5 shrink-0" />
            <p className="text-xs sm:text-sm font-bold">{error}</p>
          </div>
        )}

        {/* LOGIN PROMPT */}
        {!loading && needLogin && (
          <div className="max-w-md mx-auto rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 shadow-sm">
            <div className="text-center space-y-1.5">
              <div className="h-12 w-12 mx-auto rounded-2xl bg-blue-50 dark:bg-blue-500/15 text-[#1677FF] grid place-items-center">
                <LogIn className="h-6 w-6" />
              </div>
              <h1 className="text-lg font-black">ابدأ تقييمك الشامل المجاني</h1>
              <p className="text-xs text-slate-500 leading-relaxed">
                أدخل كود الدخول الذي ظهر لك بعد التسجيل لاختيار وحدتك أو درسك والحصول على تقريرك الكامل قبل التفعيل.
              </p>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void loginWithCode(accessCodeInput);
              }}
              className="space-y-3"
            >
              <input
                type="text"
                value={accessCodeInput}
                onChange={(e) => setAccessCodeInput(e.target.value)}
                placeholder="مثال: AB12CD"
                dir="ltr"
                className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-center font-mono text-sm font-black uppercase focus:outline-none focus:ring-2 focus:ring-[#1677FF]/40"
              />
              <Button
                type="submit"
                disabled={loggingIn}
                className="w-full h-11 rounded-xl bg-[#1677FF] hover:bg-[#1267DB] text-white font-black text-sm"
              >
                {loggingIn ? <Loader2 className="h-4 w-4 animate-spin" /> : "دخول وبدء التقييم"}
              </Button>
            </form>
          </div>
        )}

        {/* REPORT VIEW */}
        {!loading && !needLogin && report && (
          <div className="space-y-5">
            <section className="rounded-3xl bg-gradient-to-bl from-[#152553] via-[#193779] to-[#096269] text-white p-6 space-y-4 shadow-md">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 border border-white/25 px-3 py-1 text-[11px] font-black">
                    <ClipboardCheck className="h-3.5 w-3.5" />
                    تقرير تقييمك الشامل
                  </span>
                  <h1 className="text-xl sm:text-2xl font-black">
                    أهلاً يا {overview?.student.name.split(/\s+/)[0] || "بطل"}
                  </h1>
                  <p className="text-xs text-cyan-100">{report.scopeLabel}</p>
                </div>
                <div className="rounded-2xl bg-white/15 border border-white/25 px-5 py-3 text-center">
                  <p className="text-3xl font-black tabular-nums">{report.readinessPct}%</p>
                  <p className="text-xs font-extrabold text-cyan-100">{report.readinessLevel}</p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                <div className="rounded-xl bg-white/10 p-2.5">
                  <p className="text-lg font-black tabular-nums">
                    {report.correctCount}/{report.totalQuestions}
                  </p>
                  <p className="text-[11px] text-cyan-100">الإجابات الصحيحة</p>
                </div>
                <div className="rounded-xl bg-white/10 p-2.5">
                  <p className="text-lg font-black tabular-nums">
                    {report.mcqStats.correct}/{report.mcqStats.total}
                  </p>
                  <p className="text-[11px] text-cyan-100">اختيار من متعدد</p>
                </div>
                <div className="rounded-xl bg-white/10 p-2.5">
                  <p className="text-lg font-black tabular-nums">
                    {report.trueFalseStats.correct}/{report.trueFalseStats.total}
                  </p>
                  <p className="text-[11px] text-cyan-100">صح وغلط</p>
                </div>
                <div className="rounded-xl bg-white/10 p-2.5">
                  <p className="text-lg font-black tabular-nums">{report.weakLessons.length}</p>
                  <p className="text-[11px] text-cyan-100">دروس محتاجة تقوية</p>
                </div>
              </div>

              <p className="rounded-2xl bg-white/10 border border-white/20 p-3 text-xs sm:text-sm font-bold leading-relaxed">
                {report.recommendation}
              </p>

              {!overview?.student.isActivated && (
                <div className="rounded-2xl bg-amber-400/20 border border-amber-300/40 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2">
                    <ShieldCheck className="h-5 w-5 text-amber-300 shrink-0 mt-0.5" />
                    <div className="text-xs leading-relaxed">
                      <p className="font-black text-amber-100">حسابك قيد التفعيل الآن</p>
                      <p className="text-amber-50/90">
                        تم حفظ تقريرك وظهر للإدارة قبل تفعيل حسابك. كود دخولك:{" "}
                        <span className="font-mono font-black" dir="ltr">
                          {overview?.student.accessCode}
                        </span>
                      </p>
                    </div>
                  </div>
                  <Link href="/platform">
                    <Button size="sm" className="rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white font-black text-xs shrink-0">
                      انتقل لمنصة الطالب
                    </Button>
                  </Link>
                </div>
              )}
            </section>

            {/* Unit & Lesson Breakdown */}
            <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
                <h2 className="text-sm font-black flex items-center gap-1.5">
                  <BookOpen className="h-4 w-4 text-[#1677FF]" />
                  تحليل الوحدات
                </h2>
                <div className="space-y-2.5">
                  {report.unitScores.map((u) => (
                    <div key={u.unit} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-bold truncate">{u.unit}</span>
                        <span className={`font-black tabular-nums ${textTone(u.pct)}`}>
                          {u.pct}% ({u.correct}/{u.total})
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div className={`h-full rounded-full ${barColor(u.pct)}`} style={{ width: `${Math.max(2, u.pct)}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
                <h2 className="text-sm font-black flex items-center gap-1.5">
                  <Target className="h-4 w-4 text-rose-500" />
                  تحليل الدروس
                </h2>
                <div className="space-y-2.5 max-h-64 overflow-y-auto pl-1">
                  {report.lessonScores.map((l) => (
                    <div key={`${l.unit}-${l.lesson}`} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-bold truncate">{l.lesson}</span>
                        <span className={`font-black tabular-nums ${textTone(l.pct)}`}>
                          {l.pct}% ({l.correct}/{l.total})
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div className={`h-full rounded-full ${barColor(l.pct)}`} style={{ width: `${Math.max(2, l.pct)}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* Full Answer Review */}
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
              <button
                type="button"
                onClick={() => setShowReview((v) => !v)}
                className="w-full flex items-center justify-between gap-2 text-sm font-black cursor-pointer"
              >
                <span>مراجعة الأسئلة والإجابات ({report.review.length})</span>
                <ChevronDown className={`h-4 w-4 transition-transform ${showReview ? "rotate-180" : ""}`} />
              </button>
              {showReview && (
                <div className="space-y-2.5 pt-2">
                  {report.review.map((item) => {
                    const en = isEnglishText(item.prompt);
                    return (
                      <div
                        key={item.index}
                        className={`rounded-2xl border p-3.5 space-y-2 ${
                          item.isCorrect
                            ? "border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/50 dark:bg-emerald-500/10"
                            : "border-rose-200 dark:border-rose-500/30 bg-rose-50/50 dark:bg-rose-500/10"
                        }`}
                      >
                        <div className="flex items-start gap-2">
                          {item.isCorrect ? (
                            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                          ) : (
                            <XCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0 flex-1 space-y-1">
                            <p className="text-[10px] font-bold text-slate-500">
                              سؤال {item.index + 1} • {item.questionType === "true_false" ? "صح وغلط" : "اختيار من متعدد"} • {item.lesson}
                            </p>
                            <p dir={en ? "ltr" : "rtl"} className={`text-xs sm:text-sm font-black ${en ? "text-left" : "text-right"}`}>
                              {item.prompt}
                            </p>
                          </div>
                        </div>
                        <div className="text-xs space-y-1 pr-6">
                          <p>
                            <span className="text-slate-500 font-bold">إجابتك: </span>
                            <span className={item.isCorrect ? "text-emerald-700 dark:text-emerald-300 font-black" : "text-rose-700 dark:text-rose-300 font-black"}>
                              {item.selectedIndex !== null ? item.options[item.selectedIndex] : "بدون إجابة"}
                            </span>
                          </p>
                          {!item.isCorrect && (
                            <p>
                              <span className="text-slate-500 font-bold">الإجابة الصحيحة: </span>
                              <span className="text-emerald-700 dark:text-emerald-300 font-black">
                                {item.options[item.correctIndex]}
                              </span>
                            </p>
                          )}
                          {item.explanation && (
                            <p dir="auto" className="rounded-xl bg-white/70 dark:bg-black/20 p-2 text-[11px] leading-relaxed text-slate-700 dark:text-slate-200">
                              {item.explanation}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}

        {/* RUNNER VIEW */}
        {!loading && !needLogin && !report && sessionId && currentQuestion && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-black text-[#1677FF] dark:text-blue-400">
                  سؤال {currentIndex + 1} من {questions.length}
                </span>
                <span className="text-slate-500 font-bold truncate">{scopeLabel}</span>
                <span className="font-bold text-slate-500">
                  تم حل {answeredCount}/{questions.length}
                  {savingIdx !== null ? " • جاري الحفظ…" : ""}
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#1677FF] transition-all"
                  style={{ width: `${Math.round((answeredCount / Math.max(1, questions.length)) * 100)}%` }}
                />
              </div>
            </div>

            <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5 shadow-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-blue-50 dark:bg-blue-500/15 text-[#1677FF] dark:text-blue-300 px-3 py-1 text-[11px] font-black">
                  {currentQuestion.questionType === "true_false" ? "صح وغلط" : "اختيار من متعدد"}
                </span>
                <span className="text-[11px] font-bold text-slate-500 truncate">
                  {currentQuestion.unit} • {currentQuestion.lesson}
                </span>
              </div>

              <p
                dir={isEnglishText(currentQuestion.prompt) ? "ltr" : "rtl"}
                className={`text-base sm:text-lg font-black leading-relaxed ${
                  isEnglishText(currentQuestion.prompt) ? "text-left" : "text-right"
                }`}
              >
                {currentQuestion.prompt}
              </p>

              <div className="space-y-2.5">
                {currentQuestion.options.map((opt, oi) => {
                  const selected = answers[String(currentQuestion.index)]?.selectedIndex === oi;
                  const optEn = isEnglishText(opt);
                  return (
                    <button
                      key={oi}
                      type="button"
                      onClick={() => void handleSelectOption(currentQuestion.index, oi)}
                      className={`w-full rounded-2xl border p-3.5 text-sm font-bold transition cursor-pointer flex items-center gap-3 ${
                        selected
                          ? "border-[#1677FF] bg-blue-50 dark:bg-blue-500/15 text-[#1267DB] dark:text-blue-200 shadow-xs"
                          : "border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800"
                      }`}
                    >
                      <span
                        className={`h-6 w-6 shrink-0 rounded-full border-2 grid place-items-center text-[11px] font-black ${
                          selected
                            ? "border-[#1677FF] bg-[#1677FF] text-white"
                            : "border-slate-300 dark:border-slate-600 text-slate-500"
                        }`}
                      >
                        {oi + 1}
                      </span>
                      <span dir={optEn ? "ltr" : "rtl"} className={`flex-1 ${optEn ? "text-left" : "text-right"}`}>
                        {opt}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                  disabled={currentIndex === 0}
                  className="rounded-xl font-bold"
                >
                  <ChevronRight className="h-4 w-4 ml-1" />
                  السابق
                </Button>

                {currentIndex < questions.length - 1 ? (
                  <Button
                    type="button"
                    onClick={() => setCurrentIndex((i) => Math.min(questions.length - 1, i + 1))}
                    className="rounded-xl bg-[#1677FF] hover:bg-[#1267DB] text-white font-black"
                  >
                    التالي
                    <ChevronLeft className="h-4 w-4 mr-1" />
                  </Button>
                ) : (
                  <Button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleSubmit()}
                    className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black"
                  >
                    {submitting ? <Loader2 className="h-4 w-4 animate-spin ml-1" /> : <CheckCircle2 className="h-4 w-4 ml-1" />}
                    تسليم وإظهار التقرير
                  </Button>
                )}
              </div>
            </div>

            {/* Question navigator */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 flex flex-wrap gap-1.5 justify-center">
              {questions.map((q, idx) => {
                const isAnswered = answers[String(q.index)]?.selectedIndex !== undefined;
                const isActive = idx === currentIndex;
                return (
                  <button
                    key={q.index}
                    type="button"
                    onClick={() => setCurrentIndex(idx)}
                    className={`h-8 w-8 rounded-lg text-[11px] font-black transition cursor-pointer ${
                      isActive
                        ? "bg-[#1677FF] text-white ring-2 ring-[#1677FF]/40"
                        : isAnswered
                          ? "bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300"
                          : "bg-slate-100 dark:bg-slate-800 text-slate-500 hover:bg-slate-200"
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* PICKER VIEW */}
        {!loading && !needLogin && !report && !sessionId && overview && (
          <div className="space-y-4">
            <section className="rounded-3xl bg-gradient-to-bl from-[#152553] via-[#193779] to-[#096269] text-white p-5 sm:p-6 space-y-2 shadow-md">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 border border-white/25 px-3 py-1 text-[11px] font-black">
                <Sparkles className="h-3.5 w-3.5" />
                تقييم مجاني قبل تفعيل الحساب
              </span>
              <h1 className="text-xl sm:text-2xl font-black">
                أهلاً يا {overview.student.name.split(/\s+/)[0]}! اختار نطاق تقييمك الشامل
              </h1>
              <p className="text-xs sm:text-sm text-cyan-100 leading-relaxed">
                اختار <strong>درس واحد</strong> لتحصل على <strong>20 سؤال</strong>، أو اختار{" "}
                <strong>وحدة / عدة وحدات / عدة دروس</strong> لتحصل على <strong>30 سؤال</strong> (اختيار من متعدد + صح وغلط) مع تقرير كامل قبل التفعيل.
              </p>
            </section>

            {overview.taxonomy.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-2">
                <AlertCircle className="h-7 w-7 text-amber-500 mx-auto" />
                <p className="text-sm font-black">لا توجد أسئلة متاحة لمرحلتك الدراسية حالياً</p>
                <p className="text-xs text-slate-500">يمكنك الدخول لمنصة الطالب وانتظار تفعيل الحساب.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {overview.taxonomy.map((u) => {
                  const unitSelected = selectedUnits.includes(u.unit);
                  const expanded = Boolean(expandedUnits[u.unit]);
                  const selectedInside = selectedLessons.filter((l) => l.unit === u.unit).length;
                  return (
                    <div
                      key={u.unit}
                      className={`rounded-2xl border bg-white dark:bg-slate-900 overflow-hidden transition ${
                        unitSelected || selectedInside > 0
                          ? "border-[#1677FF] shadow-xs"
                          : "border-slate-200 dark:border-slate-800"
                      }`}
                    >
                      <div className="p-3.5 flex items-center justify-between gap-3">
                        <label className="flex items-center gap-3 cursor-pointer flex-1 min-w-0">
                          <input
                            type="checkbox"
                            checked={unitSelected}
                            onChange={() => toggleUnit(u.unit)}
                            className="h-4 w-4 accent-[#1677FF] shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-black truncate">{u.unit}</p>
                            <p className="text-[11px] font-bold text-slate-500">
                              {u.totalQuestions} سؤال متاح ({u.mcqCount} اختياري • {u.tfCount} صح وغلط)
                              {!unitSelected && selectedInside > 0 ? ` • محدد ${selectedInside} درس` : ""}
                            </p>
                          </div>
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedUnits((prev) => ({ ...prev, [u.unit]: !prev[u.unit] }))
                          }
                          className="h-8 w-8 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 grid place-items-center cursor-pointer shrink-0"
                          aria-label="عرض الدروس"
                        >
                          <ChevronDown className={`h-4 w-4 transition-transform ${expanded ? "rotate-180" : ""}`} />
                        </button>
                      </div>
                      {expanded && (
                        <div className="border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {u.lessons.map((l) => {
                            const checked =
                              unitSelected ||
                              selectedLessons.some(
                                (item) => item.unit === u.unit && item.lesson === l.lesson,
                              );
                            return (
                              <label
                                key={`${u.unit}-${l.lesson}`}
                                className={`rounded-xl border p-2.5 flex items-center gap-2.5 cursor-pointer text-xs transition ${
                                  checked
                                    ? "border-[#1677FF] bg-blue-50 dark:bg-blue-500/15"
                                    : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleLesson(u.unit, l.lesson)}
                                  className="h-4 w-4 accent-[#1677FF] shrink-0"
                                />
                                <div className="min-w-0">
                                  <p className="font-bold truncate">{l.lesson}</p>
                                  <p className="text-[10px] text-slate-500">
                                    {l.totalQuestions} سؤال ({l.mcqCount} اختياري • {l.tfCount} صح وغلط)
                                  </p>
                                </div>
                              </label>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Sticky Action Bar */}
            <div className="sticky bottom-3 z-30 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md p-3.5 shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs font-bold space-y-0.5">
                {selectionSummary.hasSelection ? (
                  <>
                    <p className="text-slate-900 dark:text-white font-black">
                      سيتم توليد {selectionSummary.actualCount} سؤال{" "}
                      {selectionSummary.isSingleLesson ? "(درس واحد — 20 سؤال)" : "(وحدة/عدة دروس — 30 سؤال)"}
                    </p>
                    <p className="text-slate-500">
                      متاح في اختيارك: {selectionSummary.mcq} اختيار من متعدد + {selectionSummary.tf} صح وغلط
                    </p>
                  </>
                ) : (
                  <p className="text-slate-500">اختر درساً واحداً (20 سؤال) أو وحدة / عدة وحدات (30 سؤال)</p>
                )}
              </div>
              <Button
                type="button"
                disabled={!selectionSummary.hasSelection || selectionSummary.actualCount < 3 || starting}
                onClick={() => void handleStart()}
                className="rounded-xl h-11 px-6 bg-[#1677FF] hover:bg-[#1267DB] text-white font-black text-sm shrink-0"
              >
                {starting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin ml-1.5" />
                    جاري التجهيز…
                  </>
                ) : (
                  <>
                    <ClipboardCheck className="h-4 w-4 ml-1.5" />
                    ابدأ التقييم الآن
                  </>
                )}
              </Button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
