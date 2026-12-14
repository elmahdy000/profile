import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  BookOpen,
  Calendar,
  CheckCircle2,
  Compass,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Swords,
  Target,
  X,
  XCircle,
  Zap,
} from "lucide-react";
import { studentApi } from "@/components/kholasa/kholasa-api";

interface EduCompanionProps {
  studentName: string;
  activeTab: string;
  unresolvedMistakesCount: number;
  isHidden?: boolean;
  onNavigateTab: (tab: string) => void;
  onOpenKholasaLesson: (unit: string, lesson: string) => void;
}

interface EduStatusResponse {
  track: "ar" | "en";
  unresolvedMistakes: number;
  hasCompletedDiagnostic: boolean;
  latestReadinessPct: number | null;
  inProgressDiagnostic: {
    id: number;
    answeredCount: number;
    totalQuestions: number;
  } | null;
  nextPlanStep: {
    dayNumber: number;
    title: string;
    unit: string;
    lesson: string;
    stepLabel: string;
    kind: "kholasa" | "mistakes" | "practice";
    progressPct: number;
  } | null;
  weakestLesson: {
    unit: string;
    lesson: string;
    pct: number;
  } | null;
}

interface EduSearchResult {
  term: string;
  meaning: string;
  translation: string | null;
  unit: string;
  lesson: string;
  kind: "definition" | "concept";
}

interface EduQuickQuestion {
  questionBankId: number;
  unit: string;
  lesson: string;
  concept: string;
  questionType: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string | null;
  fromWeakLesson: boolean;
}

function isEnglishText(text?: string | null): boolean {
  if (!text) return false;
  const latin = (text.match(/[A-Za-z]/g) ?? []).length;
  const arabic = (text.match(/[\u0600-\u06FF]/g) ?? []).length;
  return latin > 0 && latin >= arabic;
}

function getFirstName(fullName: string): string {
  const clean = String(fullName || "").trim();
  if (!clean) return "يا بطل";
  return clean.split(/\s+/)[0] || "يا بطل";
}

