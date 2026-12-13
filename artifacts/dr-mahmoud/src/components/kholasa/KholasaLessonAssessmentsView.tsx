import { useState, useEffect, useCallback } from "react";
import {
  CheckCircle2,
  XCircle,
  Loader2,
  Eye,
  EyeOff,
  Sparkles,
  ClipboardCheck,
  RotateCcw,
  Languages,
  PlayCircle,
  FileText,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { studentApi } from "./kholasa-api";
import { BidiStatement, BilingualTextBlock } from "./BidiStatement";
import { StructuredModelAnswer } from "./StructuredModelAnswer";
import { isPrimarilyEnglish } from "./kholasa-speech";

interface AssessmentMcqItem {
  id: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  correctAnswer: string;
  explanation: string | null;
  translation: string | null;
  imageUrl: string | null;
  categoryLabel: string;
  isDirectOfficial: boolean;
}

interface AssessmentEssayItem {
  id: string;
  prompt: string;
  modelAnswer: string;
  explanation: string | null;
  translation: string | null;
  imageUrl: string | null;
  categoryLabel: string;
  isDirectOfficial: boolean;
}

interface LinkedQuizItem {
  id: number;
  title: string;
  category: string;
  durationMinutes: number | null;
  passingScore: number;
  questionCount: number;
}

interface KholasaLessonAssessmentsViewProps {
  materialId: number;
  darkSurface?: boolean;
  onStartQuizById?: (quizId: number) => void;
}

const ARABIC_LETTERS = ["أ", "ب", "ج", "د", "هـ", "و"];
const ENGLISH_LETTERS = ["A", "B", "C", "D", "E", "F"];

export function KholasaLessonAssessmentsView({
  materialId,
  darkSurface = false,
  onStartQuizById,
}: KholasaLessonAssessmentsViewProps) {
  const [loading, setLoading] = useState(true);
  const [subTab, setSubTab] = useState<"mcq" | "essay">("mcq");
  const [isOfficialOnly, setIsOfficialOnly] = useState(true);
  const [mcqItems, setMcqItems] = useState<AssessmentMcqItem[]>([]);
  const [essayItems, setEssayItems] = useState<AssessmentEssayItem[]>([]);
  const [quizzes, setQuizzes] = useState<LinkedQuizItem[]>([]);

  const [pickedOptions, setPickedOptions] = useState<Record<string, number>>({});
  const [revealAll, setRevealAll] = useState(false);
  const [revealedEssays, setRevealedEssays] = useState<Record<string, boolean>>({});
  const [showTransMap, setShowTransMap] = useState<Record<string, boolean>>({});

  const loadAssessments = useCallback(async () => {
    try {
      setLoading(true);
      const res = await studentApi<{
        isOfficialOnly: boolean;
        mcqItems: AssessmentMcqItem[];
        essayItems: AssessmentEssayItem[];
        quizzes: LinkedQuizItem[];
      }>(`/api/learning/kholasa/materials/${materialId}/assessments`);

      const mcqs = Array.isArray(res.mcqItems) ? res.mcqItems : [];
      const essays = Array.isArray(res.essayItems) ? res.essayItems : [];
      setIsOfficialOnly(Boolean(res.isOfficialOnly));
      setMcqItems(mcqs);
      setEssayItems(essays);
      setQuizzes(Array.isArray(res.quizzes) ? res.quizzes : []);
      setPickedOptions({});
      setRevealedEssays({});
      setRevealAll(false);

      if (mcqs.length === 0 && essays.length > 0) {
        setSubTab("essay");
      } else {
        setSubTab("mcq");
      }
    } catch {
      setMcqItems([]);
      setEssayItems([]);
      setQuizzes([]);
    } finally {
      setLoading(false);
    }
  }, [materialId]);

  useEffect(() => {
    void loadAssessments();
  }, [loadAssessments]);

  const cardClass = darkSurface
    ? "rounded-2xl border border-white/10 bg-white/5 p-4 sm:p-5 text-slate-100 space-y-3"
    : "rounded-2xl border border-border bg-card p-4 sm:p-5 text-foreground shadow-2xs space-y-3";

  const mutedClass = darkSurface ? "text-slate-300" : "text-muted-foreground";

  const solvedKeys = Object.keys(pickedOptions);
  const solvedCount = solvedKeys.length;
  const correctCount = solvedKeys.filter((id) => {
    const q = mcqItems.find((m) => m.id === id);
    return q && pickedOptions[id] === q.correctIndex;
  }).length;
  const accuracyPct = solvedCount > 0 ? Math.round((correctCount / solvedCount) * 100) : 0;

  if (loading) {
    return (
      <div className="grid place-items-center py-14" dir="rtl">
        <div className={`flex flex-col items-center gap-2.5 ${mutedClass}`}>
          <Loader2 className="h-7 w-7 animate-spin text-primary" />
          <span className="text-xs font-bold">جارٍ تحميل تقييمات الدرس...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 text-right" dir="rtl">
      {/* Top Info Banner */}
      <div
        className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 ${
          darkSurface
            ? "border-amber-500/30 bg-amber-500/10 text-slate-100"
            : "border-amber-500/30 bg-amber-500/5 text-foreground"
        }`}
      >
        <div className="flex items-start gap-2.5">
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
            <ClipboardCheck className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-sm font-black flex items-center gap-1.5">
              <span>{isOfficialOnly ? "تقييمات الوزارة الرسمية لهذا الدرس" : "تقييمات وتدريبات هذا الدرس"}</span>
              <Sparkles className="h-3.5 w-3.5 text-amber-500" />
            </h3>
            <p className={`text-xs mt-0.5 ${mutedClass}`}>
              أداءات صفية ومنزلية وتقييمات أسبوعية مقسمة بين اختيار من متعدد ومقالي بالإجابة النموذجية.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setRevealAll((v) => !v)}
          className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-extrabold transition cursor-pointer ${
            revealAll
              ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
              : darkSurface
                ? "border-white/15 bg-white/5 text-slate-200 hover:bg-white/10"
                : "border-border bg-background text-foreground hover:bg-muted"
          }`}
        >
          {revealAll ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
          <span>{revealAll ? "إخفاء الإجابات (وضع الحل)" : "إظهار كل الإجابات للمراجعة"}</span>
        </button>
      </div>

      {/* Linked Platform Quizzes Strip (if any) */}
      {quizzes.length > 0 && (
        <div className="space-y-2">
          <div className={`text-xs font-black ${mutedClass}`}>الاختبارات التقييمية التفاعلية للدرس:</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {quizzes.map((qz) => (
              <div
                key={qz.id}
                className={`flex items-center justify-between gap-3 rounded-2xl border p-3.5 ${
                  darkSurface
                    ? "border-sky-500/25 bg-sky-500/10 text-white"
                    : "border-primary/20 bg-primary/5 text-foreground"
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-black truncate">{qz.title}</div>
                  <div className={`text-[11px] font-semibold mt-0.5 ${mutedClass}`}>
                    {qz.questionCount} سؤال • درجة النجاح {qz.passingScore}%
                    {qz.durationMinutes ? ` • ${qz.durationMinutes} دقيقة` : ""}
                  </div>
                </div>
                {onStartQuizById && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => onStartQuizById(qz.id)}
                    className="h-8 rounded-xl text-xs font-extrabold gap-1 shrink-0 cursor-pointer"
                  >
                    <PlayCircle className="h-3.5 w-3.5" />
                    <span>ابدأ</span>
                  </Button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Live Scoreboard */}
      {subTab === "mcq" && solvedCount > 0 && (
        <div
          className={`flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border px-4 py-2.5 text-xs ${
            darkSurface ? "border-sky-500/30 bg-sky-950/30 text-slate-100" : "border-primary/25 bg-primary/5 text-foreground"
          }`}
        >
          <div className="flex flex-wrap items-center gap-3 font-bold">
            <span>
              تم حل: <strong className="font-mono text-primary">{solvedCount} / {mcqItems.length}</strong>
            </span>
            <span>•</span>
            <span className="text-emerald-500">
              صحيح: <strong className="font-mono">{correctCount}</strong>
            </span>
            <span>•</span>
            <span>
              الدقة:{" "}
              <strong className={`font-mono ${accuracyPct >= 75 ? "text-emerald-500" : "text-amber-500"}`}>
                {accuracyPct}%
              </strong>
            </span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setPickedOptions({})}
            className={`h-8 rounded-xl text-[11px] font-bold gap-1 cursor-pointer ${
              darkSurface ? "border-white/15 bg-white/5 text-white hover:bg-white/10" : ""
            }`}
          >
            <RotateCcw className="h-3 w-3" /> إعادة المحاولة
          </Button>
        </div>
      )}

      {/* Sub-Tabs */}
      <div
        className={`inline-flex flex-wrap gap-1.5 rounded-2xl border p-1.5 ${
          darkSurface ? "border-white/10 bg-slate-950/60" : "border-border bg-muted/40"
        }`}
      >
        <button
          type="button"
          onClick={() => setSubTab("mcq")}
          className={`rounded-xl px-3.5 py-2 text-xs font-extrabold transition cursor-pointer ${
            subTab === "mcq"
              ? "bg-primary text-primary-foreground shadow-xs"
              : darkSurface
                ? "text-slate-300 hover:text-white"
                : "text-muted-foreground hover:text-foreground"
          }`}
        >
          اختيار من متعدد ({mcqItems.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab("essay")}
          className={`rounded-xl px-3.5 py-2 text-xs font-extrabold transition cursor-pointer ${
            subTab === "essay"
              ? "bg-primary text-primary-foreground shadow-xs"
              : darkSurface
                ? "text-slate-300 hover:text-white"
                : "text-muted-foreground hover:text-foreground"
          }`}
        >
          الأسئلة المقالية بالإجابة النموذجية ({essayItems.length})
        </button>
      </div>

      {/* MCQ List */}
      {subTab === "mcq" && (
        mcqItems.length === 0 ? (
          <div className={`${cardClass} text-center py-10`}>
            <FileText className={`h-8 w-8 mx-auto opacity-50 ${mutedClass}`} />
            <p className="text-sm font-bold">لا توجد أسئلة اختيار من متعدد في تقييمات هذا الدرس حالياً.</p>
          </div>
        ) : (
          <div className="space-y-3.5">
            {mcqItems.map((q, idx) => {
              const isEnglish = isPrimarilyEnglish(q.prompt);
              const picked = pickedOptions[q.id];
              const isAnswered = picked !== undefined;
              const showKey = isAnswered || revealAll;

              return (
                <div key={q.id} className={cardClass}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-lg bg-primary/15 px-2 text-[11px] font-black text-primary font-mono">
                        {idx + 1}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10.5px] font-extrabold ${
                          q.isDirectOfficial
                            ? "border-amber-400/40 bg-amber-500/10 text-amber-600 dark:text-amber-300"
                            : "border-sky-400/30 bg-sky-500/10 text-sky-600 dark:text-sky-300"
                        }`}
                      >
                        <Sparkles className="h-3 w-3" />
                        <span>{q.categoryLabel}</span>
                      </span>
                    </div>

                    {q.translation && (
                      <button
                        type="button"
                        onClick={() =>
                          setShowTransMap((prev) => ({ ...prev, [q.id]: !prev[q.id] }))
                        }
                        className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold cursor-pointer ${
                          darkSurface
                            ? "border-white/15 bg-white/5 text-slate-300 hover:text-white"
                            : "border-border bg-muted/40 text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        <Languages className="h-3.5 w-3.5" />
                        <span>{showTransMap[q.id] ? "إخفاء الترجمة" : "ترجمة"}</span>
                      </button>
                    )}
                  </div>

                  <div className="text-sm sm:text-base font-extrabold leading-relaxed">
                    <BidiStatement text={q.prompt} />
                  </div>

                  {showTransMap[q.id] && q.translation && (
                    <div className="rounded-xl border border-sky-500/20 bg-sky-500/10 p-3 text-xs font-semibold leading-relaxed">
                      {q.translation}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {q.options.map((opt, optIdx) => {
                      const isCorrectOpt = optIdx === q.correctIndex;
                      const isPickedOpt = picked === optIdx;
                      const letter = isEnglish
                        ? ENGLISH_LETTERS[optIdx] || String.fromCharCode(65 + optIdx)
                        : ARABIC_LETTERS[optIdx] || String(optIdx + 1);

                      let optStyle = darkSurface
                        ? "border-white/10 bg-white/5 hover:border-sky-400/50 hover:bg-white/10"
                        : "border-border bg-muted/30 hover:border-primary/50 hover:bg-primary/5";

                      if (showKey) {
                        if (isCorrectOpt) {
                          optStyle =
                            "border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-200 ring-1 ring-emerald-500/30";
                        } else if (isPickedOpt && !isCorrectOpt) {
                          optStyle =
                            "border-rose-500 bg-rose-500/15 text-rose-700 dark:text-rose-200 ring-1 ring-rose-500/30";
                        } else {
                          optStyle = darkSurface
                            ? "border-white/5 bg-white/[0.03] opacity-65"
                            : "border-border/60 bg-muted/20 opacity-70";
                        }
                      }

                      return (
                        <button
                          key={optIdx}
                          type="button"
                          disabled={isAnswered}
                          dir={isEnglish ? "ltr" : "rtl"}
                          onClick={() =>
                            setPickedOptions((prev) => ({ ...prev, [q.id]: optIdx }))
                          }
                          className={`flex items-start gap-2 rounded-xl border px-3 py-2.5 text-xs sm:text-sm font-semibold text-start transition cursor-pointer disabled:cursor-default ${optStyle}`}
                        >
                          <span
                            className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[11px] font-black ${
                              showKey && isCorrectOpt
                                ? "bg-emerald-600 text-white"
                                : showKey && isPickedOpt && !isCorrectOpt
                                  ? "bg-rose-600 text-white"
                                  : darkSurface
                                    ? "bg-white/10 text-slate-300"
                                    : "bg-background border border-border text-muted-foreground"
                            }`}
                          >
                            {letter}
                          </span>
                          <span className="flex-1 leading-relaxed">
                            <BidiStatement text={opt} />
                          </span>
                          {showKey && isCorrectOpt && (
                            <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                          )}
                          {showKey && isPickedOpt && !isCorrectOpt && (
                            <XCircle className="h-4 w-4 text-rose-500 shrink-0 mt-0.5" />
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {showKey && q.explanation && (
                    <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-3.5 py-2.5 text-xs font-semibold leading-relaxed space-y-1">
                      <span className="block font-black text-amber-600 dark:text-amber-300">التوضيح:</span>
                      <BilingualTextBlock text={q.explanation} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )
      )}

      {/* Essay List */}
      {subTab === "essay" && (
        essayItems.length === 0 ? (
          <div className={`${cardClass} text-center py-10`}>
            <FileText className={`h-8 w-8 mx-auto opacity-50 ${mutedClass}`} />
            <p className="text-sm font-bold">لا توجد أسئلة مقالية في تقييمات هذا الدرس حالياً.</p>
          </div>
        ) : (
          <div className="space-y-3.5">
            {essayItems.map((q, idx) => {
              const isOpen = revealAll || Boolean(revealedEssays[q.id]);
              return (
                <div key={q.id} className={cardClass}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-lg bg-violet-500/15 px-2 text-[11px] font-black text-violet-600 dark:text-violet-300 font-mono">
                        {idx + 1}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10.5px] font-extrabold ${
                          q.isDirectOfficial
                            ? "border-amber-400/40 bg-amber-500/10 text-amber-600 dark:text-amber-300"
                            : "border-sky-400/30 bg-sky-500/10 text-sky-600 dark:text-sky-300"
                        }`}
                      >
                        <Sparkles className="h-3 w-3" />
                        <span>{q.categoryLabel}</span>
                      </span>
                    </div>

                    {!revealAll && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setRevealedEssays((prev) => ({ ...prev, [q.id]: !prev[q.id] }))
                        }
                        className={`h-8 rounded-xl text-xs font-bold gap-1.5 cursor-pointer ${
                          darkSurface ? "border-white/15 bg-white/5 text-white hover:bg-white/10" : ""
                        }`}
                      >
                        {isOpen ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        <span>{isOpen ? "إخفاء الإجابة" : "إظهار الإجابة النموذجية"}</span>
                      </Button>
                    )}
                  </div>

                  <div className="text-sm sm:text-base font-extrabold leading-relaxed">
                    <BidiStatement text={q.prompt} />
                  </div>

                  {isOpen && (
                    <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 space-y-1.5">
                      <div className="flex items-center gap-1.5 text-xs font-black text-emerald-600 dark:text-emerald-300">
                        <CheckCircle2 className="h-4 w-4" />
                        <span>الإجابة النموذجية</span>
                      </div>
                      <div className="text-xs sm:text-sm font-semibold leading-relaxed">
                        <StructuredModelAnswer text={q.modelAnswer} />
                      </div>
                      {q.explanation && (
                        <div className="pt-1.5 mt-1.5 border-t border-emerald-500/20 text-xs opacity-90 space-y-1">
                          <span className="block font-black">ملاحظة:</span>
                          <BilingualTextBlock text={q.explanation} />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )
      )}
    </div>
  );
}
