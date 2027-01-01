import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Award,
  BellRing,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  Clock,
  Crown,
  Eye,
  Flame,
  Loader2,
  Medal,
  Play,
  Radio,
  ShieldCheck,
  Sparkles,
  Swords,
  Target,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  XCircle,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import {
  ClosedShadowText,
  isTrustedUserEvent,
  useExamAntiCheat,
} from "@/components/security/ExamAntiCheat";
import { studentApi } from "@/components/kholasa/kholasa-api";
import { LiveSpectatorModal } from "./LiveSpectatorModal";
import { LiveArenaWall } from "./LiveArenaWall";
import { useDuelsSocket } from "./useDuelsSocket";
import { ChampionshipCertificateModal, type CertificateData } from "./ChampionshipCertificateModal";
import { fireVictoryConfetti, playVictorySound } from "./duelEffects";
import {
  isGameSoundMuted,
  playTournamentReadyAlarm,
  setGameSoundMuted,
  triggerTournamentCountdownAlarm,
  unlockTournamentAudio,
} from "./duelEffects";

interface TournamentsViewProps {
  onBack: () => void;
  initialTournamentId?: number | null;
}

interface TournamentSummary {
  id: number;
  title: string;
  description: string;
  track: string;
  format: "classic" | "speed" | "accuracy";
  scopeType: string;
  scopeUnit: string | null;
  scopeLesson: string | null;
  bracketSize: number;
  questionsPerRound: number;
  perQuestionSec: number;
  roundWindowMinutes?: number;
  allowExternalGuests?: boolean;
  serverNow?: string;
  rewardTitle: string;
  registrationOpensAt: string;
  registrationClosesAt: string;
  startsAt: string;
  status: string;
  registeredCount: number;
  maxParticipants: number;
  myRegistration: {
    registeredAt: string;
    qualifierCompleted: boolean;
    qualifierScore: number;
    qualifierCorrectCount: number;
    seed: number | null;
    qualified: boolean;
    eliminatedRound: string | null;
  } | null;
}

interface MatchPlayer {
  id: number;
  name: string;
  seed: number | null;
  played?: boolean;
  score: number | null;
  correctCount: number | null;
  timeMs: number | null;
}

interface MatchItem {
  id: number;
  roundId: number;
  roundCode: string;
  roundNameAr: string;
  matchOrder: number;
  status: string;
  winnerId: number | null;
  winReason: string | null;
  opensAt?: string;
  closesAt?: string;
  isMyMatch: boolean;
  myPlayed: boolean;
  player1: MatchPlayer | null;
  player2: MatchPlayer | null;
}

interface DetailResponse {
  tournament: TournamentSummary;
  myRegistration: {
    studentId: number;
    qualifierCompleted: boolean;
    qualifierScore: number;
    qualifierCorrectCount: number;
    seed: number | null;
    groupNumber?: number | null;
    qualified: boolean;
    eliminatedRound: string | null;
  } | null;
  groups?: Array<{
    groupNumber: number;
    labelAr: string;
    advanceCount: number;
    membersCount: number;
    startedCount: number;
    completedCount: number;
    standings: Array<{
      groupRank: number;
      studentId: number;
      name: string;
      score: number;
      correctCount: number;
      answeredCount: number;
      totalQuestions: number;
      timeMs: number;
      started: boolean;
      completed: boolean;
      qualified: boolean;
      inQualifyingZone: boolean;
    }>;
  }>;
  roundProgress?: {
    roundCode: string;
    roundNameAr: string;
    opensAt: string;
    closesAt: string;
    totalCount: number;
    startedCount: number;
    completedCount: number;
    byeCount?: number;
    isBreak: boolean;
  } | null;
  rounds: Array<{
    id: number;
    roundCode: string;
    roundOrder: number;
    roundNameAr: string;
    opensAt: string;
    closesAt: string;
    status: string;
  }>;
  qualifiersLeaderboard: Array<{
    rank: number;
    studentId: number;
    name: string;
    score: number;
    correctCount: number;
    accuracyPercent: number;
    timeMs: number;
    seed: number | null;
    qualified: boolean;
  }>;
  matches: MatchItem[];
  hallOfFame: {
    champion: { id: number; name: string } | null;
    runnerUp: { id: number; name: string } | null;
    thirdPlace: { id: number; name: string } | null;
    championTitle: string;
    crownedAt: string;
  } | null;
}

interface AttemptQuestion {
  displayIndex: number;
  questionType: string;
  prompt: string;
  imageUrl: string | null;
  unit: string;
  lesson: string;
  options: string[];
  answered: boolean;
}

interface ActiveAttempt {
  contextType: "qualifier" | "match";
  tournamentId: number;
  matchId?: number;
  title: string;
  roundNameAr: string;
  format: string;
  perQuestionSec: number;
  remainingSec?: number;
  finished?: boolean;
  closesAt: string;
  totalQuestions: number;
  answeredCount: number;
  score: number;
  questions: AttemptQuestion[];
}

interface ReviewResponse {
  tournamentTitle: string;
  roundNameAr: string;
  summary: {
    score: number;
    correctCount: number;
    incorrectCount: number;
    unansweredCount: number;
    totalQuestions: number;
    accuracyPercent: number;
    avgTimeSec: number;
  };
  weakLessons: Array<{ unit: string; lesson: string; wrongCount: number; totalCount: number }>;
  items: Array<{
    questionIndex: number;
    prompt: string;
    unit: string;
    lesson: string;
    options: string[];
    selectedOptionIndex: number | null;
    correctIndex: number;
    isCorrect: boolean;
    isAnswered: boolean;
    explanation: string | null;
    translation: string | null;
    timeMs: number | null;
  }>;
}

interface HofEntry {
  id: number;
  tournamentId: number;
  tournamentTitle: string;
  track: string;
  format: string;
  championTitle: string;
  totalParticipants: number;
  crownedAt: string;
  champion: { id: number; name: string } | null;
  runnerUp: { id: number; name: string } | null;
  thirdPlace: { id: number; name: string } | null;
}

const FORMAT_META: Record<string, { label: string; icon: typeof Trophy; color: string }> = {
  classic: {
    label: "متوازنة",
    icon: Trophy,
    color: "bg-[#1746E8]/10 text-[#1746E8] border-[#1746E8]/25",
  },
  speed: {
    label: "بطولة السرعة",
    icon: Zap,
    color: "bg-[#FF7816]/10 text-[#FF7816] border-[#FF7816]/25",
  },
  accuracy: {
    label: "بطولة الدقة",
    icon: Target,
    color: "bg-[#16A36A]/10 text-[#16A36A] border-[#16A36A]/25",
  },
};

const STATUS_LABEL: Record<string, { label: string; cls: string }> = {
  registration_open: {
    label: "التسجيل مفتوح",
    cls: "bg-[#16A36A]/12 text-[#16A36A] border border-[#16A36A]/25",
  },
  registration_closed: {
    label: "تم إغلاق التسجيل",
    cls: "bg-slate-500/12 text-slate-700 dark:text-slate-300 border border-slate-500/20",
  },
  qualifiers: {
    label: "جولة التصفيات",
    cls: "bg-[#FF7816]/12 text-[#FF7816] border border-[#FF7816]/25",
  },
  knockout: {
    label: "الأدوار النهائية",
    cls: "bg-[#1746E8]/12 text-[#1746E8] border border-[#1746E8]/25",
  },
  completed: {
    label: "انتهت البطولة",
    cls: "bg-[#F4B740]/20 text-amber-800 dark:text-amber-300 border border-[#F4B740]/40",
  },
  cancelled: {
    label: "ملغاة",
    cls: "bg-[#DC3545]/12 text-[#DC3545] border border-[#DC3545]/25",
  },
};

const WIN_REASON_AR: Record<string, string> = {
  score: "بالنقاط",
  accuracy: "بالدقة",
  response_time: "بالأسرع وقتاً",
  qualification_seed: "بتصنيف التصفيات",
  walkover: "انسحاب الخصم",
  bye: "تأهل مباشر (BYE)",
  double_no_show: "غياب الطرفين",
  void: "ملغاة",
  admin_override: "قرار الإدارة",
};

function StartCountdown({
  targetIso,
  compact = false,
  doneLabel = "البطولة بتبدأ دلوقتي...",
  accent = "gold",
  tournamentId,
  onZero,
}: {
  targetIso: string;
  compact?: boolean;
  doneLabel?: string;
  accent?: "gold" | "blue" | "orange";
  tournamentId?: number;
  onZero?: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  const firedZeroRef = useRef<string>("");
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const diff = Math.max(0, new Date(targetIso).getTime() - now);
  useEffect(() => {
    if (tournamentId && diff <= 10 * 60 * 1000) {
      triggerTournamentCountdownAlarm(tournamentId, diff);
    }
    if (diff === 0 && onZero && firedZeroRef.current !== targetIso) {
      firedZeroRef.current = targetIso;
      onZero();
    }
  }, [diff, onZero, targetIso, tournamentId]);
  const total = Math.floor(diff / 1000);
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  const numColor =
    accent === "blue"
      ? "text-sky-300"
      : accent === "orange"
        ? "text-[#FF9E57]"
        : "text-[#F4B740]";
  if (diff <= 0) {
    return (
      <span className={`inline-flex items-center gap-1.5 font-black ${numColor}`}>
        <Loader2 className="h-3.5 w-3.5 animate-spin" /> {doneLabel}
      </span>
    );
  }
  if (compact) {
    return (
      <span className="tabular-nums font-black" dir="ltr">
        {d > 0 ? `${d}d ` : ""}
        {h > 0 || d > 0 ? `${pad(h)}:` : ""}
        {pad(m)}:{pad(sec)}
      </span>
    );
  }
  const cells: Array<[string, string]> = [];
  if (d > 0) cells.push([String(d), "يوم"]);
  if (h > 0 || d > 0) cells.push([pad(h), "ساعة"]);
  cells.push([pad(m), "دقيقة"], [pad(sec), "ثانية"]);
  return (
    <div className="flex flex-wrap items-center gap-2" dir="rtl">
      {cells.map(([val, label]) => (
        <div
          key={label}
          className="min-w-[58px] rounded-xl bg-white/10 border border-white/15 px-2.5 py-2 text-center"
        >
          <div className={`text-xl font-black tabular-nums leading-none ${numColor}`}>{val}</div>
          <div className="text-[10px] font-bold text-slate-300 mt-1">{label}</div>
        </div>
      ))}
    </div>
  );
}

function formatTimeLeft(targetIso: string): string {
  const diff = new Date(targetIso).getTime() - Date.now();
  if (diff <= 0) return "انتهى الوقت";
  const hrs = Math.floor(diff / 3_600_000);
  const mins = Math.floor((diff % 3_600_000) / 60_000);
  if (hrs >= 24) {
    const days = Math.floor(hrs / 24);
    return `${days} ي · ${hrs % 24} س`;
  }
  return `${hrs} س · ${mins} د`;
}

function isEnglishText(s: string): boolean {
  return /[A-Za-z]{4,}/.test(s) && !/[\u0600-\u06FF]{3,}/.test(s);
}

function formatTournamentScopeAr(t: {
  scopeType: string;
  scopeUnit: string | null;
  scopeLesson: string | null;
}): string {
  if (t.scopeType === "lesson") {
    return [t.scopeUnit, t.scopeLesson].filter(Boolean).join(" — ") || "درس محدد";
  }
  if (t.scopeType === "unit") {
    return t.scopeUnit ? `الوحدة كاملة: ${t.scopeUnit}` : "وحدة كاملة";
  }
  if (t.scopeType === "custom") {
    return t.scopeUnit || "وحدات/دروس مختارة";
  }
  return "المنهج الدراسي بالكامل";
}

function formatExactCairoTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("ar-EG", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return "";
  }
}

