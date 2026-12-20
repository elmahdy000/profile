import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence } from "framer-motion";
import {
  BookOpen,
  Bot,
  Brain,
  CheckCircle2,
  Compass,
  Flame,
  Headphones,
  Loader2,
  RotateCcw,
  Search,
  Target,
  Volume2,
  Zap,
} from "lucide-react";
import { studentApi } from "../../kholasa/kholasa-api";
import { EduMasteryMap } from "../EduMasteryMap";
import { EduRemedialDrill } from "../EduRemedialDrill";
import { isEnglishText, speakTerm, textDirection } from "../eduSpeech";
import { type MasteryReport, type MasteryRow } from "../eduMastery";

type RecallCard = {
  term: string;
  meaning: string;
  translation: string;
  lesson: string;
  unit: string;
  focused: boolean;
};

type EduStatus = {
  track: "ar" | "en";
  unresolvedMistakes: number;
  solvedToday: number;
  solvedLast48h: number;
  totalSolvedEver: number;
  streakDays: number;
  streakAtRisk: boolean;
  accuracyLast48h: number;
  essayAttemptsCount: number;
  essayWeakCount: number;
  essayAvgPct: number | null;
  whatsappNumber?: string;
  weakestLesson: { unit: string; lesson: string; pct: number } | null;
  weeklyActivity?: Array<{ dayKey: string; count: number }>;
};

type EduSearchResult = {
  term: string;
  meaning: string;
  explanation?: string | null;
  translation: string | null;
  options?: string[];
  correctIndex?: number | null;
  concept?: string | null;
  unit: string;
  lesson: string;
  kind: "definition" | "concept" | "mcq" | "true_false" | "essay";
};

type EduQuickQuestion = {
  questionBankId: number;
  unit: string;
  lesson: string;
  concept: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string | null;
  fromWeakLesson: boolean;
};

type Props = {
  studentName: string;
  initialDrillKey?: string | null;
  onInitialDrillHandled?: () => void;
  onOpenKholasaLesson: (unit: string, lesson: string) => void;
  onOpenEssayCoach: () => void;
  onNavigateTab: (tab: string) => void;
};

const WEEKDAY_AR = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

function firstNameOf(name: string): string {
  const clean = String(name || "").trim();
  if (!clean) return "يا بطل";
  return clean.split(/\s+/)[0] || "يا بطل";
}

