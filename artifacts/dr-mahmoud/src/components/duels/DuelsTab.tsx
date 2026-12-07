import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Award,
  Check,
  CheckCircle2,
  ChevronLeft,
  Clock,
  Crown,
  Flame,
  Link2,
  Loader2,
  Lock,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  Sparkles,
  Star,
  Swords,
  Trophy,
  Unlock,
  Users,
  Wifi,
  WifiOff,
  X,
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

const ARABIC_OPTION_LETTERS = ["أ", "ب", "ج", "د", "هـ", "و"];

const AVATAR_COLORS = [
  "bg-[#2563EB] text-white",
  "bg-emerald-600 text-white",
  "bg-rose-500 text-white",
  "bg-amber-500 text-white",
  "bg-sky-600 text-white",
  "bg-indigo-600 text-white",
];

const MATCH_PAIR_COLORS = [
  "bg-[#2563EB] text-white border-[#2563EB]",
  "bg-emerald-600 text-white border-emerald-600",
  "bg-amber-500 text-white border-amber-500",
  "bg-sky-600 text-white border-sky-600",
  "bg-rose-600 text-white border-rose-600",
  "bg-indigo-600 text-white border-indigo-600",
];

function formatClockMMSS(ms: number): string {
  const totalSec = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function formatFastestSec(ms: number): string {
  if (!ms || ms <= 0) return "—";
  return `${(ms / 1000).toFixed(1)}s`;
}

function getFirstLetter(name: string): string {
  const trimmed = String(name || "ط").trim();
  return trimmed[0] || "ط";
}

function colorForId(id: number): string {
  return AVATAR_COLORS[Math.abs(id) % AVATAR_COLORS.length];
}

function PlayerBadgeAvatar({
  name,
  avatarUrl,
  id = 1,
  size = "md",
}: {
  name: string;
  avatarUrl?: string | null;
  id?: number;
  size?: "sm" | "md" | "lg";
}) {
  const cls =
    size === "sm"
      ? "h-9 w-9 text-sm rounded-xl"
      : size === "lg"
        ? "h-12 w-12 text-lg rounded-2xl"
        : "h-11 w-11 text-base rounded-2xl";

  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={name}
        className={`${cls} shrink-0 object-cover border border-border shadow-sm`}
      />
    );
  }
  return (
    <div
      className={`${cls} ${colorForId(id)} shrink-0 font-black grid place-items-center shadow-sm`}
    >
      {getFirstLetter(name)}
    </div>
  );
}

