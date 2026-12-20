import { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { CheckCircle2, Loader2, Target, X, XCircle, Zap } from "lucide-react";
import { studentApi } from "../kholasa/kholasa-api";
import { isEnglishText } from "./eduSpeech";
import type { MasteryReport } from "./eduMastery";

type DrillQuestion = {
  prompt: string;
  options: string[];
  lesson: string;
  unit: string;
};

type DrillReviewItem = {
  prompt: string;
  selected: string;
  correct: string;
  ok: boolean;
  explanation: string | null;
};

type DrillChange = {
  lesson: string;
  unit: string;
  before: number | null;
  after: number;
};

type DrillResult = {
  score: number;
  total: number;
  review: DrillReviewItem[];
  changes: DrillChange[];
  report: MasteryReport;
};

type Props = {
  lessonKey: string;
  lessonLabel?: string;
  onClose: () => void;
  onFinished?: (report: MasteryReport) => void;
};

export function EduRemedialDrill({ lessonKey, lessonLabel, onClose, onFinished }: Props) {
  const [questions, setQuestions] = useState<DrillQuestion[]>([]);
  const [sessionId, setSessionId] = useState<number | null>(null);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<DrillResult | null>(null);
  const answeredRef = useRef(false);

  const start = useCallback(async () => {
    setLoading(true);
    setError("");
    setResult(null);
    try {
      const res = await studentApi<{ id: number; questions: DrillQuestion[] }>(
        "/api/learning/edu/remedial",
        { method: "POST", body: JSON.stringify({ key: lessonKey }) },
      );
      if (!res?.questions?.length) {
        setError("مفيش أسئلة كفاية للتدريب على الدرس ده حالياً.");
        setQuestions([]);
        return;
      }
      setSessionId(res.id);
      setQuestions(res.questions);
      setIndex(0);
      setAnswers([]);
    } catch (e) {
      setError((e as Error).message || "تعذر بدء التدريب");
    } finally {
      setLoading(false);
    }
  }, [lessonKey]);

  useEffect(() => {
    let alive = true;
    void (async () => {
      if (!alive) return;
      await start();
    })();
    return () => {
      alive = false;
    };
  }, [start]);

  const pick = (optionIndex: number) => {
    if (submitting || result) return;
    setAnswers((prev) => {
      const next = [...prev];
      next[index] = optionIndex;
      return next;
    });
  };

  const next = () => {
    if (index < questions.length - 1) setIndex((i) => i + 1);
  };

  const back = () => {
    if (index > 0) setIndex((i) => i - 1);
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !submitting) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, submitting]);

  const submit = async () => {
    if (!sessionId || submitting || answeredRef.current) return;
    if (
      questions.length === 0 ||
      Array.from({ length: questions.length }, (_, i) => answers[i]).some(
        (a) => a === undefined || a < 0,
      )
    ) {
      setError("جاوب على كل الأسئلة الأول.");
      return;
    }
    answeredRef.current = true;
    setSubmitting(true);
    setError("");
    try {
      const res = await studentApi<DrillResult>(
        `/api/learning/edu/remedial/${sessionId}/submit`,
        { method: "POST", body: JSON.stringify({ answers }) },
      );
      setResult(res);
      onFinished?.(res.report);
    } catch (e) {
      answeredRef.current = false;
      setError((e as Error).message || "تعذر تسليم التدريب");
    } finally {
      setSubmitting(false);
    }
  };

  const restart = () => {
    answeredRef.current = false;
    void start();
  };

  const question = questions[index];
  const selected = answers[index];
  const answeredAll = questions.length > 0 && answers.length === questions.length && answers.every((a) => a !== undefined && a >= 0);
  const pct = result && result.total > 0 ? Math.round((result.score / result.total) * 100) : 0;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-950/60 backdrop-blur-sm p-0 sm:items-center sm:p-4 print:hidden"
      onClick={(event) => {
        if (event.target === event.currentTarget && !submitting) onClose();
      }}
    >
      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 24 }}
        transition={{ duration: 0.18 }}
        dir="rtl"
        role="dialog"
        aria-modal="true"
        aria-label="تدريب علاجي مع إيدو"
        className="w-full sm:max-w-xl max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border border-border bg-card shadow-2xl"
      >
        <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-border bg-[#2563EB] px-4 py-3 text-white">
          <div className="flex items-center gap-2 min-w-0">
            <span className="h-7 w-7 rounded-xl bg-white/15 grid place-items-center shrink-0">
              <Zap className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-black truncate">تدريب علاجي مع إيدو</p>
              <p className="text-[10px] text-white/85 truncate">
                {result ? "نتيجة التدريب" : lessonLabel || "أسئلة مختارة لنقاط ضعفك"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق التدريب"
            className="h-7 w-7 rounded-lg bg-white/15 hover:bg-white/25 grid place-items-center cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-3.5 space-y-3">
          {loading && (
            <div className="py-10 grid place-items-center gap-2">
              <Loader2 className="h-5 w-5 animate-spin text-[#2563EB]" />
              <p className="text-xs font-bold text-muted-foreground">بجهّزلك أسئلة الدرس…</p>
            </div>
          )}

          {!loading && error && !result && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 dark:bg-rose-500/10 p-3 text-center space-y-2">
              <p className="text-xs font-bold text-rose-800 dark:text-rose-200">{error}</p>
              <button
                type="button"
                onClick={() => void start()}
                className="rounded-xl bg-rose-600 hover:bg-rose-700 text-white px-3 py-1.5 text-[11px] font-extrabold cursor-pointer"
              >
                حاول تاني
              </button>
            </div>
          )}

          {!loading && !result && question && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="rounded-full bg-blue-50 dark:bg-blue-500/15 text-[#1D4ED8] dark:text-blue-300 px-2.5 py-1 text-[10px] font-black">
                  سؤال {index + 1} من {questions.length}
                </span>
                <span className="text-[10px] font-bold text-muted-foreground truncate" dir="auto">
                  {question.unit} • {question.lesson}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#2563EB] transition-all"
                  style={{ width: `${((index + (selected !== undefined ? 1 : 0)) / questions.length) * 100}%` }}
                />
              </div>

              <p
                dir={isEnglishText(question.prompt) ? "ltr" : "rtl"}
                className={`text-sm font-black leading-relaxed ${
                  isEnglishText(question.prompt) ? "text-left" : "text-right"
                }`}
              >
                {question.prompt}
              </p>

              <div className="space-y-1.5">
                {question.options.map((option, optionIndex) => {
                  const isPicked = selected === optionIndex;
                  const optEn = isEnglishText(option);
                  return (
                    <button
                      key={optionIndex}
                      type="button"
                      onClick={() => pick(optionIndex)}
                      className={`w-full rounded-xl border px-3 py-2.5 text-right text-xs font-bold transition cursor-pointer ${
                        isPicked
                          ? "border-[#2563EB] bg-blue-50 dark:bg-blue-500/15 text-[#1D4ED8] dark:text-blue-300"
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

              {error && <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400">{error}</p>}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={back}
                  disabled={index === 0 || submitting}
                  className="rounded-xl border border-border bg-background px-3 py-2 text-[11px] font-extrabold disabled:opacity-50 cursor-pointer"
                >
                  السابق
                </button>
                {index < questions.length - 1 ? (
                  <button
                    type="button"
                    onClick={next}
                    disabled={selected === undefined}
                    className="flex-1 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white py-2 text-[11px] font-extrabold disabled:opacity-50 cursor-pointer"
                  >
                    التالي
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void submit()}
                    disabled={submitting || !answeredAll}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white py-2 text-[11px] font-extrabold disabled:opacity-50 cursor-pointer"
                  >
                    {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Target className="h-3.5 w-3.5" />}
                    سلّم الإجابات
                  </button>
                )}
              </div>
            </div>
          )}

          {!loading && result && (
            <div className="space-y-3">
              <div
                className={`rounded-2xl border p-4 text-center space-y-1 ${
                  pct >= 80
                    ? "border-emerald-300 bg-emerald-50/80 dark:bg-emerald-500/10"
                    : pct >= 60
                      ? "border-amber-300 bg-amber-50/80 dark:bg-amber-500/10"
                      : "border-rose-300 bg-rose-50/80 dark:bg-rose-500/10"
                }`}
              >
                <p className="text-2xl font-black text-foreground tabular-nums">
                  {result.score}/{result.total}
                </p>
                <p
                  className={`text-xs font-black ${
                    pct >= 80
                      ? "text-emerald-700 dark:text-emerald-300"
                      : pct >= 60
                        ? "text-amber-800 dark:text-amber-300"
                        : "text-rose-700 dark:text-rose-300"
                  }`}
                >
                  {pct >= 80
                    ? "ممتاز! الدرس ده بقى في إيدك 🔥"
                    : pct >= 60
                      ? "كويس جداً — فاضل شوية بس عشان تقفله ✅"
                      : "لسه محتاج تراجع — هنراجعه سوا بعدين 💪"}
                </p>
              </div>

              {result.changes.length > 0 && (
                <div className="rounded-2xl border border-border bg-muted/30 p-3 space-y-1.5">
                  <p className="text-[11px] font-black text-foreground">تحسّن مستواك بعد التدريب</p>
                  {result.changes.map((change, ci) => (
                    <div key={`${change.unit}-${change.lesson}-${ci}`} className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="truncate font-bold text-muted-foreground" dir="auto">
                        {change.lesson}
                      </span>
                      <span className="shrink-0 font-black tabular-nums">
                        {change.before === null || change.before === undefined ? "—" : `${change.before}%`}
                        {" ← "}
                        <span className="text-emerald-600 dark:text-emerald-400">{change.after}%</span>
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-1.5">
                <p className="text-[11px] font-black text-foreground">مراجعة الإجابات</p>
                {result.review.map((item, ri) => (
                  <div
                    key={ri}
                    className={`rounded-xl border p-2.5 space-y-1 ${
                      item.ok
                        ? "border-emerald-200/80 bg-emerald-50/70 dark:bg-emerald-500/10"
                        : "border-rose-200/80 bg-rose-50/70 dark:bg-rose-500/10"
                    }`}
                  >
                    <div className="flex items-start gap-1.5">
                      {item.ok ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0 mt-0.5" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5 text-rose-600 shrink-0 mt-0.5" />
                      )}
                      <p
                        dir={isEnglishText(item.prompt) ? "ltr" : "rtl"}
                        className={`text-[11px] font-extrabold leading-snug ${
                          isEnglishText(item.prompt) ? "text-left" : "text-right"
                        }`}
                      >
                        {item.prompt}
                      </p>
                    </div>
                    <p className="text-[10.5px] text-muted-foreground leading-snug" dir="auto">
                      إجابتك: <span className={item.ok ? "text-emerald-700 dark:text-emerald-300 font-bold" : "text-rose-700 dark:text-rose-300 font-bold"}>{item.selected}</span>
                      {!item.ok && (
                        <>
                          {" "}• الصحيح: <span className="text-emerald-700 dark:text-emerald-300 font-bold">{item.correct}</span>
                        </>
                      )}
                    </p>
                    {item.explanation && (
                      <p className="text-[10.5px] text-foreground/85 leading-relaxed" dir="auto">
                        {item.explanation}
                      </p>
                    )}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={restart}
                  className="rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white py-2.5 text-[11px] font-extrabold cursor-pointer"
                >
                  تدريب تاني
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-border bg-background py-2.5 text-[11px] font-extrabold text-foreground hover:bg-muted transition cursor-pointer"
                >
                  رجوع للخريطة
                </button>
              </div>
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
}