function dayLabel(dayKey: string, index: number): string {
  if (index === 6) return "النهارده";
  if (index === 5) return "امبارح";
  const date = new Date(`${dayKey}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? "" : WEEKDAY_AR[date.getUTCDay()];
}

function EduHeroRobot() {
  return (
    <svg width="52" height="54" viewBox="0 0 60 60" aria-hidden="true">
      <path d="M30 16V6" stroke="#79efe0" strokeWidth="3" />
      <circle cx="30" cy="6" r="4" fill="#fdce6d" />
      <rect x="1" y="26" width="58" height="15" rx="6" fill="#6be8df" />
      <rect x="6" y="13" width="48" height="41" rx="17" fill="#e9f6ff" />
      <rect x="11" y="19" width="38" height="27" rx="12" fill="#10244d" />
      <path d="M22 28v5m16-5v5" stroke="#82ffef" strokeWidth="4" strokeLinecap="round" />
      <path d="M26 38Q30 42 34 38" fill="none" stroke="white" strokeWidth="2" />
    </svg>
  );
}

export function EduTab({
  studentName,
  initialDrillKey,
  onInitialDrillHandled,
  onOpenKholasaLesson,
  onOpenEssayCoach,
  onNavigateTab,
}: Props) {
  const firstName = useMemo(() => firstNameOf(studentName), [studentName]);

  const [status, setStatus] = useState<EduStatus | null>(null);
  const [recall, setRecall] = useState<{ card: RecallCard | null; track: "ar" | "en" } | null>(null);
  const [mastery, setMastery] = useState<MasteryReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [revealed, setRevealed] = useState(false);
  const mountedRef = useRef(true);

  const [drill, setDrill] = useState<{ key: string; label: string } | null>(null);

  const [quickQ, setQuickQ] = useState<EduQuickQuestion | null>(null);
  const [loadingQ, setLoadingQ] = useState(false);
  const [quizError, setQuizError] = useState("");
  const [savingAnswer, setSavingAnswer] = useState(false);
  const [pickedOpt, setPickedOpt] = useState<number | null>(null);

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "questions" | "definitions">("all");
  const [results, setResults] = useState<EduSearchResult[]>([]);
  const [searchCounts, setSearchCounts] = useState<{ all: number; definitions: number; questions: number } | null>(null);
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  const [searchError, setSearchError] = useState("");
  const searchReqIdRef = useRef(0);

  const load = useCallback(async () => {
    if (!mountedRef.current) return;
    setLoading(true);
    setError("");
    const [statusRes, recallRes, masteryRes] = await Promise.allSettled([
      studentApi<EduStatus>("/api/learning/edu/status"),
      studentApi<{ card: RecallCard | null; track: "ar" | "en" }>("/api/learning/edu/recall"),
      studentApi<MasteryReport>("/api/learning/edu/mastery"),
    ]);
    if (!mountedRef.current) return;

    if (statusRes.status === "fulfilled") setStatus(statusRes.value);
    if (recallRes.status === "fulfilled") setRecall(recallRes.value);
    if (masteryRes.status === "fulfilled") setMastery(masteryRes.value);

    if (statusRes.status === "rejected" && masteryRes.status === "rejected") {
      setError("تعذر تحميل بيانات إيدو — تحقق من الاتصال.");
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void load();
    return () => {
      mountedRef.current = false;
    };
  }, [load]);

  // A drill requested from the floating companion (weakest lesson / mastery map).
  useEffect(() => {
    if (!initialDrillKey) return;
    setDrill({ key: initialDrillKey, label: "" });
    onInitialDrillHandled?.();
  }, [initialDrillKey, onInitialDrillHandled]);

  const track = recall?.track ?? status?.track ?? "ar";
  const card = recall?.card ?? null;
  const isEn = track === "en";
  const streakDays = status?.streakDays ?? 0;
  const solvedToday = status?.solvedToday ?? 0;
  const streakAtRisk = Boolean(status?.streakAtRisk);

  const drillLabel = useMemo(() => {
    if (!drill) return "";
    if (drill.label) return drill.label;
    const row = mastery?.rows.find((r) => r.key === drill.key);
    return row ? `${row.unit} • ${row.lesson}` : "";
  }, [drill, mastery]);

  const fetchQuickQuestion = useCallback(async () => {
    setLoadingQ(true);
    setQuizError("");
    setPickedOpt(null);
    try {
      const res = await studentApi<EduQuickQuestion>("/api/learning/edu/quick-question");
      setQuickQ(res);
    } catch (e) {
      setQuizError((e as Error).message || "تعذر تحميل السؤال");
      setQuickQ(null);
    } finally {
      setLoadingQ(false);
    }
  }, []);

  const handleQuickAnswer = useCallback(
    async (optionIndex: number) => {
      if (!quickQ || pickedOpt !== null || savingAnswer) return;
      setSavingAnswer(true);
      setQuizError("");
      try {
        const result = await studentApi<{ isCorrect: boolean; correctIndex: number }>(
          "/api/learning/edu/quick-answer",
          {
            method: "POST",
            body: JSON.stringify({ questionBankId: quickQ.questionBankId, selectedOption: optionIndex }),
          },
        );
        setQuickQ({ ...quickQ, correctIndex: result.correctIndex });
        setPickedOpt(optionIndex);
        void load();
      } catch (e) {
        setQuizError((e as Error).message || "تعذر حفظ الإجابة. جرّب تاني.");
      } finally {
        setSavingAnswer(false);
      }
    },
    [quickQ, pickedOpt, savingAnswer, load],
  );

  const runSearch = useCallback(
    async (term: string, filterOverride?: "all" | "questions" | "definitions") => {
      const reqId = ++searchReqIdRef.current;
      const trimmed = term.trim();
      const activeFilter = filterOverride ?? filter;
      if (trimmed.length < 2) {
        setResults([]);
        setSearchCounts(null);
        setSearched(false);
        setSearchError("");
        setSearching(false);
        return;
      }
      setSearching(true);
      setSearched(true);
      setSearchError("");
      try {
        const res = await studentApi<{
          query: string;
          counts?: { all: number; definitions: number; questions: number };
          results: EduSearchResult[];
        }>(`/api/learning/edu/ask?q=${encodeURIComponent(trimmed)}&type=${encodeURIComponent(activeFilter)}`);
        if (reqId !== searchReqIdRef.current) return;
        setResults(res.results || []);
        setSearchCounts(res.counts || null);
      } catch (e) {
        if (reqId !== searchReqIdRef.current) return;
        setResults([]);
        setSearchCounts(null);
        setSearchError((e as Error).message || "تعذر البحث");
      } finally {
        if (reqId === searchReqIdRef.current) setSearching(false);
      }
    },
    [filter],
  );

  const suggestionChips = isEn
    ? ["TLS", "PDCA", "CRAP", "Zero Trust", "Qubit"]
    : ["التشفير", "قانون مور", "PDCA", "الثقة الصفرية", "التحيز"];

  const whatsapp = `https://wa.me/${String(status?.whatsappNumber || "201066711545").replace(/\D/g, "") || "201066711545"}`;

  const weekly = status?.weeklyActivity ?? [];
  const weekMax = Math.max(1, ...weekly.map((d) => d.count));

  return (
    <div dir="rtl" className="mx-auto max-w-4xl space-y-4">
      {/* ─── HERO ─── */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-bl from-[#152553] via-[#193779] to-[#096269] p-4 text-white shadow-sm sm:p-5 print:hidden">
        <div className="flex items-start gap-3 flex-wrap">
          <EduHeroRobot />
          <div className="min-w-0 flex-1">
            <h1 className="text-base font-black">إيدو معاك يا {firstName}</h1>
            <p className="text-xs text-cyan-100">
              {status
                ? isEn
                  ? "لغات • English + عربي"
                  : "المسار العربي"
                : "رفيق مذاكرتك — بقرأ مستواك دلوقتي…"}
            </p>
          </div>
          {status && (
            <span className="rounded-full bg-white/15 border border-white/20 px-2.5 py-1 text-[11px] font-black">
              {streakDays > 0 ? `🔥 ${streakDays} ${streakDays === 1 ? "يوم" : streakDays === 2 ? "يومين" : "أيام"}` : "ابدأ سلسلتك"}
            </span>
          )}
        </div>

        {status && (
          <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-center">
            {[
              { label: "النهارده", value: solvedToday },
              { label: "آخر 48 ساعة", value: status.solvedLast48h },
              { label: "الإجمالي", value: status.totalSolvedEver },
              { label: "الدقة", value: `${status.accuracyLast48h}%` },
            ].map((stat) => (
              <div key={stat.label} className="rounded-xl bg-white/10 border border-white/15 px-2 py-1.5">
                <p className="text-sm font-black tabular-nums">{stat.value}</p>
                <p className="text-[10px] text-cyan-100">{stat.label}</p>
              </div>
            ))}
          </div>
        )}

        {streakAtRisk && (
          <div className="mt-3 rounded-2xl border border-orange-300/70 bg-orange-400/15 px-3 py-2 flex items-center gap-2">
            <Flame className="h-4 w-4 text-orange-300 shrink-0 animate-pulse" />
            <p className="text-[11px] font-extrabold leading-snug">
              سلسلتك هتضيع النهارده — حل سؤال واحد بس وخلّي النار تشتعل 🔥
            </p>
          </div>
        )}

        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              if (!quickQ && !loadingQ) void fetchQuickQuestion();
              document.getElementById("edu-quiz-card")?.scrollIntoView({ behavior: "smooth", block: "center" });
            }}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#a5f4de] text-[#113a46] px-3 py-2.5 text-xs font-black"
          >
            <Zap className="h-4 w-4" />
            سؤال سريع
          </button>
          <button
            type="button"
            onClick={() => document.getElementById("edu-search-card")?.scrollIntoView({ behavior: "smooth", block: "center" })}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3 py-2.5 text-xs font-black hover:bg-white/15"
          >
            <Search className="h-4 w-4" />
            اسأل إيدو
          </button>
          <button
            type="button"
            onClick={onOpenEssayCoach}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3 py-2.5 text-xs font-black hover:bg-white/15"
          >
            <Brain className="h-4 w-4" />
            سمّع وصحّح
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab("diagnostic")}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3 py-2.5 text-xs font-black hover:bg-white/15"
          >
            <Compass className="h-4 w-4" />
            خطتي
          </button>
        </div>
      </section>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 dark:bg-rose-500/10 p-3 flex items-center justify-between gap-2">
          <p className="text-xs font-bold text-rose-800 dark:text-rose-200">{error}</p>
          <button
            type="button"
            onClick={() => void load()}
            className="shrink-0 rounded-xl bg-rose-600 hover:bg-rose-700 text-white px-3 py-1.5 text-[11px] font-extrabold cursor-pointer"
          >
            إعادة المحاولة
          </button>
        </div>
      )}

      {/* ─── DAILY RECALL CARD ─── */}
      {card && (
        <section className="rounded-2xl border border-border bg-card p-3.5 space-y-2">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <BookOpen size={15} className="text-[#2563EB]" />
            {card.focused ? "بطاقة اليوم من درس محتاج مراجعة" : "بطاقة اليوم"} • {card.lesson}
          </div>
          <p className="text-xs text-muted-foreground">تقدر تعرّف المصطلح من غير ما تبص؟</p>
          <div className="flex items-start justify-between gap-2">
            <h2 dir="auto" className="text-lg font-black break-words">
              {card.term}
            </h2>
            <button
              type="button"
              onClick={() => speakTerm(`${card.term}. ${card.meaning}`)}
              aria-label="اسمع النطق"
              className="h-7 w-7 shrink-0 rounded-lg bg-blue-50 dark:bg-blue-500/15 text-[#2563EB] grid place-items-center hover:bg-blue-100 cursor-pointer"
            >
              <Volume2 className="h-3.5 w-3.5" />
            </button>
          </div>
          {revealed && (
            <div className="space-y-1 text-sm leading-6" aria-live="polite">
              <p dir="auto">{card.meaning}</p>
              {card.translation && card.translation !== card.meaning && (
                <p dir="auto" className="text-muted-foreground">
                  {card.translation}
                </p>
              )}
            </div>
          )}
          <button
            type="button"
            aria-expanded={revealed}
            onClick={() => setRevealed((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-black text-[#1D4ED8] dark:text-blue-300 cursor-pointer"
          >
            {revealed ? <RotateCcw size={15} /> : <CheckCircle2 size={15} />}
            {revealed ? "جرّب تفتكر تاني" : "اكشف الإجابة"}
          </button>
        </section>
      )}

      {/* ─── MASTERY MAP + REMEDIAL DRILL ─── */}
      <section className="rounded-2xl border border-border bg-card p-3.5 space-y-3">
        <EduMasteryMap
          report={mastery}
          loading={loading}
          error={mastery ? undefined : error || undefined}
          onRetry={() => void load()}
          onStartDrill={(row: MasteryRow) => setDrill({ key: row.key, label: `${row.unit} • ${row.lesson}` })}
          onOpenLesson={onOpenKholasaLesson}
        />
      </section>

      {/* ─── QUICK QUIZ ─── */}
      <section id="edu-quiz-card" className="rounded-2xl border border-border bg-card p-3.5 space-y-2.5 scroll-mt-20">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="h-7 w-7 rounded-xl bg-amber-100 text-amber-600 dark:bg-amber-500/15 grid place-items-center">
              <Zap className="h-4 w-4" />
            </span>
            <div>
              <p className="text-xs font-black text-foreground">سؤال سريع من درسك</p>
              <p className="text-[10px] text-muted-foreground">
                {status?.weakestLesson ? `بيبدأ من أضعف دروسك: ${status.weakestLesson.lesson}` : "أسئلة من بنك أسئلتك"}
              </p>
            </div>
          </div>
          {quickQ && (
            <button
              type="button"
              onClick={() => void fetchQuickQuestion()}
              disabled={savingAnswer}
              className="rounded-xl border border-border bg-background px-2.5 py-1.5 text-[11px] font-extrabold text-muted-foreground hover:text-foreground transition cursor-pointer disabled:opacity-50"
            >
              سؤال تاني
            </button>
          )}
        </div>

        {loadingQ && (
          <div className="py-6 grid place-items-center gap-2">
            <Loader2 className="h-5 w-5 animate-spin text-[#2563EB]" />
            <p className="text-xs font-bold text-muted-foreground">بجيبلك سؤال…</p>
          </div>
        )}

        {!loadingQ && quizError && !quickQ && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 dark:bg-rose-500/10 p-3 text-center space-y-2">
            <p className="text-xs font-bold text-rose-800 dark:text-rose-200">{quizError}</p>
            <button
              type="button"
              onClick={() => void fetchQuickQuestion()}
              className="rounded-xl bg-rose-600 hover:bg-rose-700 text-white px-3 py-1.5 text-[11px] font-extrabold cursor-pointer"
            >
              حاول تاني
            </button>
          </div>
        )}

        {!loadingQ && !quickQ && !quizError && (
          <button
            type="button"
            onClick={() => void fetchQuickQuestion()}
            className="w-full rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white py-2.5 text-xs font-extrabold cursor-pointer"
          >
            ابدأ سؤال سريع ⚡
          </button>
        )}

        {!loadingQ && quickQ && (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              {quickQ.fromWeakLesson && (
                <span className="rounded-full bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 px-2 py-0.5 text-[9px] font-black">
                  مراجعة نقطة ضعف
                </span>
              )}
              <span className="text-[10px] font-bold text-muted-foreground truncate" dir="auto">
                {quickQ.unit} • {quickQ.lesson}
              </span>
            </div>
            <p dir={textDirection(quickQ.prompt)} className={`text-sm font-black leading-relaxed ${textDirection(quickQ.prompt) === "ltr" ? "text-left" : "text-right"}`}>
              {quickQ.prompt}
            </p>
            <div className="space-y-1.5">
              {quickQ.options.map((option, optionIndex) => {
                const isCorrect = optionIndex === quickQ.correctIndex && pickedOpt !== null;
                const isPicked = optionIndex === pickedOpt;
                const optEn = isEnglishText(option);
                return (
                  <button
                    key={optionIndex}
                    type="button"
                    disabled={pickedOpt !== null || savingAnswer}
                    onClick={() => void handleQuickAnswer(optionIndex)}
                    className={`w-full rounded-xl border px-3 py-2.5 text-right text-xs font-bold transition cursor-pointer disabled:cursor-default ${
                      isCorrect
                        ? "border-emerald-400 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-900 dark:text-emerald-200"
                        : isPicked
                          ? "border-rose-400 bg-rose-50 dark:bg-rose-500/15 text-rose-900 dark:text-rose-200"
                          : "border-border bg-background text-foreground hover:bg-muted"
                    }`}
                  >
                    <span dir={optEn ? "ltr" : "rtl"} className={`block ${optEn ? "text-left" : "text-right"}`}>
                      {option}
                    </span>
                  </button>
                );
              })}
            </div>
            {pickedOpt !== null && (
              <div className="space-y-1.5">
                <p className={`text-xs font-black ${pickedOpt === quickQ.correctIndex ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
                  {pickedOpt === quickQ.correctIndex ? "إجابة صحيحة، أحسنت! 🎉" : "راجع الإجابة المحددة بالأخضر."}
                </p>
                {quickQ.explanation && (
                  <p dir="auto" className="rounded-xl bg-blue-50/70 dark:bg-blue-500/10 border border-blue-200/60 p-2.5 text-[11px] leading-relaxed text-foreground/90">
                    {quickQ.explanation}
                  </p>
                )}
                {quizError && <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400">{quizError}</p>}
              </div>
            )}
          </div>
        )}
      </section>

      {/* ─── WEEKLY ACTIVITY ─── */}
      {weekly.length > 0 && (
        <section className="rounded-2xl border border-border bg-card p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-black text-foreground">نشاطك في آخر 7 أيام</p>
            {status && (
              <span className="text-[10px] font-bold text-muted-foreground">
                إجمالي: {weekly.reduce((sum, day) => sum + day.count, 0)} سؤال
              </span>
            )}
          </div>
          <div className="grid grid-cols-7 gap-1.5 items-end" style={{ minHeight: "96px" }}>
            {weekly.map((day, index) => {
              const height = day.count > 0 ? Math.max(12, Math.round((day.count / weekMax) * 72)) : 4;
              return (
                <div key={day.dayKey} className="flex flex-col items-center gap-1.5">
                  <span className="text-[9px] font-black tabular-nums text-muted-foreground">{day.count}</span>
                  <div
                    className={`w-full rounded-lg ${
                      day.count > 0 ? "bg-gradient-to-t from-[#2563EB] to-sky-400" : "bg-muted"
                    }`}
                    style={{ height: `${height}px` }}
                    title={`${dayLabel(day.dayKey, index)}: ${day.count}`}
                  />
                  <span className="text-[9px] font-bold text-muted-foreground">{dayLabel(day.dayKey, index)}</span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* ─── ASK & COMPARE ─── */}
      <section id="edu-search-card" className="rounded-2xl border border-border bg-card p-3.5 space-y-2.5 scroll-mt-20">
        <div className="flex items-center gap-2">
          <span className="h-7 w-7 rounded-xl bg-indigo-100 text-indigo-600 dark:bg-indigo-500/15 grid place-items-center">
            <Search className="h-4 w-4" />
          </span>
          <div>
            <p className="text-xs font-black text-foreground">اسأل إيدو</p>
            <p className="text-[10px] text-muted-foreground">ابحث في تعريفات وأسئلة منهجك</p>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runSearch(query);
          }}
          className="flex items-center gap-1.5"
        >
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="اكتب أي سؤال أو مصطلح (التشفير، Firewall، ما هو…)"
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

        <div className="flex flex-wrap items-center gap-1">
          {suggestionChips.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => {
                setQuery(chip);
                void runSearch(chip);
              }}
              className="rounded-full bg-muted hover:bg-blue-50 hover:text-[#1D4ED8] px-2.5 py-1 text-[10px] font-bold text-muted-foreground transition cursor-pointer"
            >
              {chip}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 text-[10px] font-extrabold">
          {(
            [
              { id: "all", label: "الكل" },
              { id: "questions", label: `أسئلة${searchCounts ? ` (${searchCounts.questions})` : ""}` },
              { id: "definitions", label: `تعريفات${searchCounts ? ` (${searchCounts.definitions})` : ""}` },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                setFilter(f.id);
                if (query.trim().length >= 2) void runSearch(query, f.id);
              }}
              className={`rounded-lg px-2 py-1 border transition cursor-pointer ${
                filter === f.id ? "bg-[#2563EB] text-white border-[#2563EB]" : "bg-background text-muted-foreground border-border hover:bg-muted"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {searching && (
          <div className="py-5 grid place-items-center">
            <Loader2 className="h-5 w-5 animate-spin text-[#2563EB]" />
          </div>
        )}

        {!searching && searchError && <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400">{searchError}</p>}

        {!searching && searched && !searchError && results.length === 0 && (
          <p className="text-xs text-muted-foreground text-center py-3">
            ملقتش سؤال أو مصطلح مطابق لـ «{query}» — جرّب كلمة أقصر أو ابعت سؤالك لد. محمود.
          </p>
        )}

        {!searching && results.length > 0 && (
          <div className="space-y-2">
            {results.map((r, idx) => {
              const isQuestion = r.kind === "mcq" || r.kind === "true_false" || r.kind === "essay";
              const meaningEn = isEnglishText(r.meaning);
              return (
                <div key={idx} className="rounded-2xl border border-border/80 bg-background p-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold text-muted-foreground truncate" dir="auto">
                      {r.lesson}
                    </span>
                    {r.unit && r.lesson && (
                      <button
                        type="button"
                        onClick={() => onOpenKholasaLesson(r.unit, r.lesson)}
                        className="shrink-0 inline-flex items-center gap-1 text-[10px] font-extrabold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                      >
                        <BookOpen className="h-3 w-3" />
                        افتح الدرس
                      </button>
                    )}
                  </div>
                  <p dir="auto" className="text-xs font-black text-foreground leading-relaxed">
                    {r.term}
                  </p>
                  {isQuestion && Array.isArray(r.options) && r.options.length > 0 ? (
                    <div className="space-y-1">
                      {r.options.map((opt, oi) => {
                        const isCorrect = oi === r.correctIndex;
                        return (
                          <div
                            key={oi}
                            dir={textDirection(opt)}
                            className={`rounded-lg px-2.5 py-1.5 text-[11px] leading-snug border flex items-center justify-between gap-2 ${
                              isCorrect
                                ? "border-emerald-400/80 bg-emerald-50/90 dark:bg-emerald-500/15 text-emerald-900 dark:text-emerald-200 font-extrabold"
                                : "border-border/60 bg-muted/25 text-muted-foreground font-medium"
                            }`}
                          >
                            <span>{opt}</span>
                            {isCorrect && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p dir={meaningEn ? "ltr" : "rtl"} className={`text-[11px] leading-relaxed ${meaningEn ? "text-left" : "text-right"}`}>
                      {r.meaning}
                    </p>
                  )}
                  {r.explanation && (
                    <p dir="auto" className="rounded-xl bg-blue-50/60 dark:bg-blue-500/10 px-2.5 py-1.5 text-[11px] text-foreground/85 leading-relaxed">
                      <span className="font-black text-[#1D4ED8] dark:text-blue-300">الشرح: </span>
                      {r.explanation}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <a
          href={whatsapp}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-[#1D4ED8] dark:text-blue-300 hover:underline"
        >
          سؤالك مش لاقيه؟ ابعته لد. محمود على واتساب
        </a>
      </section>

      {/* ─── SHORTCUTS ─── */}
      <section className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => onNavigateTab("mistakes")}
          className="rounded-2xl border border-amber-200 dark:border-amber-500/30 bg-amber-50/70 dark:bg-amber-500/10 p-3 text-right hover:bg-amber-100/70 transition cursor-pointer"
        >
          <p className="text-[11px] font-black text-amber-800 dark:text-amber-300 flex items-center gap-1">
            <Target className="h-3.5 w-3.5" />
            ركن غلطاتي
          </p>
          <p className="text-[10px] text-muted-foreground mt-0.5">
            {status && status.unresolvedMistakes > 0 ? `${status.unresolvedMistakes} غلطات للمراجعة` : "فاضي ونظيف ✓"}
          </p>
        </button>
        <button
          type="button"
          onClick={() => onNavigateTab("mastaba")}
          className="rounded-2xl border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/70 dark:bg-indigo-500/10 p-3 text-right hover:bg-indigo-100/70 transition cursor-pointer"
        >
          <p className="text-[11px] font-black text-indigo-800 dark:text-indigo-300 flex items-center gap-1">
            <Headphones className="h-3.5 w-3.5" />
            قعدة المصطبة
          </p>
          <p className="text-[10px] text-muted-foreground mt-0.5">اسمع الزتونة الصوتية</p>
        </button>
        <button
          type="button"
          onClick={onOpenEssayCoach}
          className="rounded-2xl border border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-500/10 p-3 text-right hover:bg-blue-100/70 transition cursor-pointer"
        >
          <p className="text-[11px] font-black text-[#1D4ED8] dark:text-blue-300 flex items-center gap-1">
            <Brain className="h-3.5 w-3.5" />
            إيدو يصحّح مقاليك
          </p>
          <p className="text-[10px] text-muted-foreground mt-0.5">
            {status?.essayAttemptsCount
              ? `متوسطك ${status.essayAvgPct ?? 0}% · ${status.essayWeakCount} للمراجعة`
              : "اكتب أو سمّع بصوتك"}
          </p>
        </button>
        <button
          type="button"
          onClick={() => onNavigateTab("diagnostic")}
          className="rounded-2xl border border-rose-200 dark:border-rose-500/30 bg-rose-50/70 dark:bg-rose-500/10 p-3 text-right hover:bg-rose-100/70 transition cursor-pointer"
        >
          <p className="text-[11px] font-black text-rose-700 dark:text-rose-300 flex items-center gap-1">
            <Bot className="h-3.5 w-3.5" />
            التقييم الشامل
          </p>
          <p className="text-[10px] text-muted-foreground mt-0.5">خطة مذاكرة يوم بيوم</p>
        </button>
      </section>

      <AnimatePresence>
        {drill && (
          <EduRemedialDrill
            key={drill.key}
            lessonKey={drill.key}
            lessonLabel={drillLabel || undefined}
            onClose={() => setDrill(null)}
            onFinished={(report) => setMastery(report)}
          />
        )}
      </AnimatePresence>

    </div>
  );
}
