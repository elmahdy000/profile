import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Eye,
  HelpCircle,
  Loader2,
  Lock,
  MessageCircle,
  Radio,
  RefreshCw,
  Swords,
  Target,
  Trophy,
  Unlock,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { BidiStatement } from "@/components/kholasa/BidiStatement";
import { LiveSpectatorModal } from "@/components/duels/LiveSpectatorModal";
import { TournamentsAdminTab } from "./TournamentsAdminTab";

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
    livePlayingCount?: number;
  };
  liveSessions?: Array<{
    duelId: number;
    studentId: number;
    studentName: string;
    track: string;
    mode: string;
    status: string;
    unit: string;
    lesson: string;
    currentIndex: number;
    totalQuestions: number;
    correctCount: number;
    score: number;
    updatedAt: string;
  }>;
  liveUnitActivity?: Array<{
    track: string;
    unit: string;
    lesson: string;
    activeNowCount: number;
    todayPlaysCount: number;
    uniqueStudentsCount: number;
  }>;
  topArabic?: Array<{
    rank: number;
    studentId: number;
    name: string;
    phone: string | null;
    weeklyPoints: number;
    totalPoints: number;
    wins: number;
    currentStreak: number;
    completedGames: number;
  }>;
  topLanguages?: Array<{
    rank: number;
    studentId: number;
    name: string;
    phone: string | null;
    weeklyPoints: number;
    totalPoints: number;
    wins: number;
    currentStreak: number;
    completedGames: number;
  }>;
  recentChallenges?: Array<{
    duelId: number;
    mode: string;
    status: string;
    track: string;
    unit: string;
    lesson: string;
    totalQuestions: number;
    challengerId: number;
    challengerName: string;
    challengerScore: number;
    challengerCorrect: number;
    opponentId: number | null;
    opponentName: string | null;
    opponentScore: number;
    opponentCorrect: number;
    winnerId: number | null;
    createdAt: string;
    finishedAt: string | null;
  }>;
  guestLeads?: Array<{
    studentId: number;
    name: string;
    phone: string | null;
    track: string;
    referredByName: string | null;
    trialsUsed: number;
    maxTrials: number;
    bestScore: number;
    totalCorrect: number;
    lastPlayedAt: string;
    createdAt: string;
  }>;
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
    severity?: "high" | "medium";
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

