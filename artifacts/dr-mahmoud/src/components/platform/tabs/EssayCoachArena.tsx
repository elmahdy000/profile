import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Edit3,
  Flame,
  Lightbulb,
  Loader2,
  Mic,
  MicOff,
  RefreshCw,
  Send,
  Sparkles,
  Target,
  Volume2,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { StudyTeacher } from "../../TeacherTools";
import { studentApi } from "@/components/kholasa/kholasa-api";
import { BidiStatement } from "@/components/kholasa/BidiStatement";
import { isPrimarilyEnglish, speakEnglishText } from "@/components/kholasa/kholasa-speech";

interface EssayCoachItem {
  id: number;
  unit: string;
  lesson: string;
  difficulty: string;
  points: number;
  prompt: string;
  translation: string | null;
  imageUrl: string | null;
  isWeakDiagnosticLesson: boolean;
  previousAttempt: {
    score: number;
    maxPoints: number;
    scorePct: number;
    needsReview: boolean;
  } | null;
  recommendedMode: "write" | "fill_gap" | "order_compare";
  rubricCount: number;
  fillGapDraft: { prefixText: string; missingConceptHint: string } | null;
  orderItems: string[] | null;
}

interface CurriculumOption {
  unit: string;
  lessons: Array<{ lesson: string; count: number }>;
}

interface SessionResponse {
  track: "ar" | "en";
  totalAvailable: number;
  curriculum: CurriculumOption[];
  items: EssayCoachItem[];
}

interface GradeResult {
  attemptId: number;
  essayQuestionId: number;
  score: number;
  maxPoints: number;
  scorePct: number;
  matchedPoints: string[];
  missingPoints: string[];
  feedback: string;
  engine: "gemini" | "rubric_fallback" | "self_compare";
  modelAnswer: string;
  explanation: string | null;
  needsReview: boolean;
  planStepSynced: boolean;
}

interface StatsResponse {
  totalAttempts: number;
  uniqueQuestions: number;
  masteredCount: number;
  dueReviewCount: number;
  avgScorePct: number;
  lessonSummary: Array<{ unit: string; lesson: string; avgPct: number; attempts: number }>;
}

interface EssayCoachArenaProps {
  initialUnit?: string;
  initialLesson?: string;
  onPlanSynced?: () => void;
}

