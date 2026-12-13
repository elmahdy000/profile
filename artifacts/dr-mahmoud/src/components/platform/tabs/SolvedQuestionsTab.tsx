import { useEffect, useState, useCallback } from "react";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  History,
  Loader2,
  Play,
  XCircle,
} from "lucide-react";
import { studentApi } from "@/components/kholasa/kholasa-api";
import { BidiStatement, BilingualTextBlock } from "@/components/kholasa/BidiStatement";

interface SolvedArchiveItem {
  id: number;
  questionId: number;
  questionType: "mcq" | "true_false" | "essay";
  prompt: string;
  options: string[];
  selectedOption: number | null;
  correctOption: number | null;
  isCorrect: boolean;
  modelAnswer: string | null;
  explanation: string | null;
  solvedAt: string;
}

interface SolvedArchiveGroup {
  materialId: number;
  unit: string;
  lesson: string;
  solvedCount: number;
  correctCount: number;
  lastSolvedAt: string;
  items: SolvedArchiveItem[];
}

interface SolvedArchiveResponse {
  summary: {
    totalSolved: number;
    totalCorrect: number;
    totalWrong: number;
    accuracyPct: number;
    lessonsTouched: number;
  };
  groups: SolvedArchiveGroup[];
}

interface Props {
  onBackToDashboard: () => void;
  onResumeLesson: (materialId: number) => void;
}

