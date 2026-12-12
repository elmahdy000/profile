import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  Loader2,
  Lock,
  RefreshCw,
  Swords,
  Target,
  Trophy,
  Unlock,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { BidiStatement } from "@/components/kholasa/BidiStatement";

interface DuelsAnalyticsResponse {
  subjects: string[];
  duelsPublicEnabled: boolean;
  summary: {
    totalCompetitors: number;
    totalDuels: number;
    completedDuels: number;
    totalAnswers: number;
    avgAccuracyPercent: number;
    stuckCount: number;
  };
  lessonUnlocks: Array<{
    subject: string;
    track: string;
    unit: string;
    lesson: string;
    unlockedCount: number;
    completedCount: number;
    totalDuelsPlayed: number;
    avgBestScore: number;
    unlockedStudents: Array<{
      studentId: number;
      name: string;
      winsCount: number;
      bestScore: number;
    }>;
  }>;
  stuckStudents: Array<{
    studentId: number;
    name: string;
    phone: string;
    subject: string;
    track: string;
    unit: string;
    lesson: string;
    attempts: number;
    bestScore: number;
  }>;
  mostMissedQuestions: Array<{
    questionBankId: number;
    prompt: string;
    questionType: string;
    unit: string;
    lesson: string;
    wrongCount: number;
    totalAttempts: number;
    missRatePercent: number;
  }>;
}

