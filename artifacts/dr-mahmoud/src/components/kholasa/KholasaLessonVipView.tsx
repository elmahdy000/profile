import { useState, useEffect, useCallback } from "react";
import {
  CheckCircle2,
  XCircle,
  Loader2,
  ChevronRight,
  ChevronLeft,
  Crown,
  Sparkles,
  History,
  Info,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { studentApi } from "./kholasa-api";
import { BidiStatement } from "./BidiStatement";
import { ProtectedKholasaImage } from "./ProtectedKholasaImage";

interface VipQuestionItem {
  id: number;
  difficulty: string;
  concept: string | null;
  translation: string | null;
  question: {
    prompt: string;
    options: string[];
    explanation?: string;
    imageUrl?: string;
    questionType?: string;
  };
}

interface CheckResult {
  selectedOption: number;
  isCorrect: boolean;
  correctOption: number;
  explanation: string | null;
}

interface LessonVipProgress {
  solvedCount: number;
  correctCount: number;
  totalCount: number;
  nextUnsolvedIndex: number | null;
  nextUnsolvedPage: number | null;
  nextUnsolvedQuestionId: number | null;
}

interface KholasaLessonVipViewProps {
  materialId: number;
  initialCount?: number;
  darkSurface?: boolean;
}

const ARABIC_LETTERS = ["أ", "ب", "ج", "د", "هـ", "و"];

export function KholasaLessonVipView({
  materialId,
  initialCount = 0,
  darkSurface = false,
}: KholasaLessonVipViewProps) {
  const { toast } = useToast();
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(initialCount);
  const [items, setItems] = useState<VipQuestionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [checkingId, setCheckingId] = useState<number | null>(null);
  const [results, setResults] = useState<Record<number, CheckResult>>({});
  const [progress, setProgress] = useState<LessonVipProgress | null>(null);
  const [pendingScrollId, setPendingScrollId] = useState<number | null>(null);

  const loadVipQuestions = useCallback(async () => {
    try {
      setLoading(true);
      const res = await studentApi<{
        total: number;
        totalPages: number;
        items: VipQuestionItem[];
        progress?: LessonVipProgress;
        solvedMap?: Record<
          number,
          { selectedOption: number | null; correctOption: number | null; isCorrect: boolean }
        >;
      }>(`/api/learning/kholasa/materials/${materialId}/questions?type=vip&page=${page}&limit=10`);

      const list = Array.isArray(res.items) ? res.items : [];
      setItems(list);
      setTotal(res.total || 0);
      setTotalPages(Math.max(1, res.totalPages || 1));
      if (res.progress) {
        setProgress(res.progress);
      }
      if (res.solvedMap) {
        const mapped: Record<number, CheckResult> = {};
        for (const it of list) {
          const hit = res.solvedMap[it.id];
          if (hit && hit.selectedOption !== null && hit.correctOption !== null) {
            mapped[it.id] = {
              selectedOption: hit.selectedOption,
              isCorrect: hit.isCorrect,
              correctOption: hit.correctOption,
              explanation: it.question?.explanation || null,
            };
          }
        }
        setResults(mapped);
      } else {
        setResults({});
      }
    } catch (err: any) {
      setItems([]);
      toast({
        title: "تعذر تحميل أسئلة VIP",
        description: err?.message || "حدث خطأ أثناء تحميل الأسئلة، حاول مرة أخرى.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  }, [materialId, page, toast]);

  useEffect(() => {
    void loadVipQuestions();
  }, [loadVipQuestions]);

  useEffect(() => {
    if (!pendingScrollId || loading) return;
    const el = document.getElementById(`vip-q-${pendingScrollId}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      setPendingScrollId(null);
    }
  }, [pendingScrollId, loading, items]);

  const handlePickOption = async (q: VipQuestionItem, optIdx: number) => {
    if (checkingId !== null || results[q.id]) return;
    try {
      setCheckingId(q.id);
      const res = await studentApi<{
        isCorrect: boolean;
        correctOption: number;
        explanation: string | null;
      }>(`/api/learning/kholasa/materials/${materialId}/check-answer`, {
        method: "POST",
        body: JSON.stringify({
          questionBankId: q.id,
          selectedOption: optIdx,
        }),
      });

      setResults((prev) => ({
        ...prev,
        [q.id]: {
          selectedOption: optIdx,
          isCorrect: res.isCorrect,
          correctOption: res.correctOption,
          explanation: res.explanation || q.question?.explanation || null,
        },
      }));
      setProgress((prev) =>
        prev
          ? {
              ...prev,
              solvedCount: Math.min(prev.totalCount, prev.solvedCount + 1),
              correctCount: prev.correctCount + (res.isCorrect ? 1 : 0),
            }
          : prev,
      );
    } catch (err: any) {
      toast({
        title: "تعذر تصحيح الإجابة",
        description: err?.message || "حاول مرة أخرى.",
        variant: "destructive",
      });
    } finally {
      setCheckingId(null);
    }
  };

  const jumpToNextUnsolved = () => {
    if (!progress?.nextUnsolvedPage || !progress?.nextUnsolvedQuestionId) return;
    setPendingScrollId(progress.nextUnsolvedQuestionId);
    if (progress.nextUnsolvedPage !== page) {
      setPage(progress.nextUnsolvedPage);
    }
  };

  const cardClass = darkSurface
    ? "rounded-2xl border border-amber-500/20 bg-white/5 p-4 sm:p-5 text-slate-100 space-y-3.5"
    : "rounded-2xl border border-border bg-card p-4 sm:p-5 text-foreground shadow-2xs space-y-3.5";
  const mutedClass = darkSurface ? "text-slate-300" : "text-muted-foreground";

  const solvedCount = progress?.solvedCount ?? 0;
  const totalCount = progress?.totalCount ?? total;
  const correctCount = progress?.correctCount ?? 0;
  const pct = totalCount > 0 ? Math.round((solvedCount / totalCount) * 100) : 0;

  return (
    <div className="space-y-4 text-right" dir="rtl">
      {/* Top VIP Header */}
      <div
        className={`rounded-2xl border p-4 sm:p-5 space-y-3 ${
          darkSurface
            ? "border-amber-500/35 bg-amber-500/10 text-slate-100"
            : "border-amber-500/35 bg-amber-500/[0.06] text-foreground"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-500/20 text-amber-600 dark:text-amber-400">
              <Crown className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-black flex items-center gap-1.5">
                <span>بنك أسئلة VIP — مستويات التفكير العليا</span>
                <Sparkles className="h-4 w-4 text-amber-500" />
              </h3>
              <p className={`text-xs mt-0.5 leading-relaxed ${mutedClass}`}>
                {total} سؤال متدرج للتميّز والفهم العميق وتحليل المواقف والفروق الدقيقة داخل الدرس.
              </p>
            </div>
          </div>

          {progress?.nextUnsolvedQuestionId && progress.nextUnsolvedPage && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={jumpToNextUnsolved}
              className="h-9 rounded-xl border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 text-xs font-extrabold gap-1.5 cursor-pointer"
            >
              <History className="h-3.5 w-3.5" />
              <span>كمّل من سؤال {progress.nextUnsolvedIndex}</span>
            </Button>
          )}
        </div>

        {/* Instructions Banner */}
        <div
          className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs font-bold ${
            darkSurface
              ? "border-amber-400/25 bg-slate-950/40 text-amber-200"
              : "border-amber-500/25 bg-background/80 text-amber-800 dark:text-amber-200"
          }`}
        >
          <Info className="h-4 w-4 shrink-0 mt-0.5 text-amber-500" />
          <span>اختر إجابة واحدة. في البدائل المرقمة يشير ١ و٢ إلى المطلوب الأول والثاني بالترتيب.</span>
        </div>

        {/* Solved Progress Bar */}
        {totalCount > 0 && (
          <div className="space-y-1.5 pt-1">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold">
              <span>
                التقدم:{" "}
                <strong className="font-mono text-amber-600 dark:text-amber-400">
                  {solvedCount} / {totalCount}
                </strong>{" "}
                ({pct}%)
              </span>
              {solvedCount > 0 && (
                <span className="text-emerald-600 dark:text-emerald-400">
                  إجابات صحيحة: <strong className="font-mono">{correctCount}</strong>
                </span>
              )}
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-amber-500/15">
              <div
                className="h-full rounded-full bg-amber-500 transition-all duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Questions List */}
      {loading ? (
        <div className="grid place-items-center py-14">
          <div className={`flex flex-col items-center gap-2.5 ${mutedClass}`}>
            <Loader2 className="h-7 w-7 animate-spin text-amber-500" />
            <span className="text-xs font-bold">جارٍ تحميل أسئلة VIP...</span>
          </div>
        </div>
      ) : items.length === 0 ? (
        <div className={`${cardClass} text-center py-12`}>
          <Crown className={`h-8 w-8 mx-auto opacity-50 ${mutedClass}`} />
          <p className="text-sm font-bold">لا توجد أسئلة VIP مضافة لهذا الدرس حالياً.</p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {items.map((q, idx) => {
            const globalIndex = (page - 1) * 10 + idx + 1;
            const res = results[q.id];
            const isAnswered = Boolean(res);
            const isChecking = checkingId === q.id;
            const options = Array.isArray(q.question?.options) ? q.question.options : [];

            return (
              <div key={q.id} id={`vip-q-${q.id}`} className={cardClass}>
                {/* Meta Badges */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-lg bg-amber-500/15 px-2 text-[11px] font-black text-amber-600 dark:text-amber-400 font-mono">
                      {globalIndex}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-[10.5px] font-extrabold text-amber-600 dark:text-amber-300">
                      <Crown className="h-3 w-3" />
                      VIP
                    </span>
                    <span className="inline-flex items-center rounded-lg border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[10.5px] font-extrabold text-rose-600 dark:text-rose-300">
                      تفكير عليا
                    </span>
                    {q.concept && (
                      <span
                        className={`inline-flex items-center rounded-lg border px-2 py-0.5 text-[10.5px] font-bold ${
                          darkSurface
                            ? "border-white/15 bg-white/5 text-slate-300"
                            : "border-border bg-muted/50 text-muted-foreground"
                        }`}
                      >
                        {q.concept}
                      </span>
                    )}
                  </div>

                  {isAnswered && (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                        res.isCorrect
                          ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300"
                          : "bg-rose-500/15 text-rose-600 dark:text-rose-300"
                      }`}
                    >
                      {res.isCorrect ? (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5" /> إجابة صحيحة
                        </>
                      ) : (
                        <>
                          <XCircle className="h-3.5 w-3.5" /> إجابة خاطئة
                        </>
                      )}
                    </span>
                  )}
                </div>

                {/* Prompt */}
                <div className="text-sm sm:text-base font-extrabold leading-relaxed">
                  <BidiStatement text={q.question?.prompt || ""} />
                </div>

                {q.question?.imageUrl && (
                  <ProtectedKholasaImage
                    src={q.question.imageUrl}
                    alt={`صورة سؤال VIP رقم ${globalIndex}`}
                    className="max-h-72 rounded-xl border border-border object-contain mx-auto"
                  />
                )}

                {/* Options */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {options.map((opt, optIdx) => {
                    const isPicked = res?.selectedOption === optIdx;
                    const isCorrectOpt = res?.correctOption === optIdx;
                    const letter = ARABIC_LETTERS[optIdx] || String(optIdx + 1);

                    let optStyle = darkSurface
                      ? "border-white/10 bg-white/5 hover:border-amber-400/50 hover:bg-white/10"
                      : "border-border bg-muted/30 hover:border-amber-500/50 hover:bg-amber-500/[0.05]";

                    if (isAnswered) {
                      if (isCorrectOpt) {
                        optStyle =
                          "border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-200 ring-1 ring-emerald-500/30";
                      } else if (isPicked && !isCorrectOpt) {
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
                        disabled={isAnswered || isChecking}
                        dir="rtl"
                        onClick={() => void handlePickOption(q, optIdx)}
                        className={`flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-xs sm:text-sm font-semibold text-right transition cursor-pointer disabled:cursor-default ${optStyle}`}
                      >
                        <span
                          className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[11px] font-black mt-0.5 ${
                            isAnswered && isCorrectOpt
                              ? "bg-emerald-600 text-white"
                              : isAnswered && isPicked && !isCorrectOpt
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
                        {isChecking && !isAnswered && (
                          <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0 mt-1 opacity-50" />
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Explanation */}
                {isAnswered && res?.explanation && (
                  <div
                    className={`rounded-xl border p-3 text-xs sm:text-[13px] leading-relaxed ${
                      res.isCorrect
                        ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200"
                        : "border-amber-500/25 bg-amber-500/10 text-amber-900 dark:text-amber-200"
                    }`}
                  >
                    <span className="font-black ml-1.5">التفسير:</span>
                    <BidiStatement text={res.explanation} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={page <= 1 || loading}
            onClick={() => {
              setPage((p) => Math.max(1, p - 1));
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            className="h-9 rounded-xl text-xs font-bold gap-1 cursor-pointer"
          >
            <ChevronRight className="h-4 w-4" /> السابق
          </Button>
          <span className={`text-xs font-extrabold px-3 font-mono ${mutedClass}`}>
            {page} / {totalPages}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={page >= totalPages || loading}
            onClick={() => {
              setPage((p) => Math.min(totalPages, p + 1));
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            className="h-9 rounded-xl text-xs font-bold gap-1 cursor-pointer"
          >
            التالي <ChevronLeft className="h-4 w-4" />
          </Button>
        </div>
      )}
    </div>
  );
}