export function EduCompanion({
  studentName,
  activeTab,
  unresolvedMistakesCount,
  isHidden = false,
  onNavigateTab,
  onOpenKholasaLesson,
}: EduCompanionProps) {
  const [busyInActivity, setBusyInActivity] = useState(false);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"coach" | "ask" | "quiz">("coach");

  // Live coach status
  const [status, setStatus] = useState<EduStatusResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);

  // Instant textbook lookup
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<EduSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);

  // 10-second micro-quiz
  const [quickQ, setQuickQ] = useState<EduQuickQuestion | null>(null);
  const [loadingQ, setLoadingQ] = useState(false);
  const [pickedOpt, setPickedOpt] = useState<number | null>(null);

  const firstName = useMemo(() => getFirstName(studentName), [studentName]);

  // Auto-hide smoothly whenever student enters an active exam or live game
  useEffect(() => {
    const onBusy = (ev: Event) => {
      const detail = (ev as CustomEvent<{ busy?: boolean }>).detail;
      setBusyInActivity(Boolean(detail?.busy));
      if (detail?.busy) setOpen(false);
    };
    window.addEventListener("edu:busy", onBusy);
    return () => window.removeEventListener("edu:busy", onBusy);
  }, []);

  const fetchStatus = useCallback(async () => {
    setLoadingStatus(true);
    try {
      const res = await studentApi<EduStatusResponse>("/api/learning/edu/status");
      setStatus(res);
    } catch {
      // non-fatal
    } finally {
      setLoadingStatus(false);
    }
  }, []);

  // Refresh real status whenever panel opens on coach tab
  useEffect(() => {
    if (open && mode === "coach") {
      void fetchStatus();
    }
  }, [open, mode, activeTab, fetchStatus]);

  const runSearch = useCallback(async (q: string) => {
    const trimmed = q.trim();
    if (trimmed.length < 2) {
      setSearchResults([]);
      setHasSearched(false);
      return;
    }
    setSearching(true);
    setHasSearched(true);
    try {
      const res = await studentApi<{ query: string; results: EduSearchResult[] }>(
        `/api/learning/edu/ask?q=${encodeURIComponent(trimmed)}`,
      );
      setSearchResults(res.results || []);
    } catch {
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  }, []);

  const fetchQuickQuestion = useCallback(async (excludeId?: number) => {
    setLoadingQ(true);
    setPickedOpt(null);
    try {
      const res = await studentApi<EduQuickQuestion>(
        `/api/learning/edu/quick-question${excludeId ? `?excludeId=${excludeId}` : ""}`,
      );
      setQuickQ(res);
    } catch {
      setQuickQ(null);
    } finally {
      setLoadingQ(false);
    }
  }, []);

  // Load first quick question automatically when opening quiz tab
  useEffect(() => {
    if (open && mode === "quiz" && !quickQ && !loadingQ) {
      void fetchQuickQuestion();
    }
  }, [open, mode, quickQ, loadingQ, fetchQuickQuestion]);

  const handleQuickAnswer = (optIdx: number) => {
    if (!quickQ || pickedOpt !== null) return;
    setPickedOpt(optIdx);
    void studentApi("/api/learning/edu/quick-answer", {
      method: "POST",
      body: JSON.stringify({ questionBankId: quickQ.questionBankId, selectedOption: optIdx }),
    }).catch(() => {});
  };

  if (isHidden || busyInActivity) {
    return null;
  }

  const effectiveMistakes = status?.unresolvedMistakes ?? unresolvedMistakesCount;
  const suggestionChips =
    status?.track === "en"
      ? ["TLS", "PDCA", "CRAP", "Zero Trust", "Qubit"]
      : ["التشفير", "قانون مور", "PDCA", "الثقة الصفرية", "التحيز"];

  return (
    <div
      dir="rtl"
      className="fixed bottom-[76px] lg:bottom-5 left-3 lg:left-5 z-40 pointer-events-none flex items-end gap-2.5 max-w-[calc(100vw-24px)] print:hidden"
    >
      {/* Floating إيدو Avatar Button */}
      <motion.button
        type="button"
        onClick={() => setOpen((v) => !v)}
        animate={{ y: [0, -4, 0] }}
        transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
        aria-label="إيدو — مساعدك الذكي في المذاكرة"
        title="إيدو — اسأله، اختبر نفسك، أو اعرف خطوتك الجاية"
        className="pointer-events-auto relative h-[64px] w-[58px] sm:h-[70px] sm:w-[64px] shrink-0 grid place-items-center cursor-pointer focus:outline-none group"
      >
        {!open && (
          <span className="absolute -top-0.5 right-0 h-3 w-3 rounded-full bg-emerald-500 ring-2 ring-background animate-pulse z-10" />
        )}
        <svg viewBox="0 0 100 110" className="w-full h-full drop-shadow-md transition-transform group-hover:scale-105">
          <defs>
            <linearGradient id="eduBodyGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#2563EB" />
              <stop offset="100%" stopColor="#4F46E5" />
            </linearGradient>
            <linearGradient id="eduVisorGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#0F172A" />
              <stop offset="100%" stopColor="#1E293B" />
            </linearGradient>
          </defs>
          <ellipse cx="50" cy="103" rx="22" ry="4.5" fill="#2563EB" opacity="0.22" />
          <line x1="50" y1="18" x2="50" y2="10" stroke="#38BDF8" strokeWidth="3" strokeLinecap="round" />
          <circle cx="50" cy="8" r="5" fill="#38BDF8" />
          <rect x="20" y="18" width="60" height="46" rx="18" fill="url(#eduBodyGrad)" />
          <rect x="13" y="33" width="7" height="16" rx="3.5" fill="#38BDF8" />
          <rect x="80" y="33" width="7" height="16" rx="3.5" fill="#38BDF8" />
          <rect x="27" y="26" width="46" height="30" rx="11" fill="url(#eduVisorGrad)" />
          <circle cx="40" cy="40" r="4.6" fill="#38BDF8" />
          <circle cx="60" cy="40" r="4.6" fill="#38BDF8" />
          <circle cx="41.5" cy="38.5" r="1.5" fill="#FFFFFF" />
          <circle cx="61.5" cy="38.5" r="1.5" fill="#FFFFFF" />
          <path d="M 42 49 Q 50 55 58 49" fill="none" stroke="#34D399" strokeWidth="2.6" strokeLinecap="round" />
          <rect x="30" y="67" width="40" height="27" rx="12" fill="url(#eduBodyGrad)" />
          <rect x="40" y="75" width="20" height="10" rx="5" fill="#0F172A" opacity="0.55" />
          <circle cx="50" cy="80" r="3" fill="#34D399" />
          <path d="M 70 72 Q 86 64 89 52" fill="none" stroke="#38BDF8" strokeWidth="6" strokeLinecap="round" />
          <path d="M 30 72 Q 19 78 21 86" fill="none" stroke="#60A5FA" strokeWidth="6" strokeLinecap="round" />
        </svg>
        <span className="mt-[-6px] rounded-full bg-[#1D4ED8] text-white px-2.5 py-0.5 text-[10px] font-black shadow-xs">
          إيدو
        </span>
      </motion.button>

      {/* Interactive 3-Tab Assistant Panel */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 10 }}
            transition={{ duration: 0.18 }}
            className="pointer-events-auto w-[310px] sm:w-[360px] rounded-3xl border border-blue-200/80 dark:border-blue-500/30 bg-card shadow-2xl shadow-slate-900/15 overflow-hidden"
          >
            {/* Header */}
            <div className="bg-gradient-to-l from-[#2563EB] to-indigo-700 px-4 py-3 text-white flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Sparkles className="h-4 w-4 text-sky-300 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-black truncate">إيدو · مساعدك الشخصي</p>
                  <p className="text-[10px] text-white/80 truncate">أهلاً يا {firstName} — جاهز ننجز سوا!</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="إغلاق إيدو"
                className="h-7 w-7 rounded-lg bg-white/15 hover:bg-white/25 grid place-items-center transition cursor-pointer shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* 3 Superpower Mode Tabs */}
            <div className="grid grid-cols-3 gap-1 p-1.5 bg-muted/50 border-b border-border/70 text-[11px] font-extrabold">
              <button
                type="button"
                onClick={() => setMode("coach")}
                className={`h-8 rounded-xl flex items-center justify-center gap-1 transition cursor-pointer ${
                  mode === "coach"
                    ? "bg-[#2563EB] text-white shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Compass className="h-3.5 w-3.5" />
                خطوتك
              </button>
              <button
                type="button"
                onClick={() => setMode("ask")}
                className={`h-8 rounded-xl flex items-center justify-center gap-1 transition cursor-pointer ${
                  mode === "ask"
                    ? "bg-[#2563EB] text-white shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Search className="h-3.5 w-3.5" />
                اسأل إيدو
              </button>
              <button
                type="button"
                onClick={() => setMode("quiz")}
                className={`h-8 rounded-xl flex items-center justify-center gap-1 transition cursor-pointer ${
                  mode === "quiz"
                    ? "bg-[#2563EB] text-white shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Zap className="h-3.5 w-3.5" />
                سؤال سريع
              </button>
            </div>

            {/* Panel Body */}
            <div className="p-3.5 max-h-[360px] overflow-y-auto space-y-2.5">
              {/* ─── TAB 1: LIVE PERSONAL COACH ─── */}
              {mode === "coach" && (
                <>
                  {loadingStatus && !status ? (
                    <div className="py-8 flex flex-col items-center gap-2 text-muted-foreground">
                      <Loader2 className="h-5 w-5 animate-spin text-[#2563EB]" />
                      <span className="text-xs font-bold">بقرأ مستواك وخطة مذاكرتك...</span>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {/* 1. In-Progress Diagnostic Resume */}
                      {status?.inProgressDiagnostic && (
                        <div className="rounded-2xl border border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-500/10 p-3 space-y-2">
                          <p className="text-xs font-black text-[#1D4ED8] dark:text-blue-300 flex items-center gap-1.5">
                            <Target className="h-3.5 w-3.5" />
                            تقييمك الشامل مستنّيك!
                          </p>
                          <p className="text-[11px] text-foreground/85">
                            جاوبت {status.inProgressDiagnostic.answeredCount} من {status.inProgressDiagnostic.totalQuestions} سؤال — كمل عشان أطلّعلك خطة مذاكرتك.
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setOpen(false);
                              onNavigateTab("diagnostic");
                            }}
                            className="w-full h-8 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-extrabold cursor-pointer"
                          >
                            استكمل التقييم الآن
                          </button>
                        </div>
                      )}

                      {/* 2. Active Study Plan Next Step */}
                      {status?.nextPlanStep ? (
                        <div className="rounded-2xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/60 dark:bg-emerald-500/10 p-3 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-black text-emerald-800 dark:text-emerald-300 flex items-center gap-1">
                              <Calendar className="h-3.5 w-3.5" />
                              مهمتك الجاية ({status.nextPlanStep.progressPct}%)
                            </span>
                          </div>
                          <p className="text-xs font-extrabold text-foreground">{status.nextPlanStep.title}</p>
                          <p className="text-[11px] text-muted-foreground">{status.nextPlanStep.stepLabel}</p>
                          <button
                            type="button"
                            onClick={() => {
                              setOpen(false);
                              if (status.nextPlanStep!.kind === "kholasa") {
                                onOpenKholasaLesson(status.nextPlanStep!.unit, status.nextPlanStep!.lesson);
                              } else if (status.nextPlanStep!.kind === "mistakes") {
                                onNavigateTab("mistakes");
                              } else {
                                onNavigateTab("duels");
                              }
                            }}
                            className="w-full h-8 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer"
                          >
                            نفّذ المهمة دلوقتي
                          </button>
                        </div>
                      ) : !status?.inProgressDiagnostic && !status?.hasCompletedDiagnostic ? (
                        <div className="rounded-2xl border border-blue-200 dark:border-blue-500/30 bg-blue-50/60 dark:bg-blue-500/10 p-3 space-y-2">
                          <p className="text-xs font-black text-[#1D4ED8] dark:text-blue-300">ابدأ من هنا يا {firstName}!</p>
                          <p className="text-[11px] text-foreground/85 leading-relaxed">
                            لسه ما عملتش «التقييم الشامل» — ادخله دلوقتي وهطلعلك أضعف دروسك وخطة مذاكرة يوم بيوم.
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setOpen(false);
                              onNavigateTab("diagnostic");
                            }}
                            className="w-full h-8 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-extrabold cursor-pointer"
                          >
                            افتح التقييم الشامل
                          </button>
                        </div>
                      ) : null}

                      {/* 3. Weakest Lesson Quick Jump */}
                      {status?.weakestLesson && status.weakestLesson.pct < 80 && (
                        <div className="rounded-2xl border border-border bg-background p-3 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-[11px] text-muted-foreground font-bold">أضعف درس عندك ({status.weakestLesson.pct}%)</p>
                            <p className="text-xs font-extrabold text-foreground truncate">{status.weakestLesson.lesson}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setOpen(false);
                              onOpenKholasaLesson(status.weakestLesson!.unit, status.weakestLesson!.lesson);
                            }}
                            className="shrink-0 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#1D4ED8] dark:text-blue-300 border border-blue-200/70 px-2.5 py-1.5 text-[11px] font-extrabold cursor-pointer"
                          >
                            افتح الزتونة
                          </button>
                        </div>
                      )}

                      {/* 4. Quick Shortcuts Row */}
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setOpen(false);
                            onNavigateTab("mistakes");
                          }}
                          className="rounded-xl border border-amber-200 dark:border-amber-500/30 bg-amber-50/70 dark:bg-amber-500/10 p-2.5 text-right hover:bg-amber-100/70 transition cursor-pointer"
                        >
                          <p className="text-[11px] font-black text-amber-800 dark:text-amber-300 flex items-center gap-1">
                            <ShieldCheck className="h-3.5 w-3.5" />
                            ركن غلطاتي
                          </p>
                          <p className="text-[10px] text-muted-foreground mt-0.5">
                            {effectiveMistakes > 0 ? `${effectiveMistakes} غلطات للمراجعة` : "فاضي ونظيف ✓"}
                          </p>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setOpen(false);
                            onNavigateTab("duels");
                          }}
                          className="rounded-xl border border-blue-200 dark:border-blue-500/30 bg-blue-50/60 dark:bg-blue-500/10 p-2.5 text-right hover:bg-blue-100/70 transition cursor-pointer"
                        >
                          <p className="text-[11px] font-black text-[#1D4ED8] dark:text-blue-300 flex items-center gap-1">
                            <Swords className="h-3.5 w-3.5" />
                            ساحة الألعاب
                          </p>
                          <p className="text-[10px] text-muted-foreground mt-0.5">تحدّى نفسك أو صاحبك</p>
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}

              {/* ─── TAB 2: INSTANT OFFICIAL TEXTBOOK SEARCH ─── */}
              {mode === "ask" && (
                <div className="space-y-2.5">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void runSearch(searchQuery);
                    }}
                    className="flex items-center gap-1.5"
                  >
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="اسأل عن أي مصطلح (TLS، PDCA، التشفير...)"
                      className="flex-1 h-9 rounded-xl border border-border bg-background px-3 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
                    />
                    <button
                      type="submit"
                      disabled={searching}
                      className="h-9 px-3 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-extrabold cursor-pointer shrink-0"
                    >
                      {searching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "ابحث"}
                    </button>
                  </form>

                  {/* Quick Suggestion Chips */}
                  <div className="flex flex-wrap items-center gap-1">
                    {suggestionChips.map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        onClick={() => {
                          setSearchQuery(chip);
                          void runSearch(chip);
                        }}
                        className="rounded-full bg-muted hover:bg-blue-50 hover:text-[#1D4ED8] px-2.5 py-1 text-[10px] font-bold text-muted-foreground transition cursor-pointer"
                      >
                        {chip}
                      </button>
                    ))}
                  </div>

                  {searching ? (
                    <div className="py-6 grid place-items-center">
                      <Loader2 className="h-5 w-5 animate-spin text-[#2563EB]" />
                    </div>
                  ) : hasSearched && searchResults.length === 0 ? (
                    <p className="text-xs text-muted-foreground text-center py-4">
                      ملقتش مصطلح مطابق لـ «{searchQuery}» — جرّب كلمة أقصر أو اضغط على المقترحات فوق.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {searchResults.map((r, idx) => {
                        const isEn = isEnglishText(r.meaning);
                        return (
                          <div key={idx} className="rounded-2xl border border-border/80 bg-background p-3 space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span dir={isEnglishText(r.term) ? "ltr" : "rtl"} className="text-xs font-black text-[#1D4ED8] dark:text-blue-300">
                                {r.term}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setOpen(false);
                                  onOpenKholasaLesson(r.unit, r.lesson);
                                }}
                                className="shrink-0 inline-flex items-center gap-1 text-[10px] font-extrabold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                              >
                                <BookOpen className="h-3 w-3" />
                                افتح الدرس
                              </button>
                            </div>
                            <p dir={isEn ? "ltr" : "rtl"} className={`text-[11px] text-foreground/90 leading-relaxed ${isEn ? "text-left" : "text-right"}`}>
                              {r.meaning}
                            </p>
                            {r.translation && (
                              <p className="text-[11px] text-muted-foreground leading-relaxed border-t border-border/50 pt-1">
                                {r.translation}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* ─── TAB 3: 10-SECOND INSTANT MICRO-QUIZ ─── */}
              {mode === "quiz" && (
                <div className="space-y-2.5">
                  {loadingQ ? (
                    <div className="py-8 flex flex-col items-center gap-2 text-muted-foreground">
                      <Loader2 className="h-5 w-5 animate-spin text-[#2563EB]" />
                      <span className="text-xs font-bold">بختارلك سؤال ذكي من المنهج...</span>
                    </div>
                  ) : !quickQ ? (
                    <div className="py-6 text-center space-y-2">
                      <p className="text-xs text-muted-foreground">تعذر تحميل سؤال سريع دلوقتي.</p>
                      <button
                        type="button"
                        onClick={() => void fetchQuickQuestion()}
                        className="rounded-xl bg-[#2563EB] text-white px-3 py-1.5 text-xs font-bold cursor-pointer"
                      >
                        جرّب تاني
                      </button>
                    </div>
                  ) : (
                    (() => {
                      const isEnQ = isEnglishText(quickQ.prompt);
                      return (
                        <div className="space-y-2.5">
                          <div className="flex items-center justify-between gap-1.5 text-[10px] font-bold">
                            <span className="rounded-lg bg-blue-50 dark:bg-blue-500/15 text-[#1D4ED8] dark:text-blue-300 px-2 py-0.5 truncate max-w-[200px]">
                              {quickQ.concept}
                            </span>
                            {quickQ.fromWeakLesson && (
                              <span className="rounded-lg bg-amber-50 text-amber-700 px-2 py-0.5 shrink-0">
                                من أضعف دروسك
                              </span>
                            )}
                          </div>

                          <p dir={isEnQ ? "ltr" : "rtl"} className={`text-xs font-extrabold text-foreground leading-relaxed ${isEnQ ? "text-left" : "text-right"}`}>
                            {quickQ.prompt}
                          </p>

                          <div className="space-y-1.5">
                            {quickQ.options.map((opt, idx) => {
                              const answered = pickedOpt !== null;
                              const isCorrectOpt = idx === quickQ.correctIndex;
                              const isPicked = idx === pickedOpt;
                              let cls = "border-border bg-background hover:border-blue-300";
                              if (answered) {
                                if (isCorrectOpt) cls = "border-emerald-500 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-200";
                                else if (isPicked) cls = "border-rose-500 bg-rose-50 dark:bg-rose-500/15 text-rose-800 dark:text-rose-200";
                                else cls = "border-border/50 opacity-60";
                              }
                              return (
                                <button
                                  key={idx}
                                  type="button"
                                  disabled={answered}
                                  onClick={() => handleQuickAnswer(idx)}
                                  dir={isEnQ ? "ltr" : "rtl"}
                                  className={`w-full rounded-xl border px-3 py-2 text-[11px] font-bold flex items-center justify-between gap-2 transition cursor-pointer ${
                                    isEnQ ? "text-left" : "text-right"
                                  } ${cls}`}
                                >
                                  <span className="flex-1">{opt}</span>
                                  {answered && isCorrectOpt && <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />}
                                  {answered && isPicked && !isCorrectOpt && <XCircle className="h-4 w-4 text-rose-600 shrink-0" />}
                                </button>
                              );
                            })}
                          </div>

                          {pickedOpt !== null && (
                            <div className="space-y-2 pt-1">
                              {quickQ.explanation && (
                                <div dir={isEnglishText(quickQ.explanation) ? "ltr" : "rtl"} className="rounded-xl bg-blue-50/70 dark:bg-blue-500/10 border border-blue-200/60 p-2.5 text-[11px] text-foreground/90 leading-relaxed">
                                  <span className="font-extrabold text-[#1D4ED8] dark:text-blue-300">
                                    {isEnglishText(quickQ.explanation) ? "Why: " : "الشرح: "}
                                  </span>
                                  {quickQ.explanation}
                                </div>
                              )}
                              <button
                                type="button"
                                onClick={() => void fetchQuickQuestion(quickQ.questionBankId)}
                                className="w-full h-9 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                              >
                                <RefreshCw className="h-3.5 w-3.5" />
                                سؤال تاني سريع ⚡
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })()
                  )}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