export function EssayCoachArena({ initialUnit, initialLesson, onPlanSynced }: EssayCoachArenaProps) {
  const { toast } = useToast();

  const [mode, setMode] = useState<"adaptive" | "review" | "compare_order" | "all">(
    initialLesson ? "all" : "adaptive",
  );
  const [selectedUnit, setSelectedUnit] = useState<string>(initialUnit || "all");
  const [selectedLesson, setSelectedLesson] = useState<string>(initialLesson || "all");

  const [session, setSession] = useState<SessionResponse | null>(null);
  const [stats, setStats] = useState<StatsResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const [currentIdx, setCurrentIdx] = useState(0);
  const [activeChallengeMode, setActiveChallengeMode] = useState<"write" | "fill_gap" | "order_compare">("write");
  const [answerText, setAnswerText] = useState("");
  const [orderedSteps, setOrderedSteps] = useState<string[]>([]);

  const [hintsUsed, setHintsUsed] = useState(0);
  const [hintTexts, setHintTexts] = useState<string[]>([]);
  const [loadingHint, setLoadingHint] = useState(false);

  const [grading, setGrading] = useState(false);
  const [gradeResult, setGradeResult] = useState<GradeResult | null>(null);
  const [showModelAnswer, setShowModelAnswer] = useState(false);
  const [submittedAnswer, setSubmittedAnswer] = useState("");
  const [showPromptTranslation, setShowPromptTranslation] = useState(false);

  // Voice Speech-to-Text
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<any>(null);

  const fetchStats = useCallback(async () => {
    try {
      const s = await studentApi<StatsResponse>("/api/learning/essay-coach/stats");
      setStats(s);
    } catch {
      // Non-fatal
    }
  }, []);

  const requestNumber = useRef(0);
  const filtersRef = useRef({ mode, unit: selectedUnit, lesson: selectedLesson });
  filtersRef.current = { mode, unit: selectedUnit, lesson: selectedLesson };

  const loadSession = useCallback(
    async (override?: { mode?: string; unit?: string; lesson?: string }) => {
      const request = ++requestNumber.current;
      const m = override?.mode ?? filtersRef.current.mode;
      const u = override?.unit ?? filtersRef.current.unit;
      const l = override?.lesson ?? filtersRef.current.lesson;
      setLoading(true);
      setGradeResult(null);
      setHintsUsed(0);
      setHintTexts([]);
      setShowModelAnswer(false);
      setShowPromptTranslation(false);
      setAnswerText("");
      try {
        const qs = new URLSearchParams({ mode: m, unit: u, lesson: l, limit: "4" }).toString();
        const res = await studentApi<SessionResponse>(`/api/learning/essay-coach/session?${qs}`);
        if (request !== requestNumber.current) return;
        setSession(res);
        setCurrentIdx(0);
      } catch (err) {
        if (request !== requestNumber.current) return;
        toast({
          variant: "destructive",
          title: "تعذر تحميل تدريب المقالي",
          description: err instanceof Error ? err.message : "حاول مرة أخرى.",
        });
      } finally {
        if (request === requestNumber.current) setLoading(false);
      }
    },
    [toast],
  );

  useEffect(() => {
    void fetchStats();
    void loadSession();
  }, [fetchStats, loadSession]);

  const currentItem = session?.items?.[currentIdx] || null;

  // Reset per-question interaction state whenever currentItem changes
  useEffect(() => {
    if (!currentItem) return;
    setActiveChallengeMode(currentItem.recommendedMode || "write");
    setOrderedSteps(currentItem.orderItems ? [...currentItem.orderItems] : []);
    setAnswerText("");
    setHintsUsed(0);
    setHintTexts([]);
    setGradeResult(null);
    setShowModelAnswer(false);
    setShowPromptTranslation(false);
  }, [currentItem?.id]);

  // Clean up voice recognition on unmount
  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop?.();
      } catch {
        // ignore
      }
    };
  }, []);

  const toggleVoiceDictation = () => {
    if (typeof window === "undefined") return;
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      toast({
        title: "التسجيل الصوتي غير مدعوم في هذا المتصفح",
        description: "تقدر تستخدم Chrome أو تكتب إجابتك مباشرة في المربع.",
      });
      return;
    }

    if (listening) {
      try {
        recognitionRef.current?.stop();
      } catch {}
      setListening(false);
      return;
    }

    try {
      const rec = new SpeechRec();
      const isEnPrompt = currentItem ? isPrimarilyEnglish(currentItem.prompt) : false;
      rec.lang = isEnPrompt ? "en-US" : "ar-EG";
      rec.continuous = true;
      rec.interimResults = false;
      rec.onresult = (event: any) => {
        let spoken = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          if (event.results[i].isFinal) {
            spoken += event.results[i][0].transcript + " ";
          }
        }
        if (spoken.trim()) {
          setAnswerText((prev) => (prev.trim() ? `${prev.trim()} ${spoken.trim()}` : spoken.trim()));
        }
      };
      rec.onerror = () => setListening(false);
      rec.onend = () => setListening(false);
      recognitionRef.current = rec;
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
    }
  };

  const handleRequestHint = async () => {
    if (!currentItem || loadingHint || hintsUsed >= 3) return;
    const nextLevel = hintsUsed + 1;
    setLoadingHint(true);
    try {
      const res = await studentApi<{ hintLevel: number; hintText: string }>("/api/learning/essay-coach/hint", {
        method: "POST",
        body: JSON.stringify({
          essayQuestionId: currentItem.id,
          currentAnswer: answerText,
          hintLevel: nextLevel,
        }),
      });
      setHintsUsed(res.hintLevel);
      setHintTexts((prev) => [...prev, res.hintText]);
    } catch (err) {
      toast({
        variant: "destructive",
        description: err instanceof Error ? err.message : "تعذر جلب التلميح.",
      });
    } finally {
      setLoadingHint(false);
    }
  };

  const moveOrderStep = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= orderedSteps.length) return;
    setOrderedSteps((prev) => {
      const next = [...prev];
      const tmp = next[index];
      next[index] = next[target];
      next[target] = tmp;
      return next;
    });
  };

  const handleSubmitForGrading = async () => {
    if (!currentItem || grading) return;
    let payloadAnswer = answerText.trim();
    if (activeChallengeMode === "order_compare" && orderedSteps.length > 0) {
      payloadAnswer = orderedSteps.map((s, i) => `${i + 1}. ${s}`).join("\n");
    }
    // fill_gap: send only the student's own text; the server grades just the hidden element.
    setSubmittedAnswer(payloadAnswer);

    if (payloadAnswer.length < 3) {
      toast({
        variant: "destructive",
        title: "اكتب إجابتك الأول",
        description: "اكتب أو سجّل إجابتك قبل الضغط على التصحيح الفوري مع إيدو.",
      });
      return;
    }

    if (listening) {
      try {
        recognitionRef.current?.stop();
      } catch {}
      setListening(false);
    }

    setGrading(true);
    try {
      const res = await studentApi<GradeResult>("/api/learning/essay-coach/grade", {
        method: "POST",
        body: JSON.stringify({
          essayQuestionId: currentItem.id,
          studentAnswer: payloadAnswer,
          practiceMode: activeChallengeMode,
          hintsUsed,
        }),
      });
      setGradeResult(res);
      // Auto-open the official answer for comparison unless the student already got full marks.
      setShowModelAnswer(res.engine === "self_compare" || res.scorePct < 100);
      if (res.engine !== "self_compare") {
        void fetchStats();
        if (res.planStepSynced) {
          onPlanSynced?.();
        }

        window.dispatchEvent(
          new CustomEvent("edu:celebrate", {
            detail:
              res.scorePct >= 75
                ? {
                    title: `جامد في المقالي! ${res.score}/${res.maxPoints} 🔥`,
                    message: res.planStepSynced
                      ? "قفّلت المقالي وكمان اتسجّل «تم» في خطة مذاكرتك تلقائياً ✓"
                      : "كتبت العناصر الأساسية بامتياز يا بطل!",
                    tone: "happy",
                  }
                : {
                    title: `عاش إنك حاولت! ${res.score}/${res.maxPoints} 💪`,
                    message: "بص على العناصر الناقصة بالأحمر وعدّل إجابتك دلوقتي ترفع درجتك!",
                    tone: "encourage",
                  },
          }),
        );
      }
    } catch (err) {
      toast({
        variant: "destructive",
        title: "تعذر تصحيح الإجابة",
        description: err instanceof Error ? err.message : "حاول مرة أخرى.",
      });
    } finally {
      setGrading(false);
    }
  };

  const handleNextQuestion = () => {
    if (!session?.items?.length) return;
    if (currentIdx + 1 < session.items.length) {
      setCurrentIdx((i) => i + 1);
    } else {
      void loadSession();
    }
  };

  const activeCurriculumUnit = session?.curriculum?.find((u) => u.unit === selectedUnit);

  return (
    <div dir="rtl" className="space-y-5 text-right">
      {/* 1. Stats Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-border bg-card p-3.5">
          <p className="text-[11px] font-bold text-muted-foreground flex items-center gap-1.5">
            <Edit3 className="h-3.5 w-3.5 text-[#2563EB]" />
            محاولاتك في المقالي
          </p>
          <p className="text-xl font-black mt-1 text-foreground">{stats?.totalAttempts ?? 0}</p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-3.5">
          <p className="text-[11px] font-bold text-muted-foreground flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
            أسئلة أتقنتها (75%+)
          </p>
          <p className="text-xl font-black mt-1 text-emerald-600">{stats?.masteredCount ?? 0}</p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-3.5">
          <p className="text-[11px] font-bold text-muted-foreground flex items-center gap-1.5">
            <Award className="h-3.5 w-3.5 text-indigo-600" />
            متوسط درجتك
          </p>
          <p className="text-xl font-black mt-1 text-[#2563EB]">{stats?.avgScorePct ?? 0}%</p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-3.5">
          <p className="text-[11px] font-bold text-muted-foreground flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5 text-amber-600" />
            تحتاج مراجعة (48 ساعة)
          </p>
          <p className="text-xl font-black mt-1 text-amber-600">{stats?.dueReviewCount ?? 0}</p>
        </div>
      </div>

      {!!stats?.lessonSummary.length && <details className="rounded-2xl border bg-card p-4 text-sm">
        <summary className="font-bold cursor-pointer">مستواك في كل درس • ابدأ بالأقل في متوسط التدريب</summary>
        {stats.lessonSummary.map(l=><button key={l.unit+"_"+l.lesson} type="button" className="flex w-full flex-wrap justify-between gap-2 py-3 border-b text-start hover:text-blue-600" onClick={()=>{setSelectedUnit(l.unit);setSelectedLesson(l.lesson);setMode("all");void loadSession({mode:"all",unit:l.unit,lesson:l.lesson})}}>
          <span>{l.unit} • {l.lesson}</span><span>{l.attempts} محاولة • {l.avgPct}% ← تدريب</span>
        </button>)}
      </details>}
      <div className="rounded-2xl border border-border bg-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "adaptive", label: "🎯 أضعف دروسك + الأهم" },
                { id: "review", label: `🔁 مراجعة مقالي (${stats?.dueReviewCount ?? 0})` },
                { id: "compare_order", label: "🔀 مقارنات وترتيب" },
                { id: "all", label: "📚 اختيار درس محدد" },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setMode(m.id);
                  if (m.id !== "all") {
                    setSelectedUnit("all");
                    setSelectedLesson("all");
                    void loadSession({ mode: m.id, unit: "all", lesson: "all" });
                  } else {
                    void loadSession({ mode: "all" });
                  }
                }}
                className={`rounded-xl px-3 py-1.5 text-xs font-extrabold border transition cursor-pointer ${
                  mode === m.id
                    ? "bg-[#2563EB] text-white border-[#2563EB] shadow-xs"
                    : "bg-background text-muted-foreground border-border hover:bg-muted"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <Button
            size="sm"
            variant="outline"
            disabled={loading}
            onClick={() => void loadSession()}
            className="rounded-xl gap-1.5 text-xs font-extrabold cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            أسئلة جديدة
          </Button>
        </div>

        {(mode === "all" || selectedLesson !== "all") && session?.curriculum && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-border/60">
            <select
              value={selectedUnit}
              onChange={(e) => {
                const nextU = e.target.value;
                setSelectedUnit(nextU);
                setSelectedLesson("all");
                setMode("all");
                void loadSession({ mode: "all", unit: nextU, lesson: "all" });
              }}
              aria-label="اختر الوحدة"
              className="h-9 rounded-xl border border-border bg-background px-3 text-xs font-bold"
            >
              <option value="all">كل الوحدات</option>
              {session.curriculum.map((u) => (
                <option key={u.unit} value={u.unit}>
                  {u.unit}
                </option>
              ))}
            </select>

            <select
              value={selectedLesson}
              onChange={(e) => {
                const nextL = e.target.value;
                setSelectedLesson(nextL);
                setMode("all");
                void loadSession({ mode: "all", unit: selectedUnit, lesson: nextL });
              }}
              aria-label="اختر الدرس"
              className="h-9 rounded-xl border border-border bg-background px-3 text-xs font-bold"
            >
              <option value="all">كل دروس الوحدة</option>
              {(activeCurriculumUnit?.lessons || []).map((l) => (
                <option key={l.lesson} value={l.lesson}>
                  {l.lesson} ({l.count})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* 3. Active Interactive Essay Coach Card */}
      {loading ? (
        <div className="rounded-3xl border border-border bg-card py-16 grid place-items-center">
          <div className="flex flex-col items-center gap-3 text-muted-foreground">
            <Loader2 className="h-8 w-8 animate-spin text-[#2563EB]" />
            <p className="text-xs font-bold">إيدو بيختارلك أهم أسئلة المقالي دلوقتي...</p>
          </div>
        </div>
      ) : !currentItem ? (
        <div className="rounded-3xl border border-dashed border-border bg-card p-10 text-center space-y-2">
          <Sparkles className="h-8 w-8 mx-auto text-blue-600" />
          <p className="text-sm font-black text-foreground">مفيش أسئلة مطابقة للفلتر ده حالياً</p>
          <Button
            size="sm"
            onClick={() => {
              setMode("adaptive");
              setSelectedUnit("all");
              setSelectedLesson("all");
              void loadSession({ mode: "adaptive", unit: "all", lesson: "all" });
            }}
            className="rounded-xl bg-[#2563EB] text-white text-xs font-black cursor-pointer"
          >
            ارجع لأضعف دروسك
          </Button>
        </div>
      ) : (
        (() => {
          const isPromptEn = isPrimarilyEnglish(currentItem.prompt);
          return (
            <div className="rounded-3xl border border-blue-200/80 dark:border-blue-500/30 bg-card p-5 sm:p-6 shadow-sm space-y-4">
              {/* Card Meta Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-full bg-[#2563EB] text-white px-3 py-1 text-[11px] font-black">
                    سؤال {currentIdx + 1} من {session?.items.length || 1}
                  </span>
                  <span className="rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-400/40 px-2.5 py-0.5 text-[11px] font-black">
                    {currentItem.points} درجات
                  </span>
                  {currentItem.isWeakDiagnosticLesson && (
                    <span className="rounded-full bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-200 px-2.5 py-0.5 text-[11px] font-black flex items-center gap-1">
                      <Target className="h-3 w-3" /> من أضعف دروسك
                    </span>
                  )}
                  <span className="rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-bold text-muted-foreground truncate max-w-[260px]">
                    {currentItem.lesson}
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  {isPromptEn && (
                    <button
                      type="button"
                      onClick={() => speakEnglishText(currentItem.prompt)}
                      title="اسمع نطق السؤال بالإنجليزي"
                      className="h-8 px-2.5 rounded-xl border border-border bg-background hover:bg-muted text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Volume2 className="h-3.5 w-3.5 text-[#2563EB]" />
                      نطق
                    </button>
                  )}
                  {currentItem.translation && (
                    <button
                      type="button"
                      onClick={() => setShowPromptTranslation((v) => !v)}
                      className="h-8 px-2.5 rounded-xl border border-border bg-background hover:bg-muted text-xs font-bold cursor-pointer"
                    >
                      {showPromptTranslation ? "إخفاء الترجمة" : "ترجمة"}
                    </button>
                  )}
                </div>
              </div>

              {/* Challenge Sub-mode Switcher (Write vs Missing Point vs Order Steps) */}
              <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-muted/60 text-[11px] font-extrabold">
                <button
                  type="button"
                  onClick={() => setActiveChallengeMode("write")}
                  className={`rounded-lg px-3 py-1.5 transition cursor-pointer ${
                    activeChallengeMode === "write"
                      ? "bg-card text-[#1D4ED8] shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  ✍️ اكتب/سمّع بصوتك
                </button>
                {currentItem.fillGapDraft && (
                  <button
                    type="button"
                    onClick={() => setActiveChallengeMode("fill_gap")}
                    className={`rounded-lg px-3 py-1.5 transition cursor-pointer ${
                      activeChallengeMode === "fill_gap"
                        ? "bg-card text-[#1D4ED8] shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    🧩 كمّل العنصر الناقص
                  </button>
                )}
                {currentItem.orderItems && currentItem.orderItems.length >= 3 && (
                  <button
                    type="button"
                    onClick={() => setActiveChallengeMode("order_compare")}
                    className={`rounded-lg px-3 py-1.5 transition cursor-pointer ${
                      activeChallengeMode === "order_compare"
                        ? "bg-card text-[#1D4ED8] shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    🔀 رتّب الخطوات
                  </button>
                )}
              </div>

              {/* Question Prompt */}
              <div className="rounded-2xl border border-border/80 bg-background p-4 space-y-2">
                <div
                  dir={isPromptEn ? "ltr" : "rtl"}
                  className={`text-sm sm:text-base font-black text-foreground leading-relaxed ${
                    isPromptEn ? "text-left" : "text-right"
                  }`}
                >
                  <BidiStatement text={currentItem.prompt} />
                </div>
                {showPromptTranslation && currentItem.translation && (
                  <p className="text-xs text-muted-foreground border-t border-border/60 pt-2 leading-relaxed">
                    {currentItem.translation}
                  </p>
                )}
              </div>

              <StudyTeacher bilingual={session?.track==="en"} key={currentItem.id} id={currentItem.id} canWrite={activeChallengeMode==="write"} apply={value=>{setAnswerText(prev=>[prev,value].filter(Boolean).join("\n"));setGradeResult(null)}} />
              <p className="text-xs text-muted-foreground">التقييم للتدريب الفوري مع إيدو فقط — تجنب كتابة بيانات شخصية في إجابتك.</p>
              {hintTexts.length > 0 && (
                <div className="space-y-1.5">
                  {hintTexts.map((ht, hi) => (
                    <div
                      key={hi}
                      className="rounded-xl border border-amber-300/70 bg-amber-50/70 dark:bg-amber-500/10 px-3.5 py-2.5 text-xs font-semibold text-amber-950 dark:text-amber-200 whitespace-pre-line leading-relaxed"
                    >
                      {ht}
                    </div>
                  ))}
                </div>
              )}

              {/* Answer Input Area */}
              {activeChallengeMode === "order_compare" && orderedSteps.length >= 3 ? (
                <div className="space-y-2">
                  <p className="text-xs font-extrabold text-muted-foreground">
                    رتّب الخطوات التالية من الأول للأخير بالأسهم ثم اضغط «صحّح مع إيدو»:
                  </p>
                  {orderedSteps.map((stepText, idx) => {
                    const stEn = isPrimarilyEnglish(stepText);
                    return (
                      <div
                        key={idx}
                        className="rounded-xl border border-border bg-background p-3 flex items-center justify-between gap-2.5"
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <span className="h-6 w-6 rounded-lg bg-[#2563EB] text-white text-xs font-black grid place-items-center shrink-0">
                            {idx + 1}
                          </span>
                          <span
                            dir={stEn ? "ltr" : "rtl"}
                            className={`text-xs sm:text-sm font-bold text-foreground leading-relaxed ${
                              stEn ? "text-left" : "text-right"
                            }`}
                          >
                            {stepText}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveOrderStep(idx, -1)}
                            aria-label="لأعلى"
                            className="h-7 w-7 rounded-lg border border-border bg-card hover:bg-muted disabled:opacity-40 grid place-items-center cursor-pointer"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === orderedSteps.length - 1}
                            onClick={() => moveOrderStep(idx, 1)}
                            aria-label="لأسفل"
                            className="h-7 w-7 rounded-lg border border-border bg-card hover:bg-muted disabled:opacity-40 grid place-items-center cursor-pointer"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {activeChallengeMode === "fill_gap" && currentItem.fillGapDraft && (
                    <div className="rounded-2xl border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/50 dark:bg-indigo-500/10 p-3.5 space-y-1.5">
                      <p className="text-[11px] font-black text-indigo-700 dark:text-indigo-300">
                        إجابة طالب ناقصة عنصر مهم — اقرأها وكمل الشرط/النقطة الناقصة تحت:
                      </p>
                      <p
                        dir={isPromptEn ? "ltr" : "rtl"}
                        className={`text-xs font-bold text-foreground/90 leading-relaxed ${
                          isPromptEn ? "text-left" : "text-right"
                        }`}
                      >
                        {currentItem.fillGapDraft.prefixText} ...
                      </p>
                      <p className="text-[11px] font-bold text-amber-700 dark:text-amber-300">
                        💡 {currentItem.fillGapDraft.missingConceptHint}
                      </p>
                    </div>
                  )}

                  <div className="relative">
                    <textarea
                      rows={4}
                      value={answerText}
                      onChange={(e) => setAnswerText(e.target.value)}
                      dir={isPromptEn ? "ltr" : "rtl"}
                      placeholder={
                        activeChallengeMode === "fill_gap"
                          ? "اكتب العنصر الناقص هنا..."
                          : isPromptEn
                            ? "Write your answer clearly in English (key terms + short explanation)..."
                            : "اكتب إجابتك هنا بأسلوبك ووضّح المصطلحات والخطوات..."
                      }
                      className={`w-full rounded-2xl border border-border bg-background p-3.5 text-xs sm:text-sm font-semibold leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30 ${
                        isPromptEn ? "text-left" : "text-right"
                      }`}
                    />
                  </div>
                </div>
              )}

              {/* Action Buttons Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    disabled={grading}
                    onClick={() => void handleSubmitForGrading()}
                    className="h-10 px-5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-black gap-2 cursor-pointer shadow-sm shadow-blue-600/20"
                  >
                    {grading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                    {gradeResult ? "أعد التصحيح بعد التعديل" : "صحّح مع إيدو الآن"}
                  </Button>

                  {activeChallengeMode !== "order_compare" && (
                    <Button
                      type="button"
                      variant={listening ? "destructive" : "outline"}
                      onClick={toggleVoiceDictation}
                      className="h-10 px-3.5 rounded-xl text-xs font-extrabold gap-1.5 cursor-pointer"
                    >
                      {listening ? <MicOff className="h-4 w-4 animate-pulse" /> : <Mic className="h-4 w-4 text-[#2563EB]" />}
                      {listening ? "إيقاف التسجيل" : "سمّع بصوتك"}
                    </Button>
                  )}

                  <Button
                    type="button"
                    variant="outline"
                    disabled={loadingHint || hintsUsed >= 3}
                    onClick={() => void handleRequestHint()}
                    className="h-10 px-3.5 rounded-xl text-xs font-extrabold gap-1.5 border-amber-300/80 text-amber-800 dark:text-amber-300 hover:bg-amber-50/70 cursor-pointer"
                  >
                    {loadingHint ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Lightbulb className="h-3.5 w-3.5 text-amber-500" />}
                    تلميح من إيدو ({hintsUsed}/3)
                  </Button>
                </div>

                <Button
                  type="button"
                  variant="ghost"
                  onClick={handleNextQuestion}
                  className="h-10 px-3.5 rounded-xl text-xs font-extrabold gap-1 text-[#1D4ED8] cursor-pointer"
                >
                  السؤال التالي
                  <ArrowLeft className="h-3.5 w-3.5" />
                </Button>
              </div>

              {/* 4. Live Rubric Grading Result Panel */}
              {gradeResult && (
                <div
                  className={`rounded-2xl border p-4 sm:p-5 space-y-3.5 ${
                    gradeResult.engine === "self_compare"
                      ? "border-blue-300 dark:border-blue-500/40 bg-blue-50/60 dark:bg-blue-500/10"
                      : gradeResult.scorePct >= 75
                        ? "border-emerald-300 dark:border-emerald-500/40 bg-emerald-50/60 dark:bg-emerald-500/10"
                        : gradeResult.scorePct >= 50
                          ? "border-amber-300 dark:border-amber-500/40 bg-amber-50/60 dark:bg-amber-500/10"
                          : "border-rose-300 dark:border-rose-500/40 bg-rose-50/60 dark:bg-rose-500/10"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-right">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-black text-foreground">
                        {gradeResult.engine === "self_compare"
                          ? "قارن إجابتك بالإجابة النموذجية"
                          : gradeResult.scorePct >= 75
                            ? "إجابة ممتازة يا بطل!"
                            : "رأي إيدو في إجابتك"}
                      </span>
                      {gradeResult.planStepSynced && (
                        <span className="rounded-full bg-emerald-600 text-white px-2.5 py-0.5 text-[10px] font-black">
                          ✓ اتقفل في خطة المذاكرة
                        </span>
                      )}
                    </div>

                    <span
                      className={`rounded-xl px-3.5 py-1.5 text-sm font-black text-white shadow-xs inline-flex items-center gap-1.5 ${
                        gradeResult.engine === "self_compare"
                          ? "bg-blue-600"
                          : gradeResult.scorePct >= 75
                            ? "bg-emerald-600"
                            : gradeResult.scorePct >= 50
                              ? "bg-amber-500"
                              : "bg-rose-600"
                      }`}
                    >
                      {gradeResult.engine === "self_compare" ? (
                        "مقارنة ذاتية"
                      ) : (
                        <>
                          <span dir="ltr" className="tabular-nums">
                            {gradeResult.score} / {gradeResult.maxPoints}
                          </span>
                          <span dir="ltr" className="opacity-90 text-xs tabular-nums">
                            ({gradeResult.scorePct}%)
                          </span>
                        </>
                      )}
                    </span>
                  </div>

                  <p className="text-right text-xs sm:text-sm font-bold text-foreground/95 leading-relaxed">
                    {gradeResult.engine === "gemini"
                      ? "مراجعة إيدو • "
                      : gradeResult.engine === "self_compare"
                        ? ""
                        : "تقييم سريع • "}
                    {gradeResult.feedback}
                  </p>

                  {gradeResult.needsReview && (
                    <div className="rounded-xl bg-amber-500/15 border border-amber-400/40 px-3.5 py-2.5 text-[11px] font-extrabold text-amber-900 dark:text-amber-200 flex items-center gap-2 text-right">
                      <Flame className="h-4 w-4 text-amber-600 shrink-0" />
                      <span>أضاف إيدو السؤال ده لقائمة «مراجعة مقالي» عشان تراجعه وترفع درجتك فوق 75%.</span>
                    </div>
                  )}

                  {gradeResult.engine !== "self_compare" && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-right">
                    <div className="rounded-xl bg-card/90 border border-emerald-200/80 dark:border-emerald-500/30 p-3.5 space-y-2">
                      <p className="text-[11px] font-black text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        عناصر ذكرتها صح ({gradeResult.matchedPoints.length})
                      </p>
                      {gradeResult.matchedPoints.length === 0 ? (
                        <p className="text-[11px] text-muted-foreground">مفيش عناصر واضحة اتطابقت لسه.</p>
                      ) : (
                        <ul className="space-y-1.5 text-xs font-semibold text-foreground/90 leading-relaxed">
                          {gradeResult.matchedPoints.map((mp, i) => (
                            <li key={i} dir={isPrimarilyEnglish(mp) ? "ltr" : "rtl"} className="flex items-start gap-1.5">
                              <span className="text-emerald-600 font-black shrink-0">✓</span>
                              <span><bdi>{mp}</bdi></span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="rounded-xl bg-card/90 border border-rose-200/80 dark:border-rose-500/30 p-3.5 space-y-2">
                      <p className="text-[11px] font-black text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
                        <XCircle className="h-3.5 w-3.5 shrink-0" />
                        عناصر ناقصة لرفع درجتك ({gradeResult.missingPoints.length})
                      </p>
                      {gradeResult.missingPoints.length === 0 ? (
                        <p className="text-[11px] font-bold text-emerald-700">غطّيت كل العناصر المطلوبة 🎉</p>
                      ) : (
                        <ul className="space-y-1.5 text-xs font-semibold text-foreground/90 leading-relaxed">
                          {gradeResult.missingPoints.map((mp, i) => {
                            const match = mp.match(/^([A-Za-z0-9_.\-/]{1,12})\s*:\s*(.+)$/);
                            return (
                              <li key={i} dir={isPrimarilyEnglish(mp) ? "ltr" : "rtl"} className="flex items-start gap-1.5">
                                <AlertTriangle className="h-3.5 w-3.5 text-rose-600 mt-0.5 shrink-0" />
                                <span>
                                  {match ? (
                                    <>
                                      <bdi dir="ltr" className="font-mono font-black text-rose-700 dark:text-rose-300">
                                        {match[1]}
                                      </bdi>
                                      {": "}
                                      {match[2]}
                                    </>
                                  ) : (
                                    <bdi>{mp}</bdi>
                                  )}
                                </span>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>
                  </div>
                  )}

                  {gradeResult.engine !== "self_compare" && gradeResult.scorePct < 100 && (
                    <div className="rounded-xl border border-blue-300/70 dark:border-blue-500/40 bg-blue-50/70 dark:bg-blue-500/10 p-3.5 space-y-1 text-right">
                      <p className="text-xs font-black text-blue-800 dark:text-blue-200">
                        {gradeResult.scorePct >= 50
                          ? "أنت قريب! ضيف العناصر الناقصة (بالأحمر) على إجابتك وأعد التصحيح."
                          : "قارن إجابتك بالإجابة النموذجية تحت."}
                      </p>
                      <p className="text-[11px] font-bold text-foreground/85 leading-relaxed">
                        لو كتبت زي الإجابة النموذجية ✓ كمّل للسؤال اللي بعده. لو مختلفة، اكتب الصح بأسلوبك في المربع فوق
                        واضغط «أعد التصحيح».
                      </p>
                    </div>
                  )}

                  {/* Official Model Answer (auto-open when not full marks) */}
                  <div className="pt-1 text-right">
                    <button
                      type="button"
                      onClick={() => setShowModelAnswer((v) => !v)}
                      className="text-xs font-black text-[#1D4ED8] dark:text-blue-300 inline-flex items-center gap-1 hover:underline cursor-pointer"
                    >
                      {showModelAnswer ? "إخفاء الإجابة النموذجية الرسمية" : "اعرض الإجابة النموذجية الكاملة للمقارنة"}
                      {showModelAnswer ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                    </button>

                    {showModelAnswer && (
                      <div className="mt-2.5 rounded-2xl border border-border bg-card p-4 space-y-3 text-right">
                        {submittedAnswer.trim() && (
                          <div className="rounded-xl bg-muted/50 border border-border/60 p-3 space-y-1">
                            <p className="text-[11px] font-black text-muted-foreground">إجابتك:</p>
                            <p
                              dir={isPrimarilyEnglish(submittedAnswer) ? "ltr" : "rtl"}
                              className={`text-xs font-semibold whitespace-pre-line leading-relaxed ${
                                isPrimarilyEnglish(submittedAnswer) ? "text-left" : "text-right"
                              }`}
                            >
                              {submittedAnswer}
                            </p>
                          </div>
                        )}
                        <div className="space-y-1.5">
                          <p className="text-[11px] font-black text-emerald-700 dark:text-emerald-300">الإجابة النموذجية:</p>
                          <div
                            dir={isPrimarilyEnglish(gradeResult.modelAnswer) ? "ltr" : "rtl"}
                            className={`space-y-1.5 text-xs font-semibold text-foreground leading-relaxed ${
                              isPrimarilyEnglish(gradeResult.modelAnswer) ? "text-left" : "text-right"
                            }`}
                          >
                            {gradeResult.modelAnswer
                              .split(/\r?\n/)
                              .map((line) => line.trim())
                              .filter(Boolean)
                              .map((line, li) => {
                                const codeMatch = line.match(/^([A-Za-z0-9_.\-/]{1,12})\s*:\s*(.+)$/);
                                return (
                                  <p key={li} className="flex items-start gap-1.5">
                                    <span className="text-emerald-600 font-black mt-0.5 shrink-0">•</span>
                                    <span>
                                      {codeMatch ? (
                                        <>
                                          <bdi dir="ltr" className="font-mono font-black text-foreground">
                                            {codeMatch[1]}
                                          </bdi>
                                          {": "}
                                          {codeMatch[2]}
                                        </>
                                      ) : (
                                        <BidiStatement text={line} />
                                      )}
                                    </span>
                                  </p>
                                );
                              })}
                          </div>
                        </div>
                        {gradeResult.explanation &&
                          !/^(لضمان الدرجة الكاملة|للحصول على الدرجة الكاملة)/.test(gradeResult.explanation.trim()) && (
                            <p className="text-[11px] text-muted-foreground border-t border-border/60 pt-2 leading-relaxed">
                              {gradeResult.explanation
                                .replace(/\.\s*؛/g, "؛")
                                .replace(/\.{2,}/g, ".")
                                .trim()}
                            </p>
                          )}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })()
      )}
    </div>
  );
}