export const DuelsAnalyticsTab: React.FC = () => {
  const [track, setTrack] = useState<"all" | "ar" | "en">("all");
  const [subject, setSubject] = useState<string>("");
  const [data, setData] = useState<DuelsAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [togglingPublic, setTogglingPublic] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (track !== "all") qs.set("track", track);
      if (subject) qs.set("subject", subject);
      const res = await fetch(`/api/admin/duels/analytics?${qs.toString()}`, {
        credentials: "include",
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || "تعذر تحميل تحليلات التنافس");
      }
      const json = (await res.json()) as DuelsAnalyticsResponse;
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "حدث خطأ غير متوقع");
    } finally {
      setLoading(false);
    }
  }, [track, subject]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  const handleTogglePublic = async () => {
    if (!data || togglingPublic) return;
    const nextState = !data.duelsPublicEnabled;
    const confirmed = window.confirm(
      nextState
        ? "هل أنت متأكد من تفعيل نظام التنافس (1 ضد 1) وإظهاره لجميع الطلاب الآن؟"
        : "هل تريد إرجاع نظام التنافس لوضع التجربة (مخفي عن الطلاب العاديين ومتاح لحسابات الاختبار فقط)؟",
    );
    if (!confirmed) return;
    setTogglingPublic(true);
    try {
      const res = await fetch("/api/admin/duels/toggle-public", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: nextState }),
      });
      if (!res.ok) throw new Error("تعذر تحديث حالة التفعيل");
      const json = (await res.json()) as { duelsPublicEnabled: boolean };
      setData((prev) => (prev ? { ...prev, duelsPublicEnabled: json.duelsPublicEnabled } : prev));
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر تحديث حالة التفعيل");
    } finally {
      setTogglingPublic(false);
    }
  };

  return (
    <div className="space-y-6 pb-10" dir="rtl">
      {/* Header & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131b2b] p-4 shadow-xs">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg sm:text-xl font-black flex items-center gap-2">
              <Swords className="h-5 w-5 text-[#2563EB]" />
              تحليلات نظام التنافس الفردي (1 ضد 1)
            </h1>
            {data && (
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                  data.duelsPublicEnabled
                    ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                    : "bg-amber-50 text-amber-800 border border-amber-200"
                }`}
              >
                {data.duelsPublicEnabled ? (
                  <>
                    <Unlock className="h-3 w-3" /> مفعّل لجميع الطلاب
                  </>
                ) : (
                  <>
                    <Lock className="h-3 w-3" /> وضع التجربة (حسابات الاختبار فقط)
                  </>
                )}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 font-semibold mt-1">
            متابعة من فتح كل مستوى، من متوقف عند درس معين، وأكثر الأسئلة خطأً في المبارزات.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={track}
            onChange={(e) => setTrack(e.target.value as "all" | "ar" | "en")}
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs font-bold"
          >
            <option value="all">كل المسارات</option>
            <option value="ar">مسار العربي</option>
            <option value="en">مسار اللغات</option>
          </select>

          {data && data.subjects.length > 0 && (
            <select
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs font-bold"
            >
              <option value="">كل المواد</option>
              {data.subjects.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          )}

          <Button
            size="sm"
            variant="outline"
            onClick={() => void loadAnalytics()}
            className="rounded-xl gap-1.5 font-bold"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            تحديث
          </Button>

          {data && (
            <Button
              size="sm"
              disabled={togglingPublic}
              variant={data.duelsPublicEnabled ? "destructive" : "default"}
              onClick={() => void handleTogglePublic()}
              className={`rounded-xl gap-1.5 font-extrabold ${
                !data.duelsPublicEnabled ? "bg-[#2563EB] hover:bg-[#1D4ED8] text-white" : ""
              }`}
            >
              {togglingPublic ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : data.duelsPublicEnabled ? (
                <Lock className="h-3.5 w-3.5" />
              ) : (
                <Unlock className="h-3.5 w-3.5" />
              )}
              {data.duelsPublicEnabled ? "إيقاف للطلاب (تجربة فقط)" : "تفعيل لجميع الطلاب"}
            </Button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-bold text-rose-700">
          {error}
        </div>
      )}

      {loading && !data ? (
        <div className="py-16 grid place-items-center">
          <Loader2 className="h-8 w-8 animate-spin text-[#2563EB]" />
        </div>
      ) : data ? (
        <>
          {/* KPI Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131b2b] p-4">
              <p className="text-xs font-bold text-slate-500 flex items-center gap-1.5">
                <Users className="h-4 w-4 text-[#2563EB]" /> المتنافسون
              </p>
              <p className="text-2xl font-black mt-1 tabular-nums">{data.summary.totalCompetitors}</p>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131b2b] p-4">
              <p className="text-xs font-bold text-slate-500 flex items-center gap-1.5">
                <Swords className="h-4 w-4 text-emerald-600" /> المبارزات
              </p>
              <p className="text-2xl font-black mt-1 tabular-nums">{data.summary.totalDuels}</p>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131b2b] p-4">
              <p className="text-xs font-bold text-slate-500 flex items-center gap-1.5">
                <Target className="h-4 w-4 text-amber-500" /> متوسط الدقة
              </p>
              <p className="text-2xl font-black text-[#2563EB] mt-1 tabular-nums">
                {data.summary.avgAccuracyPercent}%
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131b2b] p-4">
              <p className="text-xs font-bold text-slate-500 flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 text-rose-500" /> متوقفون
              </p>
              <p className="text-2xl font-black text-rose-600 mt-1 tabular-nums">
                {data.summary.stuckCount}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131b2b] p-4 col-span-2 sm:col-span-1">
              <p className="text-xs font-bold text-slate-500 flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-sky-600" /> إجمالي الإجابات
              </p>
              <p className="text-2xl font-black mt-1 tabular-nums">{data.summary.totalAnswers}</p>
            </div>
          </div>

          {/* Section 1: Who Unlocked Each Level */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131b2b] p-4 sm:p-5 space-y-3 shadow-xs">
            <h2 className="text-base font-black flex items-center gap-2">
              <Trophy className="h-5 w-5 text-[#2563EB]" />
              من فتح كل مستوى ({data.lessonUnlocks.length} دروس نشطة)
            </h2>

            {data.lessonUnlocks.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                لا توجد بيانات فتح مستويات مسجلة حتى الآن.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {data.lessonUnlocks.map((lu) => (
                  <div
                    key={`${lu.subject}-${lu.track}-${lu.unit}-${lu.lesson}`}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-[11px] font-bold text-[#2563EB]">
                          {lu.unit} · {lu.track === "en" ? "لغات" : "عربي"}
                        </span>
                        <h3 className="text-sm font-black leading-snug">{lu.lesson}</h3>
                      </div>
                      <span className="shrink-0 rounded-xl bg-emerald-50 text-emerald-700 px-2.5 py-1 text-xs font-black">
                        {lu.unlockedCount} فاتح
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-slate-500">
                      <span>أتمّوه بفوز: {lu.completedCount}</span>
                      <span>•</span>
                      <span>إجمالي المبارزات: {lu.totalDuelsPlayed}</span>
                      <span>•</span>
                      <span>متوسط أعلى نقاط: {lu.avgBestScore}</span>
                    </div>

                    {lu.unlockedStudents.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {lu.unlockedStudents.map((st) => (
                          <span
                            key={st.studentId}
                            className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-bold"
                          >
                            {st.name} ({st.winsCount} فوز)
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Section 2: Stuck Students */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131b2b] p-4 sm:p-5 space-y-3 shadow-xs">
            <h2 className="text-base font-black flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-rose-500" />
              الطلاب المتوقفون وأين يحتاجون مساعدة ({data.stuckStudents.length})
            </h2>

            {data.stuckStudents.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                ممتاز! لا يوجد طلاب متوقفون بدون فوز حاليًا.
              </p>
            ) : (
              <div className="space-y-2">
                {data.stuckStudents.map((st) => (
                  <div
                    key={`${st.studentId}-${st.unit}-${st.lesson}`}
                    className="rounded-xl border border-rose-200/70 dark:border-rose-900/40 bg-rose-50/40 dark:bg-rose-950/20 p-3 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-black">{st.name}</p>
                      <p className="text-xs text-slate-500 font-semibold">
                        {st.unit} — {st.lesson}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 text-xs font-black">
                      <span className="rounded-lg bg-rose-100 text-rose-700 px-2.5 py-1">
                        {st.attempts} محاولات بدون فوز
                      </span>
                      <span className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1">
                        أعلى نتيجة: {st.bestScore} نقطة
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Section 3: Most-Missed Questions */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131b2b] p-4 sm:p-5 space-y-3 shadow-xs">
            <h2 className="text-base font-black flex items-center gap-2">
              <HelpCircle className="h-5 w-5 text-amber-500" />
              أكثر الأسئلة خطأً في المبارزات ({data.mostMissedQuestions.length})
            </h2>

            {data.mostMissedQuestions.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                لا توجد إجابات خاطئة مسجلة بعد.
              </p>
            ) : (
              <div className="space-y-3">
                {data.mostMissedQuestions.map((q) => (
                  <div
                    key={q.questionBankId}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[11px] font-bold text-slate-500">
                          {q.unit} · {q.lesson}
                        </p>
                        <p className="text-sm font-black leading-relaxed mt-0.5">
                          <BidiStatement text={q.prompt} />
                        </p>
                      </div>
                      <span className="shrink-0 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 px-2.5 py-1 text-xs font-black tabular-nums">
                        {q.missRatePercent}% خطأ
                      </span>
                    </div>

                    <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-rose-500"
                        style={{ width: `${Math.max(4, q.missRatePercent)}%` }}
                      />
                    </div>

                    <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
                      <span>
                        النوع:{" "}
                        {q.questionType === "true_false"
                          ? "صح أو غلط"
                          : q.questionType === "matching"
                            ? "توصيل"
                            : "اختيار من متعدد"}
                      </span>
                      <span>
                        أخطأ فيه {q.wrongCount} من أصل {q.totalAttempts} إجابة
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
};
