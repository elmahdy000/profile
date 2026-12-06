import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Award,
  Check,
  CheckCircle2,
  Clock,
  Crown,
  Flame,
  Link2,
  Loader2,
  Lock,
  Medal,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Swords,
  Trophy,
  Unlock,
  Users,
  Wifi,
  WifiOff,
  XCircle,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { studentApi } from "@/components/kholasa/kholasa-api";
import { BidiStatement } from "@/components/kholasa/BidiStatement";
import { useDuelsSocket, type IncomingDuelEvent } from "./useDuelsSocket";
import type {
  ActiveDuelResponse,
  DuelAnswerFeedback,
  DuelLeaderboardResponse,
  DuelLessonCard,
  DuelLobbyResponse,
  DuelOverviewResponse,
  DuelResultResponse,
} from "./types";

type DuelsView = "map" | "lobby" | "arena" | "result" | "leaderboard";

const MATCH_PAIR_COLORS = [
  "bg-blue-600 text-white border-blue-600",
  "bg-emerald-600 text-white border-emerald-600",
  "bg-amber-500 text-white border-amber-500",
  "bg-purple-600 text-white border-purple-600",
  "bg-rose-600 text-white border-rose-600",
  "bg-cyan-600 text-white border-cyan-600",
];

function formatDurationSeconds(ms: number): string {
  const sec = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}د ${s}ث` : `${s} ثانية`;
}

function getInitials(name: string): string {
  const parts = String(name || "ط").trim().split(/\s+/);
  return (parts[0]?.[0] || "ط") + (parts[1]?.[0] || "");
}

function PlayerAvatar({ name, avatarUrl, size = "md" }: { name: string; avatarUrl?: string | null; size?: "sm" | "md" | "lg" }) {
  const cls =
    size === "sm"
      ? "h-8 w-8 text-xs"
      : size === "lg"
        ? "h-12 w-12 text-base"
        : "h-10 w-10 text-sm";
  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={name}
        className={`${cls} shrink-0 rounded-full object-cover border border-border`}
      />
    );
  }
  return (
    <div
      className={`${cls} shrink-0 rounded-full bg-primary/15 text-primary font-bold grid place-items-center border border-primary/25`}
    >
      {getInitials(name)}
    </div>
  );
}

export function DuelsTab() {
  const { toast } = useToast();
  const [view, setView] = useState<DuelsView>("map");
  const [selectedSubject, setSelectedSubject] = useState<string>("");
  const [overview, setOverview] = useState<DuelOverviewResponse | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(true);

  // Lobby state
  const [selectedLesson, setSelectedLesson] = useState<DuelLessonCard | null>(null);
  const [lobby, setLobby] = useState<DuelLobbyResponse | null>(null);
  const [loadingLobby, setLoadingLobby] = useState(false);
  const [queueSecondsLeft, setQueueSecondsLeft] = useState<number>(0);
  const [challengingId, setChallengingId] = useState<number | null>(null);
  const [incomingChallenge, setIncomingChallenge] = useState<{
    duelId: number;
    challengerName: string;
    unit: string;
    lesson: string;
  } | null>(null);

  // Active arena state
  const [activeDuelId, setActiveDuelId] = useState<number | null>(null);
  const [duel, setDuel] = useState<ActiveDuelResponse | null>(null);
  const [loadingDuel, setLoadingDuel] = useState(false);
  const [submittingAnswer, setSubmittingAnswer] = useState(false);
  const [lastFeedback, setLastFeedback] = useState<DuelAnswerFeedback | null>(null);
  const [questionElapsedSec, setQuestionElapsedSec] = useState(0);

  // Matching question interactive state
  const [activeLeftIdx, setActiveLeftIdx] = useState<number | null>(null);
  const [matchingMap, setMatchingMap] = useState<Record<number, number>>({});

  // Result state
  const [result, setResult] = useState<DuelResultResponse | null>(null);
  const [loadingResult, setLoadingResult] = useState(false);

  // Leaderboard state
  const [leaderboardPeriod, setLeaderboardPeriod] = useState<"weekly" | "all_time">("weekly");
  const [leaderboard, setLeaderboard] = useState<DuelLeaderboardResponse | null>(null);
  const [loadingLeaderboard, setLoadingLeaderboard] = useState(false);

  const loadOverview = useCallback(async (subj?: string) => {
    setLoadingOverview(true);
    try {
      const qs = subj ? `?subject=${encodeURIComponent(subj)}` : "";
      const data = await studentApi<DuelOverviewResponse>(`/api/learning/duels/overview${qs}`);
      setOverview(data);
      if (!subj && data.activeSubject) {
        setSelectedSubject(data.activeSubject);
      }
    } catch (err) {
      toast({
        title: "تعذر تحميل ساحة التنافس",
        description: err instanceof Error ? err.message : "حاول مرة أخرى",
        variant: "destructive",
      });
    } finally {
      setLoadingOverview(false);
    }
  }, [toast]);

  const loadLobby = useCallback(async (subject: string, unit: string, lesson: string) => {
    setLoadingLobby(true);
    try {
      const qs = new URLSearchParams({ subject, unit, lesson }).toString();
      const data = await studentApi<DuelLobbyResponse>(`/api/learning/duels/lobby?${qs}`);
      setLobby(data);
      if (data.inQueue && data.myQueueExpiresAt) {
        const diff = Math.max(0, Math.ceil((new Date(data.myQueueExpiresAt).getTime() - Date.now()) / 1000));
        setQueueSecondsLeft(diff);
      } else {
        setQueueSecondsLeft(0);
      }
    } catch (err) {
      toast({
        title: "تعذر تحميل قائمة المنافسين",
        description: err instanceof Error ? err.message : "حاول مرة أخرى",
        variant: "destructive",
      });
    } finally {
      setLoadingLobby(false);
    }
  }, [toast]);

  const loadDuel = useCallback(async (duelId: number) => {
    setLoadingDuel(true);
    try {
      const data = await studentApi<ActiveDuelResponse>(`/api/learning/duels/${duelId}`);
      setDuel(data);
      setActiveDuelId(duelId);
      setActiveLeftIdx(null);
      setMatchingMap({});
      if (data.me.finished) {
        setView("result");
      } else {
        setView("arena");
      }
    } catch (err) {
      toast({
        title: "تعذر تحميل المبارزة",
        description: err instanceof Error ? err.message : "حاول مرة أخرى",
        variant: "destructive",
      });
    } finally {
      setLoadingDuel(false);
    }
  }, [toast]);

  const loadResult = useCallback(async (duelId: number) => {
    setLoadingResult(true);
    try {
      const data = await studentApi<DuelResultResponse>(`/api/learning/duels/${duelId}/result`);
      setResult(data);
      setView("result");
    } catch (err) {
      toast({
        title: "تعذر تحميل النتيجة",
        description: err instanceof Error ? err.message : "حاول مرة أخرى",
        variant: "destructive",
      });
    } finally {
      setLoadingResult(false);
    }
  }, [toast]);

  const loadLeaderboard = useCallback(
    async (subject: string, period: "weekly" | "all_time") => {
      setLoadingLeaderboard(true);
      try {
        const qs = new URLSearchParams({ subject, period }).toString();
        const data = await studentApi<DuelLeaderboardResponse>(`/api/learning/duels/leaderboard?${qs}`);
        setLeaderboard(data);
      } catch (err) {
        toast({
          title: "تعذر تحميل لوحة الصدارة",
          description: err instanceof Error ? err.message : "حاول مرة أخرى",
          variant: "destructive",
        });
      } finally {
        setLoadingLeaderboard(false);
      }
    },
    [toast],
  );

  // Real-time WebSocket event handler
  const handleWsEvent = useCallback(
    (evt: IncomingDuelEvent) => {
      if (evt.type === "duel:challenge" && evt.payload) {
        setIncomingChallenge({
          duelId: Number(evt.payload.duelId),
          challengerName: String(evt.payload.challengerName || "منافس"),
          unit: String(evt.payload.unit || ""),
          lesson: String(evt.payload.lesson || ""),
        });
        toast({
          title: "تحدي جديد وصلك الآن!",
          description: `${evt.payload.challengerName} يتحداك في ${evt.payload.lesson}`,
        });
      } else if (evt.type === "duel:started" && evt.payload?.duelId) {
        const dId = Number(evt.payload.duelId);
        setIncomingChallenge(null);
        void loadDuel(dId);
      } else if (evt.type === "duel:progress" && evt.payload?.duelId) {
        const dId = Number(evt.payload.duelId);
        const actorId = Number(evt.payload.studentId);
        setDuel((prev) => {
          if (!prev || prev.id !== dId) return prev;
          if (prev.opponent && prev.opponent.studentId === actorId) {
            return {
              ...prev,
              opponent: {
                ...prev.opponent,
                currentIndex: Number(evt.payload?.currentIndex ?? prev.opponent.currentIndex),
                correctCount: Number(evt.payload?.correctCount ?? prev.opponent.correctCount),
                score: Number(evt.payload?.score ?? prev.opponent.score),
                totalTimeMs: Number(evt.payload?.totalTimeMs ?? prev.opponent.totalTimeMs),
                finished: Boolean(evt.payload?.finished ?? prev.opponent.finished),
              },
            };
          }
          return prev;
        });
      } else if (evt.type === "duel:finished" && evt.payload?.duelId) {
        const dId = Number(evt.payload.duelId);
        if (activeDuelId === dId || result?.id === dId) {
          void loadResult(dId);
          void loadOverview(selectedSubject || undefined);
        }
      } else if (evt.type === "duel:declined") {
        toast({ title: "تم إلغاء التحدي من قبل المنافس" });
      }
    },
    [activeDuelId, loadDuel, loadOverview, loadResult, result?.id, selectedSubject, toast],
  );

  const { connected: wsConnected } = useDuelsSocket(handleWsEvent);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  // Queue 60-second countdown timer
  useEffect(() => {
    if (queueSecondsLeft <= 0) return;
    const t = window.setInterval(() => {
      setQueueSecondsLeft((s) => (s > 1 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(t);
  }, [queueSecondsLeft]);

  // Question elapsed seconds visual timer (scoring time is 100% server-authoritative!)
  useEffect(() => {
    if (view !== "arena" || !duel || duel.me.finished) return;
    setQuestionElapsedSec(0);
    const t = window.setInterval(() => {
      setQuestionElapsedSec((s) => s + 1);
    }, 1000);
    return () => clearInterval(t);
  }, [view, duel?.id, duel?.me.currentIndex, duel?.me.finished]);

  // Poll result if waiting for opponent to finish
  useEffect(() => {
    if (view !== "result" || !result || result.outcome !== "waiting_opponent") return;
    const t = window.setInterval(() => {
      void loadResult(result.id);
    }, 3000);
    return () => clearInterval(t);
  }, [view, result, loadResult]);

  const activeSubject = selectedSubject || overview?.activeSubject || "";

  const handleOpenLessonLobby = (lessonCard: DuelLessonCard) => {
    if (!lessonCard.unlocked) {
      toast({
        title: "المستوى مقفول حاليًا",
        description: "اكسب مبارزة في الدرس السابق لفتح هذا المستوى!",
      });
      return;
    }
    setSelectedLesson(lessonCard);
    setView("lobby");
    void loadLobby(activeSubject, lessonCard.unit, lessonCard.lesson);
  };

  const handleToggleQueue = async () => {
    if (!selectedLesson || !activeSubject) return;
    try {
      if (lobby?.inQueue) {
        await studentApi("/api/learning/duels/queue/leave", { method: "POST" });
        setQueueSecondsLeft(0);
      } else {
        await studentApi("/api/learning/duels/queue/join", {
          method: "POST",
          body: JSON.stringify({
            subject: activeSubject,
            unit: selectedLesson.unit,
            lesson: selectedLesson.lesson,
          }),
        });
        setQueueSecondsLeft(60);
      }
      await loadLobby(activeSubject, selectedLesson.unit, selectedLesson.lesson);
    } catch (err) {
      toast({
        title: "تعذر تحديث قائمة الانتظار",
        description: err instanceof Error ? err.message : "حاول مرة أخرى",
        variant: "destructive",
      });
    }
  };

  const handleChallengeOpponent = async (opponentId: number) => {
    if (!selectedLesson || !activeSubject) return;
    setChallengingId(opponentId);
    try {
      const res = await studentApi<{ duelId: number; status: string; autoStarted: boolean }>(
        "/api/learning/duels/challenge",
        {
          method: "POST",
          body: JSON.stringify({
            subject: activeSubject,
            unit: selectedLesson.unit,
            lesson: selectedLesson.lesson,
            opponentId,
          }),
        },
      );
      if (res.autoStarted || res.status === "active") {
        await loadDuel(res.duelId);
      } else {
        toast({
          title: "تم إرسال التحدي!",
          description: "بانتظار قبول المنافس لبدء المبارزة الحية...",
        });
      }
    } catch (err) {
      toast({
        title: "تعذر بدء التحدي",
        description: err instanceof Error ? err.message : "حاول مرة أخرى",
        variant: "destructive",
      });
    } finally {
      setChallengingId(null);
    }
  };

  const handleAcceptChallenge = async (duelId: number) => {
    try {
      await studentApi(`/api/learning/duels/${duelId}/accept`, { method: "POST" });
      setIncomingChallenge(null);
      await loadDuel(duelId);
    } catch (err) {
      toast({
        title: "تعذر قبول التحدي",
        description: err instanceof Error ? err.message : "حاول مرة أخرى",
        variant: "destructive",
      });
    }
  };

  const handleDeclineChallenge = async (duelId: number) => {
    try {
      await studentApi(`/api/learning/duels/${duelId}/decline`, { method: "POST" });
      setIncomingChallenge(null);
    } catch {
      setIncomingChallenge(null);
    }
  };

  const currentQuestion = useMemo(() => {
    if (!duel || duel.me.finished) return null;
    return duel.questions[duel.me.currentIndex] ?? null;
  }, [duel]);

  const submitAnswer = async (payload: { selectedOptionIndex?: number; matchingSelection?: number[] }) => {
    if (!duel || !currentQuestion || submittingAnswer) return;
    setSubmittingAnswer(true);
    try {
      const fb = await studentApi<DuelAnswerFeedback>(`/api/learning/duels/${duel.id}/answer`, {
        method: "POST",
        body: JSON.stringify({
          displayIndex: currentQuestion.displayIndex,
          ...payload,
        }),
      });
      setLastFeedback(fb);
      setActiveLeftIdx(null);
      setMatchingMap({});

      setDuel((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          me: {
            ...prev.me,
            currentIndex: fb.currentIndex,
            correctCount: fb.correctCount,
            score: fb.score,
            finished: fb.finished,
          },
        };
      });

      if (fb.finished) {
        await loadResult(duel.id);
        void loadOverview(activeSubject || undefined);
      }
    } catch (err) {
      toast({
        title: "تعذر تسجيل الإجابة",
        description: err instanceof Error ? err.message : "حاول مرة أخرى",
        variant: "destructive",
      });
    } finally {
      setSubmittingAnswer(false);
    }
  };

  const handlePairRightItem = (rightIdx: number) => {
    if (activeLeftIdx === null) {
      toast({ title: "اختر عنصرًا من العمود الأيمن أولًا لتوصيله" });
      return;
    }
    setMatchingMap((prev) => {
      const next = { ...prev };
      // Ensure 1-to-1 pairing: remove any previous left item pointing to this rightIdx
      for (const [k, v] of Object.entries(next)) {
        if (v === rightIdx) delete next[Number(k)];
      }
      next[activeLeftIdx] = rightIdx;
      return next;
    });
    setActiveLeftIdx(null);
  };

  const handleOpenLeaderboard = () => {
    setView("leaderboard");
    if (activeSubject) {
      void loadLeaderboard(activeSubject, leaderboardPeriod);
    }
  };

  // ── Incoming Challenge Banner ──────────────────────────────────────────────
  const incomingBanner = incomingChallenge ? (
    <div className="rounded-2xl border-2 border-amber-500/60 bg-amber-500/10 p-4 flex flex-col gap-3 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Swords className="h-5 w-5 text-amber-600 shrink-0" />
          <div className="min-w-0">
            <p className="text-sm font-extrabold truncate">
              تحدي مباشر من {incomingChallenge.challengerName}
            </p>
            <p className="text-xs text-muted-foreground truncate">
              {incomingChallenge.unit} — {incomingChallenge.lesson}
            </p>
          </div>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          className="flex-1 font-bold"
          onClick={() => void handleAcceptChallenge(incomingChallenge.duelId)}
        >
          قبول وبدء المبارزة
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => void handleDeclineChallenge(incomingChallenge.duelId)}
        >
          رفض
        </Button>
      </div>
    </div>
  ) : null;

  if (loadingOverview && !overview) {
    return (
      <div className="grid place-items-center py-20" dir="rtl">
        <div className="flex flex-col items-center gap-3 text-muted-foreground">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <span className="text-sm font-bold">جارٍ تجهيز ساحة التنافس...</span>
        </div>
      </div>
    );
  }

  // ── VIEW: LIVE 1v1 ARENA ───────────────────────────────────────────────────
  if (view === "arena" && duel) {
    const myPct = Math.round((duel.me.currentIndex / Math.max(1, duel.totalQuestions)) * 100);
    const oppPct = duel.opponent
      ? Math.round((duel.opponent.currentIndex / Math.max(1, duel.totalQuestions)) * 100)
      : 0;
    const totalLeft = currentQuestion?.leftItems?.length ?? 0;
    const allMatched = totalLeft > 0 && Object.keys(matchingMap).length === totalLeft;

    return (
      <div className="max-w-2xl mx-auto space-y-4 pb-8" dir="rtl">
        {/* Top Live Dual-Progress Header */}
        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm space-y-3">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-bold text-primary truncate">{duel.lesson}</span>
            <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 font-bold shrink-0">
              <Clock className="h-3.5 w-3.5 text-amber-500" />
              {questionElapsedSec}ث
            </span>
          </div>

          {/* Player 1 (Me) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-bold">
              <div className="flex items-center gap-2 min-w-0">
                <PlayerAvatar name={duel.me.name} avatarUrl={duel.me.avatarUrl} size="sm" />
                <span className="truncate">أنت ({duel.me.score} نقطة)</span>
              </div>
              <span className="text-primary shrink-0">
                {Math.min(duel.me.currentIndex + 1, duel.totalQuestions)} / {duel.totalQuestions}
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-muted overflow-hidden">
              <div
                className="h-full rounded-full bg-primary transition-all duration-300"
                style={{ width: `${myPct}%` }}
              />
            </div>
          </div>

          {/* Player 2 (Opponent) */}
          {duel.opponent && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-bold">
                <div className="flex items-center gap-2 min-w-0">
                  <PlayerAvatar name={duel.opponent.name} avatarUrl={duel.opponent.avatarUrl} size="sm" />
                  <span className="truncate">
                    {duel.opponent.name} ({duel.opponent.score} نقطة)
                  </span>
                </div>
                <span className="text-amber-600 shrink-0">
                  {duel.opponent.finished
                    ? "أنهى ✓"
                    : `${duel.opponent.currentIndex} / ${duel.totalQuestions}`}
                </span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-muted overflow-hidden">
                <div
                  className="h-full rounded-full bg-amber-500 transition-all duration-300"
                  style={{ width: `${oppPct}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Last Answer Micro-Feedback */}
        {lastFeedback && (
          <div
            className={`rounded-xl px-3.5 py-2.5 text-xs font-bold flex items-center justify-between gap-2 border ${
              lastFeedback.isCorrect
                ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                : "bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/30"
            }`}
          >
            <span className="flex items-center gap-1.5">
              {lastFeedback.isCorrect ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <XCircle className="h-4 w-4 shrink-0" />
              )}
              {lastFeedback.isCorrect
                ? `إجابة صحيحة! +${lastFeedback.pointsAwarded} نقطة`
                : "إجابة غير صحيحة — ستظهر في مراجعة الأخطاء بعد المبارزة"}
            </span>
            {lastFeedback.isCorrect && (
              <span className="shrink-0 flex items-center gap-1">
                {lastFeedback.isFirstTimeCorrect && (
                  <span className="rounded bg-emerald-600 text-white px-1.5 py-0.5 text-[10px]">
                    أول مرة +15
                  </span>
                )}
                {lastFeedback.speedBonus > 0 && (
                  <span className="rounded bg-amber-500 text-white px-1.5 py-0.5 text-[10px]">
                    سرعة +{lastFeedback.speedBonus}
                  </span>
                )}
              </span>
            )}
          </div>
        )}

        {/* Question Card */}
        {loadingDuel || !currentQuestion ? (
          <div className="rounded-2xl border border-border bg-card p-8 grid place-items-center">
            <Loader2 className="h-7 w-7 animate-spin text-primary" />
          </div>
        ) : (
          <div className="rounded-2xl border border-border bg-card p-4 sm:p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-muted-foreground">
                سؤال {currentQuestion.displayIndex + 1} من {duel.totalQuestions}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 text-primary px-2.5 py-1 text-[11px] font-extrabold">
                {currentQuestion.questionType === "mcq"
                  ? "اختيار من متعدد"
                  : currentQuestion.questionType === "true_false"
                    ? "صح أو غلط"
                    : "توصيل"}
              </span>
            </div>

            <div className="text-base sm:text-lg font-extrabold leading-relaxed">
              <BidiStatement text={currentQuestion.prompt} />
            </div>

            {currentQuestion.imageUrl && (
              <img
                src={currentQuestion.imageUrl}
                alt="صورة السؤال"
                className="w-full max-h-56 object-contain rounded-xl border border-border bg-muted/30"
              />
            )}

            {/* MCQ & True/False Options */}
            {(currentQuestion.questionType === "mcq" || currentQuestion.questionType === "true_false") && (
              <div
                className={
                  currentQuestion.questionType === "true_false"
                    ? "grid grid-cols-2 gap-3"
                    : "grid grid-cols-1 gap-2.5"
                }
              >
                {(currentQuestion.options ?? []).map((opt, idx) => (
                  <button
                    key={idx}
                    type="button"
                    disabled={submittingAnswer}
                    onClick={() => void submitAnswer({ selectedOptionIndex: idx })}
                    className="w-full text-right rounded-xl border-2 border-border bg-background hover:border-primary hover:bg-primary/5 active:scale-[0.99] transition-all p-3.5 font-bold text-sm flex items-center gap-3 disabled:opacity-60"
                  >
                    <span className="h-7 w-7 shrink-0 rounded-lg bg-muted text-muted-foreground grid place-items-center text-xs font-extrabold">
                      {String.fromCharCode(65 + idx)}
                    </span>
                    <span className="flex-1 leading-snug">
                      <BidiStatement text={opt} />
                    </span>
                  </button>
                ))}
              </div>
            )}

            {/* Matching Interactive UI (Mobile 390px Tap-to-Pair) */}
            {currentQuestion.questionType === "matching" && (
              <div className="space-y-3">
                <p className="text-xs text-muted-foreground font-semibold">
                  اضغط على عنصر من القائمة (أ) ثم اضغط على ما يناسبه في القائمة (ب):
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-2">
                    <div className="text-[11px] font-extrabold text-primary px-1">القائمة (أ)</div>
                    {(currentQuestion.leftItems ?? []).map((leftText, lIdx) => {
                      const pairedRight = matchingMap[lIdx];
                      const isSelected = activeLeftIdx === lIdx;
                      const colorCls =
                        pairedRight !== undefined
                          ? MATCH_PAIR_COLORS[lIdx % MATCH_PAIR_COLORS.length]
                          : isSelected
                            ? "border-primary bg-primary/10 ring-2 ring-primary/30"
                            : "border-border bg-background";
                      return (
                        <button
                          key={lIdx}
                          type="button"
                          onClick={() => setActiveLeftIdx(isSelected ? null : lIdx)}
                          className={`w-full text-right rounded-xl border-2 p-2.5 text-xs font-bold transition-all min-h-[52px] flex items-center justify-between gap-1.5 ${colorCls}`}
                        >
                          <span className="leading-snug break-words">{leftText}</span>
                          <span className="shrink-0 h-5 w-5 rounded-full bg-black/15 grid place-items-center text-[10px]">
                            {lIdx + 1}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="space-y-2">
                    <div className="text-[11px] font-extrabold text-amber-600 px-1">القائمة (ب)</div>
                    {(currentQuestion.rightItems ?? []).map((rightText, rIdx) => {
                      const matchedLeftEntry = Object.entries(matchingMap).find(
                        ([, v]) => v === rIdx,
                      );
                      const matchedLeftIdx = matchedLeftEntry ? Number(matchedLeftEntry[0]) : null;
                      const colorCls =
                        matchedLeftIdx !== null
                          ? MATCH_PAIR_COLORS[matchedLeftIdx % MATCH_PAIR_COLORS.length]
                          : activeLeftIdx !== null
                            ? "border-dashed border-primary/70 bg-primary/5"
                            : "border-border bg-background";
                      return (
                        <button
                          key={rIdx}
                          type="button"
                          onClick={() => handlePairRightItem(rIdx)}
                          className={`w-full text-right rounded-xl border-2 p-2.5 text-xs font-bold transition-all min-h-[52px] flex items-center justify-between gap-1.5 ${colorCls}`}
                        >
                          <span className="leading-snug break-words">{rightText}</span>
                          {matchedLeftIdx !== null && (
                            <span className="shrink-0 h-5 w-5 rounded-full bg-black/20 grid place-items-center text-[10px]">
                              {matchedLeftIdx + 1}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <Button
                  className="w-full font-extrabold gap-2"
                  disabled={!allMatched || submittingAnswer}
                  onClick={() => {
                    const arr = Array.from({ length: totalLeft }, (_, i) => matchingMap[i]);
                    void submitAnswer({ matchingSelection: arr });
                  }}
                >
                  {submittingAnswer ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Link2 className="h-4 w-4" />
                  )}
                  تأكيد التوصيل ({Object.keys(matchingMap).length} / {totalLeft})
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // ── VIEW: RESULT & MISTAKE REVIEW ──────────────────────────────────────────
  if (view === "result" && result) {
    const isWin = result.outcome === "win";
    const isLoss = result.outcome === "loss";
    const isWaiting = result.outcome === "waiting_opponent";
    const mistakesOnly = result.review.filter((r) => !r.isCorrect);

    return (
      <div className="max-w-2xl mx-auto space-y-4 pb-8" dir="rtl">
        <div
          className={`rounded-2xl border-2 p-5 text-center space-y-3 shadow-sm ${
            isWin
              ? "border-emerald-500/50 bg-emerald-500/10"
              : isLoss
                ? "border-rose-500/40 bg-rose-500/10"
                : "border-amber-500/40 bg-amber-500/10"
          }`}
        >
          <div className="mx-auto h-14 w-14 rounded-2xl bg-background/80 grid place-items-center shadow-sm">
            {isWin ? (
              <Trophy className="h-8 w-8 text-emerald-600" />
            ) : isLoss ? (
              <Swords className="h-8 w-8 text-rose-600" />
            ) : (
              <Clock className="h-8 w-8 text-amber-600" />
            )}
          </div>

          <div>
            <h2 className="text-xl font-black">
              {isWin
                ? "مبروك! كسبت المبارزة 🏆"
                : isLoss
                  ? "حظ أوفر المرة الجاية 💪"
                  : isWaiting
                    ? "أنهيت أسئلتك! بانتظار خصمك..."
                    : "تعادل مثير! 🤝"}
            </h2>
            <p className="text-xs text-muted-foreground mt-1">
              {result.unit} — {result.lesson}
            </p>
          </div>

          {result.unlockedNextLesson && (
            <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 text-white px-3.5 py-1.5 text-xs font-extrabold">
              <Unlock className="h-3.5 w-3.5" />
              تم فتح المستوى التالي في المنهج!
            </div>
          )}

          {/* Side-by-Side Comparison */}
          <div className="grid grid-cols-2 gap-2.5 pt-2">
            <div className="rounded-xl bg-background/90 border border-border p-3 text-center space-y-1">
              <p className="text-xs font-extrabold truncate">أنت</p>
              <p className="text-lg font-black text-primary">
                {result.me.correctCount} / {result.totalQuestions}
              </p>
              <p className="text-[11px] font-bold text-muted-foreground">
                {result.me.score} نقطة • {formatDurationSeconds(result.me.totalTimeMs)}
              </p>
            </div>

            {result.opponent && (
              <div className="rounded-xl bg-background/90 border border-border p-3 text-center space-y-1">
                <p className="text-xs font-extrabold truncate">{result.opponent.name}</p>
                <p className="text-lg font-black text-amber-600">
                  {result.opponent.finished
                    ? `${result.opponent.correctCount} / ${result.totalQuestions}`
                    : "جارٍ اللعب..."}
                </p>
                <p className="text-[11px] font-bold text-muted-foreground">
                  {result.opponent.score} نقطة • {formatDurationSeconds(result.opponent.totalTimeMs)}
                </p>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
            <Button
              className="font-bold gap-1.5"
              onClick={() => {
                if (selectedLesson) {
                  setView("lobby");
                  void loadLobby(activeSubject, selectedLesson.unit, selectedLesson.lesson);
                } else {
                  setView("map");
                  void loadOverview(activeSubject || undefined);
                }
              }}
            >
              <Swords className="h-4 w-4" />
              نافس تاني على نفس الدرس
            </Button>
            <Button
              variant="outline"
              className="font-bold"
              onClick={() => {
                setView("map");
                void loadOverview(activeSubject || undefined);
              }}
            >
              خريطة المستويات
            </Button>
          </div>
        </div>

        {/* Mistake Review Section */}
        <div className="rounded-2xl border border-border bg-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-black flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-primary" />
              {mistakesOnly.length > 0
                ? `مراجعة أخطائك (${mistakesOnly.length})`
                : "أداء ممتاز! لا توجد أخطاء 🎉"}
            </h3>
            <span className="text-[11px] font-bold text-muted-foreground">
              من بنك الأسئلة
            </span>
          </div>

          {loadingResult ? (
            <div className="py-6 grid place-items-center">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
            </div>
          ) : (
            <div className="space-y-3">
              {(mistakesOnly.length > 0 ? mistakesOnly : result.review).map((item) => (
                <div
                  key={item.displayIndex}
                  className={`rounded-xl border p-3.5 space-y-2 text-xs ${
                    item.isCorrect
                      ? "border-emerald-500/25 bg-emerald-500/5"
                      : "border-rose-500/30 bg-rose-500/5"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-extrabold text-sm leading-relaxed">
                      {item.displayIndex + 1}. <BidiStatement text={item.prompt} />
                    </p>
                    {item.isCorrect ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                    )}
                  </div>

                  {!item.isCorrect && (
                    <div className="rounded-lg bg-rose-500/10 px-2.5 py-1.5 text-rose-700 dark:text-rose-300 font-bold">
                      إجابتك: <BidiStatement text={item.yourAnswerText} />
                    </div>
                  )}

                  <div className="rounded-lg bg-emerald-500/10 px-2.5 py-1.5 text-emerald-700 dark:text-emerald-300 font-bold">
                    الإجابة الصحيحة: <BidiStatement text={item.correctAnswerText} />
                  </div>

                  {item.explanation && (
                    <div className="rounded-lg bg-muted/70 px-2.5 py-2 text-muted-foreground leading-relaxed">
                      <span className="font-extrabold text-foreground">التفسير: </span>
                      <BidiStatement text={item.explanation} />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ── VIEW: LOBBY (WAITING OPPONENTS ON SAME LESSON) ─────────────────────────
  if (view === "lobby" && selectedLesson) {
    return (
      <div className="max-w-2xl mx-auto space-y-4 pb-8" dir="rtl">
        {incomingBanner}

        <div className="flex items-center justify-between gap-2">
          <Button
            variant="ghost"
            size="sm"
            className="gap-1.5 font-bold"
            onClick={() => {
              setView("map");
              void loadOverview(activeSubject || undefined);
            }}
          >
            <ArrowRight className="h-4 w-4" />
            رجوع لخريطة الدروس
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5 text-xs font-bold"
            onClick={() => void loadLobby(activeSubject, selectedLesson.unit, selectedLesson.lesson)}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingLobby ? "animate-spin" : ""}`} />
            تحديث
          </Button>
        </div>

        {/* Selected Lesson Summary */}
        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <span className="text-[11px] font-bold text-primary">{selectedLesson.unit}</span>
              <h2 className="text-base font-black leading-snug">{selectedLesson.lesson}</h2>
            </div>
            <span className="shrink-0 rounded-full bg-primary/10 text-primary px-2.5 py-1 text-xs font-extrabold">
              المستوى {selectedLesson.level}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground font-bold">
            <span>10 أسئلة حية</span>
            <span>•</span>
            <span>اختيار من متعدد / صح وغلط / توصيل</span>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <Button
              variant={lobby?.inQueue ? "destructive" : "default"}
              className="flex-1 font-extrabold gap-2"
              onClick={() => void handleToggleQueue()}
            >
              <Users className="h-4 w-4" />
              {lobby?.inQueue
                ? `في قائمة الانتظار (${queueSecondsLeft}ث) — إلغاء`
                : "ادخل قائمة الانتظار"}
            </Button>
          </div>
        </div>

        {/* Waiting Opponents List */}
        <div className="rounded-2xl border border-border bg-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-black flex items-center gap-2">
              <Swords className="h-4 w-4 text-primary" />
              الطلبة الجاهزون على هذا الدرس ({lobby?.opponents.length ?? 0})
            </h3>
            <span className="text-[11px] text-muted-foreground font-bold">
              أقرب مستوى أولًا
            </span>
          </div>

          {loadingLobby && !lobby ? (
            <div className="py-10 grid place-items-center">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
            </div>
          ) : !lobby || lobby.opponents.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-6 text-center space-y-2">
              <Users className="h-8 w-8 mx-auto text-muted-foreground/60" />
              <p className="text-sm font-bold">لا يوجد منافسون منتظرون على هذا الدرس حاليًا</p>
              <p className="text-xs text-muted-foreground">
                اضغط «ادخل قائمة الانتظار» ليظهر اسمك لباقي زملائك في نفس المسار!
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {lobby.opponents.map((opp) => (
                <div
                  key={opp.studentId}
                  className="rounded-xl border border-border bg-background p-3 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <PlayerAvatar name={opp.name} avatarUrl={opp.avatarUrl} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="text-sm font-extrabold truncate">{opp.name}</p>
                        {opp.isDemoOpponent && (
                          <span className="rounded bg-primary/10 text-primary px-1.5 py-0.5 text-[10px] font-bold shrink-0">
                            جاهز فورًا
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-muted-foreground font-semibold">
                        مستوى {opp.level} • {opp.totalPoints} نقطة • {opp.wins} فوز
                      </p>
                    </div>
                  </div>

                  <Button
                    size="sm"
                    disabled={!opp.canChallenge || challengingId === opp.studentId}
                    onClick={() => void handleChallengeOpponent(opp.studentId)}
                    className="shrink-0 font-bold gap-1"
                  >
                    {challengingId === opp.studentId ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Swords className="h-3.5 w-3.5" />
                    )}
                    {opp.canChallenge ? "تحدّاه" : "حدّك اليوم (2)"}
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ── VIEW: INDIVIDUAL LEADERBOARD ───────────────────────────────────────────
  if (view === "leaderboard") {
    return (
      <div className="max-w-2xl mx-auto space-y-4 pb-8" dir="rtl">
        <div className="flex items-center justify-between gap-2">
          <Button
            variant="ghost"
            size="sm"
            className="gap-1.5 font-bold"
            onClick={() => setView("map")}
          >
            <ArrowRight className="h-4 w-4" />
            خريطة المستويات
          </Button>
          <span className="text-xs font-bold text-muted-foreground">
            {overview?.track === "en" ? "مسار اللغات" : "مسار العربي"}
          </span>
        </div>

        {/* Period Switcher */}
        <div className="grid grid-cols-2 gap-2 rounded-xl bg-muted p-1">
          <button
            type="button"
            onClick={() => {
              setLeaderboardPeriod("weekly");
              if (activeSubject) void loadLeaderboard(activeSubject, "weekly");
            }}
            className={`rounded-lg py-2 text-xs font-extrabold transition-all ${
              leaderboardPeriod === "weekly"
                ? "bg-background text-primary shadow-sm"
                : "text-muted-foreground"
            }`}
          >
            صدارة هذا الأسبوع
          </button>
          <button
            type="button"
            onClick={() => {
              setLeaderboardPeriod("all_time");
              if (activeSubject) void loadLeaderboard(activeSubject, "all_time");
            }}
            className={`rounded-lg py-2 text-xs font-extrabold transition-all ${
              leaderboardPeriod === "all_time"
                ? "bg-background text-primary shadow-sm"
                : "text-muted-foreground"
            }`}
          >
            صدارة كل الوقت
          </button>
        </div>

        {/* My Rank Card (ALWAYS visible even if outside top 10!) */}
        {leaderboard?.myRank && (
          <div className="rounded-2xl border-2 border-primary/40 bg-primary/5 p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-11 w-11 shrink-0 rounded-xl bg-primary text-primary-foreground font-black text-base grid place-items-center">
                #{leaderboard.myRank.rank}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-primary">ترتيبك الحالي</p>
                <p className="text-sm font-black truncate">{leaderboard.myRank.name}</p>
                <p className="text-[11px] text-muted-foreground font-semibold">
                  من إجمالي {leaderboard.totalParticipants} طالب • رتبة {leaderboard.myRank.xpLevel}
                </p>
              </div>
            </div>
            <div className="text-left shrink-0">
              <p className="text-lg font-black text-primary">{leaderboard.myRank.points}</p>
              <p className="text-[10px] font-bold text-muted-foreground">نقطة</p>
            </div>
          </div>
        )}

        {/* Top 10 List */}
        <div className="rounded-2xl border border-border bg-card p-4 space-y-2.5">
          <h3 className="text-sm font-black flex items-center gap-2 pb-1">
            <Crown className="h-4 w-4 text-amber-500" />
            أوائل {activeSubject}
          </h3>

          {loadingLeaderboard ? (
            <div className="py-10 grid place-items-center">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
            </div>
          ) : !leaderboard || leaderboard.top10.length === 0 ? (
            <p className="text-center text-xs text-muted-foreground py-6">
              لا توجد نتائج مسجلة بعد — كن أول المتصدرين!
            </p>
          ) : (
            leaderboard.top10.map((entry) => {
              const isMe = entry.studentId === leaderboard.myRank?.studentId;
              return (
                <div
                  key={entry.studentId}
                  className={`rounded-xl border p-3 flex items-center justify-between gap-3 ${
                    isMe ? "border-primary bg-primary/5" : "border-border bg-background"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`h-8 w-8 shrink-0 rounded-lg font-black text-xs grid place-items-center ${
                        entry.rank === 1
                          ? "bg-amber-400 text-amber-950"
                          : entry.rank === 2
                            ? "bg-slate-300 text-slate-900"
                            : entry.rank === 3
                              ? "bg-amber-700 text-white"
                              : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {entry.rank <= 3 ? <Medal className="h-4 w-4" /> : entry.rank}
                    </div>
                    <PlayerAvatar name={entry.name} avatarUrl={entry.avatarUrl} size="sm" />
                    <div className="min-w-0">
                      <p className="text-sm font-extrabold truncate">
                        {entry.name} {isMe ? "(أنت)" : ""}
                      </p>
                      <p className="text-[11px] text-muted-foreground font-semibold">
                        رتبة {entry.xpLevel} • {entry.wins} فوز • 🔥 {entry.currentStreak}
                      </p>
                    </div>
                  </div>
                  <div className="text-left shrink-0">
                    <p className="text-sm font-black text-primary">{entry.points}</p>
                    <p className="text-[10px] text-muted-foreground font-bold">نقطة</p>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  }

  // ── VIEW: MAIN MAP + LEVEL PROGRESS COUNTER & BAR ──────────────────────────
  const lp = overview?.levelProgress;
  const prof = overview?.profile;

  return (
    <div className="max-w-3xl mx-auto space-y-4 pb-8" dir="rtl">
      {incomingBanner}

      {/* Top Header + Connection Status + Leaderboard Button */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg sm:text-xl font-black flex items-center gap-2">
            <Swords className="h-5 w-5 text-primary" />
            ساحة التنافس الفردي (1 ضد 1)
          </h1>
          <p className="text-xs text-muted-foreground font-semibold">
            اكسب مبارزة في كل درس لفتح المستوى التالي ولمّ المنهج بسرعة!
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold border ${
              wsConnected
                ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                : "bg-muted text-muted-foreground border-border"
            }`}
          >
            {wsConnected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
            {wsConnected ? "متصل حي" : "إعادة اتصال..."}
          </span>
          <Button size="sm" variant="outline" className="gap-1.5 font-bold" onClick={handleOpenLeaderboard}>
            <Trophy className="h-4 w-4 text-amber-500" />
            الصدارة
          </Button>
        </div>
      </div>

      {/* HERO: Level Progress Counter & Bar (عداد التقدم للمستوى) */}
      {lp && prof && (
        <div className="rounded-2xl border border-primary/25 bg-gradient-to-bl from-primary/10 via-card to-card p-4 sm:p-5 shadow-sm space-y-4">
          {/* Subject Curriculum Level Progress Bar */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="h-10 w-10 shrink-0 rounded-xl bg-primary text-primary-foreground font-black text-base grid place-items-center shadow-sm">
                  {lp.currentLevel}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-primary">
                    عداد التقدم للمستوى ({overview?.track === "en" ? "مسار اللغات" : "مسار العربي"})
                  </p>
                  <p className="text-sm sm:text-base font-black truncate">
                    المستوى {lp.currentLevel} من {Math.max(1, lp.totalLevels)} • {lp.completedLevels} دروس مكتملة
                  </p>
                </div>
              </div>
              <span className="shrink-0 rounded-full bg-primary/15 text-primary px-3 py-1 text-sm font-black">
                {lp.progressPercent}%
              </span>
            </div>

            <div
              className="h-3.5 w-full rounded-full bg-muted overflow-hidden border border-border/60"
              role="progressbar"
              aria-valuenow={lp.progressPercent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="عداد تقدم المستويات"
            >
              <div
                className="h-full rounded-full bg-gradient-to-l from-primary to-emerald-500 transition-all duration-500"
                style={{ width: `${Math.max(4, lp.progressPercent)}%` }}
              />
            </div>

            <div className="flex items-center justify-between text-[11px] text-muted-foreground font-bold">
              <span>دروس مفتوحة: {lp.unlockedLevels} / {lp.totalLevels}</span>
              <span>متبقي لإنهاء المادة: {Math.max(0, lp.totalLevels - lp.completedLevels)} دروس</span>
            </div>
          </div>

          {/* XP Rank Progress Bar */}
          <div className="rounded-xl bg-background/80 border border-border p-3 space-y-1.5">
            <div className="flex items-center justify-between text-xs font-extrabold">
              <span className="flex items-center gap-1.5">
                <Award className="h-4 w-4 text-amber-500" />
                رتبتك التنافسية: المستوى {lp.xpLevel}
              </span>
              <span className="text-primary">
                {lp.xpInCurrentLevel} / {lp.xpForNextLevel} XP
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
              <div
                className="h-full rounded-full bg-amber-500 transition-all duration-500"
                style={{ width: `${Math.max(3, lp.xpProgressPercent)}%` }}
              />
            </div>
          </div>

          {/* 4 Compact KPI Stats */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div className="rounded-xl bg-background border border-border p-2.5 text-center">
              <p className="text-[11px] font-bold text-muted-foreground">مجموع النقاط</p>
              <p className="text-base font-black text-primary mt-0.5">{prof.totalPoints}</p>
            </div>
            <div className="rounded-xl bg-background border border-border p-2.5 text-center">
              <p className="text-[11px] font-bold text-muted-foreground">نقاط الأسبوع</p>
              <p className="text-base font-black text-emerald-600 mt-0.5">{prof.weeklyPoints}</p>
            </div>
            <div className="rounded-xl bg-background border border-border p-2.5 text-center">
              <p className="text-[11px] font-bold text-muted-foreground flex items-center justify-center gap-1">
                <Flame className="h-3.5 w-3.5 text-orange-500" /> سلسلة الأيام
              </p>
              <p className="text-base font-black text-orange-600 mt-0.5">{prof.currentStreak} يوم</p>
            </div>
            <div className="rounded-xl bg-background border border-border p-2.5 text-center">
              <p className="text-[11px] font-bold text-muted-foreground">الانتصارات</p>
              <p className="text-base font-black text-amber-600 mt-0.5">{prof.wins}</p>
            </div>
          </div>
        </div>
      )}

      {/* Subject Switcher if multiple subjects exist */}
      {overview && overview.subjects.length > 1 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {overview.subjects.map((subj) => (
            <button
              key={subj}
              type="button"
              onClick={() => {
                setSelectedSubject(subj);
                void loadOverview(subj);
              }}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-extrabold border transition-all ${
                activeSubject === subj
                  ? "bg-primary text-primary-foreground border-primary"
                  : "bg-card text-muted-foreground border-border hover:border-primary/40"
              }`}
            >
              {subj}
            </button>
          ))}
        </div>
      )}

      {/* Units & Lessons Levels List */}
      {!overview || overview.units.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card p-8 text-center space-y-2">
          <Sparkles className="h-8 w-8 mx-auto text-muted-foreground/60" />
          <p className="text-sm font-extrabold">لا توجد دروس جاهزة للتنافس في مسارك حاليًا</p>
          <p className="text-xs text-muted-foreground">
            بمجرد إضافة أسئلة اختيار من متعدد أو صح/غلط أو توصيل في بنك الأسئلة ستظهر هنا تلقائيًا.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {overview.units.map((unitGroup) => (
            <div
              key={unitGroup.unit}
              className="rounded-2xl border border-border bg-card p-4 shadow-sm space-y-3"
            >
              {/* Unit Header + Unit Progress Counter */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm sm:text-base font-black leading-snug">{unitGroup.unit}</h2>
                  <span className="shrink-0 text-xs font-extrabold text-primary">
                    {unitGroup.completedCount} / {unitGroup.totalCount} ({unitGroup.progressPercent}%)
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                  <div
                    className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                    style={{ width: `${unitGroup.progressPercent}%` }}
                  />
                </div>
              </div>

              {/* Lessons in Unit */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {unitGroup.lessons.map((lessonCard) => (
                  <div
                    key={`${lessonCard.unit}-${lessonCard.lesson}`}
                    className={`rounded-xl border p-3.5 flex flex-col justify-between gap-3 transition-all ${
                      lessonCard.completed
                        ? "border-emerald-500/40 bg-emerald-500/5"
                        : lessonCard.unlocked
                          ? "border-primary/30 bg-background hover:border-primary"
                          : "border-border bg-muted/40 opacity-75"
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-[10px] font-extrabold">
                          {lessonCard.completed ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-600" /> مستوى {lessonCard.globalOrder} مكتمل
                            </>
                          ) : lessonCard.unlocked ? (
                            <>
                              <Zap className="h-3 w-3 text-primary" /> مستوى {lessonCard.globalOrder} مفتوح
                            </>
                          ) : (
                            <>
                              <Lock className="h-3 w-3 text-muted-foreground" /> مستوى {lessonCard.globalOrder} مقفول
                            </>
                          )}
                        </span>

                        {lessonCard.waitingCount > 0 && lessonCard.unlocked && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 text-[10px] font-extrabold">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                            {lessonCard.waitingCount} جاهز
                          </span>
                        )}
                      </div>

                      <h3 className="text-sm font-extrabold leading-snug">{lessonCard.lesson}</h3>

                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground font-bold">
                        <span>{lessonCard.questionCount} سؤال</span>
                        {lessonCard.trueFalseCount > 0 && <span>• صح/غلط</span>}
                        {lessonCard.matchingCount > 0 && <span>• توصيل</span>}
                        {lessonCard.bestScore > 0 && (
                          <span className="text-primary">• أعلى نتيجة: {lessonCard.bestScore}</span>
                        )}
                      </div>
                    </div>

                    <Button
                      size="sm"
                      variant={lessonCard.unlocked ? "default" : "secondary"}
                      disabled={!lessonCard.unlocked}
                      onClick={() => handleOpenLessonLobby(lessonCard)}
                      className="w-full font-bold gap-1.5"
                    >
                      {lessonCard.unlocked ? (
                        <>
                          <Swords className="h-3.5 w-3.5" />
                          ادخل التنافس
                        </>
                      ) : (
                        <>
                          <Lock className="h-3.5 w-3.5" />
                          اكسب الدرس السابق للفتح
                        </>
                      )}
                    </Button>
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