export function SolvedQuestionsTab({ onBackToDashboard, onResumeLesson }: Props) {
  const [filter, setFilter] = useState<"all" | "correct" | "wrong" | "essay">("all");
  const [data, setData] = useState<SolvedArchiveResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const res = await studentApi<SolvedArchiveResponse>(
        `/api/learning/kholasa/solved-questions?filter=${filter}`,
      );
      setData(res);
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    void load();
  }, [load]);

  const summary = data?.summary || {
    totalSolved: 0,
    totalCorrect: 0,
    totalWrong: 0,
    accuracyPct: 0,
    lessonsTouched: 0,
  };

  return (
    <div dir="rtl" className="space-y-5 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-border">
        <div className="space-y-1">
          <button
            type="button"
            onClick={onBackToDashboard}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-muted-foreground hover:text-foreground transition cursor-pointer"
          >
            <ArrowRight className="h-3.5 w-3.5" />
            <span>العودة للرئيسية</span>
          </button>
          <div className="flex items-center gap-2">
            <History className="h-5 w-5 text-primary" />
            <h1 className="text-xl font-black text-foreground">سجل ما تم حله من أسئلة الدروس</h1>
          </div>
          <p className="text-xs text-muted-foreground">
            كل سؤال تحله داخل أي درس يُحفظ هنا تلقائياً لتراجعه بسرعة وتكمل من آخر نقطة وقفت عندها.
          </p>
        </div>

        {/* Filter strip */}
        <div className="flex flex-wrap items-center gap-1.5 bg-muted/40 p-1 rounded-xl border border-border">
          {(
            [
              { id: "all", label: `الكل (${summary.totalSolved})` },
              { id: "correct", label: `صحيحة (${summary.totalCorrect})` },
              { id: "wrong", label: `تحتاج مراجعة (${summary.totalWrong})` },
              { id: "essay", label: "المقالي" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                filter === tab.id
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Summary KPI Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-xl border border-border bg-card p-3.5">
          <div className="text-[11px] font-bold text-muted-foreground">إجمالي المحلول</div>
          <div className="text-2xl font-black tabular-nums text-foreground mt-1">
            {summary.totalSolved}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-3.5">
          <div className="text-[11px] font-bold text-muted-foreground">إجابات صحيحة</div>
          <div className="text-2xl font-black tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
            {summary.totalCorrect}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-3.5">
          <div className="text-[11px] font-bold text-muted-foreground">نسبة الدقة</div>
          <div className="text-2xl font-black tabular-nums text-blue-600 dark:text-blue-400 mt-1">
            {summary.accuracyPct}%
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-3.5">
          <div className="text-[11px] font-bold text-muted-foreground">دروس تم التدرب عليها</div>
          <div className="text-2xl font-black tabular-nums text-foreground mt-1">
            {summary.lessonsTouched}
          </div>
        </div>
      </div>

      {/* Groups by Lesson */}
      {loading ? (
        <div className="py-16 flex items-center justify-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
          <span>جاري تحميل سجل الأسئلة المحلولة...</span>
        </div>
      ) : !data || data.groups.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card p-10 text-center space-y-3">
          <ClipboardCheck className="h-10 w-10 mx-auto text-muted-foreground/60" />
          <h3 className="text-base font-extrabold text-foreground">لا توجد أسئلة محلولة في هذا القسم بعد</h3>
          <p className="text-xs text-muted-foreground max-w-md mx-auto">
            ادخل على أي درس من قسم الخلاصة وابدأ حل الأسئلة — كل سؤال تحله سيُحفظ هنا تلقائياً مع مؤشر «أكمل من هنا».
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {data.groups.map((grp) => (
            <div
              key={grp.materialId}
              className="rounded-2xl border border-border bg-card overflow-hidden"
            >
              <div className="px-4 py-3 bg-muted/30 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-muted-foreground truncate">
                    {grp.unit}
                  </div>
                  <div className="flex items-center gap-2 mt-0.5">
                    <BookOpen className="h-4 w-4 text-primary shrink-0" />
                    <h2 className="text-sm font-extrabold text-foreground truncate">
                      {grp.lesson}
                    </h2>
                    <span className="text-[11px] font-bold tabular-nums px-2 py-0.5 rounded-md bg-background border border-border text-muted-foreground shrink-0">
                      {grp.solvedCount} سؤال
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onResumeLesson(grp.materialId)}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold bg-primary text-primary-foreground hover:opacity-90 transition cursor-pointer shrink-0"
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>أكمل باقي أسئلة الدرس</span>
                </button>
              </div>

              <div className="divide-y divide-border">
                {grp.items.map((item, idx) => (
                  <div key={item.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-muted text-xs font-black tabular-nums text-foreground shrink-0 mt-0.5">
                          {idx + 1}
                        </span>
                        <div className="text-sm font-bold text-foreground leading-relaxed">
                          <BidiStatement text={item.prompt} />
                        </div>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md border shrink-0 ${
                          item.questionType === "essay"
                            ? "border-blue-500/30 bg-blue-500/10 text-blue-600 dark:text-blue-400"
                            : item.isCorrect
                              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                              : "border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400"
                        }`}
                      >
                        {item.questionType === "essay" ? (
                          <>
                            <FileText className="h-3 w-3" /> مقالي محلول
                          </>
                        ) : item.isCorrect ? (
                          <>
                            <CheckCircle2 className="h-3 w-3" /> إجابة صحيحة
                          </>
                        ) : (
                          <>
                            <XCircle className="h-3 w-3" /> تحتاج مراجعة
                          </>
                        )}
                      </span>
                    </div>

                    {item.questionType !== "essay" && item.options.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pr-8">
                        {item.options.map((opt, oi) => {
                          const isSelected = item.selectedOption === oi;
                          const isRight = item.correctOption === oi;
                          if (!isSelected && !isRight) return null;
                          return (
                            <div
                              key={oi}
                              className={`text-xs font-semibold px-3 py-1.5 rounded-lg border ${
                                isRight
                                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                  : "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                              }`}
                            >
                              <span className="font-black ml-1.5">
                                {isRight ? "الإجابة الصحيحة:" : "إجابتك:"}
                              </span>
                              <BidiStatement text={opt} />
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {item.modelAnswer && (
                      <div className="mr-8 rounded-lg border border-blue-500/25 bg-blue-500/5 px-3 py-2 text-xs text-foreground leading-relaxed space-y-1">
                        <span className="block font-extrabold text-blue-600 dark:text-blue-400">
                          الإجابة النموذجية:
                        </span>
                        <BilingualTextBlock text={item.modelAnswer} />
                      </div>
                    )}

                    {item.explanation && (
                      <div className="mr-8 text-xs text-muted-foreground bg-muted/40 rounded-lg px-3 py-2 border border-border space-y-1">
                        <span className="block font-bold text-foreground">التفسير:</span>
                        <BilingualTextBlock text={item.explanation} />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