export function TournamentsView({ onBack, initialTournamentId = null }: TournamentsViewProps) {
  const { toast, dismiss } = useToast();
  const [tab, setTab] = useState<"list" | "hof">("list");
  const [loading, setLoading] = useState(true);
  const [tournaments, setTournaments] = useState<TournamentSummary[]>([]);
  const [hof, setHof] = useState<HofEntry[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(initialTournamentId);
  useEffect(() => {
    if (initialTournamentId) setSelectedId(initialTournamentId);
  }, [initialTournamentId]);
  const [spectateMatchId, setSpectateMatchId] = useState<number | null>(null);
  const [detail, setDetail] = useState<DetailResponse | null>(null);
  const [detailRoundTab, setDetailRoundTab] = useState<string>("qualifiers");
  const [selectedGroupNum, setSelectedGroupNum] = useState<number | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  // Pre-match Head-to-Head VS screen
  const [vsMatch, setVsMatch] = useState<MatchItem | null>(null);

  // Post-round Educational Review Report
  const [review, setReview] = useState<ReviewResponse | null>(null);
  const [loadingReview, setLoadingReview] = useState(false);

  // Active attempt state
  const [attempt, setAttempt] = useState<ActiveAttempt | null>(null);

  useExamAntiCheat({
    enabled: Boolean(attempt),
    allowInputTyping: false,
    onViolation: (kind) => {
      if (kind === "copy_attempt" || kind === "devtools_shortcut" || kind === "extension_injected") {
        toast({
          variant: "destructive",
          title: "تنبيه حماية البطولة",
          description: "ممنوع النسخ أو استخدام إضافات المساعدة أثناء البطولة.",
        });
      }
    },
  });
  const [cursor, setCursor] = useState(0);
  const [secLeft, setSecLeft] = useState(20);
  const [submitting, setSubmitting] = useState(false);
  const [showLiveWall, setShowLiveWall] = useState(false);
  const [certData, setCertData] = useState<CertificateData | null>(null);
  const celebratedIdRef = useRef<number | null>(null);
  const timeoutFiredKeyRef = useRef<string>("");
  const submittingQuestionKeyRef = useRef<string>("");
  const lastSubmitAtRef = useRef<number>(0);
  const questionShownAtRef = useRef<number>(Date.now());
  const rapidClickStreakRef = useRef<number>(0);
  const [readLockActive, setReadLockActive] = useState(false);

  // Brief 1s reading lock per question to block mindless auto-clickers
  useEffect(() => {
    if (!attempt) {
      setReadLockActive(false);
      rapidClickStreakRef.current = 0;
      return;
    }
    questionShownAtRef.current = Date.now();
    setReadLockActive(true);
    const id = window.setTimeout(() => setReadLockActive(false), 1000);
    return () => window.clearTimeout(id);
  }, [attempt?.tournamentId, attempt?.matchId, cursor]);

  // Suppress global notification toasts & background noise while student is actively answering
  const isInActiveAttempt = Boolean(attempt);
  const dismissRef = useRef(dismiss);
  dismissRef.current = dismiss;
  useEffect(() => {
    (window as any).__drMahmoudInActiveGame = isInActiveAttempt;
    if (isInActiveAttempt) dismissRef.current();
    return () => {
      if (isInActiveAttempt) (window as any).__drMahmoudInActiveGame = false;
    };
  }, [isInActiveAttempt]);

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const [listRes, hofRes] = await Promise.all([
        studentApi<{ tournaments: TournamentSummary[] }>("/api/learning/tournaments"),
        studentApi<{ entries: HofEntry[] }>("/api/learning/tournaments/hall-of-fame"),
      ]);
      setTournaments(listRes.tournaments || []);
      setHof(hofRes.entries || []);
    } catch (err) {
      toast({
        variant: "destructive",
        title: "تعذّر تحميل البطولات",
        description: err instanceof Error ? err.message : "حاول مرة أخرى",
      });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  const loadDetail = useCallback(
    async (id: number) => {
      try {
        const res = await studentApi<DetailResponse>(`/api/learning/tournaments/${id}`);
        setDetail(res);
        const myActiveMatch = res.matches.find(
          (m) => m.isMyMatch && m.status !== "completed" && m.status !== "void" && !m.myPlayed,
        );
        const activeR =
          (myActiveMatch && res.rounds.find((r) => r.roundCode === myActiveMatch.roundCode)) ||
          res.rounds.find((r) => r.status === "active" && r.roundCode === "final") ||
          res.rounds.find((r) => r.status === "active") ||
          res.rounds[res.rounds.length - 1];
        if (activeR) setDetailRoundTab(activeR.roundCode);
        if (res.myRegistration?.groupNumber) {
          setSelectedGroupNum((prev) => prev ?? res.myRegistration?.groupNumber ?? null);
        }
      } catch (err) {
        toast({
          variant: "destructive",
          description: err instanceof Error ? err.message : "تعذّر تحميل تفاصيل البطولة",
        });
      }
    },
    [toast],
  );

  useEffect(() => {
    void loadList();
  }, [loadList]);

  useEffect(() => {
    if (selectedId) void loadDetail(selectedId);
  }, [selectedId, loadDetail]);

  useEffect(() => {
    if (
      detail?.tournament.status === "completed" &&
      detail.hallOfFame &&
      celebratedIdRef.current !== detail.tournament.id
    ) {
      celebratedIdRef.current = detail.tournament.id;
      fireVictoryConfetti();
      playVictorySound(false, "zagharouta");
    }
  }, [detail]);

  // Silent live refresh (3s realtime, zero flicker) while browsing
  const lastActiveRoundRef = useRef<string>("");
  const silentRefresh = useCallback(async () => {
    if (document.hidden) return;
    try {
      const ts = Date.now();
      const listRes = await studentApi<{ tournaments: TournamentSummary[] }>(
        `/api/learning/tournaments?_t=${ts}`,
      );
      setTournaments(listRes.tournaments || []);
      if (selectedId) {
        const res = await studentApi<DetailResponse>(
          `/api/learning/tournaments/${selectedId}?_t=${ts}`,
        );
        setDetail(res);
        const activeCode =
          res.rounds.find((r) => r.status === "active" && r.roundCode === "final")?.roundCode ??
          res.rounds.find((r) => r.status === "active")?.roundCode ??
          "";
        const roundKey = activeCode ? `${selectedId}:${activeCode}` : "";
        if (roundKey && roundKey !== lastActiveRoundRef.current) {
          lastActiveRoundRef.current = roundKey;
          setDetailRoundTab(activeCode);
        }
      }
    } catch {
      // ignore transient errors; next tick retries
    }
  }, [selectedId]);

  useEffect(() => {
    if (attempt || review || vsMatch) return;
    const id = window.setInterval(() => void silentRefresh(), 3000);
    return () => window.clearInterval(id);
  }, [attempt, review, vsMatch, silentRefresh]);

  useDuelsSocket(
    (evt) => {
      if (evt.type === "tournament:update" && !attempt && !review && !vsMatch) {
        void silentRefresh();
      }
    },
    { enabled: !attempt && !review && !vsMatch },
  );

  useEffect(() => {
    if (!attempt) return;
    const t = window.setInterval(() => {
      setSecLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(t);
  }, [attempt, cursor]);

  const handleRegister = async (id: number) => {
    setBusyAction(true);
    try {
      await studentApi(`/api/learning/tournaments/${id}/register`, { method: "POST" });
      toast({ title: "تم تسجيلك بنجاح في البطولة" });
      await loadList();
      if (selectedId === id) await loadDetail(id);
    } catch (err) {
      toast({
        variant: "destructive",
        description: err instanceof Error ? err.message : "تعذّر التسجيل",
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleStartAttempt = async (mode: "qualifier" | "match", id: number) => {
    setBusyAction(true);
    try {
      const url =
        mode === "qualifier"
          ? `/api/learning/tournaments/${id}/play-qualifier`
          : `/api/learning/tournaments/matches/${id}/play`;
      const res = await studentApi<ActiveAttempt & { autoTimedOutCount?: number }>(url, { method: "POST" });
      setVsMatch(null);
      if (res.finished) {
        toast({
          title: "انتهت محاولتك وتم تسليم الإجابات",
          description: "انتهى وقت آخر سؤال مفتوح أثناء الانقطاع.",
        });
        await loadDetail(res.tournamentId);
        await loadList();
        return;
      }
      if (res.autoTimedOutCount && res.autoTimedOutCount > 0) {
        toast({
          title: `انتهى وقت ${res.autoTimedOutCount} سؤال أثناء انقطاعك`,
          description: "محدش حل مكانك — الأسئلة اللي عدى وقتها اتحسبت تلقائياً، كمّل باقي الأسئلة دلوقتي!",
        });
      }
      const firstUnanswered = res.questions.findIndex((q) => !q.answered);
      timeoutFiredKeyRef.current = "";
      setAttempt(res);
      setCursor(firstUnanswered >= 0 ? firstUnanswered : 0);
      setSecLeft(res.remainingSec ?? res.perQuestionSec);
    } catch (err) {
      toast({
        variant: "destructive",
        description: err instanceof Error ? err.message : "تعذّر بدء المحاولة",
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleOpenReview = async (
    tournamentId: number,
    context: "qualifier" | "match",
    matchId?: number,
  ) => {
    setLoadingReview(true);
    try {
      const qs =
        context === "match" && matchId
          ? `context=match&matchId=${matchId}`
          : "context=qualifier";
      const res = await studentApi<ReviewResponse>(
        `/api/learning/tournaments/${tournamentId}/review?${qs}`,
      );
      setReview(res);
    } catch (err) {
      toast({
        variant: "destructive",
        description: err instanceof Error ? err.message : "التقرير غير متاح حالياً",
      });
    } finally {
      setLoadingReview(false);
    }
  };

  const handleAnswer = useCallback(
    async (optIdx: number) => {
      if (!attempt || submitting) return;
      const q = attempt.questions[cursor];
      if (!q) return;

      const qKey = `${attempt.contextType}-${attempt.matchId ?? attempt.tournamentId}-${q.displayIndex}`;
      if (submittingQuestionKeyRef.current === qKey) return;
      const now = Date.now();
      if (optIdx !== -1) {
        if (readLockActive || now - lastSubmitAtRef.current < 1200) return;
        const elapsedOnQuestion = now - questionShownAtRef.current;
        if (elapsedOnQuestion < 1350) {
          rapidClickStreakRef.current += 1;
          if (rapidClickStreakRef.current >= 3) {
            toast({
              title: "اقرأ السؤال جيداً قبل الاختيار",
              description: "النظام يراقب سرعة الضغط المتكرر لحماية نزاهة البطولة.",
            });
          }
        } else {
          rapidClickStreakRef.current = 0;
        }
      }

      submittingQuestionKeyRef.current = qKey;
      lastSubmitAtRef.current = now;
      setSubmitting(true);

      const url =
        attempt.contextType === "qualifier"
          ? `/api/learning/tournaments/${attempt.tournamentId}/answer-qualifier`
          : `/api/learning/tournaments/matches/${attempt.matchId}/answer`;
      const payload = JSON.stringify({ displayIndex: q.displayIndex, selectedOptionIndex: optIdx });

      type AnswerResponse = {
        accepted: boolean;
        timedOut?: boolean;
        finished: boolean;
        score: number;
        answeredCount: number;
        nextCursor?: number;
        remainingSec?: number;
        questions?: AttemptQuestion[];
      };

      const sendOnce = async (): Promise<AnswerResponse> => {
        const controller = new AbortController();
        const timerId = window.setTimeout(() => controller.abort(), 6000);
        try {
          return await studentApi<AnswerResponse>(url, {
            method: "POST",
            body: payload,
            signal: controller.signal,
          });
        } finally {
          window.clearTimeout(timerId);
        }
      };

      try {
        let res: AnswerResponse;
        try {
          res = await sendOnce();
        } catch (firstErr) {
          const isTransient =
            firstErr instanceof DOMException
              ? firstErr.name === "AbortError"
              : firstErr instanceof TypeError ||
                (firstErr instanceof Error && /network|fetch|timeout|aborted|429/i.test(firstErr.message));
          if (!isTransient) throw firstErr;
          await new Promise((r) => window.setTimeout(r, 350));
          res = await sendOnce();
        }

        if (res.finished) {
          toast({
            title: "تم تسليم إجاباتك بنجاح",
            description: "سيتم إعلان النتائج وفتح تقرير الأخطاء فور انتهاء الجولة.",
          });
          const tid = attempt.tournamentId;
          setAttempt(null);
          await loadDetail(tid);
          await loadList();
        } else {
          const jumped = res.nextCursor !== undefined && res.nextCursor > cursor + 1;
          if ((res.timedOut && optIdx !== -1) || jumped) {
            toast({
              title: "انتهى وقت السؤال",
              description: "تم نقلك تلقائياً للسؤال التالي بسبب تأخر الاتصال أو انتهاء الوقت.",
            });
          }
          setAttempt((prev) =>
            prev
              ? {
                  ...prev,
                  score: res.score,
                  answeredCount: res.answeredCount,
                  questions: res.questions ?? prev.questions,
                }
              : null,
          );
          setCursor((c) => res.nextCursor ?? c + 1);
          setSecLeft(res.remainingSec ?? attempt.perQuestionSec);
        }
      } catch (err) {
        if (optIdx === -1) {
          // Allow automatic retry after a brief network hiccup at 0s
          window.setTimeout(() => {
            timeoutFiredKeyRef.current = "";
          }, 1500);
        } else {
          const isAbort = err instanceof DOMException && err.name === "AbortError";
          toast({
            variant: "destructive",
            description: isAbort
              ? "الاتصال بطيء حالياً — اضغط على إجابتك مرة أخرى."
              : err instanceof Error
                ? err.message
                : "تعذّر تسجيل الإجابة، تأكد من الإنترنت وحاول مجدداً.",
          });
        }
      } finally {
        submittingQuestionKeyRef.current = "";
        setSubmitting(false);
      }
    },
    [attempt, cursor, submitting, readLockActive, loadDetail, loadList, toast],
  );

  // Auto-advance immediately when per-question timer reaches 0 (single-fire per question!)
  useEffect(() => {
    if (!attempt || submitting || secLeft > 0) return;
    const key = `${attempt.contextType}-${attempt.matchId ?? attempt.tournamentId}-${cursor}`;
    if (timeoutFiredKeyRef.current === key) return;
    timeoutFiredKeyRef.current = key;
    void handleAnswer(-1);
  }, [attempt, submitting, secLeft, cursor, handleAnswer]);

  // ── 1. POST-ROUND EDUCATIONAL REVIEW REPORT ──────────────────────────────
  if (review) {
    return (
      <div className="max-w-3xl mx-auto p-3 sm:p-4 space-y-4" dir="rtl">
        <div className="flex items-center justify-between gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setReview(null)}
            className="gap-1.5 font-extrabold text-[#1746E8] cursor-pointer"
          >
            <ArrowRight className="h-4 w-4" /> العودة للبطولة
          </Button>
          <span className="px-3 py-1 rounded-full bg-[#1746E8]/10 text-[#1746E8] text-xs font-black">
            التقرير التعليمي — {review.roundNameAr}
          </span>
        </div>

        {/* Summary KPI Card */}
        <div className="rounded-3xl bg-[#0B1736] border border-[#F4B740]/30 text-white p-5 space-y-4 shadow-lg">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-[#F4B740]">{review.roundNameAr}</div>
              <h2 className="text-lg font-black truncate">{review.tournamentTitle}</h2>
            </div>
            <div className="h-12 w-12 rounded-xl bg-[#081128] border border-[#F4B740]/35 overflow-hidden shrink-0">
              <img
                src="/images/tournaments/arena-crest.webp"
                alt=""
                className="h-full w-full object-cover"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center tabular-nums">
            <div className="rounded-xl bg-white/8 border border-white/10 p-3">
              <div className="text-[10px] text-slate-300 font-bold">النقاط</div>
              <div className="text-lg font-black text-[#F4B740]">{review.summary.score}</div>
            </div>
            <div className="rounded-xl bg-white/8 border border-white/10 p-3">
              <div className="text-[10px] text-slate-300 font-bold">الدقة</div>
              <div className="text-lg font-black text-white">
                {review.summary.accuracyPercent}%
              </div>
            </div>
            <div className="rounded-xl bg-white/8 border border-white/10 p-3">
              <div className="text-[10px] text-slate-300 font-bold">صح / غلط</div>
              <div className="text-lg font-black text-white">
                <span className="text-[#16A36A]">{review.summary.correctCount}</span>
                {" / "}
                <span className="text-[#DC3545]">
                  {review.summary.incorrectCount + review.summary.unansweredCount}
                </span>
              </div>
            </div>
            <div className="rounded-xl bg-white/8 border border-white/10 p-3">
              <div className="text-[10px] text-slate-300 font-bold">متوسط الوقت</div>
              <div className="text-lg font-black text-white">{review.summary.avgTimeSec} ث</div>
            </div>
          </div>
        </div>

        {/* Weak Lessons */}
        {review.weakLessons.length > 0 && (
          <div className="rounded-2xl border border-[#FF7816]/30 bg-[#FF7816]/5 p-4 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-black text-[#FF7816]">
              <AlertCircle className="h-4 w-4" />
              دروس تحتاج مراجعة سريعة بناءً على إجاباتك
            </div>
            <div className="flex flex-wrap gap-2">
              {review.weakLessons.map((wl) => (
                <span
                  key={`${wl.unit}-${wl.lesson}`}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-card border border-[#FF7816]/25 text-xs font-bold text-foreground tabular-nums"
                >
                  <BookOpen className="h-3 w-3 text-[#FF7816]" />
                  {wl.lesson} ({wl.wrongCount}/{wl.totalCount} خطأ)
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Question-by-Question Review */}
        <div className="space-y-3">
          {review.items.map((item, idx) => {
            const en = isEnglishText(item.prompt);
            return (
              <div
                key={item.questionIndex}
                className={`rounded-2xl border p-4 space-y-3 bg-card shadow-xs ${
                  item.isCorrect ? "border-[#16A36A]/35" : "border-[#DC3545]/35"
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs font-bold">
                  <span className="inline-flex items-center gap-1.5 tabular-nums">
                    {item.isCorrect ? (
                      <CheckCircle2 className="h-4 w-4 text-[#16A36A]" />
                    ) : (
                      <XCircle className="h-4 w-4 text-[#DC3545]" />
                    )}
                    <span className={item.isCorrect ? "text-[#16A36A]" : "text-[#DC3545]"}>
                      سؤال {idx + 1} —{" "}
                      {item.isCorrect
                        ? "إجابة صحيحة"
                        : item.isAnswered
                          ? "إجابة غير صحيحة"
                          : "لم تتم الإجابة"}
                    </span>
                  </span>
                  {item.lesson && (
                    <span className="px-2 py-0.5 rounded-full bg-muted text-muted-foreground text-[10px]">
                      {item.lesson}
                    </span>
                  )}
                </div>

                <p
                  dir={en ? "ltr" : "rtl"}
                  className="text-sm font-extrabold text-foreground leading-relaxed"
                >
                  {item.prompt}
                </p>

                <div className="space-y-1.5" dir={en ? "ltr" : "rtl"}>
                  {item.options.map((opt, oi) => {
                    const isRight = oi === item.correctIndex;
                    const isPicked = oi === item.selectedOptionIndex;
                    return (
                      <div
                        key={oi}
                        className={`rounded-xl px-3 py-2 text-xs font-bold border flex items-center justify-between gap-2 ${
                          isRight
                            ? "bg-[#16A36A]/10 border-[#16A36A]/40 text-foreground"
                            : isPicked && !isRight
                              ? "bg-[#DC3545]/10 border-[#DC3545]/40 text-foreground"
                              : "bg-muted/30 border-transparent text-muted-foreground"
                        }`}
                      >
                        <span className="flex-1">{opt}</span>
                        {isRight && (
                          <span className="text-[10px] font-black text-[#16A36A] shrink-0">
                            الإجابة الصحيحة
                          </span>
                        )}
                        {isPicked && !isRight && (
                          <span className="text-[10px] font-black text-[#DC3545] shrink-0">
                            اختيارك
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>

                {item.explanation ? (
                  <div className="rounded-xl bg-[#1746E8]/6 border border-[#1746E8]/20 p-3 space-y-1">
                    <div className="text-[10px] font-black text-[#1746E8]">التفسير المعتمد</div>
                    <p className="text-xs font-semibold text-foreground leading-relaxed">
                      {item.explanation}
                    </p>
                  </div>
                ) : (
                  <div className="text-[11px] font-medium text-muted-foreground">
                    لا يوجد تفسير مسجّل لهذا السؤال في بنك الأسئلة.
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // ── 2. HEAD-TO-HEAD (VS) PRE-MATCH SCREEN ────────────────────────────────
  if (vsMatch && detail) {
    const t = detail.tournament;
    return (
      <div className="max-w-2xl mx-auto p-4 space-y-4" dir="rtl">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setVsMatch(null)}
          className="gap-1.5 font-extrabold text-[#1746E8] cursor-pointer"
        >
          <ArrowRight className="h-4 w-4" /> العودة للشجرة
        </Button>

        <div className="rounded-3xl bg-[#0B1736] border border-[#F4B740]/35 text-white p-6 sm:p-8 space-y-6 shadow-2xl text-center">
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F4B740]/15 border border-[#F4B740]/35 text-[#F4B740] text-xs font-black">
              <Swords className="h-3.5 w-3.5" />
              {vsMatch.roundNameAr}
            </span>
            <h2 className="text-lg sm:text-xl font-black pt-1">{t.title}</h2>
          </div>

          {/* Players VS Face-off */}
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 sm:gap-5">
            <div className="rounded-2xl bg-white/8 border border-white/15 p-4 space-y-2">
              <div className="h-14 w-14 mx-auto rounded-2xl bg-[#1746E8]/25 border border-[#1746E8]/50 grid place-items-center text-xl font-black text-white">
                {(vsMatch.player1?.name || "?").charAt(0)}
              </div>
              <div className="text-xs sm:text-sm font-black truncate">
                {vsMatch.player1?.name ?? "BYE"}
              </div>
              {vsMatch.player1?.seed && (
                <span className="inline-block px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-bold text-[#F4B740] tabular-nums">
                  التصنيف #{vsMatch.player1.seed}
                </span>
              )}
            </div>

            <div className="h-14 w-14 rounded-full bg-[#1746E8] border-2 border-[#F4B740] grid place-items-center shadow-lg">
              <span className="text-sm font-black tracking-wider text-white">VS</span>
            </div>

            <div className="rounded-2xl bg-white/8 border border-white/15 p-4 space-y-2">
              <div className="h-14 w-14 mx-auto rounded-2xl bg-[#FF7816]/25 border border-[#FF7816]/50 grid place-items-center text-xl font-black text-white">
                {(vsMatch.player2?.name || "?").charAt(0)}
              </div>
              <div className="text-xs sm:text-sm font-black truncate">
                {vsMatch.player2?.name ?? "BYE"}
              </div>
              {vsMatch.player2?.seed && (
                <span className="inline-block px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-bold text-[#F4B740] tabular-nums">
                  التصنيف #{vsMatch.player2.seed}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-4 text-xs font-bold text-slate-300 tabular-nums">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-[#16A36A]" />
              {t.questionsPerRound} سؤال بدون تكرار
            </span>
            <span className="flex items-center gap-1.5">
              <Clock className="h-4 w-4 text-[#FF7816]" />
              {t.perQuestionSec} ث لكل سؤال
            </span>
          </div>

          <Button
            disabled={busyAction}
            onClick={() => void handleStartAttempt("match", vsMatch.id)}
            className="w-full sm:w-auto px-10 h-12 rounded-2xl bg-[#FF7816] hover:bg-[#e5680f] text-white font-black text-sm gap-2 shadow-lg cursor-pointer"
          >
            {busyAction ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <>
                <Play className="h-4 w-4" />
                ابدأ المواجهة الآن
              </>
            )}
          </Button>
        </div>
      </div>
    );
  }

  // ── 3. ACTIVE ATTEMPT VIEW ───────────────────────────────────────────────
  if (attempt) {
    const q = attempt.questions[cursor];
    const isEn = isEnglishText(q?.prompt || "");
    const pct =
      attempt.totalQuestions > 0 ? Math.round(((cursor + 1) / attempt.totalQuestions) * 100) : 0;

    return (
      <div className="max-w-2xl mx-auto p-4 space-y-4" dir="rtl">
        <div className="rounded-2xl bg-[#0B1736] border border-[#F4B740]/25 text-white p-4 flex items-center justify-between gap-3 shadow-md">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-10 w-10 rounded-xl bg-[#081128] border border-[#F4B740]/35 overflow-hidden shrink-0">
              <img
                src="/images/tournaments/arena-crest.webp"
                alt=""
                className="h-full w-full object-cover"
              />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] text-[#F4B740] font-bold">{attempt.roundNameAr}</div>
              <div className="text-sm font-black truncate">{attempt.title}</div>
            </div>
          </div>
          <div
            className={`px-3.5 py-2 rounded-xl font-black text-sm tabular-nums flex items-center gap-1.5 shadow-sm transition-colors ${
              secLeft <= 5 ? "bg-[#DC3545] text-white" : "bg-[#1746E8] text-white"
            }`}
          >
            <Clock className="h-4 w-4" />
            {secLeft}ث
          </div>
        </div>

        <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
          <div
            className="h-full bg-[#1746E8] transition-all duration-300 ease-out"
            style={{ width: `${pct}%` }}
          />
        </div>

        {q && (
          <div
            className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4 shadow-sm"
            dir={isEn ? "ltr" : "rtl"}
          >
            <div className="flex items-center justify-between text-xs font-bold text-muted-foreground border-b border-border/70 pb-3">
              <span className="tabular-nums">
                {isEn
                  ? `Question ${cursor + 1} of ${attempt.totalQuestions}`
                  : `السؤال ${cursor + 1} من ${attempt.totalQuestions}`}
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-muted text-foreground/80 text-[11px]">
                {q.lesson}
              </span>
            </div>
            <p className="text-base sm:text-lg font-extrabold text-foreground leading-relaxed select-none">
              <ClosedShadowText text={q.prompt} dir={isEn ? "ltr" : "rtl"} asBlock />
            </p>
            <div className="space-y-2.5 select-none">
              {readLockActive && (
                <div className="text-[11px] font-bold text-amber-600 dark:text-amber-400 text-center pb-0.5">
                  {isEn ? "Read the question carefully..." : "اقرأ السؤال جيداً..."}
                </div>
              )}
              {q.options.map((opt, idx) => (
                <button
                  key={idx}
                  type="button"
                  disabled={submitting || readLockActive}
                  onClick={(e) => {
                    if (!isTrustedUserEvent(e)) return;
                    void handleAnswer(idx);
                  }}
                  className="w-full text-start rounded-xl border border-border bg-background hover:border-[#1746E8] hover:bg-[#1746E8]/5 active:scale-[0.995] p-3.5 text-sm font-bold text-foreground transition-all cursor-pointer disabled:opacity-60 flex items-center gap-3 shadow-2xs select-none"
                >
                  <span className="h-8 w-8 rounded-lg bg-[#1746E8]/10 text-[#1746E8] font-black text-xs grid place-items-center shrink-0">
                    {isEn
                      ? (["A", "B", "C", "D"][idx] ?? idx + 1)
                      : (["أ", "ب", "ج", "د"][idx] ?? idx + 1)}
                  </span>
                  <span className="flex-1 leading-snug">
                    <ClosedShadowText text={opt} dir={isEn ? "ltr" : "rtl"} />
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  // ── 4. TOURNAMENT DETAIL / BRACKET VIEW ──────────────────────────────────
  if (selectedId && detail) {
    const t = detail.tournament;
    const fmt = FORMAT_META[t.format] || FORMAT_META.classic;
    const FmtIcon = fmt.icon;
    const st = STATUS_LABEL[t.status] || { label: t.status, cls: "bg-muted text-foreground" };
    const myMatch = detail.matches.find(
      (m) => m.isMyMatch && m.status !== "completed" && m.status !== "void" && !m.myPlayed,
    );
    const myByeInActiveRound = detail.matches.find(
      (m) =>
        m.isMyMatch &&
        m.winReason === "bye" &&
        m.roundCode === detail.roundProgress?.roundCode,
    );
    const myDoneMatchInActiveRound = detail.matches.find(
      (m) =>
        m.isMyMatch &&
        m.winReason !== "bye" &&
        m.myPlayed &&
        m.roundCode === detail.roundProgress?.roundCode,
    );
    const roundMatches = detail.matches.filter((m) => m.roundCode === detailRoundTab);
    const qualifiersRound = detail.rounds.find((r) => r.roundCode === "qualifiers");
    const canReviewQualifiers =
      qualifiersRound && qualifiersRound.status === "completed" && Boolean(detail.myRegistration);
    const rp = detail.roundProgress ?? null;
    const isBreakNow = Boolean(rp && new Date(rp.opensAt).getTime() > Date.now());
    const rpPct =
      rp && rp.totalCount > 0 ? Math.min(100, Math.round((rp.completedCount / rp.totalCount) * 100)) : 0;
    const myOpponentName = myMatch
      ? myMatch.player1?.id === detail.myRegistration?.studentId
        ? myMatch.player2?.name
        : myMatch.player1?.name
      : null;

    return (
      <div className={`${showLiveWall ? "max-w-7xl" : "max-w-4xl"} mx-auto p-3 sm:p-4 space-y-4 transition-all`} dir="rtl">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setSelectedId(null);
              setDetail(null);
              setVsMatch(null);
              setReview(null);
              setShowLiveWall(false);
            }}
            className="gap-1.5 font-extrabold text-[#1746E8] cursor-pointer"
          >
            <ArrowRight className="h-4 w-4" /> كل البطولات
          </Button>
          <div className="flex flex-wrap items-center gap-2">
            {(t.status === "qualifiers" || t.status === "knockout" || t.status === "completed") && (
              <button
                type="button"
                onClick={() => setShowLiveWall((w) => !w)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black border transition-colors cursor-pointer ${
                  showLiveWall
                    ? "bg-[#FF7816] text-white border-[#FF7816]"
                    : "bg-[#0B1736] text-[#F4B740] border-[#F4B740]/45 hover:bg-[#10214a]"
                }`}
              >
                <Radio className="h-3.5 w-3.5 animate-pulse" />
                {showLiveWall ? "إغلاق البث الواسع" : "شاشة البث المباشر (الكل لايف)"}
              </button>
            )}
            {(t.status === "registration_open" || t.status === "qualifiers" || t.status === "knockout") && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#16A36A]/10 text-[#16A36A] border border-[#16A36A]/25 text-[11px] font-black">
                <span className="h-2 w-2 rounded-full bg-[#16A36A] animate-pulse" />
                تحديث لحظي
              </span>
            )}
            <span className={`px-3 py-1 rounded-full text-xs font-extrabold ${st.cls}`}>
              {st.label}
            </span>
          </div>
        </div>

        {/* Wide Broadcast Wall (All Live & Finished Matches at once) */}
        {showLiveWall && (
          <LiveArenaWall
            tournamentId={t.id}
            onSpectateMatch={(mid) => setSpectateMatchId(mid)}
            onClose={() => setShowLiveWall(false)}
          />
        )}

        {/* Sculpted Hero Card */}
        <div className="rounded-3xl bg-[#0B1736] border border-[#F4B740]/30 text-white p-5 sm:p-6 shadow-xl">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
            <div className="space-y-3 min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#F4B740]/15 border border-[#F4B740]/35 text-[#F4B740] text-[11px] font-extrabold">
                  <FmtIcon className="h-3 w-3" />
                  {fmt.label}
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-white/10 text-white/90 text-[11px] font-bold">
                  {t.bracketSize} متأهل
                </span>
              </div>
              <h2 className="text-xl sm:text-2xl font-black leading-tight">{t.title}</h2>
              {t.description && (
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">{t.description}</p>
              )}

              {/* Crystal-Clear Competition Scope & Stakes Box */}
              <div className="rounded-2xl bg-white/8 border border-white/15 p-3.5 space-y-2 text-xs">
                <div className="flex items-start gap-2">
                  <BookOpen className="h-4 w-4 text-[#F4B740] shrink-0 mt-0.5" />
                  <div>
                    <span className="text-slate-300 font-bold">هتنافس في إيه: </span>
                    <span className="text-white font-black">{formatTournamentScopeAr(t)}</span>
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <Medal className="h-4 w-4 text-[#F4B740] shrink-0 mt-0.5" />
                  <div>
                    <span className="text-slate-300 font-bold">اللقب والجائزة: </span>
                    <span className="text-[#F4B740] font-black">{t.rewardTitle}</span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-slate-200 font-bold pt-1 border-t border-white/10 tabular-nums">
                  <span className="flex items-center gap-1">
                    <Users className="h-3.5 w-3.5 text-[#F4B740]" /> {t.registeredCount} مسجّل
                  </span>
                  <span className="flex items-center gap-1">
                    <ShieldCheck className="h-3.5 w-3.5 text-[#16A36A]" /> {t.questionsPerRound} سؤال/جولة
                  </span>
                  <span className="flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5 text-[#FF7816]" /> {t.perQuestionSec} ث/سؤال
                  </span>
                  {t.status === "registration_open" && (
                    <span className="text-[#F4B740]">
                      يغلق التسجيل: {formatExactCairoTime(t.registrationClosesAt)}
                    </span>
                  )}
                </div>
                {t.status !== "completed" && t.status !== "cancelled" && (() => {
                  const myCode = localStorage.getItem("dr_mahmoud_student_code") || "";
                  const inviteUrl = `${window.location.origin}/tournament/${t.id}${myCode ? `?ref=${encodeURIComponent(myCode)}` : ""}`;
                  const waText = encodeURIComponent(
                    `تحدّاني في "${t.title}" على منصة د. محمود المهدي!\n${
                      t.allowExternalGuests
                        ? "سجّل مجاناً من هنا (حتى لو من برا المنصة) ووريني مستواك:"
                        : "ادخل على رابط البطولة من هنا وسجّل في المنافسة:"
                    }\n${inviteUrl}`,
                  );
                  return (
                    <div className="rounded-2xl bg-emerald-500/15 border border-emerald-400/40 p-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2.5">
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-xs font-black text-emerald-300">
                            {t.allowExternalGuests
                              ? "رابط التحدي الخاص بك (مفتوح للجميع حتى من برا المنصة!)"
                              : "رابط التحدي الخاص بك (ابعته لزمايلك في المنصة للدخول المباشر!)"}
                          </p>
                          <p className="text-[11px] font-mono text-white/85 truncate" dir="ltr">
                            {inviteUrl}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(inviteUrl).catch(() => undefined);
                              toast({ title: "تم نسخ رابط التحدي! ابعته لزمايلك الآن" });
                            }}
                            className="rounded-xl bg-white text-[#0B1736] hover:bg-emerald-50 px-3 py-1.5 text-xs font-black cursor-pointer"
                          >
                            نسخ الرابط
                          </button>
                          <a
                            href={`https://wa.me/?text=${waText}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="rounded-xl bg-[#16A36A] hover:bg-emerald-600 text-white px-3 py-1.5 text-xs font-black"
                          >
                            مشاركة واتساب
                          </a>
                        </div>
                      </div>
                      <div className="rounded-xl bg-black/20 border border-white/10 px-3 py-2 text-[11px] text-slate-200 leading-relaxed">
                        <strong className="text-emerald-300">إزاي تبعت التحدي لزمايلك؟ </strong>
                        ١) اضغط «نسخ الرابط» أو «مشاركة واتساب» · ٢) ابعته لصاحبك أو في جروب الفصل · ٣) أول ما يضغط عليه هيدخل على البطولة مباشرةً.
                      </div>
                    </div>
                  );
                })()}
                {(t.status === "registration_open" || t.status === "registration_closed") && (
                  <div className="rounded-2xl bg-[#FF7816]/10 border border-[#F4B740]/50 p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-black text-[#F4B740]">
                        <BellRing className="h-4 w-4 text-[#FF9E57] animate-bounce" />
                        <span>استعد للمنافسة! فاضل على بداية البطولة ({formatExactCairoTime(t.startsAt)})</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const next = !isGameSoundMuted();
                          setGameSoundMuted(next);
                          if (!next) {
                            unlockTournamentAudio();
                            playTournamentReadyAlarm("warning");
                          }
                          void silentRefresh();
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-white/20 border border-white/20 px-2.5 py-1 text-[11px] font-black text-white"
                      >
                        {isGameSoundMuted() ? (
                          <><VolumeX className="h-3.5 w-3.5 text-rose-300" /> تفعيل صوت الإنذار</>
                        ) : (
                          <><Volume2 className="h-3.5 w-3.5 text-[#F4B740]" /> صوت الإنذار شغال</>
                        )}
                      </button>
                    </div>
                    <StartCountdown targetIso={t.startsAt} tournamentId={t.id} onZero={() => void silentRefresh()} />
                    <div className="text-[11px] font-medium text-slate-200">
                      خليك جاهز في الصفحة — صوت الإنذار هينبهك تلقائياً قبل البداية، وبين كل جولة والتانية استراحة دقيقة واحدة.
                    </div>
                  </div>
                )}

                {rp && isBreakNow && (t.status === "qualifiers" || t.status === "knockout") && (
                  <div className="rounded-2xl bg-[#FF7816]/15 border border-[#FF7816]/45 p-3.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-black text-[#FF9E57]">
                        استراحة قصيرة قبل {rp.roundNameAr}
                      </span>
                      <span className="text-[11px] font-bold text-white/90">
                        جهّز نفسك للجولة الجاية
                      </span>
                    </div>
                    <StartCountdown
                      targetIso={rp.opensAt}
                      doneLabel={`بتفتح ${rp.roundNameAr} دلوقتي...`}
                      accent="orange"
                      onZero={() => void silentRefresh()}
                    />
                    {myMatch && myOpponentName ? (
                      <div className="text-xs font-bold text-white">
                        مواجهتك الجاية ضد: <span className="text-[#F4B740]">{myOpponentName}</span>
                      </div>
                    ) : detail.myRegistration?.eliminatedRound ? (
                      <div className="text-[11px] font-medium text-slate-200">
                        خرجت بشرف من البطولة — تقدر تراجع أخطاءك وتتابع النتائج لايف.
                      </div>
                    ) : null}
                  </div>
                )}

                {rp && !isBreakNow && (t.status === "qualifiers" || t.status === "knockout") && (
                  <div className="rounded-2xl bg-[#1746E8]/20 border border-sky-400/35 p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-black text-sky-200">
                        {rp.roundNameAr} شغالة دلوقتي — فاضل على قفل الجولة
                      </span>
                      <span className="text-[11px] font-black text-[#F4B740] tabular-nums">
                        {rp.roundCode === "qualifiers"
                          ? `خلّصوا: ${rp.completedCount} / ${rp.totalCount}`
                          : rp.byeCount && rp.byeCount > 0
                            ? `مباريات خلصت: ${rp.completedCount} / ${rp.totalCount} · ${rp.byeCount} BYE`
                            : `مباريات خلصت: ${rp.completedCount} / ${rp.totalCount}`}
                      </span>
                    </div>
                    <StartCountdown
                      targetIso={rp.closesAt}
                      doneLabel="بنقفل الجولة ونجهّز اللي بعدها..."
                      accent="blue"
                      onZero={() => void silentRefresh()}
                    />
                    <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full bg-[#16A36A] transition-all duration-500"
                        style={{ width: `${rpPct}%` }}
                      />
                    </div>
                    <div className="text-[11px] font-medium text-slate-200">
                      الجولة بتقفل أول ما الكل يخلص أو لما العداد يخلص، وبعدها استراحة دقيقة واحدة قبل الجولة اللي بعدها.
                    </div>
                  </div>
                )}
              </div>

              {/* Primary Context Action */}
              <div className="pt-2 flex flex-wrap gap-2">
                {t.status === "registration_open" && !detail.myRegistration && (
                  <div className="w-full space-y-2.5">
                    <div className="rounded-xl bg-[#1746E8]/25 border border-sky-400/35 px-3.5 py-2.5 flex items-center gap-2 text-xs font-bold text-sky-100">
                      <Flame className="h-4 w-4 text-[#FF9E57] shrink-0" />
                      <span>يلا يا بطل! الكأس مستنّي صاحب جديد — سجّل مكانك دلوقتي ونافس زمايلك على أسئلة جديدة بدون تكرار!</span>
                    </div>
                    <Button
                      disabled={busyAction}
                      onClick={() => void handleRegister(t.id)}
                      className="bg-[#FF7816] hover:bg-[#e5680f] text-white font-black rounded-xl h-11 px-6 gap-2 shadow-md cursor-pointer"
                    >
                      {busyAction ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <>
                          <ShieldCheck className="h-4 w-4" />
                          سجّل الآن في البطولة
                        </>
                      )}
                    </Button>
                  </div>
                )}
                {t.status === "completed" && (
                  <div className="w-full rounded-2xl bg-[#F4B740]/18 border border-[#F4B740]/50 px-4 py-3 text-xs space-y-1.5">
                    <div className="flex items-center gap-1.5 text-[#F4B740] font-black text-sm">
                      <Crown className="h-4 w-4 shrink-0" />
                      انتهت البطولة رسمياً — مبروك للأبطال!
                    </div>
                    <p className="text-slate-100 font-medium leading-relaxed">
                      {detail.hallOfFame?.champion
                        ? `البطل المتوّج هو ${detail.hallOfFame.champion.name}! `
                        : ""}
                      لو ملعبتش أو مكمّلتش المرة دي، شدّ حيلك في الألعاب دلوقتي واستعد للبطولة الجاية عشان تكون على منصة التتويج.
                    </p>
                  </div>
                )}
                {t.status === "registration_open" && detail.myRegistration && (
                  <span className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#16A36A] text-white text-xs font-black shadow-sm">
                    <CheckCircle2 className="h-4 w-4" /> تم تسجيلك بنجاح ·{" "}
                    {formatTimeLeft(t.registrationClosesAt)}
                  </span>
                )}
                {t.status === "qualifiers" &&
                  detail.myRegistration &&
                  !detail.myRegistration.qualifierCompleted && (
                    <Button
                      disabled={busyAction || isBreakNow}
                      onClick={() => void handleStartAttempt("qualifier", t.id)}
                      className="bg-[#1746E8] hover:bg-[#1238c2] text-white font-black rounded-xl h-11 px-6 gap-2 shadow-md cursor-pointer disabled:opacity-60"
                    >
                      <Play className="h-4 w-4" />{" "}
                      {isBreakNow && rp ? (
                        <>
                          بتفتح بعد <StartCountdown targetIso={rp.opensAt} compact doneLabel="الآن" />
                        </>
                      ) : (
                        "ابدأ التصفيات الآن"
                      )}
                    </Button>
                  )}
                {t.status === "qualifiers" && detail.myRegistration?.qualifierCompleted && (
                  <span className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/10 border border-white/15 text-white text-xs font-bold">
                    <CheckCircle2 className="h-4 w-4 text-[#16A36A]" /> تم تسليم تصفياتك (
                    {detail.myRegistration.qualifierScore} نقطة) — بانتظار الترتيب
                  </span>
                )}
                {myMatch && (
                  <Button
                    disabled={busyAction || isBreakNow}
                    onClick={() => setVsMatch(myMatch)}
                    className="bg-[#FF7816] hover:bg-[#e5680f] text-white font-black rounded-xl h-11 px-6 gap-2 shadow-md cursor-pointer disabled:opacity-60"
                  >
                    <Swords className="h-4 w-4" />{" "}
                    {isBreakNow && rp ? (
                      <>
                        استعد لمواجهتك · <StartCountdown targetIso={rp.opensAt} compact doneLabel="الآن" />
                      </>
                    ) : (
                      `ادخل مواجهتك في ${myMatch.roundNameAr}`
                    )}
                  </Button>
                )}
                {!myMatch && myByeInActiveRound && t.status === "knockout" && (
                  <div className="w-full rounded-2xl bg-[#F4B740]/15 border border-[#F4B740]/45 px-4 py-3 text-xs space-y-1">
                    <div className="flex items-center gap-1.5 text-[#F4B740] font-black">
                      <Crown className="h-4 w-4 shrink-0" />
                      مبروك! تأهلت مباشرة للدور اللي جاي (BYE)
                    </div>
                    <p className="text-slate-100 font-medium leading-relaxed">
                      ترتيبك في التصفيات من الأوائل، فعدّيت {myByeInActiveRound.roundNameAr} من غير مباراة. أول ما باقي المباريات تخلص، هتفتح لك استراحة دقيقة واحدة وبعدها مواجهتك القادمة تلقائي!
                    </p>
                  </div>
                )}
                {!myMatch && !myByeInActiveRound && myDoneMatchInActiveRound && t.status === "knockout" && (
                  <div className="w-full rounded-2xl bg-[#16A36A]/15 border border-[#16A36A]/40 px-4 py-3 text-xs space-y-1">
                    <div className="flex items-center gap-1.5 text-[#4ADE80] font-black">
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      خلّصت مواجهتك في {myDoneMatchInActiveRound.roundNameAr} بنجاح!
                    </div>
                    <p className="text-slate-100 font-medium leading-relaxed">
                      نتيجتك محفوظة — مستنيين خصمك أو باقي مباريات الجولة تخلص، والصفحة بتتحدث لحظياً لوحدها من غير refresh.
                    </p>
                  </div>
                )}
                {!myMatch &&
                  !myByeInActiveRound &&
                  !myDoneMatchInActiveRound &&
                  !detail.myRegistration &&
                  (t.status === "qualifiers" || t.status === "knockout") && (
                    <span className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/10 border border-white/15 text-slate-200 text-xs font-bold">
                      <Users className="h-4 w-4 text-[#F4B740]" /> أنت بتتابع البطولة (مش مسجّل) — التحديث شغال لحظياً
                    </span>
                  )}
                {!myMatch &&
                  !myByeInActiveRound &&
                  !myDoneMatchInActiveRound &&
                  detail.myRegistration?.eliminatedRound &&
                  t.status === "knockout" && (
                    <span className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/10 border border-white/15 text-slate-200 text-xs font-bold">
                      <AlertCircle className="h-4 w-4 text-[#F4B740]" /> خرجت بشرف — تقدر تتابع النتائج لايف وتراجع أخطاءك
                    </span>
                  )}
                {canReviewQualifiers && (
                  <Button
                    disabled={loadingReview}
                    onClick={() => void handleOpenReview(t.id, "qualifier")}
                    variant="outline"
                    className="bg-white/10 hover:bg-white/20 border-white/25 text-white font-bold rounded-xl h-11 px-4 gap-2 cursor-pointer"
                  >
                    {loadingReview ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <BookOpen className="h-4 w-4 text-[#F4B740]" />
                    )}
                    مراجعة أخطاء التصفيات
                  </Button>
                )}
              </div>
            </div>

            {/* 3D Trophy Showcase */}
            <div className="hidden sm:flex flex-col items-center justify-center shrink-0">
              <div className="h-32 w-32 rounded-2xl bg-[#081128] border border-[#F4B740]/35 overflow-hidden shadow-lg">
                <img
                  src="/images/tournaments/champions-trophy.webp"
                  alt="كأس البطولة"
                  className="h-full w-full object-cover"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Podium if Completed */}
        {detail.hallOfFame && (
          <div className="rounded-2xl border border-[#F4B740]/40 bg-[#0B1736] text-white p-4 sm:p-5 space-y-3 shadow-md">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-black text-[#F4B740]">
                <Sparkles className="h-4 w-4" />
                <span>منصة التتويج الرسمية — اضغط على أي بطل لعرض وتحميل شهادته!</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  fireVictoryConfetti();
                  playVictorySound(true, "zagharouta");
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#F4B740]/15 hover:bg-[#F4B740]/25 border border-[#F4B740]/45 px-3 py-1.5 text-[11px] font-black text-[#F4B740] cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                تشغيل الزغاريد والاحتفال 🎉
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-center">
              <button
                type="button"
                disabled={!detail.hallOfFame.runnerUp}
                onClick={() =>
                  detail.hallOfFame?.runnerUp &&
                  setCertData({
                    studentName: detail.hallOfFame.runnerUp.name,
                    rank: 2,
                    tournamentTitle: t.title,
                    rewardTitle: t.rewardTitle,
                    totalParticipants: t.registeredCount || 95,
                    crownedAt: detail.hallOfFame.crownedAt,
                  })
                }
                className="rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 p-3 flex flex-col items-center justify-center cursor-pointer disabled:opacity-60"
              >
                <Medal className="h-6 w-6 text-slate-300" />
                <div className="text-[11px] font-bold text-slate-300 mt-1">الوصيف</div>
                <div className="text-xs font-black truncate max-w-full mt-0.5">
                  {detail.hallOfFame.runnerUp?.name ?? "—"}
                </div>
                {detail.hallOfFame.runnerUp && (
                  <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] font-black text-slate-200">
                    شهادة المركز الثاني 🏅
                  </span>
                )}
              </button>
              <button
                type="button"
                disabled={!detail.hallOfFame.champion}
                onClick={() =>
                  detail.hallOfFame?.champion &&
                  setCertData({
                    studentName: detail.hallOfFame.champion.name,
                    rank: 1,
                    tournamentTitle: t.title,
                    rewardTitle: t.rewardTitle,
                    totalParticipants: t.registeredCount || 95,
                    crownedAt: detail.hallOfFame.crownedAt,
                  })
                }
                className="rounded-xl bg-[#F4B740]/15 hover:bg-[#F4B740]/25 border border-[#F4B740]/55 p-3 flex flex-col items-center justify-center shadow-inner cursor-pointer disabled:opacity-60"
              >
                <Crown className="h-7 w-7 text-[#F4B740]" />
                <div className="text-[11px] font-black text-[#F4B740] mt-1">البطل</div>
                <div className="text-sm font-black truncate max-w-full mt-0.5">
                  {detail.hallOfFame.champion?.name ?? "—"}
                </div>
                {detail.hallOfFame.champion && (
                  <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-[#F4B740] px-2.5 py-0.5 text-[10px] font-black text-[#0B1736]">
                    تحميل شهادة البطل 🏆
                  </span>
                )}
              </button>
              <button
                type="button"
                disabled={!detail.hallOfFame.thirdPlace}
                onClick={() =>
                  detail.hallOfFame?.thirdPlace &&
                  setCertData({
                    studentName: detail.hallOfFame.thirdPlace.name,
                    rank: 3,
                    tournamentTitle: t.title,
                    rewardTitle: t.rewardTitle,
                    totalParticipants: t.registeredCount || 95,
                    crownedAt: detail.hallOfFame.crownedAt,
                  })
                }
                className="rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 p-3 flex flex-col items-center justify-center cursor-pointer disabled:opacity-60"
              >
                <Award className="h-6 w-6 text-[#FF7816]" />
                <div className="text-[11px] font-bold text-slate-300 mt-1">المركز الثالث</div>
                <div className="text-xs font-black truncate max-w-full mt-0.5">
                  {detail.hallOfFame.thirdPlace?.name ?? "—"}
                </div>
                {detail.hallOfFame.thirdPlace && (
                  <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] font-black text-amber-300">
                    شهادة المركز الثالث 🏅
                  </span>
                )}
              </button>
            </div>
          </div>
        )}

        <ChampionshipCertificateModal data={certData} onClose={() => setCertData(null)} />

        {/* Stage Tabs */}
        <div className="flex flex-wrap gap-1.5 bg-slate-100 dark:bg-slate-800/70 p-1.5 rounded-2xl">
          {detail.rounds.map((r) => (
            <button
              key={r.roundCode}
              type="button"
              onClick={() => setDetailRoundTab(r.roundCode)}
              className={`px-3.5 py-2 rounded-xl text-xs font-black transition cursor-pointer ${
                detailRoundTab === r.roundCode
                  ? "bg-[#1746E8] text-white shadow-sm"
                  : "text-muted-foreground hover:bg-background"
              }`}
            >
              {r.roundCode === "qualifiers" && detail.groups && detail.groups.length > 1
                ? "دور المجموعات"
                : r.roundNameAr}
            </button>
          ))}
        </div>

        {/* Interactive Live Group Stage Room + Qualifiers Leaderboard */}
        {detailRoundTab === "qualifiers" && detail.groups && detail.groups.length > 1 ? (
          (() => {
            const myG = detail.myRegistration?.groupNumber ?? null;
            const activeGNum = selectedGroupNum ?? myG ?? detail.groups[0].groupNumber;
            const activeGroup =
              detail.groups.find((g) => g.groupNumber === activeGNum) ?? detail.groups[0];
            return (
              <div className="space-y-3">
                {/* Group Switcher Pills */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {detail.groups.map((g) => {
                    const isMine = myG === g.groupNumber;
                    const isSel = activeGroup.groupNumber === g.groupNumber;
                    return (
                      <button
                        key={g.groupNumber}
                        type="button"
                        onClick={() => setSelectedGroupNum(g.groupNumber)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-black transition cursor-pointer flex items-center gap-1.5 ${
                          isSel
                            ? "bg-[#0B1736] text-[#F4B740] border border-[#F4B740]/50 shadow-xs"
                            : "bg-card border border-border text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        <span>{isMine ? `مجموعتي (${g.groupNumber})` : g.labelAr}</span>
                        <span className="text-[10px] opacity-80 tabular-nums">
                          {g.completedCount}/{g.membersCount}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Group Arena Header */}
                <div className="rounded-2xl border border-[#1746E8]/25 bg-card p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="space-y-0.5">
                    <div className="font-black text-sm text-foreground flex items-center gap-2">
                      <span>{activeGroup.labelAr}</span>
                      {myG === activeGroup.groupNumber && (
                        <span className="px-2 py-0.5 rounded-full bg-[#1746E8]/10 text-[#1746E8] text-[10px] font-black">
                          أنت هنا
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] font-semibold text-muted-foreground">
                      يتأهل أول <strong className="text-[#16A36A]">{activeGroup.advanceCount}</strong> طلاب من هذه المجموعة مباشرة لدور الـ 16
                    </p>
                  </div>
                  <div className="flex items-center gap-3 font-bold tabular-nums text-[11px]">
                    <span className="text-[#1746E8]">بدأوا: {activeGroup.startedCount}</span>
                    <span className="text-[#16A36A]">أتموا: {activeGroup.completedCount} / {activeGroup.membersCount}</span>
                  </div>
                </div>

                {/* Live Standings inside Group */}
                <div className="rounded-2xl border border-border bg-card overflow-hidden shadow-xs divide-y divide-border">
                  {activeGroup.standings.map((row) => {
                    const isMe = detail.myRegistration?.studentId === row.studentId;
                    const isZone = row.inQualifyingZone;
                    const isChase = !isZone && row.groupRank <= activeGroup.advanceCount + 2 && (row.completed || row.answeredCount > 0);
                    const pct =
                      row.totalQuestions > 0
                        ? Math.min(100, Math.round((row.answeredCount / row.totalQuestions) * 100))
                        : 0;
                    return (
                      <div
                        key={row.studentId}
                        className={`p-3 flex items-center justify-between gap-3 text-xs transition-colors ${
                          isZone
                            ? "bg-[#16A36A]/6"
                            : isMe
                              ? "bg-[#1746E8]/5"
                              : ""
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <span
                            className={`h-7 w-7 rounded-lg font-black grid place-items-center shrink-0 tabular-nums ${
                              isZone
                                ? "bg-[#16A36A] text-white"
                                : isChase
                                  ? "bg-[#FF7816]/15 text-[#FF7816]"
                                  : "bg-muted text-muted-foreground"
                            }`}
                          >
                            {row.groupRank}
                          </span>
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className={`font-extrabold truncate ${isMe ? "text-[#1746E8]" : ""}`}>
                                {row.name}
                              </span>
                              {isZone && (
                                <span className="px-2 py-0.5 rounded-full bg-[#16A36A]/15 text-[#16A36A] text-[10px] font-black shrink-0">
                                  منطقة التأهل
                                </span>
                              )}
                              {isChase && (
                                <span className="px-2 py-0.5 rounded-full bg-[#FF7816]/15 text-[#FF7816] text-[10px] font-black shrink-0">
                                  قريب جداً
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2">
                              <div className="w-24 h-1.5 rounded-full bg-muted overflow-hidden">
                                <div
                                  className={`h-full transition-all duration-300 ${isZone ? "bg-[#16A36A]" : "bg-[#1746E8]"}`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                              <span className="text-[10px] font-bold text-muted-foreground tabular-nums">
                                {row.completed
                                  ? `أتم الحل (${row.correctCount} صح)`
                                  : row.started
                                    ? `يحل الآن ${row.answeredCount}/${row.totalQuestions}`
                                    : "لم يبدأ بعد"}
                              </span>
                            </div>
                          </div>
                        </div>
                        <div className="text-left shrink-0 tabular-nums">
                          <div className="text-sm font-black text-[#1746E8]">{row.score} ن</div>
                          {row.timeMs > 0 && (
                            <div className="text-[10px] font-bold text-muted-foreground">
                              {Math.round(row.timeMs / 1000)}ث
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()
        ) : detailRoundTab === "qualifiers" && (
          <div className="rounded-2xl border border-border bg-card overflow-hidden shadow-xs">
            {detail.qualifiersLeaderboard.length === 0 ? (
              <div className="p-8 text-center text-sm font-bold text-muted-foreground">
                لم يُسلّم أي طالب محاولة التصفيات بعد.
              </div>
            ) : (
              <div className="divide-y divide-border">
                {detail.qualifiersLeaderboard.map((row) => (
                  <div
                    key={row.studentId}
                    className="p-3.5 flex items-center justify-between gap-2 text-xs hover:bg-muted/30 transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`h-7 w-7 rounded-lg font-black grid place-items-center shrink-0 tabular-nums ${
                          row.qualified
                            ? "bg-[#16A36A]/15 text-[#16A36A]"
                            : "bg-muted text-muted-foreground"
                        }`}
                      >
                        {row.rank}
                      </span>
                      <span className="font-extrabold truncate">{row.name}</span>
                      {row.qualified && (
                        <span className="px-2 py-0.5 rounded-full bg-[#16A36A]/12 text-[#16A36A] border border-[#16A36A]/25 text-[10px] font-black shrink-0">
                          متأهل
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0 font-bold tabular-nums">
                      <span className="text-muted-foreground">{row.correctCount} صح</span>
                      <span className="text-muted-foreground hidden sm:inline">
                        {Math.round(row.timeMs / 1000)}ث
                      </span>
                      <span className="text-[#1746E8] font-black">{row.score} ن</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Knockout Matches */}
        {detailRoundTab !== "qualifiers" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {roundMatches.map((m) => {
              const roundObj = detail.rounds.find((r) => r.roundCode === m.roundCode);
              const canReviewMatch =
                m.isMyMatch && roundObj?.status === "completed" && m.status === "completed";
              return (
                <div
                  key={m.id}
                  className={`rounded-2xl border p-4 space-y-2.5 bg-card shadow-xs ${
                    m.isMyMatch
                      ? "border-[#1746E8] ring-2 ring-[#1746E8]/15"
                      : "border-border"
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px] font-bold text-muted-foreground">
                    <span>مباراة #{m.matchOrder + 1}</span>
                    {m.winReason && (
                      <span className="text-[#16A36A] font-black">
                        {WIN_REASON_AR[m.winReason] ?? m.winReason}
                      </span>
                    )}
                  </div>
                  {[m.player1, m.player2].map((p, idx) => {
                    const isWin = p && m.winnerId === p.id;
                    return (
                      <div
                        key={idx}
                        className={`rounded-xl px-3 py-2.5 flex items-center justify-between gap-2 text-xs ${
                          isWin
                            ? "bg-[#16A36A]/10 border border-[#16A36A]/35 font-black"
                            : "bg-muted/40 border border-transparent font-bold"
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {p?.seed && (
                            <span className="text-[10px] text-muted-foreground tabular-nums">
                              #{p.seed}
                            </span>
                          )}
                          <span className="truncate">{p?.name ?? "BYE"}</span>
                          {isWin && (
                            <CheckCircle2 className="h-3.5 w-3.5 text-[#16A36A] shrink-0" />
                          )}
                        </div>
                        <span className="tabular-nums shrink-0">{p?.score ?? "—"}</span>
                      </div>
                    );
                  })}
                  {m.isMyMatch &&
                    m.status !== "completed" &&
                    m.status !== "void" &&
                    !m.myPlayed && (
                      <Button
                        size="sm"
                        disabled={Boolean(m.opensAt && new Date(m.opensAt).getTime() > Date.now())}
                        onClick={() => setVsMatch(m)}
                        className="w-full bg-[#FF7816] hover:bg-[#e5680f] text-white font-black rounded-xl gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        <Swords className="h-3.5 w-3.5" />
                        {m.opensAt && new Date(m.opensAt).getTime() > Date.now() ? (
                          <>
                            استعد · <StartCountdown targetIso={m.opensAt} compact doneLabel="الآن" />
                          </>
                        ) : (
                          "افتح شاشة المواجهة"
                        )}
                      </Button>
                    )}
                  {canReviewMatch && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={loadingReview}
                      onClick={() => void handleOpenReview(t.id, "match", m.id)}
                      className="w-full rounded-xl gap-1.5 border-[#1746E8]/30 text-[#1746E8] font-bold cursor-pointer"
                    >
                      <BookOpen className="h-3.5 w-3.5" />
                      مراجعة أخطاء المباراة
                    </Button>
                  )}
                  {!m.isMyMatch && m.player1 && m.player2 && m.status !== "void" && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setSpectateMatchId(m.id)}
                      className="w-full rounded-xl gap-1.5 border-[#0B1736]/30 bg-[#0B1736]/5 hover:bg-[#0B1736] hover:text-[#F4B740] text-[#0B1736] dark:text-[#F4B740] dark:border-[#F4B740]/35 font-black cursor-pointer"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      {m.status === "completed" ? "شاهد تفاصيل المواجهة" : "اتفرج لايف"}
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        )}
        <LiveSpectatorModal
          endpoint={
            spectateMatchId !== null
              ? `/api/learning/tournaments/matches/${spectateMatchId}/spectate`
              : null
          }
          fetcher={studentApi}
          onClose={() => setSpectateMatchId(null)}
        />
      </div>
    );
  }

  // ── 5. MAIN HUB (List + Hall of Fame) ────────────────────────────────────
  return (
    <div className="max-w-3xl mx-auto p-3 sm:p-4 space-y-4" dir="rtl">
      <div className="flex items-center justify-between gap-2">
        <Button
          variant="ghost"
          size="sm"
          onClick={onBack}
          className="gap-1.5 font-extrabold text-[#1746E8] cursor-pointer"
        >
          <ArrowRight className="h-4 w-4" /> الألعاب
        </Button>
        <span className="text-xs font-bold text-muted-foreground">موسم التنافس الرسمي</span>
      </div>

      {/* Sculpted Arena Hero Header */}
      <div className="rounded-3xl bg-[#0B1736] border border-[#F4B740]/30 text-white p-5 flex items-center justify-between gap-4 shadow-lg">
        <div className="space-y-1.5 min-w-0">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#F4B740]/15 border border-[#F4B740]/30 text-[#F4B740] text-[10px] font-black">
            <Trophy className="h-3 w-3" />
            البطولات الدورية الرسمية
          </div>
          <h1 className="text-xl sm:text-2xl font-black text-white">ساحة الأبطال</h1>
          <p className="text-xs font-medium text-slate-300">
            تصفيات عادلة بدون تكرار أسئلة، مواجهات إقصائية 8 / 16، وتقرير تعليمي بعد كل جولة
          </p>
        </div>
        <div className="h-20 w-20 sm:h-24 sm:w-24 rounded-2xl bg-[#081128] border border-[#F4B740]/35 overflow-hidden shrink-0 shadow-md">
          <img
            src="/images/tournaments/champions-trophy.webp"
            alt="كأس ساحة الأبطال"
            className="h-full w-full object-cover"
          />
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="grid grid-cols-2 gap-1.5 bg-slate-100 dark:bg-slate-800/70 p-1 rounded-2xl">
        <button
          type="button"
          onClick={() => setTab("list")}
          className={`inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-black transition cursor-pointer ${
            tab === "list" ? "bg-[#1746E8] text-white shadow-sm" : "text-muted-foreground"
          }`}
        >
          <Trophy className="h-3.5 w-3.5" />
          البطولات الحالية
        </button>
        <button
          type="button"
          onClick={() => setTab("hof")}
          className={`inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-black transition cursor-pointer ${
            tab === "hof"
              ? "bg-[#0B1736] text-[#F4B740] shadow-sm"
              : "text-muted-foreground"
          }`}
        >
          <Crown className="h-3.5 w-3.5" />
          قاعة الأبطال
        </button>
      </div>

      {loading && (
        <div className="py-12 grid place-items-center text-muted-foreground">
          <Loader2 className="h-7 w-7 animate-spin text-[#1746E8]" />
        </div>
      )}

      {!loading && tab === "list" && (
        <div className="space-y-3">
          {tournaments.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-border bg-card p-10 text-center space-y-3 shadow-xs">
              <div className="h-20 w-20 mx-auto rounded-2xl bg-[#0B1736] border border-[#F4B740]/30 overflow-hidden shadow-md">
                <img
                  src="/images/tournaments/arena-crest.webp"
                  alt=""
                  className="h-full w-full object-cover"
                />
              </div>
              <p className="text-sm font-black text-foreground">لا توجد بطولات مفتوحة حالياً</p>
              <p className="text-xs font-medium text-muted-foreground max-w-xs mx-auto">
                فور إعلان د. محمود عن بطولة جديدة، سيصلك إشعار فوري للتسجيل قبل غلق الباب
              </p>
            </div>
          ) : (
            tournaments.map((t) => {
              const fmt = FORMAT_META[t.format] || FORMAT_META.classic;
              const FmtIcon = fmt.icon;
              const st = STATUS_LABEL[t.status] || {
                label: t.status,
                cls: "bg-muted text-foreground",
              };
              return (
                <button
                  type="button"
                  key={t.id}
                  onClick={() => setSelectedId(t.id)}
                  className="w-full text-right rounded-2xl border border-border hover:border-[#1746E8] bg-card p-4 space-y-3 shadow-xs hover:shadow-md transition-all cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black border ${fmt.color}`}
                        >
                          <FmtIcon className="h-3 w-3" />
                          {fmt.label}
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${st.cls}`}>
                          {st.label}
                        </span>
                      </div>
                      <h3 className="text-base font-black text-foreground truncate">{t.title}</h3>
                    </div>
                    <div className="h-12 w-12 rounded-xl bg-[#0B1736] border border-[#F4B740]/35 overflow-hidden shrink-0 shadow-sm">
                      <img
                        src="/images/tournaments/arena-crest.webp"
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    </div>
                  </div>

                  {/* Clear Scope & Stakes Strip on Card */}
                  <div className="rounded-xl bg-muted/50 border border-border/70 px-3 py-2 space-y-1 text-xs">
                    <div className="flex items-center gap-1.5 font-extrabold text-foreground truncate">
                      <BookOpen className="h-3.5 w-3.5 text-[#1746E8] shrink-0" />
                      <span className="truncate">{formatTournamentScopeAr(t)}</span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-muted-foreground tabular-nums">
                      <span className="inline-flex items-center gap-1 text-amber-700 dark:text-[#F4B740]">
                        <Medal className="h-3 w-3" /> {t.rewardTitle}
                      </span>
                      <span>
                        {t.questionsPerRound} سؤال · {t.perQuestionSec}ث
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-muted-foreground border-t border-border/60 pt-2.5 tabular-nums">
                    <span>
                      {t.registeredCount} مسجّل · {t.bracketSize} متأهل
                      {t.status === "registration_open" || t.status === "registration_closed" ? (
                        <>
                          {" · تبدأ بعد "}
                          <span className="text-[#FF7816]">
                            <StartCountdown targetIso={t.startsAt} compact />
                          </span>
                        </>
                      ) : t.status === "completed" ? (
                        <span className="text-amber-700 dark:text-[#F4B740]"> · انتهت البطولة</span>
                      ) : null}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[#1746E8] font-black">
                      {t.status === "completed" ? (
                        <>
                          <Crown className="h-3.5 w-3.5 text-[#F4B740]" />
                          شوف الأبطال والنتائج
                        </>
                      ) : t.myRegistration ? (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5 text-[#16A36A]" />
                          مسجّل — عرض التفاصيل
                        </>
                      ) : (
                        <>
                          <Sparkles className="h-3.5 w-3.5 text-[#FF7816]" />
                          افتح البطولة
                          <ChevronLeft className="h-3.5 w-3.5" />
                        </>
                      )}
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      )}

      {!loading && tab === "hof" && (
        <div className="space-y-3">
          {hof.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-border bg-card p-10 text-center space-y-3 shadow-xs">
              <div className="h-20 w-20 mx-auto rounded-2xl bg-[#0B1736] border border-[#F4B740]/35 overflow-hidden shadow-md">
                <img
                  src="/images/tournaments/champions-trophy.webp"
                  alt=""
                  className="h-full w-full object-cover"
                />
              </div>
              <p className="text-sm font-black text-foreground">قاعة الأبطال في انتظار أول بطل</p>
              <p className="text-xs font-medium text-muted-foreground">
                هنا تُخلَّد أسماء أبطال المنصة في كل بطولة دورية
              </p>
            </div>
          ) : (
            hof.map((entry) => (
              <div
                key={entry.id}
                className="rounded-3xl bg-[#0B1736] border border-[#F4B740]/30 text-white p-5 space-y-4 shadow-lg"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="inline-flex items-center gap-1 text-[11px] font-bold text-[#F4B740]">
                      <Crown className="h-3.5 w-3.5" />
                      {entry.championTitle}
                    </div>
                    <h3 className="text-base font-black truncate mt-0.5">{entry.tournamentTitle}</h3>
                  </div>
                  <div className="h-12 w-12 rounded-xl bg-[#081128] border border-[#F4B740]/35 overflow-hidden shrink-0">
                    <img
                      src="/images/tournaments/champions-trophy.webp"
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2.5 text-center">
                  <div className="rounded-xl bg-white/5 border border-white/10 p-2.5 flex flex-col items-center">
                    <Medal className="h-4 w-4 text-slate-300 mb-1" />
                    <div className="text-[10px] text-slate-300 font-bold">الوصيف</div>
                    <div className="text-xs font-black truncate max-w-full mt-0.5">
                      {entry.runnerUp?.name ?? "—"}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#F4B740]/15 border border-[#F4B740]/45 p-2.5 flex flex-col items-center shadow-inner">
                    <Crown className="h-4 w-4 text-[#F4B740] mb-1" />
                    <div className="text-[10px] text-[#F4B740] font-black">البطل</div>
                    <div className="text-xs font-black truncate max-w-full mt-0.5">
                      {entry.champion?.name ?? "—"}
                    </div>
                  </div>
                  <div className="rounded-xl bg-white/5 border border-white/10 p-2.5 flex flex-col items-center">
                    <Award className="h-4 w-4 text-[#FF7816] mb-1" />
                    <div className="text-[10px] text-slate-300 font-bold">الثالث</div>
                    <div className="text-xs font-black truncate max-w-full mt-0.5">
                      {entry.thirdPlace?.name ?? "—"}
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