export function DuelsTab({
  studentName = "أنت",
  studentAvatar = null,
}: {
  studentName?: string;
  studentAvatar?: string | null;
}) {
  const { toast } = useToast();
  const [view, setView] = useState<DuelsView>("map");
  const [selectedSubject, setSelectedSubject] = useState<string>("");
  const [overview, setOverview] = useState<DuelOverviewResponse | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [myWeeklyRank, setMyWeeklyRank] = useState<number | null>(null);

  // Lobby state
  const [selectedLesson, setSelectedLesson] = useState<DuelLessonCard | null>(null);
  const [lobby, setLobby] = useState<DuelLobbyResponse | null>(null);
  const [loadingLobby, setLoadingLobby] = useState(false);
  const [queueSecondsLeft, setQueueSecondsLeft] = useState<number>(0);
  const [queueTimedOut, setQueueTimedOut] = useState<boolean>(false);
  const [startingFallback, setStartingFallback] = useState<"solo" | "deferred" | null>(null);
  const [startingBlitzUnit, setStartingBlitzUnit] = useState<string | null>(null);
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

  const loadOverview = useCallback(
    async (subj?: string) => {
      setLoadingOverview(true);
      try {
        const qs = subj ? `?subject=${encodeURIComponent(subj)}` : "";
        const data = await studentApi<DuelOverviewResponse>(`/api/learning/duels/overview${qs}`);
        setOverview(data);
        const activeSubj = subj || data.activeSubject;
        if (!subj && data.activeSubject) {
          setSelectedSubject(data.activeSubject);
        }
        // Fetch student's weekly rank quietly for the top card
        if (activeSubj) {
          studentApi<DuelLeaderboardResponse>(
            `/api/learning/duels/leaderboard?subject=${encodeURIComponent(activeSubj)}&period=weekly`,
          )
            .then((lb) => setMyWeeklyRank(lb.myRank?.rank ?? null))
            .catch(() => {});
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
    },
    [toast],
  );

  const loadLobby = useCallback(
    async (subject: string, unit: string, lesson: string) => {
      setLoadingLobby(true);
      try {
        const qs = new URLSearchParams({ subject, unit, lesson }).toString();
        const data = await studentApi<DuelLobbyResponse>(`/api/learning/duels/lobby?${qs}`);
        setLobby(data);
        if (data.inQueue && data.myQueueExpiresAt) {
          const diff = Math.max(
            0,
            Math.ceil((new Date(data.myQueueExpiresAt).getTime() - Date.now()) / 1000),
          );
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
    },
    [toast],
  );

  const loadDuel = useCallback(
    async (duelId: number) => {
      setLoadingDuel(true);
      try {
        const data = await studentApi<ActiveDuelResponse>(`/api/learning/duels/${duelId}`);
        setDuel(data);
        setActiveDuelId(duelId);
        setActiveLeftIdx(null);
        setMatchingMap({});
        setLastFeedback(null);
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
    },
    [toast],
  );

  const loadResult = useCallback(
    async (duelId: number) => {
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
    },
    [toast],
  );

  const loadLeaderboard = useCallback(
    async (subject: string, period: "weekly" | "all_time") => {
      setLoadingLeaderboard(true);
      try {
        const qs = new URLSearchParams({ subject, period }).toString();
        const data = await studentApi<DuelLeaderboardResponse>(
          `/api/learning/duels/leaderboard?${qs}`,
        );
        setLeaderboard(data);
        if (period === "weekly") setMyWeeklyRank(data.myRank?.rank ?? null);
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

  useEffect(() => {
    if (queueSecondsLeft <= 0) return;
    const t = window.setInterval(() => {
      setQueueSecondsLeft((s) => {
        if (s <= 1) {
          setQueueTimedOut(true);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [queueSecondsLeft]);

  useEffect(() => {
    if (view !== "arena" || !duel || duel.me.finished) return;
    setQuestionElapsedSec(0);
    const t = window.setInterval(() => {
      setQuestionElapsedSec((s) => s + 1);
    }, 1000);
    return () => clearInterval(t);
  }, [view, duel?.id, duel?.me.currentIndex, duel?.me.finished]);

  useEffect(() => {
    if (view !== "result" || !result || result.outcome !== "waiting_opponent") return;
    const t = window.setInterval(() => {
      void loadResult(result.id);
    }, 3000);
    return () => clearInterval(t);
  }, [view, result, loadResult]);

  const activeSubject = selectedSubject || overview?.activeSubject || "";

  // Next recommended unlocked (not yet completed) lesson for the bottom primary CTA
  const nextActiveLesson = useMemo(() => {
    if (!overview) return null;
    for (const u of overview.units) {
      for (const l of u.lessons) {
        if (l.unlocked && !l.completed) return l;
      }
    }
    return overview.units[0]?.lessons[0] ?? null;
  }, [overview]);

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
        setQueueTimedOut(false);
      } else {
        await studentApi("/api/learning/duels/queue/join", {
          method: "POST",
          body: JSON.stringify({
            subject: activeSubject,
            unit: selectedLesson.unit,
            lesson: selectedLesson.lesson,
          }),
        });
        setQueueTimedOut(false);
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

  const handleStartSoloTrial = async () => {
    if (!selectedLesson || !activeSubject || startingFallback) return;
    setStartingFallback("solo");
    try {
      const res = await studentApi<{ duelId: number }>("/api/learning/duels/solo-trial", {
        method: "POST",
        body: JSON.stringify({
          subject: activeSubject,
          unit: selectedLesson.unit,
          lesson: selectedLesson.lesson,
        }),
      });
      setQueueTimedOut(false);
      await loadDuel(res.duelId);
    } catch (err) {
      toast({
        title: "تعذر بدء المحاولة الفردية",
        description: err instanceof Error ? err.message : "حاول مرة أخرى",
        variant: "destructive",
      });
    } finally {
      setStartingFallback(null);
    }
  };

  const handleStartDeferred = async () => {
    if (!selectedLesson || !activeSubject || startingFallback) return;
    setStartingFallback("deferred");
    try {
      const res = await studentApi<{ duelId: number }>("/api/learning/duels/deferred", {
        method: "POST",
        body: JSON.stringify({
          subject: activeSubject,
          unit: selectedLesson.unit,
          lesson: selectedLesson.lesson,
        }),
      });
      setQueueTimedOut(false);
      await loadDuel(res.duelId);
    } catch (err) {
      toast({
        title: "تعذر إنشاء التحدي المؤجل",
        description: err instanceof Error ? err.message : "حاول مرة أخرى",
        variant: "destructive",
      });
    } finally {
      setStartingFallback(null);
    }
  };

  const handleJoinDeferred = async (duelId: number) => {
    try {
      await studentApi(`/api/learning/duels/${duelId}/join-deferred`, { method: "POST" });
      await loadDuel(duelId);
    } catch (err) {
      toast({
        title: "تعذر قبول التحدي المؤجل",
        description: err instanceof Error ? err.message : "حاول مرة أخرى",
        variant: "destructive",
      });
    }
  };

  const handleStartUnitBlitz = async (unitName: string) => {
    if (!activeSubject || startingBlitzUnit) return;
    setStartingBlitzUnit(unitName);
    try {
      const res = await studentApi<{ duelId: number }>("/api/learning/duels/unit-blitz/start", {
        method: "POST",
        body: JSON.stringify({
          subject: activeSubject,
          unit: unitName,
        }),
      });
      await loadDuel(res.duelId);
    } catch (err) {
      toast({
        title: "تعذر بدء جولة لمّ الوحدة",
        description: err instanceof Error ? err.message : "حاول مرة أخرى",
        variant: "destructive",
      });
    } finally {
      setStartingBlitzUnit(null);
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
      toast({ title: "اختر عنصرًا من القائمة (أ) أولًا لتوصيله" });
      return;
    }
    setMatchingMap((prev) => {
      const next = { ...prev };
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

  const incomingBanner = incomingChallenge ? (
    <div className="rounded-2xl border-2 border-[#2563EB] bg-[#EFF6FF] dark:bg-[#2563EB]/15 p-4 flex flex-col gap-3 shadow-sm">
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="h-10 w-10 rounded-xl bg-[#2563EB] text-white grid place-items-center shrink-0">
          <Swords className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-black truncate">
            تحدي مباشر من {incomingChallenge.challengerName}
          </p>
          <p className="text-xs text-muted-foreground truncate">
            {incomingChallenge.unit} · {incomingChallenge.lesson}
          </p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          className="flex-1 bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-extrabold rounded-xl"
          onClick={() => void handleAcceptChallenge(incomingChallenge.duelId)}
        >
          قبول وبدء المبارزة
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="rounded-xl font-bold"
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
          <Loader2 className="h-8 w-8 animate-spin text-[#2563EB]" />
          <span className="text-sm font-bold">جارٍ تجهيز ساحة التنافس...</span>
        </div>
      </div>
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // SCREEN 3: LIVE 1v1 ARENA (المبارزة الحية)
  // ═══════════════════════════════════════════════════════════════════════════
  if (view === "arena" && duel) {
    const totalLeft = currentQuestion?.leftItems?.length ?? 0;
    const allMatched = totalLeft > 0 && Object.keys(matchingMap).length === totalLeft;

    return (
      <div className="max-w-xl mx-auto space-y-4 pb-8" dir="rtl">
        {/* Top Bar */}
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-base font-black truncate">المبارزة · {duel.lesson}</h1>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="rounded-full bg-[#EFF6FF] dark:bg-[#2563EB]/20 text-[#2563EB] dark:text-blue-300 px-3 py-1 text-xs font-extrabold">
              {duel.totalQuestions} أسئلة
            </span>
            <button
              type="button"
              onClick={() => setView("map")}
              aria-label="خروج من المبارزة"
              className="h-8 w-8 rounded-full bg-card border border-border grid place-items-center text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scoreboard Card with Centered Circular Timer */}
        <div className="rounded-3xl border border-border bg-card p-4 shadow-sm flex items-center justify-between gap-2">
          {/* Player 1 (Me) */}
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <PlayerBadgeAvatar
              name={duel.me.name}
              avatarUrl={duel.me.avatarUrl}
              id={duel.me.studentId}
              size="md"
            />
            <div className="min-w-0">
              <p className="text-xs font-bold text-muted-foreground truncate">أنت</p>
              <p className="text-xl font-black text-[#2563EB] leading-tight">{duel.me.correctCount}</p>
              <p className="text-[10px] font-bold text-muted-foreground">
                سؤال {Math.min(duel.me.currentIndex + 1, duel.totalQuestions)}/{duel.totalQuestions}
              </p>
            </div>
          </div>

          {/* Centered Circular Timer */}
          <div className="shrink-0 h-16 w-16 rounded-full bg-amber-50 dark:bg-amber-500/15 border-2 border-amber-200 dark:border-amber-500/30 flex flex-col items-center justify-center">
            <span className="text-sm font-black text-amber-700 dark:text-amber-300 tabular-nums leading-none">
              {formatClockMMSS(questionElapsedSec * 1000)}
            </span>
            <span className="text-[10px] font-bold text-amber-600/80 dark:text-amber-300/80 mt-0.5">
              ثانية
            </span>
          </div>

          {/* Player 2 (Opponent) OR Solo/Deferred Badge */}
          {duel.opponent ? (
            <div className="flex items-center justify-end gap-2.5 min-w-0 flex-1 text-left">
              <div className="min-w-0">
                <p className="text-xs font-bold text-muted-foreground truncate">
                  {duel.opponent.name.split(" ")[0]}
                </p>
                <p className="text-xl font-black text-foreground leading-tight">
                  {duel.opponent.correctCount}
                </p>
                <p className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                  {duel.opponent.finished
                    ? "أنهى ✓"
                    : `سؤال ${duel.opponent.currentIndex}/${duel.totalQuestions}`}
                </p>
              </div>
              <PlayerBadgeAvatar
                name={duel.opponent.name}
                avatarUrl={duel.opponent.avatarUrl}
                id={duel.opponent.studentId + 2}
                size="md"
              />
            </div>
          ) : (
            <div className="flex items-center justify-end gap-2 min-w-0 flex-1 text-left">
              <div className="min-w-0">
                <p className="text-xs font-black text-[#2563EB]">
                  {duel.mode === "unit_blitz"
                    ? "لمّ الوحدة ⚡"
                    : duel.mode === "solo_trial"
                      ? "ضد الساعة"
                      : "تحدي مؤجل"}
                </p>
                <p className="text-[10px] font-bold text-muted-foreground">
                  {duel.mode === "unit_blitz"
                    ? "جولة متصاعدة شاملة"
                    : duel.mode === "solo_trial"
                      ? `هدف: 70% في ${formatClockMMSS(duel.soloTimeLimitMs || 200_000)}`
                      : "بانتظار منافس"}
                </p>
              </div>
              <div className="h-11 w-11 shrink-0 rounded-2xl bg-[#EFF6FF] dark:bg-[#2563EB]/20 text-[#2563EB] grid place-items-center">
                {duel.mode === "unit_blitz" ? <Zap className="h-5 w-5" /> : <Clock className="h-5 w-5" />}
              </div>
            </div>
          )}
        </div>

        {/* 10-Segment Progress Bar */}
        <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${duel.totalQuestions}, minmax(0, 1fr))` }}>
          {Array.from({ length: duel.totalQuestions }).map((_, i) => {
            const isDone = i < duel.me.currentIndex;
            const isCurrent = i === duel.me.currentIndex;
            return (
              <div
                key={i}
                className={`h-2 rounded-full transition-all duration-300 ${
                  isDone
                    ? "bg-[#2563EB]"
                    : isCurrent
                      ? "bg-[#2563EB]/60 ring-2 ring-[#2563EB]/25"
                      : "bg-muted"
                }`}
              />
            );
          })}
        </div>

        {/* Question Counter + Type Pill */}
        {currentQuestion && (
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-muted-foreground">
              سؤال {currentQuestion.displayIndex + 1} من {duel.totalQuestions}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-[#EFF6FF] dark:bg-[#2563EB]/20 text-[#2563EB] dark:text-blue-300 px-3 py-1 text-[11px] font-extrabold">
              {currentQuestion.questionType === "mcq"
                ? "اختيار من متعدد"
                : currentQuestion.questionType === "true_false"
                  ? "صح أو غلط"
                  : "توصيل"}
            </span>
          </div>
        )}

        {/* Micro-Feedback Toast Banner */}
        {lastFeedback && (
          <div
            className={`rounded-2xl px-3.5 py-2.5 text-xs font-bold flex items-center justify-between gap-2 border ${
              lastFeedback.isCorrect
                ? "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30"
                : "bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/30"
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
                : "إجابة غير صحيحة — ستظهر في مراجعة الأخطاء"}
            </span>
            {lastFeedback.isCorrect && (
              <span className="shrink-0 flex items-center gap-1">
                {lastFeedback.isFirstTimeCorrect && (
                  <span className="rounded-md bg-emerald-600 text-white px-1.5 py-0.5 text-[10px]">
                    أول مرة +15
                  </span>
                )}
                {lastFeedback.speedBonus > 0 && (
                  <span className="rounded-md bg-amber-500 text-white px-1.5 py-0.5 text-[10px]">
                    سرعة +{lastFeedback.speedBonus}
                  </span>
                )}
              </span>
            )}
          </div>
        )}

        {/* Question Prompt & Options */}
        {loadingDuel || !currentQuestion ? (
          <div className="rounded-3xl border border-border bg-card p-10 grid place-items-center">
            <Loader2 className="h-7 w-7 animate-spin text-[#2563EB]" />
          </div>
        ) : (
          <div className="space-y-3">
            {/* Prompt Card */}
            <div className="rounded-3xl border border-border bg-card p-5 shadow-sm space-y-3">
              <div className="text-base sm:text-lg font-black leading-relaxed text-foreground">
                <BidiStatement text={currentQuestion.prompt} />
              </div>
              {currentQuestion.imageUrl && (
                <img
                  src={currentQuestion.imageUrl}
                  alt="صورة السؤال"
                  className="w-full max-h-56 object-contain rounded-2xl border border-border bg-muted/30"
                />
              )}
            </div>

            {/* MCQ Options */}
            {currentQuestion.questionType === "mcq" && (
              <div className="space-y-2.5">
                {(currentQuestion.options ?? []).map((opt, idx) => (
                  <button
                    key={idx}
                    type="button"
                    disabled={submittingAnswer}
                    onClick={() => void submitAnswer({ selectedOptionIndex: idx })}
                    className="w-full text-right rounded-2xl border-2 border-border bg-card hover:border-[#2563EB] hover:bg-[#EFF6FF]/60 dark:hover:bg-[#2563EB]/10 active:scale-[0.99] transition-all p-3.5 font-bold text-sm flex items-center gap-3 shadow-xs disabled:opacity-60"
                  >
                    <span className="h-8 w-8 shrink-0 rounded-xl bg-[#EFF6FF] dark:bg-[#2563EB]/20 text-[#2563EB] dark:text-blue-300 grid place-items-center text-xs font-black">
                      {ARABIC_OPTION_LETTERS[idx] ?? idx + 1}
                    </span>
                    <span className="flex-1 leading-snug break-words">
                      <BidiStatement text={opt} />
                    </span>
                  </button>
                ))}
              </div>
            )}

            {/* True / False Options */}
            {currentQuestion.questionType === "true_false" && (
              <div className="grid grid-cols-2 gap-3">
                {(currentQuestion.options ?? []).map((opt, idx) => {
                  const norm = String(opt || "").trim().toLowerCase();
                  const isTrueOpt =
                    norm === "صح" ||
                    norm === "صواب" ||
                    norm === "true" ||
                    norm.startsWith("صح") ||
                    norm.startsWith("صواب") ||
                    norm.startsWith("true");
                  const isFalseOpt =
                    norm === "خطأ" ||
                    norm === "غلط" ||
                    norm === "false" ||
                    norm.startsWith("خطأ") ||
                    norm.startsWith("غلط") ||
                    norm.startsWith("false");
                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={submittingAnswer}
                      onClick={() => void submitAnswer({ selectedOptionIndex: idx })}
                      className={`rounded-2xl border-2 p-4 font-black text-base transition-all active:scale-[0.98] shadow-xs disabled:opacity-60 ${
                        isTrueOpt
                          ? "border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:border-emerald-500"
                          : isFalseOpt
                            ? "border-rose-200 dark:border-rose-500/30 bg-rose-50/70 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 hover:border-rose-500"
                            : "border-border bg-card text-foreground hover:border-[#2563EB]"
                      }`}
                    >
                      <BidiStatement text={opt} />
                    </button>
                  );
                })}
              </div>
            )}

            {/* Matching Interactive Tap-to-Pair (390px Overflow-Safe) */}
            {currentQuestion.questionType === "matching" && (
              <div className="rounded-3xl border border-border bg-card p-4 space-y-3 shadow-sm">
                <p className="text-xs text-muted-foreground font-bold">
                  اضغط على عنصر من القائمة (أ) ثم اضغط على ما يناسبه في القائمة (ب):
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-2">
                    <div className="text-[11px] font-black text-[#2563EB] px-1">القائمة (أ)</div>
                    {(currentQuestion.leftItems ?? []).map((leftText, lIdx) => {
                      const pairedRight = matchingMap[lIdx];
                      const isSelected = activeLeftIdx === lIdx;
                      const colorCls =
                        pairedRight !== undefined
                          ? MATCH_PAIR_COLORS[lIdx % MATCH_PAIR_COLORS.length]
                          : isSelected
                            ? "border-[#2563EB] bg-[#EFF6FF] dark:bg-[#2563EB]/15 ring-2 ring-[#2563EB]/25"
                            : "border-border bg-background";
                      return (
                        <button
                          key={lIdx}
                          type="button"
                          onClick={() => setActiveLeftIdx(isSelected ? null : lIdx)}
                          className={`w-full text-right rounded-2xl border-2 p-2.5 text-xs font-bold transition-all min-h-[54px] flex items-center justify-between gap-1.5 ${colorCls}`}
                        >
                          <span className="leading-snug whitespace-normal break-words">{leftText}</span>
                          <span className="shrink-0 h-5 w-5 rounded-full bg-black/15 grid place-items-center text-[10px] font-black">
                            {lIdx + 1}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="space-y-2">
                    <div className="text-[11px] font-black text-amber-600 px-1">القائمة (ب)</div>
                    {(currentQuestion.rightItems ?? []).map((rightText, rIdx) => {
                      const matchedLeftEntry = Object.entries(matchingMap).find(
                        ([, v]) => v === rIdx,
                      );
                      const matchedLeftIdx = matchedLeftEntry ? Number(matchedLeftEntry[0]) : null;
                      const colorCls =
                        matchedLeftIdx !== null
                          ? MATCH_PAIR_COLORS[matchedLeftIdx % MATCH_PAIR_COLORS.length]
                          : activeLeftIdx !== null
                            ? "border-dashed border-[#2563EB]/70 bg-[#EFF6FF]/50 dark:bg-[#2563EB]/10"
                            : "border-border bg-background";
                      return (
                        <button
                          key={rIdx}
                          type="button"
                          onClick={() => handlePairRightItem(rIdx)}
                          className={`w-full text-right rounded-2xl border-2 p-2.5 text-xs font-bold transition-all min-h-[54px] flex items-center justify-between gap-1.5 ${colorCls}`}
                        >
                          <span className="leading-snug whitespace-normal break-words">{rightText}</span>
                          {matchedLeftIdx !== null && (
                            <span className="shrink-0 h-5 w-5 rounded-full bg-black/20 grid place-items-center text-[10px] font-black">
                              {matchedLeftIdx + 1}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <Button
                  className="w-full h-11 rounded-2xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-black gap-2"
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

            <p className="text-center text-[11px] font-semibold text-muted-foreground pt-1">
              المبارزة بتقفل لما الاتنين يخلصوا الـ {duel.totalQuestions} أسئلة، والتوقيت والنقاط محسوبة على السيرفر
            </p>
          </div>
        )}
      </div>
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // SCREEN 4: RESULT & MISTAKE REVIEW (نتيجة المبارزة ومراجعة الأخطاء)
  // ═══════════════════════════════════════════════════════════════════════════
  if (view === "result" && result) {
    const isWin = result.outcome === "win";
    const isLoss = result.outcome === "loss";
    const isWaiting = result.outcome === "waiting_opponent";
    const isDeferredWaiting = result.outcome === "deferred_waiting";
    const mistakesOnly = result.review.filter((r) => !r.isCorrect);

    return (
      <div className="max-w-xl mx-auto space-y-4 pb-8" dir="rtl">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-lg font-black">نتيجة المبارزة</h1>
            <p className="text-xs text-muted-foreground font-semibold">{result.lesson}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              setView("map");
              void loadOverview(activeSubject || undefined);
            }}
            className="h-9 w-9 rounded-full bg-card border border-border grid place-items-center text-muted-foreground hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Royal Blue Hero Outcome Card */}
        <div
          className={`rounded-3xl p-5 text-white shadow-lg space-y-4 ${
            isWin
              ? "bg-gradient-to-bl from-[#2563EB] via-[#1D4ED8] to-[#1E40AF]"
              : isLoss
                ? "bg-gradient-to-bl from-slate-700 via-slate-800 to-slate-900"
                : "bg-gradient-to-bl from-amber-500 to-amber-600"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <div className="h-12 w-12 rounded-2xl bg-white/15 backdrop-blur grid place-items-center">
                {isWin ? (
                  <Trophy className="h-6 w-6 text-amber-300" />
                ) : isLoss ? (
                  <Swords className="h-6 w-6 text-white" />
                ) : (
                  <Clock className="h-6 w-6 text-white" />
                )}
              </div>
              <div>
                <h2 className="text-xl font-black">
                  {result.mode === "unit_blitz"
                    ? "انتهت جولة لمّ الوحدة ⚡"
                    : isWin
                      ? result.mode === "solo_trial"
                        ? "نجحت ضد الساعة!"
                        : "فوز"
                      : isLoss
                        ? "حظ أوفر"
                        : isDeferredWaiting
                          ? "تم إرسال التحدي المؤجل!"
                          : isWaiting
                            ? "بانتظار خصمك..."
                            : "تعادل"}
                </h2>
                <p className="text-xs text-white/85 font-semibold">
                  {result.unitBlitzEvaluation
                    ? result.unitBlitzEvaluation.tierLabel
                    : isDeferredWaiting
                      ? "أول ما منافس يلعب نفس الأسئلة هتصلك النتيجة بإشعار"
                      : `حصلت على ${result.me.score} نقطة على هذا الدرس`}
                </p>
              </div>
            </div>
            <span className="rounded-2xl bg-white text-[#1D4ED8] px-3.5 py-1.5 text-sm font-black shadow-sm shrink-0">
              +{result.me.score} نقطة
            </span>
          </div>

          {/* Big Score Comparison (8 — 6) */}
          <div className="grid grid-cols-3 items-center text-center pt-1">
            <div>
              <p className="text-xs font-bold text-white/80">أنت</p>
              <p className="text-4xl font-black tabular-nums mt-0.5">{result.me.correctCount}</p>
              <p className="text-[11px] font-semibold text-white/80 mt-0.5">
                الوقت {formatClockMMSS(result.me.totalTimeMs)}
              </p>
            </div>
            <div className="text-2xl font-black text-white/50">—</div>
            <div>
              <p className="text-xs font-bold text-white/80 truncate">
                {result.opponent?.name.split(" ")[0] ?? "المنافس"}
              </p>
              <p className="text-4xl font-black tabular-nums mt-0.5">
                {result.opponent?.finished ? result.opponent.correctCount : "…"}
              </p>
              <p className="text-[11px] font-semibold text-white/80 mt-0.5">
                {result.opponent?.finished
                  ? `الوقت ${formatClockMMSS(result.opponent.totalTimeMs)}`
                  : "جارٍ اللعب"}
              </p>
            </div>
          </div>

          {result.unlockedNextLesson && (
            <div className="rounded-2xl bg-emerald-500/25 border border-emerald-300/40 px-3 py-2 text-center text-xs font-extrabold flex items-center justify-center gap-1.5">
              <Unlock className="h-4 w-4 text-emerald-200" />
              تم فتح المستوى التالي في المنهج!
            </div>
          )}
        </div>

        {/* 3-Stat Strip (Accuracy, Fastest Answer, Full Questions) */}
        <div className="grid grid-cols-3 gap-2.5">
          <div className="rounded-2xl border border-border bg-card p-3 text-center shadow-xs">
            <p className="text-lg font-black text-foreground tabular-nums">{result.accuracyPercent}%</p>
            <p className="text-[11px] font-bold text-muted-foreground mt-0.5">دقة الإجابات</p>
          </div>
          <div className="rounded-2xl border border-border bg-card p-3 text-center shadow-xs">
            <p className="text-lg font-black text-[#2563EB] tabular-nums">
              {formatFastestSec(result.fastestAnswerMs)}
            </p>
            <p className="text-[11px] font-bold text-muted-foreground mt-0.5">أسرع إجابة</p>
          </div>
          <div className="rounded-2xl border border-border bg-card p-3 text-center shadow-xs">
            <p className="text-lg font-black text-foreground tabular-nums">{result.totalQuestions}</p>
            <p className="text-[11px] font-bold text-muted-foreground mt-0.5">أسئلة كاملة</p>
          </div>
        </div>

        {/* Phase 3: Unit Blitz Per-Lesson Mastery Breakdown */}
        {result.unitBlitzEvaluation && result.unitBlitzEvaluation.lessonBreakdown.length > 0 && (
          <div className="rounded-3xl border border-border bg-card p-4 space-y-3 shadow-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black flex items-center gap-1.5">
                <Zap className="h-4 w-4 text-[#2563EB]" />
                تقييمك في دروس الوحدة
              </h3>
              <span className="text-[11px] font-bold text-[#2563EB]">
                {result.unitBlitzEvaluation.tierLabel}
              </span>
            </div>
            <div className="space-y-2.5">
              {result.unitBlitzEvaluation.lessonBreakdown.map((lb) => (
                <div key={lb.lesson} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs font-bold">
                    <span className="truncate">{lb.lesson}</span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">
                      {lb.correct}/{lb.total} ({lb.accuracy}%)
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        lb.accuracy >= 80
                          ? "bg-emerald-500"
                          : lb.accuracy >= 50
                            ? "bg-amber-500"
                            : "bg-rose-500"
                      }`}
                      style={{ width: `${Math.max(4, lb.accuracy)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Mistake Review Cards */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-black">مراجعة الأخطاء</h3>
            <span className="text-xs font-bold text-muted-foreground">
              {mistakesOnly.length > 0
                ? `${mistakesOnly.length} من ${result.totalQuestions}`
                : "بدون أخطاء 🎉"}
            </span>
          </div>

          {loadingResult ? (
            <div className="py-6 grid place-items-center">
              <Loader2 className="h-6 w-6 animate-spin text-[#2563EB]" />
            </div>
          ) : (
            <div className="space-y-3">
              {(mistakesOnly.length > 0 ? mistakesOnly : result.review).map((item) => (
                <div
                  key={item.displayIndex}
                  className="rounded-3xl border border-border bg-card p-4 space-y-2.5 shadow-xs"
                >
                  <p className="text-sm font-black leading-relaxed">
                    <BidiStatement text={item.prompt} />
                  </p>

                  {!item.isCorrect && (
                    <div className="flex items-start gap-2 text-xs">
                      <span className="shrink-0 rounded-lg bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-300 px-2 py-0.5 font-extrabold">
                        إجابتك
                      </span>
                      <span className="font-bold text-rose-600 dark:text-rose-300 leading-relaxed">
                        <BidiStatement text={item.yourAnswerText} />
                      </span>
                    </div>
                  )}

                  <div className="flex items-start gap-2 text-xs">
                    <span className="shrink-0 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 font-extrabold">
                      الصح
                    </span>
                    <span className="font-bold text-emerald-700 dark:text-emerald-300 leading-relaxed">
                      <BidiStatement text={item.correctAnswerText} />
                    </span>
                  </div>

                  {item.explanation && (
                    <div className="border-t border-dashed border-border pt-2 text-xs text-muted-foreground leading-relaxed">
                      <BidiStatement text={item.explanation} />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Bottom CTAs */}
        <div className="space-y-2 pt-1">
          <Button
            className="w-full h-12 rounded-2xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-black text-base gap-2 shadow-md shadow-[#2563EB]/20"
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
            <RotateCcw className="h-4 w-4" />
            نافس تاني
          </Button>
          <button
            type="button"
            onClick={() => {
              setView("map");
              void loadOverview(activeSubject || undefined);
            }}
            className="w-full py-2 text-center text-xs font-extrabold text-muted-foreground hover:text-foreground"
          >
            ارجع للمستويات
          </button>
        </div>
      </div>
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // SCREEN 2: LOBBY — WAITING OPPONENTS (المنافسون)
  // ═══════════════════════════════════════════════════════════════════════════
  if (view === "lobby" && selectedLesson) {
    return (
      <div className="max-w-xl mx-auto space-y-4 pb-8" dir="rtl">
        {incomingBanner}

      {/* Recovery Banner: Active or Pending Duels (if student refreshed or received offline challenge) */}
      {!incomingChallenge && overview?.activeDuels && overview.activeDuels.length > 0 && (
        <div className="rounded-2xl border-2 border-[#2563EB]/40 bg-[#EFF6FF] dark:bg-[#2563EB]/15 p-3.5 flex items-center justify-between gap-3 shadow-xs">
          <div className="min-w-0">
            <p className="text-xs font-black text-[#1D4ED8] dark:text-blue-300">
              {overview.activeDuels[0].status === "active"
                ? "لديك مبارزة نشطة لم تكتمل"
                : "لديك تحدي بانتظار الرد"}
            </p>
            <p className="text-xs font-bold text-foreground truncate mt-0.5">
              {overview.activeDuels[0].lesson}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {overview.activeDuels[0].status === "active" ? (
              <Button
                size="sm"
                className="rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-black text-xs"
                onClick={() => void loadDuel(overview.activeDuels[0].id)}
              >
                استكمل الآن
              </Button>
            ) : (
              <>
                <Button
                  size="sm"
                  className="rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-black text-xs"
                  onClick={() => void handleAcceptChallenge(overview.activeDuels[0].id)}
                >
                  قبول
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="rounded-xl font-bold text-xs"
                  onClick={() => void handleDeclineChallenge(overview.activeDuels[0].id)}
                >
                  إلغاء
                </Button>
              </>
            )}
          </div>
        </div>
      )}

        {/* Top Bar */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => {
                setView("map");
                void loadOverview(activeSubject || undefined);
              }}
              aria-label="رجوع"
              className="h-9 w-9 shrink-0 rounded-full bg-card border border-border grid place-items-center text-foreground hover:bg-muted"
            >
              <ArrowRight className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h1 className="text-lg font-black leading-tight">المنافسون</h1>
              <p className="text-xs text-muted-foreground font-semibold truncate">
                المستوى {selectedLesson.globalOrder} · {selectedLesson.lesson}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void loadLobby(activeSubject, selectedLesson.unit, selectedLesson.lesson)}
            aria-label="تحديث القائمة"
            className="h-9 w-9 shrink-0 rounded-full bg-card border border-border grid place-items-center text-muted-foreground hover:text-foreground"
          >
            <RefreshCw className={`h-4 w-4 ${loadingLobby ? "animate-spin text-[#2563EB]" : ""}`} />
          </button>
        </div>

        {/* Selected Lesson Card */}
        <div className="rounded-3xl border border-border bg-card p-4 shadow-sm flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-11 w-11 shrink-0 rounded-2xl bg-[#EFF6FF] dark:bg-[#2563EB]/20 text-[#2563EB] dark:text-blue-300 grid place-items-center">
              <Shield className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-black truncate">{selectedLesson.lesson}</h2>
              <p className="text-xs text-muted-foreground font-semibold flex items-center gap-1.5 mt-0.5">
                <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                {lobby?.opponents.length ?? selectedLesson.waitingCount} طالب جاهزين على نفس الدرس
              </p>
            </div>
          </div>
          <span className="shrink-0 rounded-xl bg-[#EFF6FF] dark:bg-[#2563EB]/20 text-[#2563EB] dark:text-blue-300 px-3 py-1.5 text-xs font-extrabold">
            مستواك {lobby?.myLevel ?? selectedLesson.level}
          </span>
        </div>

        {/* Search / Join Queue CTA */}
        <Button
          onClick={() => void handleToggleQueue()}
          className="w-full h-12 rounded-2xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-black text-base gap-2 shadow-md shadow-[#2563EB]/20"
        >
          <Search className="h-4 w-4" />
          {lobby?.inQueue ? "أنت في قائمة الانتظار الآن" : "ابحث عن منافس"}
        </Button>

        {/* Active Waiting Queue Card (Dashed border + 60s countdown) */}
        {lobby?.inQueue && (
          <div className="rounded-3xl border-2 border-dashed border-[#2563EB]/50 bg-[#EFF6FF]/60 dark:bg-[#2563EB]/10 p-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-10 w-10 shrink-0 rounded-full border-2 border-[#2563EB]/30 border-t-[#2563EB] animate-spin" />
              <div className="min-w-0">
                <p className="text-sm font-black">أنت في قائمة الانتظار</p>
                <p className="text-[11px] text-muted-foreground font-semibold">
                  {lobby.opponents.length} طلبة مستنيين على نفس الدرس
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="rounded-xl bg-card border border-border px-2.5 py-1 text-xs font-black text-[#2563EB] tabular-nums">
                0:{String(queueSecondsLeft).padStart(2, "0")}
              </span>
              <button
                type="button"
                onClick={() => void handleToggleQueue()}
                className="rounded-xl bg-card border border-border px-2.5 py-1 text-xs font-bold text-muted-foreground hover:text-rose-600"
              >
                إلغاء
              </button>
            </div>
          </div>
        )}

        {/* Phase 2: 60s Fallback Options (Deferred Challenge OR Solo Time-Trial) */}
        {(queueTimedOut || (lobby && lobby.opponents.length === 0) || lobby?.inQueue) && (
          <div
            className={`rounded-3xl border p-4 space-y-3 ${
              queueTimedOut
                ? "border-amber-400 bg-amber-50/70 dark:bg-amber-500/10"
                : "border-border bg-card"
            }`}
          >
            <div>
              <p className="text-sm font-black">
                {queueTimedOut
                  ? "مرّت 60 ثانية بدون منافس — اختر طريقتك الآن!"
                  : "بدائل فورية بدون انتظار"}
              </p>
              <p className="text-[11px] text-muted-foreground font-semibold mt-0.5">
                العب الآن بتحدي مؤجل لمنافس لاحق، أو جرّب المحاولة الفردية ضد الساعة لفتح المستوى.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <Button
                variant="outline"
                disabled={startingFallback !== null}
                onClick={() => void handleStartDeferred()}
                className="h-11 rounded-2xl font-extrabold text-xs gap-1.5 border-[#2563EB]/40 text-[#2563EB] hover:bg-[#EFF6FF]"
              >
                {startingFallback === "deferred" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Swords className="h-3.5 w-3.5" />
                )}
                تحدي مؤجل (24 ساعة)
              </Button>
              <Button
                variant="outline"
                disabled={startingFallback !== null}
                onClick={() => void handleStartSoloTrial()}
                className="h-11 rounded-2xl font-extrabold text-xs gap-1.5 border-amber-500/40 text-amber-700 dark:text-amber-300 hover:bg-amber-50"
              >
                {startingFallback === "solo" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Clock className="h-3.5 w-3.5" />
                )}
                محاولة فردية ضد الساعة
              </Button>
            </div>
          </div>
        )}

        {/* Phase 2: Open Deferred Challenges from Other Students */}
        {lobby?.deferredChallenges && lobby.deferredChallenges.length > 0 && (
          <div className="space-y-2.5 pt-1">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black">تحديات مؤجلة جاهزة للرد</h3>
              <span className="text-xs font-bold text-[#2563EB]">
                {lobby.deferredChallenges.length} تحدي
              </span>
            </div>
            <div className="space-y-2">
              {lobby.deferredChallenges.map((dc) => (
                <div
                  key={dc.duelId}
                  className="rounded-3xl border border-[#2563EB]/30 bg-[#EFF6FF]/40 dark:bg-[#2563EB]/10 p-3.5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <PlayerBadgeAvatar
                      name={dc.challengerName}
                      avatarUrl={dc.challengerAvatar}
                      id={dc.challengerId}
                      size="md"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-black truncate">{dc.challengerName}</p>
                      <p className="text-[11px] font-bold text-muted-foreground">
                        تحدي مؤجل · {dc.totalQuestions} أسئلة جاهزة
                      </p>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    disabled={!dc.canAccept}
                    onClick={() => void handleJoinDeferred(dc.duelId)}
                    className="shrink-0 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-black px-3.5"
                  >
                    {dc.canAccept ? "اقبل التحدي" : "حدّك اليوم"}
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Waiting Opponents List */}
        <div className="space-y-3 pt-1">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-black">جاهزين على نفس الدرس</h3>
            <span className="text-xs font-bold text-muted-foreground">الأقرب لمستواك</span>
          </div>

          {loadingLobby && !lobby ? (
            <div className="py-10 grid place-items-center">
              <Loader2 className="h-6 w-6 animate-spin text-[#2563EB]" />
            </div>
          ) : !lobby || lobby.opponents.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-border bg-card p-7 text-center space-y-2">
              <Users className="h-8 w-8 mx-auto text-muted-foreground/60" />
              <p className="text-sm font-extrabold">لا يوجد منافسون منتظرون الآن</p>
              <p className="text-xs text-muted-foreground">
                اضغط «ابحث عن منافس» لتظهر لزملائك في نفس الدرس والمسار!
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {lobby.opponents.map((opp) => (
                <div
                  key={opp.studentId}
                  className="rounded-3xl border border-border bg-card p-3.5 shadow-xs flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <PlayerBadgeAvatar
                      name={opp.name}
                      avatarUrl={opp.avatarUrl}
                      id={opp.studentId}
                      size="md"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-black truncate">{opp.name}</p>
                      <p className="text-xs font-bold text-muted-foreground mt-0.5">
                        المستوى {opp.level} ·{" "}
                        <span className="text-emerald-600 dark:text-emerald-400">{opp.wins} فوز</span>
                      </p>
                    </div>
                  </div>

                  <Button
                    size="sm"
                    disabled={!opp.canChallenge || challengingId === opp.studentId}
                    onClick={() => void handleChallengeOpponent(opp.studentId)}
                    className="shrink-0 rounded-xl bg-[#EFF6FF] dark:bg-[#2563EB]/20 text-[#2563EB] dark:text-blue-300 hover:bg-[#2563EB] hover:text-white font-black px-4 border-0 shadow-none"
                  >
                    {challengingId === opp.studentId ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : opp.canChallenge ? (
                      "تحدّ"
                    ) : (
                      "حدّك اليوم"
                    )}
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // SCREEN 5: INDIVIDUAL LEADERBOARD (الصدارة ومنصة التتويج)
  // ═══════════════════════════════════════════════════════════════════════════
  if (view === "leaderboard") {
    const podium1 = leaderboard?.top10[0] ?? null;
    const podium2 = leaderboard?.top10[1] ?? null;
    const podium3 = leaderboard?.top10[2] ?? null;
    const restRows = leaderboard?.top10.slice(3) ?? [];

    return (
      <div className="max-w-xl mx-auto space-y-4 pb-8" dir="rtl">
        {/* Top Segmented Nav */}
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="text-xl font-black">الصدارة</h1>
            <p className="text-xs text-muted-foreground font-semibold">
              {activeSubject} · {overview?.track === "en" ? "مسار اللغات" : "مسار العربي"}
            </p>
          </div>
          <Button
            size="sm"
            variant="outline"
            className="rounded-xl font-bold gap-1.5"
            onClick={() => setView("map")}
          >
            <ArrowRight className="h-4 w-4" />
            المستويات
          </Button>
        </div>

        {/* Period Toggle */}
        <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-muted p-1">
          <button
            type="button"
            onClick={() => {
              setLeaderboardPeriod("weekly");
              if (activeSubject) void loadLeaderboard(activeSubject, "weekly");
            }}
            className={`rounded-xl py-2.5 text-xs font-black transition-all ${
              leaderboardPeriod === "weekly"
                ? "bg-card text-[#2563EB] shadow-sm"
                : "text-muted-foreground"
            }`}
          >
            الأسبوع
          </button>
          <button
            type="button"
            onClick={() => {
              setLeaderboardPeriod("all_time");
              if (activeSubject) void loadLeaderboard(activeSubject, "all_time");
            }}
            className={`rounded-xl py-2.5 text-xs font-black transition-all ${
              leaderboardPeriod === "all_time"
                ? "bg-card text-[#2563EB] shadow-sm"
                : "text-muted-foreground"
            }`}
          >
            كل الأوقات
          </button>
        </div>

        {loadingLeaderboard ? (
          <div className="py-16 grid place-items-center">
            <Loader2 className="h-7 w-7 animate-spin text-[#2563EB]" />
          </div>
        ) : !leaderboard || leaderboard.top10.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-border bg-card p-8 text-center">
            <p className="text-sm font-bold text-muted-foreground">
              لا توجد نتائج مسجلة بعد — كن أول المتصدرين!
            </p>
          </div>
        ) : (
          <>
            {/* Top 3 Podium (#2 — #1 Royal Blue Center — #3) */}
            <div className="grid grid-cols-3 items-end gap-2.5 pt-3">
              {/* #2 */}
              {podium2 ? (
                <div className="relative rounded-3xl border border-border bg-card p-3 pt-5 text-center shadow-sm space-y-2">
                  <span className="absolute -top-3 left-1/2 -translate-x-1/2 h-6 w-6 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-white text-xs font-black grid place-items-center">
                    2
                  </span>
                  <div className="flex justify-center">
                    <PlayerBadgeAvatar
                      name={podium2.name}
                      avatarUrl={podium2.avatarUrl}
                      id={podium2.studentId}
                      size="md"
                    />
                  </div>
                  <p className="text-xs font-black truncate">{podium2.name}</p>
                  <p className="text-sm font-black text-[#2563EB] tabular-nums">
                    {podium2.points.toLocaleString("en-US")}
                  </p>
                </div>
              ) : <div />}

              {/* #1 Elevated Royal Blue */}
              {podium1 ? (
                <div className="relative rounded-3xl bg-gradient-to-b from-[#2563EB] to-[#1D4ED8] text-white p-3.5 pt-6 text-center shadow-lg shadow-[#2563EB]/25 space-y-2 -mt-3">
                  <span className="absolute -top-3.5 left-1/2 -translate-x-1/2 h-7 w-7 rounded-full bg-amber-400 text-amber-950 text-xs font-black grid place-items-center shadow">
                    <Crown className="h-3.5 w-3.5" />
                  </span>
                  <div className="flex justify-center">
                    <PlayerBadgeAvatar
                      name={podium1.name}
                      avatarUrl={podium1.avatarUrl}
                      id={podium1.studentId + 3}
                      size="lg"
                    />
                  </div>
                  <p className="text-xs font-black truncate">{podium1.name}</p>
                  <p className="text-base font-black tabular-nums">
                    {podium1.points.toLocaleString("en-US")}
                  </p>
                </div>
              ) : <div />}

              {/* #3 */}
              {podium3 ? (
                <div className="relative rounded-3xl border border-border bg-card p-3 pt-5 text-center shadow-sm space-y-2">
                  <span className="absolute -top-3 left-1/2 -translate-x-1/2 h-6 w-6 rounded-full bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 text-xs font-black grid place-items-center">
                    3
                  </span>
                  <div className="flex justify-center">
                    <PlayerBadgeAvatar
                      name={podium3.name}
                      avatarUrl={podium3.avatarUrl}
                      id={podium3.studentId + 1}
                      size="md"
                    />
                  </div>
                  <p className="text-xs font-black truncate">{podium3.name}</p>
                  <p className="text-sm font-black text-[#2563EB] tabular-nums">
                    {podium3.points.toLocaleString("en-US")}
                  </p>
                </div>
              ) : <div />}
            </div>

            {/* Ranks #4 - #10 */}
            <div className="space-y-2">
              {restRows.map((entry) => {
                const isMe = entry.studentId === leaderboard.myRank?.studentId;
                return (
                  <div
                    key={entry.studentId}
                    className={`rounded-2xl border p-3 flex items-center justify-between gap-3 shadow-xs ${
                      isMe
                        ? "border-[#2563EB] bg-[#EFF6FF] dark:bg-[#2563EB]/15"
                        : "border-border bg-card"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-6 text-center text-xs font-black text-muted-foreground tabular-nums">
                        {entry.rank}
                      </span>
                      <PlayerBadgeAvatar
                        name={entry.name}
                        avatarUrl={entry.avatarUrl}
                        id={entry.studentId}
                        size="sm"
                      />
                      <span className="text-sm font-black truncate">
                        {entry.name} {isMe ? "(أنت)" : ""}
                      </span>
                    </div>
                    <span className="text-xs font-black text-[#2563EB] tabular-nums shrink-0">
                      {entry.points.toLocaleString("en-US")} نقطة
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Sticky / Highlighted Student Rank Card with Gap Nudge */}
            {leaderboard.myRank && (
              <div className="rounded-3xl border-2 border-[#2563EB]/40 bg-[#EFF6FF] dark:bg-[#2563EB]/15 p-3.5 flex items-center justify-between gap-3 shadow-sm">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="h-10 w-10 shrink-0 rounded-2xl bg-[#2563EB] text-white font-black text-sm grid place-items-center">
                    {leaderboard.myRank.rank}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-black truncate">أنت · {leaderboard.myRank.name}</p>
                    <p className="text-[11px] font-bold text-[#1D4ED8] dark:text-blue-300">
                      {leaderboard.myRank.rank === 1
                        ? "أنت في المركز الأول حاليًا! 👑"
                        : leaderboard.nextRankNumber
                          ? `متبقي ${leaderboard.pointsToNextRank} نقطة لتصل للمركز ${leaderboard.nextRankNumber}`
                          : `من إجمالي ${leaderboard.totalParticipants} طالب`}
                    </p>
                  </div>
                </div>
                <span className="text-sm font-black text-[#2563EB] tabular-nums shrink-0">
                  {leaderboard.myRank.points.toLocaleString("en-US")} نقطة
                </span>
              </div>
            )}
          </>
        )}
      </div>
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // SCREEN 1: LEVELS MAP + LEVEL PROGRESS COUNTER (المستويات)
  // ═══════════════════════════════════════════════════════════════════════════
  const lp = overview?.levelProgress;
  const prof = overview?.profile;

  return (
    <div className="max-w-xl mx-auto space-y-4 pb-8" dir="rtl">
      {incomingBanner}

      {/* Recovery Banner: Active or Pending Duels (if student refreshed or received offline challenge) */}
      {!incomingChallenge && overview?.activeDuels && overview.activeDuels.length > 0 && (
        <div className="rounded-2xl border-2 border-[#2563EB]/40 bg-[#EFF6FF] dark:bg-[#2563EB]/15 p-3.5 flex items-center justify-between gap-3 shadow-xs">
          <div className="min-w-0">
            <p className="text-xs font-black text-[#1D4ED8] dark:text-blue-300">
              {overview.activeDuels[0].status === "active"
                ? "لديك مبارزة نشطة لم تكتمل"
                : "لديك تحدي بانتظار الرد"}
            </p>
            <p className="text-xs font-bold text-foreground truncate mt-0.5">
              {overview.activeDuels[0].lesson}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {overview.activeDuels[0].status === "active" ? (
              <Button
                size="sm"
                className="rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-black text-xs"
                onClick={() => void loadDuel(overview.activeDuels[0].id)}
              >
                استكمل الآن
              </Button>
            ) : (
              <>
                <Button
                  size="sm"
                  className="rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-black text-xs"
                  onClick={() => void handleAcceptChallenge(overview.activeDuels[0].id)}
                >
                  قبول
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="rounded-xl font-bold text-xs"
                  onClick={() => void handleDeclineChallenge(overview.activeDuels[0].id)}
                >
                  إلغاء
                </Button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Header + Internal Segmented Tabs (المستويات | الصدارة) */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h1 className="text-xl font-black leading-tight">المستويات</h1>
          <p className="text-xs text-muted-foreground font-semibold truncate">
            {activeSubject} · {overview?.track === "en" ? "مسار اللغات" : "مسار العربي"}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-extrabold border ${
              wsConnected
                ? "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30"
                : "bg-muted text-muted-foreground border-border"
            }`}
          >
            {wsConnected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
            {wsConnected ? "حي" : "..."}
          </span>

          <Button
            size="sm"
            variant="outline"
            onClick={handleOpenLeaderboard}
            className="rounded-xl font-extrabold gap-1.5 text-xs"
          >
            <Trophy className="h-3.5 w-3.5 text-amber-500" />
            الصدارة
          </Button>
        </div>
      </div>

      {/* Student Profile & Level Progress Counter Card (عداد التقدم للمستوى) */}
      {lp && prof && (
        <div className="rounded-3xl border border-border bg-card p-4 shadow-sm space-y-4">
          {/* Row 1: Avatar + Name + Golden XP Pill */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <PlayerBadgeAvatar name={studentName} avatarUrl={studentAvatar} id={1} size="md" />
              <div className="min-w-0">
                <h2 className="text-base font-black truncate">{studentName}</h2>
                <p className="text-xs text-muted-foreground font-semibold">
                  {overview?.track === "en" ? "لغات" : "عربي"} · المستوى {lp.currentLevel} من{" "}
                  {Math.max(1, lp.totalLevels)}
                </p>
              </div>
            </div>

            <div className="shrink-0 rounded-2xl bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 px-3 py-1.5 text-xs font-black text-amber-700 dark:text-amber-300 tabular-nums">
              {prof.totalPoints.toLocaleString("en-US")} نقطة
            </div>
          </div>

          {/* Row 2: Streak & Weekly Rank (Matching Mockup #1) */}
          <div className="grid grid-cols-2 divide-x divide-x-reverse divide-border border-y border-border/70 py-2.5">
            <div className="flex items-center justify-center gap-2 px-2">
              <Flame className="h-4 w-4 text-orange-500 shrink-0" />
              <div className="text-right">
                <p className="text-sm font-black leading-none">{prof.currentStreak} أيام</p>
                <p className="text-[10px] font-bold text-muted-foreground mt-0.5">
                  {prof.streakProtectedToday ? "محفوظة اليوم ✓" : "العب اليوم للحفاظ عليها"}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-center gap-2 px-2">
              <Star className="h-4 w-4 text-amber-500 fill-amber-400 shrink-0" />
              <div className="text-right">
                <p className="text-sm font-black leading-none tabular-nums">
                  {myWeeklyRank ? `#${myWeeklyRank}` : "—"}
                </p>
                <p className="text-[10px] font-bold text-muted-foreground mt-0.5">ترتيبك الأسبوعي</p>
              </div>
            </div>
          </div>

          {/* Row 3: Level Progress Counter & Bar (عداد التقدم للمستوى) */}
          <div className="space-y-2.5">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-extrabold">
                <span className="text-foreground">
                  تقدم المستويات ({lp.completedLevels} من {lp.totalLevels} دروس)
                </span>
                <span className="text-[#2563EB] tabular-nums">{lp.progressPercent}%</span>
              </div>
              <div
                className="h-2.5 w-full rounded-full bg-muted overflow-hidden"
                role="progressbar"
                aria-valuenow={lp.progressPercent}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="عداد تقدم المستويات"
              >
                <div
                  className="h-full rounded-full bg-gradient-to-l from-[#2563EB] to-[#3B82F6] transition-all duration-500"
                  style={{ width: `${Math.max(4, lp.progressPercent)}%` }}
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-muted-foreground">
              <span className="flex items-center gap-1">
                <Award className="h-3.5 w-3.5 text-[#2563EB]" />
                الرتبة التنافسية: المستوى {lp.xpLevel}
              </span>
              <span className="tabular-nums">
                {lp.xpInCurrentLevel} / {lp.xpForNextLevel} نقطة
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Subject Switcher if student has multiple subjects in their track */}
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
                  ? "bg-[#2563EB] text-white border-[#2563EB]"
                  : "bg-card text-muted-foreground border-border hover:border-[#2563EB]/40"
              }`}
            >
              {subj}
            </button>
          ))}
        </div>
      )}

      {/* Units & Lessons List (Matching Mockup #1) */}
      {!overview || overview.units.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-border bg-card p-8 text-center space-y-2">
          <Sparkles className="h-8 w-8 mx-auto text-muted-foreground/60" />
          <p className="text-sm font-black">لا توجد دروس جاهزة للتنافس في مسارك حاليًا</p>
        </div>
      ) : (
        <div className="space-y-4">
          {overview.units.map((unitGroup, uIdx) => (
            <div
              key={unitGroup.unit}
              className="rounded-3xl border border-border bg-card p-4 shadow-sm space-y-3"
            >
              {/* Unit Header */}
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="h-11 w-11 shrink-0 rounded-2xl bg-[#EFF6FF] dark:bg-[#2563EB]/20 text-[#2563EB] dark:text-blue-300 grid place-items-center">
                    <Shield className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm sm:text-base font-black truncate">{unitGroup.unit}</h3>
                    <p className="text-xs text-muted-foreground font-semibold">
                      الوحدة {uIdx + 1} · {unitGroup.totalCount} دروس
                    </p>
                  </div>
                </div>
                <span className="shrink-0 rounded-xl bg-[#EFF6FF] dark:bg-[#2563EB]/20 text-[#2563EB] dark:text-blue-300 px-2.5 py-1 text-xs font-black">
                  {unitGroup.completedCount} من {unitGroup.totalCount}
                </span>
              </div>

              {/* Unit Progress Bar */}
              <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#2563EB] transition-all duration-300"
                  style={{ width: `${unitGroup.progressPercent}%` }}
                />
              </div>

              {/* Lesson Rows */}
              <div className="space-y-2 pt-1">
                {unitGroup.lessons.map((lessonCard, lIdx) => {
                  const isCurrent = lessonCard.unlocked && !lessonCard.completed;
                  return (
                    <div
                      key={`${lessonCard.unit}-${lessonCard.lesson}`}
                      onClick={() => handleOpenLessonLobby(lessonCard)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") handleOpenLessonLobby(lessonCard);
                      }}
                      className={`rounded-2xl p-3 flex items-center justify-between gap-3 transition-all cursor-pointer ${
                        isCurrent
                          ? "bg-[#EFF6FF]/80 dark:bg-[#2563EB]/15 border border-[#2563EB]/30"
                          : lessonCard.unlocked
                            ? "hover:bg-muted/50 border border-transparent"
                            : "opacity-65 border border-transparent"
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`h-10 w-10 shrink-0 rounded-2xl grid place-items-center font-black text-sm ${
                            lessonCard.completed
                              ? "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                              : lessonCard.unlocked
                                ? "bg-[#2563EB] text-white shadow-sm shadow-[#2563EB]/30"
                                : "bg-muted text-muted-foreground"
                          }`}
                        >
                          {lessonCard.completed ? (
                            <Check className="h-5 w-5 stroke-[3]" />
                          ) : lessonCard.unlocked ? (
                            lIdx + 1
                          ) : (
                            <Lock className="h-4 w-4" />
                          )}
                        </div>

                        <div className="min-w-0">
                          <p className="text-sm font-black leading-snug truncate">
                            {lessonCard.lesson}
                          </p>
                          <p className="text-[11px] font-semibold text-muted-foreground mt-0.5">
                            المستوى {uIdx + 1}-{lIdx + 1} ·{" "}
                            {lessonCard.completed
                              ? `مكتمل (${lessonCard.winsCount} فوز)`
                              : lessonCard.unlocked
                                ? lessonCard.waitingCount > 0
                                  ? `${lessonCard.waitingCount} جاهزين الآن`
                                  : "متاح دلوقتي"
                                : "مقفول"}
                          </p>
                        </div>
                      </div>

                      {lessonCard.completed ? (
                        <span className="shrink-0 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 px-2.5 py-1 text-xs font-black">
                          ✓ {lessonCard.bestScore} نقطة
                        </span>
                      ) : lessonCard.unlocked ? (
                        <span className="shrink-0 rounded-xl bg-[#2563EB] text-white px-3.5 py-1.5 text-xs font-black shadow-xs">
                          ابدأ
                        </span>
                      ) : (
                        <span className="shrink-0 rounded-xl bg-muted text-muted-foreground px-3 py-1 text-xs font-bold">
                          مقفول
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Phase 3: Unit Blitz ("لمّ الوحدة") CTA inside each unit card */}
              <div className="pt-2 border-t border-border/60">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={startingBlitzUnit === unitGroup.unit}
                  onClick={() => void handleStartUnitBlitz(unitGroup.unit)}
                  className="w-full h-10 rounded-2xl border-[#2563EB]/35 bg-[#EFF6FF]/60 dark:bg-[#2563EB]/10 text-[#2563EB] dark:text-blue-300 hover:bg-[#2563EB] hover:text-white font-black text-xs gap-1.5"
                >
                  {startingBlitzUnit === unitGroup.unit ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Zap className="h-3.5 w-3.5" />
                  )}
                  لمّ الوحدة — جولة سريعة متصاعدة على كل الدروس
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Primary Bottom CTA */}
      {nextActiveLesson && (
        <div className="space-y-1.5 pt-1">
          <Button
            onClick={() => handleOpenLessonLobby(nextActiveLesson)}
            className="w-full h-12 rounded-2xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-black text-base gap-1.5 shadow-lg shadow-[#2563EB]/25"
          >
            ابدأ المستوى {nextActiveLesson.globalOrder}
            <ChevronLeft className="h-5 w-5" />
          </Button>
          <p className="text-center text-[11px] font-bold text-muted-foreground">
            اكسب مبارزة في الدرس ده عشان تفتح المستوى اللي بعده
          </p>
        </div>
      )}
    </div>
  );
}