export const DuelsAnalyticsTab: React.FC<{ initialSubView?: "analytics" | "tournaments" }> = ({
  initialSubView = "analytics",
}) => {
  const [subView, setSubView] = useState<"analytics" | "tournaments">(initialSubView);
  useEffect(() => {
    setSubView(initialSubView);
  }, [initialSubView]);
  const [track, setTrack] = useState<"all" | "ar" | "en">("all");
  const [stuckTrackFilter, setStuckTrackFilter] = useState<"all" | "ar" | "en">("all");
  const [subject, setSubject] = useState<string>("");
  const [data, setData] = useState<DuelsAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [togglingPublic, setTogglingPublic] = useState(false);
  const [spectateDuelId, setSpectateDuelId] = useState<number | null>(null);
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
    const t = window.setInterval(() => {
      void loadAnalytics();
    }, 15_000);
    return () => window.clearInterval(t);
  }, [loadAnalytics]);

  const modeLabelAr = (mode: string) => {
    switch (mode) {
      case "survival":
        return "تحدّي الـ 3 قلوب";
      case "sprint60":
        return "سباق 60 ثانية";
      case "millionaire":
        return "سُلّم المليون";
      case "definitions":
        return "لعبة التعريفات";
      case "daily_challenge":
        return "تحدّي النهارده";
      case "unit_blitz":
        return "لمّ الوحدة";
      case "live_1v1":
        return "مبارزة 1 ضد 1 لايف";
      case "group_battle":
        return "بطولة جماعية لايف";
      case "deferred":
        return "تحدّي واتساب (1 ضد 1)";
      default:
        return "تحدّي الـ 3 نجوم";
    }
  };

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

  const tournamentsAdminApi = useCallback(async <T = any,>(path: string, opts: RequestInit = {}): Promise<T> => {
    const res = await fetch(path, {
      ...opts,
      credentials: "include",
      headers: { "Content-Type": "application/json", ...(opts.headers || {}) },
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.error || "تعذّر تنفيذ الطلب");
    }
    return (await res.json()) as T;
  }, []);

  if (subView === "tournaments") {
    return (
      <div className="space-y-4 pb-10" dir="rtl">
        <div className="inline-flex gap-1.5 rounded-2xl bg-slate-100 dark:bg-slate-800/70 p-1">
          <button type="button" onClick={() => setSubView("analytics")} className="px-4 py-2 rounded-xl text-xs font-black text-slate-600 dark:text-slate-300 cursor-pointer">
            تحليلات الألعاب
          </button>
          <button type="button" onClick={() => setSubView("tournaments")} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black bg-[#0B1736] text-[#F4B740] shadow-xs cursor-pointer">
            <Trophy className="h-3.5 w-3.5" />
            إدارة البطولات
          </button>
        </div>
        <TournamentsAdminTab adminApi={tournamentsAdminApi} />
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-10" dir="rtl">
      <div className="inline-flex gap-1.5 rounded-2xl bg-slate-100 dark:bg-slate-800/70 p-1">
        <button type="button" onClick={() => setSubView("analytics")} className="px-4 py-2 rounded-xl text-xs font-black bg-[#1746E8] text-white shadow-xs cursor-pointer">
          تحليلات الألعاب
        </button>
        <button type="button" onClick={() => setSubView("tournaments")} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black text-slate-600 dark:text-slate-300 hover:text-foreground cursor-pointer">
          <Trophy className="h-3.5 w-3.5" />
          إدارة البطولات
        </button>
      </div>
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
          {/* LIVE ACTIVITY MONITOR: Who is playing right now + Which Unit & Lesson */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Live Players Now */}
            <div className="rounded-2xl border border-emerald-200/80 dark:border-emerald-500/30 bg-white dark:bg-[#131b2b] p-4 space-y-3 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-black flex items-center gap-2 text-foreground">
                  <span className="relative flex h-2.5 w-2.5">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
                  </span>
                  مين بيلعب دلوقتي؟ (مباشر)
                </h2>
                <span className="rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 px-3 py-1 text-xs font-extrabold flex items-center gap-1">
                  <Radio className="h-3.5 w-3.5" />
                  {data.summary.livePlayingCount ?? 0} طالب أونلاين
                </span>
              </div>

              {!data.liveSessions || data.liveSessions.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 p-6 text-center text-xs text-slate-500 font-semibold">
                  مفيش طلاب جوه جولة في اللحظة دي — الشاشة بتتحدث تلقائيًا كل 15 ثانية.
                </div>
              ) : (
                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {data.liveSessions.map((ls) => (
                    <div
                      key={`${ls.duelId}-${ls.studentId}`}
                      className="rounded-xl border border-slate-200/70 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-black text-foreground truncate">{ls.studentName}</span>
                          <span className="rounded-md bg-blue-50 dark:bg-blue-500/15 text-[#2563EB] dark:text-blue-300 px-1.5 py-0.5 text-[10px] font-bold">
                            {ls.track === "en" ? "لغات" : "عربي"}
                          </span>
                          <span className="rounded-md bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 px-1.5 py-0.5 text-[10px] font-bold">
                            {modeLabelAr(ls.mode)}
                          </span>
                        </div>
                        <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 truncate">
                          {ls.unit} · {ls.lesson}
                        </p>
                      </div>
                      <div className="shrink-0 text-left space-y-1">
                        {ls.status === "pending" ? (
                          <p className="text-xs font-extrabold text-amber-600 dark:text-amber-300">
                            مستني منافس في غرفة
                          </p>
                        ) : (
                          <div className="flex items-center justify-end gap-1.5">
                            {ls.mode === "live_1v1" && (
                              <button
                                type="button"
                                onClick={() => setSpectateDuelId(ls.duelId)}
                                className="inline-flex items-center gap-1 rounded-full bg-[#0B1533] hover:bg-[#13224f] text-[#F5B800] px-2 py-0.5 text-[10px] font-black cursor-pointer"
                              >
                                <Eye className="h-3 w-3" /> مشاهدة لايف
                              </button>
                            )}
                            <p className="text-xs font-extrabold text-[#2563EB] tabular-nums">
                              سؤال {Math.min(ls.currentIndex + 1, ls.totalQuestions)} / {ls.totalQuestions}
                            </p>
                          </div>
                        )}
                        <p className="text-[11px] text-slate-500 font-semibold tabular-nums">
                          {ls.status === "pending"
                            ? `${ls.totalQuestions} سؤال`
                            : `${ls.correctCount} صح · ${ls.score} نقطة`}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Active Units & Lessons Breakdown (Last 24h) */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131b2b] p-4 space-y-3 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-black flex items-center gap-2 text-foreground">
                  <Activity className="h-4 w-4 text-[#2563EB]" />
                  الوحدات والدروس النشطة (آخر 24 ساعة)
                </h2>
                <span className="text-[11px] font-bold text-slate-500">تحديث تلقائي</span>
              </div>

              {!data.liveUnitActivity || data.liveUnitActivity.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 p-6 text-center text-xs text-slate-500 font-semibold">
                  مفيش جولات مسجّلة في آخر 24 ساعة.
                </div>
              ) : (
                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {data.liveUnitActivity.map((ua) => (
                    <div
                      key={`${ua.track}-${ua.unit}-${ua.lesson}`}
                      className="rounded-xl border border-slate-200/70 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5">
                          <BookOpen className="h-3.5 w-3.5 text-[#2563EB] shrink-0" />
                          <span className="text-xs font-extrabold text-foreground truncate">{ua.lesson}</span>
                        </div>
                        <p className="text-[11px] text-slate-500 font-semibold truncate">
                          {ua.unit} · {ua.track === "en" ? "لغات" : "عربي"}
                        </p>
                      </div>
                      <div className="shrink-0 flex items-center gap-2">
                        {ua.activeNowCount > 0 && (
                          <span className="rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 text-[10px] font-extrabold">
                            {ua.activeNowCount} الآن
                          </span>
                        )}
                        <span className="rounded-lg bg-blue-50 dark:bg-blue-500/15 text-[#2563EB] dark:text-blue-300 px-2.5 py-1 text-[11px] font-extrabold tabular-nums">
                          {ua.uniqueStudentsCount} طالب · {ua.todayPlaysCount} جولة
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* RECENT 1v1 CHALLENGES FEED: WHO CHALLENGED WHOM & ON WHAT */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131b2b] p-4 space-y-3 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-black flex items-center gap-2 text-foreground">
                <Swords className="h-4 w-4 text-[#2563EB]" />
                مين اتحدى مين وعلى إيه؟ (تحديات 1 ضد 1)
              </h2>
              <span className="rounded-full bg-blue-50 dark:bg-blue-500/15 text-[#2563EB] dark:text-blue-300 px-2.5 py-0.5 text-[11px] font-extrabold">
                آخر {data.recentChallenges?.length ?? 0} تحدي
              </span>
            </div>

            {!data.recentChallenges || data.recentChallenges.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 p-5 text-center text-xs text-slate-500 font-semibold">
                لسه مفيش تحديات 1 ضد 1 مسجلة.
              </div>
            ) : (
              <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                {data.recentChallenges.map((ch) => {
                  const isLive = ch.status === "active";
                  const isDone = ch.status === "completed";
                  const isPending = ch.status === "pending" || ch.status === "awaiting_opponent";
                  const dateLabel = new Intl.DateTimeFormat("ar-EG", {
                    month: "short",
                    day: "numeric",
                    hour: "numeric",
                    minute: "2-digit",
                  }).format(new Date(ch.createdAt));

                  return (
                    <div
                      key={ch.duelId}
                      className={`rounded-xl border p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                        isLive
                          ? "border-emerald-300/80 bg-emerald-50/40 dark:bg-emerald-500/10"
                          : "border-slate-200/70 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40"
                      }`}
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs font-black text-foreground">
                          <span className={ch.winnerId === ch.challengerId ? "text-emerald-700 dark:text-emerald-300" : ""}>
                            {ch.challengerName}
                            {ch.winnerId === ch.challengerId ? " (فائز)" : ""}
                          </span>
                          <span className="rounded-md bg-[#EFF6FF] dark:bg-[#2563EB]/20 text-[#2563EB] dark:text-blue-300 px-1.5 py-0.5 text-[10px] font-black">
                            ضد
                          </span>
                          <span className={ch.opponentId && ch.winnerId === ch.opponentId ? "text-emerald-700 dark:text-emerald-300" : "text-slate-600 dark:text-slate-300"}>
                            {ch.opponentName ?? "في انتظار منافس (غرفة مفتوحة)"}
                            {ch.opponentId && ch.winnerId === ch.opponentId ? " (فائز)" : ""}
                          </span>
                          <span className="rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 px-1.5 py-0.5 text-[10px] font-bold">
                            {ch.track === "en" ? "لغات" : "عربي"}
                          </span>
                        </div>
                        <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 truncate">
                          على: {ch.unit} · {ch.lesson} ({ch.totalQuestions} سؤال)
                        </p>
                      </div>

                      <div className="shrink-0 flex items-center sm:flex-col sm:items-end justify-between gap-1.5 text-left">
                        <div className="flex items-center gap-1.5">
                          {ch.mode === "live_1v1" && ch.opponentId && (isLive || isDone) && (
                            <button
                              type="button"
                              onClick={() => setSpectateDuelId(ch.duelId)}
                              className="inline-flex items-center gap-1 rounded-full bg-[#0B1533] hover:bg-[#13224f] text-[#F5B800] px-2.5 py-0.5 text-[10px] font-black cursor-pointer"
                            >
                              <Eye className="h-3 w-3" />
                              {isLive ? "مشاهدة لايف" : "عرض"}
                            </button>
                          )}
                          {isLive ? (
                            <span className="rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 text-[10px] font-extrabold">
                              شغّالة لايف
                            </span>
                          ) : isDone ? (
                            <span className="rounded-full bg-blue-50 dark:bg-blue-500/15 text-[#2563EB] dark:text-blue-300 px-2 py-0.5 text-[10px] font-extrabold tabular-nums">
                              {ch.challengerScore} — {ch.opponentScore} نقطة
                              {ch.winnerId === null && ch.opponentId ? " (تعادل)" : ""}
                            </span>
                          ) : isPending ? (
                            <span className="rounded-full bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 px-2 py-0.5 text-[10px] font-extrabold">
                              بانتظار الدخول
                            </span>
                          ) : (
                            <span className="rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 px-2 py-0.5 text-[10px] font-bold">
                              منتهية/ملغاة
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] text-slate-400 font-semibold">{dateLabel}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* GUEST LEADS: Non-subscribed friends who tried the 3-trial challenge */}
          <div className="rounded-2xl border border-emerald-200 dark:border-emerald-500/30 bg-white dark:bg-[#131b2b] p-4 space-y-3 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-black flex items-center gap-2 text-foreground">
                <Users className="h-4 w-4 text-emerald-600" />
                ضيوف جربوا التحدي (فرص اشتراك جديدة)
              </h2>
              <span className="rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 px-2.5 py-0.5 text-[11px] font-extrabold">
                {(data.guestLeads ?? []).length} ضيف
              </span>
            </div>

            {(data.guestLeads ?? []).length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 p-4 text-center text-xs text-slate-500 font-semibold">
                لسه مفيش ضيوف دخلوا من روابط الدعوة المجانية — أول ما طالب يبعت رابط غرفته لصاحبه هيظهرلك هنا فوراً!
              </div>
            ) : (
              <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                {(data.guestLeads ?? []).map((lead) => {
                  const waPhone = String(lead.phone || "").replace(/\D/g, "");
                  const waFormatted = waPhone.startsWith("0") ? `2${waPhone}` : waPhone;
                  const waMsg = `أهلاً يا ${lead.name}، شوفنا مشاركتك الجميلة في تحدّي منصة د. محمود المهدي! لو حابب تشترك وتفتح المنهج كله والألعاب بدون حدود، ابعتلنا هنا.`;
                  return (
                    <div
                      key={lead.studentId}
                      className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 p-3 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-black text-foreground">{lead.name}</span>
                          <span className="rounded-md bg-blue-50 dark:bg-blue-500/15 text-[#2563EB] dark:text-blue-300 px-1.5 py-0.5 text-[10px] font-extrabold">
                            {lead.track === "en" ? "لغات" : "عام"}
                          </span>
                          <span
                            className={`rounded-md px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums ${
                              lead.trialsUsed >= lead.maxTrials
                                ? "bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300"
                                : "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300"
                            }`}
                          >
                            {lead.trialsUsed} / {lead.maxTrials} تجارب
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 font-semibold">
                          موبايل: <span dir="ltr" className="font-bold text-foreground">{lead.phone || "—"}</span>
                          {lead.referredByName ? ` · بدعوة من: ${lead.referredByName}` : ""}
                          {` · أفضل نتيجة: ${lead.bestScore} نقطة`}
                        </p>
                      </div>

                      {waFormatted.length >= 10 && (
                        <a
                          href={`https://wa.me/${waFormatted}?text=${encodeURIComponent(waMsg)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 text-xs font-extrabold transition-colors"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          تواصل واتساب
                        </a>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* SIDE-BY-SIDE TOP LEADERS: ARABIC vs LANGUAGES */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {[
              { title: "أوائل الصدارة — مسار العربي", rows: data.topArabic ?? [], badgeCls: "bg-blue-50 text-[#2563EB] dark:bg-blue-500/15 dark:text-blue-300" },
              { title: "أوائل الصدارة — مسار اللغات", rows: data.topLanguages ?? [], badgeCls: "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300" },
            ].map((panel) => (
              <div
                key={panel.title}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131b2b] p-4 space-y-3 shadow-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-black flex items-center gap-2 text-foreground">
                    <Trophy className="h-4 w-4 text-amber-500" />
                    {panel.title}
                  </h2>
                  <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${panel.badgeCls}`}>
                    أعلى {panel.rows.length} طلاب
                  </span>
                </div>

                {panel.rows.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 p-5 text-center text-xs text-slate-500 font-semibold">
                    لسه مفيش نقط مسجلة في المسار ده.
                  </div>
                ) : (
                  <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                    {panel.rows.map((row) => (
                      <div
                        key={row.studentId}
                        className={`rounded-xl border p-2.5 flex items-center justify-between gap-3 ${
                          row.rank === 1
                            ? "border-amber-300/80 bg-amber-50/50 dark:bg-amber-500/10"
                            : "border-slate-200/70 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40"
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`h-7 w-7 shrink-0 rounded-lg grid place-items-center text-xs font-black tabular-nums ${
                              row.rank === 1
                                ? "bg-amber-400 text-amber-950"
                                : row.rank === 2
                                  ? "bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-white"
                                  : row.rank === 3
                                    ? "bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300"
                                    : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                            }`}
                          >
                            {row.rank}
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-extrabold text-foreground truncate">{row.name}</p>
                            <p className="text-[11px] text-slate-500 font-semibold">
                              {row.completedGames} جولة · {row.wins} فوز 1v1{row.phone ? ` · ${row.phone}` : ""}
                            </p>
                          </div>
                        </div>
                        <div className="shrink-0 text-left">
                          <p className="text-xs font-black text-[#2563EB] tabular-nums">
                            {row.totalPoints.toLocaleString("en-US")} نقطة
                          </p>
                          <p className="text-[10px] text-slate-500 font-semibold tabular-nums">
                            الأسبوع: {row.weeklyPoints.toLocaleString("en-US")}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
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
                <AlertTriangle className="h-4 w-4 text-rose-500" /> محتاجين متابعة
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

          {/* Section 2: Students Needing Follow-Up (Redesigned) */}
          <div className="rounded-2xl border border-rose-200/80 dark:border-rose-900/50 bg-white dark:bg-[#131b2b] p-4 sm:p-5 space-y-4 shadow-xs">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <h2 className="text-base font-black flex items-center gap-2 text-slate-900 dark:text-white">
                  <span className="h-8 w-8 rounded-xl bg-rose-100 dark:bg-rose-500/20 text-rose-600 dark:text-rose-300 grid place-items-center shrink-0">
                    <AlertTriangle className="h-4.5 w-4.5" />
                  </span>
                  طلاب محتاجين مساعدة في دروس معيّنة ({data.stuckStudents.length})
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-semibold pr-10">
                  طلاب حاولوا في الدرس أكتر من مرة أو بدرجة منخفضة ولسه محقّقوش فيه نجاح — تقدر تتابع معاهم مباشرة على واتساب.
                </p>
              </div>
              <div className="flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 p-1">
                {(
                  [
                    ["all", "الكل"],
                    ["ar", "عام (عربي)"],
                    ["en", "لغات"],
                  ] as const
                ).map(([val, lbl]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setStuckTrackFilter(val)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-extrabold transition-all ${
                      stuckTrackFilter === val
                        ? "bg-white dark:bg-slate-900 text-rose-600 dark:text-rose-300 shadow-xs"
                        : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            {(() => {
              const visibleStuck = data.stuckStudents.filter(
                (st) => stuckTrackFilter === "all" || st.track === stuckTrackFilter,
              );
              if (visibleStuck.length === 0) {
                return (
                  <div className="rounded-xl border border-emerald-200/70 dark:border-emerald-900/40 bg-emerald-50/50 dark:bg-emerald-950/20 py-6 px-4 text-center space-y-1">
                    <CheckCircle2 className="h-6 w-6 text-emerald-600 mx-auto" />
                    <p className="text-sm font-black text-emerald-700 dark:text-emerald-300">
                      ممتاز! مفيش طلاب متعثرين في القسم ده حاليًا.
                    </p>
                  </div>
                );
              }
              return (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {visibleStuck.map((st) => {
                    const isHigh = st.severity === "high" || st.attempts >= 3 || st.bestScore === 0;
                    const firstLetter = String(st.name || "ط").trim()[0] || "ط";
                    const cleanPhone = String(st.phone || "").replace(/\D/g, "");
                    const waPhone = cleanPhone.startsWith("0")
                      ? `2${cleanPhone}`
                      : cleanPhone.startsWith("20")
                        ? cleanPhone
                        : cleanPhone
                          ? `20${cleanPhone}`
                          : "";
                    const waMsg = `أهلاً يا ${st.name.split(" ")[0]}! شفت إنك حاولت في درس "${st.lesson}" على منصة د. محمود المهدي — لو في أي نقطة مش واضحة في الدرس ده ابعتلي نوضحها سوا عشان تقفّلها بسهولة 💪`;

                    return (
                      <div
                        key={`${st.studentId}-${st.unit}-${st.lesson}`}
                        className={`rounded-2xl border p-3.5 space-y-3 transition-all ${
                          isHigh
                            ? "border-rose-200/90 dark:border-rose-800/60 bg-gradient-to-l from-rose-50/70 to-white dark:from-rose-950/30 dark:to-[#131b2b]"
                            : "border-amber-200/80 dark:border-amber-800/50 bg-gradient-to-l from-amber-50/50 to-white dark:from-amber-950/20 dark:to-[#131b2b]"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2.5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div
                              className={`h-10 w-10 rounded-xl shrink-0 grid place-items-center text-sm font-black text-white shadow-xs ${
                                isHigh ? "bg-rose-500" : "bg-amber-500"
                              }`}
                            >
                              {firstLetter}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <p className="text-sm font-black text-slate-900 dark:text-white truncate">
                                  {st.name}
                                </p>
                                <span
                                  className={`rounded-md px-1.5 py-0.5 text-[10px] font-extrabold ${
                                    st.track === "en"
                                      ? "bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300"
                                      : "bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300"
                                  }`}
                                >
                                  {st.track === "en" ? "لغات" : "عربي"}
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold truncate mt-0.5">
                                {st.unit}
                              </p>
                            </div>
                          </div>
                          <span
                            className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-black ${
                              isHigh
                                ? "bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300"
                                : "bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300"
                            }`}
                          >
                            {isHigh ? "أولوية عالية" : "محتاج متابعة"}
                          </span>
                        </div>

                        <div className="rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800 px-3 py-2">
                          <p className="text-xs font-extrabold text-slate-800 dark:text-slate-200 leading-snug">
                            <BidiStatement text={st.lesson} />
                          </p>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-0.5">
                          <div className="flex items-center gap-1.5 flex-wrap text-[11px] font-extrabold">
                            <span className="rounded-lg bg-rose-100/90 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 px-2 py-1 tabular-nums">
                              {st.attempts} {st.attempts === 1 ? "محاولة" : "محاولات"}
                            </span>
                            <span className="rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 px-2 py-1 tabular-nums">
                              أعلى نتيجة: {st.bestScore} نقطة
                            </span>
                          </div>

                          {waPhone && (
                            <a
                              href={`https://wa.me/${waPhone}?text=${encodeURIComponent(waMsg)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="shrink-0 inline-flex items-center gap-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1.5 text-[11px] font-extrabold shadow-xs transition-colors"
                            >
                              <MessageCircle className="h-3.5 w-3.5" />
                              واتساب
                            </a>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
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

      <LiveSpectatorModal
        endpoint={spectateDuelId ? `/api/admin/duels/${spectateDuelId}/spectate` : null}
        fetcher={(url) => tournamentsAdminApi(url)}
        onClose={() => setSpectateDuelId(null)}
      />
    </div>
  );
};
