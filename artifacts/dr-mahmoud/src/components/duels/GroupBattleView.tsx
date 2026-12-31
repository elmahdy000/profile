import { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  Loader2,
  Play,
  Share2,
  Sparkles,
  Trophy,
  Users,
  X,
  XCircle,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { studentApi } from "@/components/kholasa/kholasa-api";
import { BidiStatement, BilingualTextBlock } from "@/components/kholasa/BidiStatement";
import { FormattedDuelOption, FormattedDuelPrompt } from "./FormattedDuelQuestion";
import { isTrustedUserEvent, useExamAntiCheat } from "@/components/security/ExamAntiCheat";
import { isPrimarilyEnglish } from "@/components/kholasa/kholasa-speech";
import {
  fireVictoryConfetti,
  playCorrectSound,
  playTickSound,
  playVictorySound,
  playWrongSound,
} from "./duelEffects";
import type { SanitizedDuelQuestion } from "./types";

export interface GroupStandingItem {
  rank: number;
  studentId: number;
  name: string;
  avatarUrl: string | null;
  score: number;
  correctCount: number;
  currentIndex: number;
  totalTimeMs: number;
  finished: boolean;
  isMe: boolean;
  isHost: boolean;
}

interface GroupBattleStateResponse {
  duelId: number;
  status: "pending" | "active" | "completed" | "cancelled" | "expired";
  roomCode: string;
  scopeLabel: string;
  scopeDetails?: Array<{ unit: string; lessons: string[] }>;
  questionTypesSummary?: string;
  subject: string;
  track: "ar" | "en";
  unit: string;
  lesson: string;
  totalQuestions: number;
  perQuestionSec: number;
  maxPlayers: number;
  startedAt: string | null;
  serverNow: string;
  isHost: boolean;
  hostStudentId: number;
  winnerId: number | null;
  rematchDuelId?: number | null;
  me: {
    studentId: number;
    currentIndex: number;
    score: number;
    correctCount: number;
    totalTimeMs: number;
    finished: boolean;
    questionStartedAt?: string | null;
  };
  standings: GroupStandingItem[];
  questions: SanitizedDuelQuestion[];
  myReview: Array<{
    displayIndex: number;
    prompt: string;
    isCorrect: boolean;
    yourAnswerText: string;
    correctAnswerText: string;
    explanation: string | null;
  }>;
}

interface GroupAnswerResponse {
  isCorrect: boolean;
  timedOut: boolean;
  pointsAwarded: number;
  speedBonus: number;
  correctDisplayIndex: number | null;
  explanation: string | null;
  currentIndex: number;
  score: number;
  correctCount: number;
  finished: boolean;
  standings: GroupStandingItem[];
}

const AR_LETTERS = ["أ", "ب", "ج", "د", "هـ", "و"];
const EN_LETTERS = ["A", "B", "C", "D", "E", "F"];

function InitialsAvatar({ name, avatarUrl, highlight }: { name: string; avatarUrl: string | null; highlight?: boolean }) {
  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={name}
        className={`h-8 w-8 rounded-full object-cover shrink-0 border-2 ${
          highlight ? "border-[#2563EB]" : "border-border"
        }`}
      />
    );
  }
  const parts = String(name || "ط").trim().split(/\s+/);
  const initials = parts.length >= 2 ? `${parts[0][0]}${parts[1][0]}` : parts[0].slice(0, 2);
  return (
    <div
      className={`h-8 w-8 rounded-full shrink-0 grid place-items-center text-[11px] font-black ${
        highlight
          ? "bg-[#2563EB] text-white"
          : "bg-muted text-foreground/80 border border-border"
      }`}
    >
      {initials}
    </div>
  );
}

interface GroupBattleViewProps {
  duelId: number;
  wsSignal: number; // Increments whenever WS receives a group event for this room
  onExit: () => void;
  onSwitchDuel?: (newDuelId: number) => void;
  readOnlyHistory?: boolean;
  guestToken?: string | null;
}

export function GroupBattleView({
  duelId,
  wsSignal,
  onExit,
  onSwitchDuel,
  readOnlyHistory,
  guestToken,
}: GroupBattleViewProps) {
  const { toast } = useToast();
  const groupApi = useCallback(
    async <T,>(url: string, init?: RequestInit): Promise<T> => {
      if (!guestToken) return studentApi<T>(url, init);
      const res = await fetch(url, {
        credentials: "include",
        ...init,
        headers: {
          "Content-Type": "application/json",
          "x-student-token": guestToken,
          ...(init?.headers ?? {}),
        },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "حدث خطأ غير متوقع");
      return data as T;
    },
    [guestToken],
  );
  const [state, setState] = useState<GroupBattleStateResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [rematching, setRematching] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Synchronized 3..2..1 countdown before Q1
  const [countdownSec, setCountdownSec] = useState(0);
  // Per-question fast countdown timer
  const [qSecondsLeft, setQSecondsLeft] = useState(20);
  // Brief live moving leaderboard interstitial after each question
  const [interstitial, setInterstitial] = useState<{
    isCorrect: boolean;
    timedOut: boolean;
    pointsAwarded: number;
    standings: GroupStandingItem[];
    nextIndex: number;
    finished: boolean;
  } | null>(null);
  // Matching question selection state
  const [activeLeftIdx, setActiveLeftIdx] = useState<number | null>(null);
  const [matchingMap, setMatchingMap] = useState<Record<number, number>>({});
  const celebratedRef = useRef(false);
  const autoTimedOutIndexRef = useRef<number | null>(null);
  const timerSyncedIndexRef = useRef<number | null>(null);

  const fetchState = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const data = await groupApi<GroupBattleStateResponse>(`/api/learning/duels/group/${duelId}/state`);
        if (!readOnlyHistory && data.rematchDuelId && data.rematchDuelId !== duelId && onSwitchDuel) {
          toast({
            title: "جولة تانية فتحت بنفس المجموعة!",
            description: "دخلناك تلقائيًا في الجولة الجديدة بأسئلة جديدة.",
          });
          onSwitchDuel(data.rematchDuelId);
          return;
        }
        setState((prev) => {
          // Trigger synchronized 3..2..1 countdown on first transition to active
          if (data.status === "active" && data.startedAt && !data.me.finished && prev?.status !== "active") {
            const serverNowMs = new Date(data.serverNow).getTime();
            const startMs = new Date(data.startedAt).getTime();
            const diff = Math.ceil((startMs - serverNowMs) / 1000);
            if (diff > 0) setCountdownSec(Math.min(5, diff));
          }
          return data;
        });
        if (data.status === "completed" || data.me.finished) {
          const myRow = data.standings.find((s) => s.isMe);
          if (!celebratedRef.current && myRow && myRow.rank <= 3) {
            celebratedRef.current = true;
            fireVictoryConfetti();
            const played = playVictorySound();
            window.dispatchEvent(
              new CustomEvent("edu:celebrate", {
                detail:
                  played === "siuuu"
                    ? {
                        title: "SIUUU! مبروك يا بطل ⚽",
                        message: `مركز ${myRow.rank} في البطولة الجماعية — إيدو بيحتفل معاك!`,
                        tone: "siuuu",
                      }
                    : {
                        title: "لولولولولوي! مبروك يا بطل 🎉",
                        message: `مركز ${myRow.rank} في البطولة الجماعية — إيدو بيزغرّطلك!`,
                        tone: "zagharouta",
                      },
              }),
            );
          }
        }
      } catch (err) {
        if (!silent) {
          toast({
            title: "تعذر تحميل غرفة البطولة",
            description: err instanceof Error ? err.message : "حاول تاني",
            variant: "destructive",
          });
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [duelId, onSwitchDuel, toast],
  );

  // Reset per-round local state whenever we switch to a new Rematch duelId
  useEffect(() => {
    celebratedRef.current = false;
    autoTimedOutIndexRef.current = null;
    setInterstitial(null);
    setCountdownSec(0);
    setActiveLeftIdx(null);
    setMatchingMap({});
    setState(null);
    void fetchState(false);
  }, [duelId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Refresh on WS signal
  useEffect(() => {
    if (wsSignal > 0) {
      void fetchState(true);
    }
  }, [wsSignal]); // eslint-disable-line react-hooks/exhaustive-deps

  // Smooth polling for lobby players & live standings updates
  useEffect(() => {
    if (!state) return;
    if (state.status === "cancelled" || state.status === "expired") return;
    const intervalMs = state.status === "pending" ? 2500 : state.me.finished ? 3000 : 4000;
    const t = window.setInterval(() => {
      void fetchState(true);
    }, intervalMs);
    return () => clearInterval(t);
  }, [state?.status, state?.me.finished, fetchState]);

  // 3..2..1 Countdown tick
  useEffect(() => {
    if (countdownSec <= 0) return;
    playTickSound();
    const t = window.setTimeout(() => setCountdownSec((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(t);
  }, [countdownSec]);

  const currentQuestion =
    state && state.status === "active" && !state.me.finished && !interstitial
      ? state.questions[state.me.currentIndex] ?? null
      : null;

  useExamAntiCheat({
    enabled: Boolean(currentQuestion && countdownSec <= 0),
    allowInputTyping: false,
    onViolation: (kind) => {
      if (kind === "copy_attempt" || kind === "devtools_shortcut" || kind === "extension_injected") {
        toast({
          variant: "destructive",
          title: "تنبيه حماية المنافسة",
          description: "ممنوع النسخ أو استخدام إضافات المساعدة أثناء المعركة الجماعية.",
        });
      }
    },
  });

  // Sync per-question countdown from server questionStartedAt so mid-question refresh NEVER resets the clock!
  useEffect(() => {
    if (!state || !currentQuestion || countdownSec > 0 || interstitial) return;
    const perSec = state.perQuestionSec || 20;
    let remaining = perSec;
    if (state.me.questionStartedAt) {
      const serverNowMs = new Date(state.serverNow).getTime();
      const qStartMs = new Date(state.me.questionStartedAt).getTime();
      const elapsedSec = Math.max(0, Math.floor((serverNowMs - qStartMs) / 1000));
      remaining = Math.max(1, perSec - elapsedSec);
    }
    setQSecondsLeft(remaining);
    timerSyncedIndexRef.current = currentQuestion.displayIndex;
    setActiveLeftIdx(null);
    setMatchingMap({});
    autoTimedOutIndexRef.current = null;
  }, [state?.me.currentIndex, state?.perQuestionSec, Boolean(currentQuestion), countdownSec > 0, Boolean(interstitial)]); // eslint-disable-line react-hooks/exhaustive-deps

  const submitAnswer = useCallback(
    async (payload: { selectedOptionIndex?: number; matchingSelection?: number[]; timedOut?: boolean }) => {
      if (!state || !currentQuestion || submitting || countdownSec > 0) return;
      setSubmitting(true);
      try {
        const res = await groupApi<GroupAnswerResponse>(`/api/learning/duels/group/${state.duelId}/answer`, {
          method: "POST",
          body: JSON.stringify({
            displayIndex: currentQuestion.displayIndex,
            ...payload,
          }),
        });
        if (res.isCorrect) {
          playCorrectSound(1);
        } else {
          playWrongSound();
        }
        setState((prev) =>
          prev
            ? {
                ...prev,
                standings: res.standings,
                me: {
                  ...prev.me,
                  currentIndex: res.currentIndex,
                  score: res.score,
                  correctCount: res.correctCount,
                  finished: res.finished,
                  // Reset questionStartedAt on local advance so next question starts at full perQuestionSec!
                  questionStartedAt: null,
                },
              }
            : prev,
        );

        if (res.finished) {
          setInterstitial(null);
          void fetchState(true);
        } else {
          setInterstitial({
            isCorrect: res.isCorrect,
            timedOut: res.timedOut,
            pointsAwarded: res.pointsAwarded,
            standings: res.standings,
            nextIndex: res.currentIndex,
            finished: res.finished,
          });
        }
      } catch (err) {
        toast({
          title: "تعذر إرسال الإجابة",
          description: err instanceof Error ? err.message : "حاول تاني",
          variant: "destructive",
        });
      } finally {
        setSubmitting(false);
      }
    },
    [state, currentQuestion, submitting, countdownSec, fetchState, toast],
  );

  // Per-question fast timer tick + auto-advance on 0
  useEffect(() => {
    if (!state || !currentQuestion || countdownSec > 0 || interstitial || submitting) return;
    if (qSecondsLeft <= 0) {
      if (
        timerSyncedIndexRef.current === currentQuestion.displayIndex &&
        autoTimedOutIndexRef.current !== currentQuestion.displayIndex
      ) {
        autoTimedOutIndexRef.current = currentQuestion.displayIndex;
        void submitAnswer({ timedOut: true });
      }
      return;
    }
    const t = window.setTimeout(() => {
      if (qSecondsLeft <= 4) playTickSound();
      setQSecondsLeft((s) => Math.max(0, s - 1));
    }, 1000);
    return () => clearTimeout(t);
  }, [state, currentQuestion, countdownSec, interstitial, submitting, qSecondsLeft, submitAnswer]);

  // Auto-advance from the Live Moving Standings interstitial after 2.6 seconds
  useEffect(() => {
    if (!interstitial) return;
    const t = window.setTimeout(() => {
      setInterstitial(null);
    }, 2600);
    return () => clearTimeout(t);
  }, [interstitial]);

  const handleStartBattle = async () => {
    if (!state || starting) return;
    setStarting(true);
    try {
      await studentApi(`/api/learning/duels/group/${state.duelId}/start`, { method: "POST" });
      await fetchState(true);
    } catch (err) {
      toast({
        title: "تعذر بدء البطولة",
        description: err instanceof Error ? err.message : "لازم يكون فيه طالبين على الأقل في الغرفة",
        variant: "destructive",
      });
    } finally {
      setStarting(false);
    }
  };

  const handleCancelRoom = async () => {
    if (!state) return;
    try {
      await studentApi(`/api/learning/duels/group/${state.duelId}/cancel`, { method: "POST" });
    } catch {
      // ignore
    }
    onExit();
  };

  const handleRematch = async () => {
    if (!state || rematching) return;
    setRematching(true);
    try {
      const res = await studentApi<{ duelId: number; roomCode: string }>(
        `/api/learning/duels/group/${state.duelId}/rematch`,
        { method: "POST" },
      );
      toast({
        title: "فتحنا جولة تانية بأسئلة جديدة!",
        description: "كل صحابك في الغرفة دخلوا تلقائيًا بدون كتابة كود تاني.",
      });
      if (onSwitchDuel) {
        onSwitchDuel(res.duelId);
      }
    } catch (err) {
      toast({
        title: "تعذر فتح جولة تانية",
        description: err instanceof Error ? err.message : "حاول تاني",
        variant: "destructive",
      });
    } finally {
      setRematching(false);
    }
  };

  const handleShareWhatsApp = () => {
    if (!state) return;
    const guestUrl = `${window.location.origin}/play/${state.roomCode}`;
    const lessonBullets =
      state.scopeDetails && state.scopeDetails.length > 0
        ? state.scopeDetails
            .flatMap((u) => (u.lessons.length > 0 ? u.lessons : [u.unit]))
            .map((name) => `• ${name}`)
            .join("\n")
        : `• ${state.scopeLabel}`;
    const text = [
      `*بطولة جماعية لايف (حتى ${state.maxPlayers} طالب) — مين هيطلع الأول؟*`,
      "",
      `كلنا بنلعب في نفس اللحظة والترتيب بيتحرك لايف بعد كل سؤال على:`,
      lessonBullets,
      "",
      `- عدد الأسئلة: *${state.totalQuestions} أسئلة* · وقت السؤال: *${state.perQuestionSec} ثانية*`,
      `- كود الغرفة: *${state.roomCode}*`,
      `- لو مش مشترك في منصة د. محمود المهدي ليك *3 تجارب مجانية*!`,
      "",
      `ادخل البطولة دلوقتي قبل ما نبدأ:`,
      guestUrl,
    ].join("\n");
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
  };

  if (loading || !state) {
    return (
      <div className="max-w-xl mx-auto py-20 flex flex-col items-center gap-3 text-muted-foreground" dir="rtl">
        <Loader2 className="h-8 w-8 animate-spin text-[#2563EB]" />
        <p className="text-sm font-bold">بنجهّز غرفة البطولة الجماعية...</p>
      </div>
    );
  }

  const myStanding = state.standings.find((s) => s.isMe);

  // ═══════════════════════════════════════════════════════════════════════════
  // PHASE 0: CANCELLED / EXPIRED ROOM
  // ═══════════════════════════════════════════════════════════════════════════
  if (state.status === "cancelled" || state.status === "expired") {
    return (
      <div className="max-w-xl mx-auto py-12 space-y-4 text-center" dir="rtl">
        <div className="rounded-2xl border border-border bg-card p-6 space-y-3 shadow-sm">
          <div className="h-12 w-12 mx-auto rounded-2xl bg-rose-50 dark:bg-rose-500/15 text-rose-600 grid place-items-center">
            <XCircle className="h-6 w-6" />
          </div>
          <h2 className="text-base font-black text-foreground">
            {state.status === "cancelled" ? "صاحب الغرفة لغى البطولة" : "انتهت مدة غرفة البطولة"}
          </h2>
          <p className="text-xs text-muted-foreground">
            تقدر تفتح بطولة جماعية جديدة أو تدخل غرفة تانية بكود 4 أرقام في ثانية!
          </p>
          <Button
            onClick={onExit}
            className="w-full h-11 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-sm"
          >
            رجوع لساحة الألعاب
          </Button>
        </div>
      </div>
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // PHASE 1: WAITING LOBBY (غرفة الانتظار الجماعية)
  // ═══════════════════════════════════════════════════════════════════════════
  if (state.status === "pending") {
    return (
      <div className="max-w-xl mx-auto space-y-4 pb-10" dir="rtl">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-lg font-black text-foreground flex items-center gap-2">
              <Users className="h-5 w-5 text-[#2563EB]" />
              بطولة جماعية لايف
            </h1>
            <p className="text-xs text-muted-foreground truncate mt-0.5">{state.scopeLabel}</p>
          </div>
          <Button size="sm" variant="outline" onClick={onExit} className="rounded-xl text-xs font-bold gap-1">
            <ArrowRight className="h-4 w-4" />
            خروج
          </Button>
        </div>

        {/* Giant 4-Digit Code Card */}
        <div className="rounded-3xl bg-gradient-to-bl from-[#2563EB] to-[#1D4ED8] text-white p-5 space-y-4 shadow-lg text-center">
          <p className="text-xs font-bold text-blue-100">ابعت الكود ده لزمايلك عشان يدخلوا معاك (لحد {state.maxPlayers} طالب)</p>
          <p className="text-5xl font-black tracking-[0.25em] tabular-nums">{state.roomCode}</p>
          <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] font-bold text-blue-100">
            <span className="rounded-full bg-white/15 px-3 py-1">{state.totalQuestions} سؤال</span>
            {state.questionTypesSummary && (
              <span className="rounded-full bg-white/15 px-3 py-1">{state.questionTypesSummary}</span>
            )}
            <span className="rounded-full bg-white/15 px-3 py-1">{state.perQuestionSec} ثانية / سؤال</span>
            <span className="rounded-full bg-white/15 px-3 py-1">{state.standings.length} طالب دخلوا</span>
          </div>
          {state.scopeDetails && state.scopeDetails.length > 0 && (
            <div className="rounded-2xl bg-white/12 border border-white/20 p-3 text-right space-y-1.5">
              <p className="text-[11px] font-black text-blue-100">محتوى البطولة بالتحديد:</p>
              {state.scopeDetails.map((item, uIdx) => (
                <div key={uIdx} className="space-y-0.5">
                  <p
                    className="text-xs font-extrabold text-white"
                    dir={isPrimarilyEnglish(item.unit) ? "ltr" : "rtl"}
                  >
                    <BidiStatement text={item.unit} />
                  </p>
                  {item.lessons.length > 0 && (
                    <ul className="space-y-0.5 pr-2">
                      {item.lessons.map((lName, lIdx) => (
                        <li
                          key={lIdx}
                          className="text-[11px] font-semibold text-blue-50 flex items-start gap-1.5"
                          dir={isPrimarilyEnglish(lName) ? "ltr" : "rtl"}
                        >
                          <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-amber-300 shrink-0" />
                          <span>
                            <BidiStatement text={lName} />
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button
              size="sm"
              onClick={handleShareWhatsApp}
              className="flex-1 h-10 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white font-extrabold text-xs gap-1.5"
            >
              <Share2 className="h-4 w-4" />
              ابعت على واتساب (حتى لغير المشتركين!)
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                const guestUrl = `${window.location.origin}/play/${state.roomCode}`;
                void navigator.clipboard?.writeText(guestUrl).catch(() => {});
                toast({ title: "تم نسخ رابط الدعوة لغير المشتركين!", description: "ليك ولصحابك 3 تجارب مجانية من الرابط ده." });
              }}
              className="h-10 rounded-xl font-extrabold text-xs gap-1.5 bg-white text-[#1D4ED8] hover:bg-blue-50"
            >
              <Copy className="h-3.5 w-3.5" />
              نسخ رابط الدعوة
            </Button>
          </div>
        </div>

        {/* Live Joined Players Roster */}
        <div className="rounded-2xl border border-border bg-card p-4 space-y-3 shadow-xs">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-black flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse" />
              اللاعبين الموجودين في الغرفة ({state.standings.length})
            </h2>
            <span className="text-[11px] font-bold text-muted-foreground">تحديث لايف</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-1">
            {state.standings.map((p) => (
              <motion.div
                key={p.studentId}
                layout
                initial={{ opacity: 0, scale: 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                className={`rounded-xl border p-2.5 flex items-center gap-2.5 ${
                  p.isMe
                    ? "border-[#2563EB] bg-[#EFF6FF] dark:bg-[#2563EB]/15"
                    : "border-border/70 bg-muted/30"
                }`}
              >
                <InitialsAvatar name={p.name} avatarUrl={p.avatarUrl} highlight={p.isMe} />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-extrabold truncate flex items-center gap-1">
                    <span className="truncate">{p.name}</span>
                    {p.isHost && (
                      <span className="shrink-0 rounded bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 px-1.5 py-0.5 text-[9px] font-black">
                        صاحب الغرفة
                      </span>
                    )}
                    {p.isMe && !p.isHost && (
                      <span className="shrink-0 rounded bg-[#2563EB] text-white px-1.5 py-0.5 text-[9px] font-black">
                        أنت
                      </span>
                    )}
                  </p>
                  <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold">جاهز للعب</p>
                </div>
              </motion.div>
            ))}
          </div>
        </div>

        {/* Host Start CTA or Guest Waiting Banner */}
        {state.isHost ? (
          <div className="space-y-2">
            <Button
              disabled={starting || state.standings.length < 2}
              onClick={() => void handleStartBattle()}
              className="w-full h-12 rounded-2xl bg-[#2563EB] hover:bg-[#1D4ED8] border-b-2 border-[#1E40AF] text-white font-black text-base gap-2 shadow-md"
            >
              {starting ? <Loader2 className="h-5 w-5 animate-spin" /> : <Play className="h-5 w-5 fill-white" />}
              {state.standings.length < 2
                ? "مستني على الأقل طالب كمان يدخل..."
                : `ابدأ البطولة للكل الآن! (${state.standings.length} لاعبين)`}
            </Button>
            <Button
              variant="ghost"
              onClick={() => void handleCancelRoom()}
              className="w-full rounded-xl text-xs font-bold text-muted-foreground"
            >
              إلغاء الغرفة
            </Button>
          </div>
        ) : (
          <div className="rounded-2xl border border-[#2563EB]/30 bg-[#EFF6FF] dark:bg-[#2563EB]/15 p-4 text-center space-y-1">
            <p className="text-sm font-black text-[#1D4ED8] dark:text-blue-300 flex items-center justify-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin" />
              مستني صاحب الغرفة يضغط «ابدأ البطولة»...
            </p>
            <p className="text-xs text-muted-foreground">أول ما يبدأ هتبدأ عندكم كلكم في نفس الثانية بالعد التنازلي!</p>
          </div>
        )}
      </div>
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // PHASE 4: FINAL PODIUM & LIVE RESULTS (منصة تتويج الغرفة)
  // ═══════════════════════════════════════════════════════════════════════════
  if (state.me.finished || state.status === "completed") {
    const p1 = state.standings[0] ?? null;
    const p2 = state.standings[1] ?? null;
    const p3 = state.standings[2] ?? null;
    const rest = state.standings.slice(3);
    const allDone = state.standings.every((s) => s.finished);

    return (
      <div className="max-w-xl mx-auto space-y-5 pb-10" dir="rtl">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-lg font-black flex items-center gap-2">
              <Trophy className="h-5 w-5 text-amber-500" />
              نتيجة البطولة الجماعية
            </h1>
            <p className="text-xs text-muted-foreground truncate">{state.scopeLabel}</p>
          </div>
          <Button size="sm" variant="outline" onClick={onExit} className="rounded-xl text-xs font-bold gap-1">
            <ArrowRight className="h-4 w-4" />
            ساحة الألعاب
          </Button>
        </div>

        {/* My Summary Banner */}
        {myStanding && (
          <div className="rounded-3xl bg-gradient-to-bl from-[#2563EB] to-[#1D4ED8] text-white p-5 text-center space-y-2 shadow-lg">
            <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1 text-xs font-black">
              {myStanding.rank === 1
                ? "أنت بطل الغرفة — المركز الأول!"
                : `طلعت المركز #${myStanding.rank} من ${state.standings.length} لاعب`}
            </span>
            <p className="text-3xl font-black tabular-nums">{myStanding.score} نقطة</p>
            <p className="text-xs text-blue-100 font-semibold">
              أجبت {myStanding.correctCount} صح من {state.totalQuestions} سؤال
              {!allDone && " · الترتيب بيتحدث لايف لحد ما الباقي يخلّص"}
            </p>
          </div>
        )}

        {/* Stepped Top 3 Podium */}
        <div className="grid grid-cols-3 items-end gap-2.5 pt-4">
          {p2 ? (
            <div className="relative rounded-2xl border-2 border-slate-200 dark:border-slate-700 bg-card p-3 pt-6 text-center space-y-1.5 shadow-xs">
              <span className="absolute -top-3.5 left-1/2 -translate-x-1/2 h-7 w-7 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-white text-xs font-black grid place-items-center">
                2
              </span>
              <div className="flex justify-center">
                <InitialsAvatar name={p2.name} avatarUrl={p2.avatarUrl} highlight={p2.isMe} />
              </div>
              <p className="text-xs font-extrabold truncate">{p2.name}</p>
              <p className="text-sm font-black text-[#2563EB] tabular-nums">{p2.score} نقطة</p>
            </div>
          ) : <div />}

          {p1 ? (
            <div className="relative rounded-2xl bg-gradient-to-b from-[#2563EB] to-indigo-700 text-white p-3.5 pt-7 text-center space-y-1.5 -mt-4 shadow-lg ring-2 ring-amber-400/50">
              <span className="absolute -top-4 left-1/2 -translate-x-1/2 h-8 w-8 rounded-full bg-amber-400 text-amber-950 grid place-items-center shadow">
                <Crown className="h-4 w-4" />
              </span>
              <div className="flex justify-center">
                <InitialsAvatar name={p1.name} avatarUrl={p1.avatarUrl} highlight />
              </div>
              <p className="text-xs font-extrabold truncate">{p1.name}</p>
              <p className="text-base font-black tabular-nums">{p1.score} نقطة</p>
              <span className="inline-block rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-bold">
                البطل #1
              </span>
            </div>
          ) : <div />}

          {p3 ? (
            <div className="relative rounded-2xl border-2 border-amber-200/80 dark:border-amber-800/60 bg-card p-3 pt-6 text-center space-y-1.5 shadow-xs">
              <span className="absolute -top-3.5 left-1/2 -translate-x-1/2 h-7 w-7 rounded-full bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-300 text-xs font-black grid place-items-center">
                3
              </span>
              <div className="flex justify-center">
                <InitialsAvatar name={p3.name} avatarUrl={p3.avatarUrl} highlight={p3.isMe} />
              </div>
              <p className="text-xs font-extrabold truncate">{p3.name}</p>
              <p className="text-sm font-black text-[#2563EB] tabular-nums">{p3.score} نقطة</p>
            </div>
          ) : <div />}
        </div>

        {/* Full Live Standings (#4+) */}
        {rest.length > 0 && (
          <div className="space-y-2">
            {rest.map((entry) => (
              <motion.div
                key={entry.studentId}
                layout
                className={`rounded-2xl border p-3 flex items-center justify-between gap-3 ${
                  entry.isMe
                    ? "border-[#2563EB] bg-[#EFF6FF] dark:bg-[#2563EB]/15"
                    : "border-border/70 bg-card"
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="h-7 w-7 shrink-0 rounded-lg bg-muted grid place-items-center text-xs font-black tabular-nums">
                    {entry.rank}
                  </span>
                  <InitialsAvatar name={entry.name} avatarUrl={entry.avatarUrl} highlight={entry.isMe} />
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold truncate">
                      {entry.name} {entry.isMe ? "(أنت)" : ""}
                    </p>
                    <p className="text-[10px] text-muted-foreground font-semibold">
                      {entry.finished ? `خلّص · ${entry.correctCount} صح` : `سؤال ${entry.currentIndex + 1}/${state.totalQuestions}`}
                    </p>
                  </div>
                </div>
                <span className="text-xs font-black text-[#2563EB] tabular-nums shrink-0">
                  {entry.score} نقطة
                </span>
              </motion.div>
            ))}
          </div>
        )}

        {/* My Mistakes Review */}
        {state.myReview.length > 0 && (
          <div className="space-y-2.5 pt-2">
            <h2 className="text-sm font-black">مراجعة إجاباتك ({state.myReview.filter((r) => !r.isCorrect).length} أخطاء)</h2>
            {state.myReview
              .filter((r) => !r.isCorrect)
              .map((rev, idx) => {
                const isEn = state.track === "en" || isPrimarilyEnglish(rev.prompt);
                return (
                  <div key={rev.displayIndex} className="rounded-2xl border border-border bg-card p-4 space-y-2.5">
                    <p
                      dir={isEn ? "ltr" : "rtl"}
                      className={`text-xs sm:text-sm font-bold leading-relaxed ${isEn ? "text-left" : "text-right"}`}
                    >
                      <span className="text-rose-600 font-black ml-1">#{idx + 1}</span>
                      <BidiStatement text={rev.prompt} />
                    </p>
                    <div className="rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200/70 p-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
                      إجابتك: <BidiStatement text={rev.yourAnswerText} />
                    </div>
                    <div className="rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200/70 p-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                      الصح: <BidiStatement text={rev.correctAnswerText} />
                    </div>
                    {rev.explanation && (
                      <div className="rounded-xl bg-[#EFF6FF]/70 dark:bg-[#2563EB]/10 p-2.5 text-xs">
                        <BilingualTextBlock text={rev.explanation} />
                      </div>
                    )}
                  </div>
                );
              })}
          </div>
        )}

        <div className="space-y-2.5">
          {state.isHost ? (
            <Button
              disabled={rematching}
              onClick={() => void handleRematch()}
              className="w-full h-12 rounded-2xl bg-violet-600 hover:bg-violet-700 border-b-2 border-violet-800 text-white font-black text-sm gap-2 shadow-md"
            >
              {rematching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />}
              جولة تانية مع نفس المجموعة (أسئلة جديدة بدون كود!)
            </Button>
          ) : (
            <div className="rounded-xl border border-violet-200 dark:border-violet-500/30 bg-violet-50/70 dark:bg-violet-500/10 p-3 text-center">
              <p className="text-xs font-bold text-violet-700 dark:text-violet-300">
                لو صاحب الغرفة ضغط «جولة تانية»، هتدخل تلقائيًا مع نفس المجموعة بأسئلة جديدة!
              </p>
            </div>
          )}

          <Button
            variant={state.isHost ? "outline" : "default"}
            onClick={onExit}
            className={`w-full h-11 rounded-2xl font-black text-sm ${
              state.isHost ? "" : "bg-[#2563EB] hover:bg-[#1D4ED8] text-white"
            }`}
          >
            رجوع لساحة الألعاب
          </Button>
        </div>
      </div>
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // PHASE 2 & 3: LIVE COUNTDOWN + QUESTION + LIVE MOVING STANDINGS INTERSTITIAL
  // ═══════════════════════════════════════════════════════════════════════════
  const progressPct = Math.round(((state.me.currentIndex + 1) / Math.max(1, state.totalQuestions)) * 100);
  const isEnQ =
    currentQuestion && (state.track === "en" || isPrimarilyEnglish(currentQuestion.prompt));
  const letters = isEnQ ? EN_LETTERS : AR_LETTERS;

  return (
    <div className="max-w-xl mx-auto space-y-4 pb-10 relative" dir="rtl">
      {/* Synchronized 3..2..1 Countdown Overlay */}
      {countdownSec > 0 && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="text-center space-y-4 text-white">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-4 py-1 text-xs font-black">
              <Users className="h-4 w-4" />
              البطولة الجماعية بتبدأ دلوقتي ({state.standings.length} لاعبين)
            </span>
            <motion.p
              key={countdownSec}
              initial={{ scale: 0.4, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="text-8xl font-black text-amber-400 tabular-nums"
            >
              {countdownSec}
            </motion.p>
            <p className="text-sm font-bold text-blue-200">استعد — أول سؤال هيظهر عندكم كلكم في نفس الثانية!</p>
          </div>
        </div>
      )}

      {/* Top Esports-Lite Group HUD */}
      <div className="rounded-2xl border border-border/80 bg-card p-3.5 space-y-2.5 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-[#EFF6FF] dark:bg-[#2563EB]/20 text-[#2563EB] dark:text-blue-300 px-3 py-1 text-xs font-black tabular-nums">
              المركز #{myStanding?.rank ?? 1} / {state.standings.length}
            </span>
            <span className="rounded-full bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 px-2.5 py-1 text-xs font-black tabular-nums">
              {state.me.score} نقطة
            </span>
          </div>

          {/* Fast Per-Question Countdown */}
          {!interstitial && (
            <span
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-black tabular-nums ${
                qSecondsLeft <= 5
                  ? "bg-rose-600 text-white animate-pulse"
                  : "bg-[#FFF7ED] dark:bg-orange-500/15 text-[#C2410C] dark:text-orange-300 border border-orange-200 dark:border-orange-500/30"
              }`}
            >
              <Clock className="h-3.5 w-3.5" />
              {qSecondsLeft} ث
            </span>
          )}

          <button
            type="button"
            onClick={onExit}
            className="h-8 w-8 rounded-xl bg-muted hover:bg-muted/80 grid place-items-center text-muted-foreground"
            aria-label="خروج"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px] font-bold text-muted-foreground">
            <span className="tabular-nums">
              سؤال {Math.min(state.me.currentIndex + 1, state.totalQuestions)} من {state.totalQuestions}
            </span>
            <span className="truncate max-w-[180px]">{state.scopeLabel}</span>
          </div>
          <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
            <div
              className="h-full rounded-full bg-[#2563EB] transition-all duration-300"
              style={{ width: `${Math.max(5, progressPct)}%` }}
            />
          </div>
        </div>
      </div>

      {/* INTERSTITIAL: LIVE MOVING LEADERBOARD AFTER EVERY QUESTION! */}
      {interstitial ? (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-3xl border-2 border-[#2563EB]/30 bg-card p-5 space-y-4 shadow-md"
        >
          <div className="text-center space-y-1">
            <div
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1 text-xs font-black ${
                interstitial.isCorrect
                  ? "bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300"
                  : "bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300"
              }`}
            >
              {interstitial.isCorrect ? (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  عاش! +{interstitial.pointsAwarded} نقطة
                </>
              ) : interstitial.timedOut ? (
                <>
                  <Clock className="h-4 w-4" />
                  انتهى وقت السؤال!
                </>
              ) : (
                <>
                  <XCircle className="h-4 w-4" />
                  مش صح — ركّز في السؤال الجاي!
                </>
              )}
            </div>
            <h2 className="text-base font-black flex items-center justify-center gap-1.5 pt-1">
              <Zap className="h-4 w-4 text-amber-500" />
              ترتيب الغرفة لايف الآن
            </h2>
          </div>

          {/* Animated Live Moving Standings (Top 6 + Always include Me) */}
          <div className="space-y-2">
            {interstitial.standings
              .filter((s, idx) => idx < 6 || s.isMe)
              .map((entry) => (
                <motion.div
                  key={entry.studentId}
                  layout
                  transition={{ type: "spring", stiffness: 360, damping: 28 }}
                  className={`rounded-2xl border p-3 flex items-center justify-between gap-2.5 ${
                    entry.isMe
                      ? "border-[#2563EB] bg-[#EFF6FF] dark:bg-[#2563EB]/20 shadow-xs"
                      : "border-border/70 bg-muted/30"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`h-7 w-7 shrink-0 rounded-lg grid place-items-center text-xs font-black tabular-nums ${
                        entry.rank === 1
                          ? "bg-amber-400 text-amber-950"
                          : entry.rank === 2
                            ? "bg-slate-200 text-slate-800"
                            : entry.rank === 3
                              ? "bg-amber-100 text-amber-800"
                              : "bg-muted text-foreground/80"
                      }`}
                    >
                      {entry.rank}
                    </span>
                    <InitialsAvatar name={entry.name} avatarUrl={entry.avatarUrl} highlight={entry.isMe} />
                    <span className="text-xs font-extrabold truncate">
                      {entry.name} {entry.isMe ? "(أنت)" : ""}
                    </span>
                  </div>
                  <span className="text-xs font-black text-[#2563EB] tabular-nums shrink-0">
                    {entry.score} نقطة
                  </span>
                </motion.div>
              ))}
          </div>

          <Button
            onClick={() => setInterstitial(null)}
            className="w-full h-11 rounded-2xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-black text-sm gap-1.5"
          >
            السؤال الجاي فوراً
          </Button>
        </motion.div>
      ) : currentQuestion ? (
        <div className="space-y-3">
          {/* Question Card */}
          <div
            dir={isEnQ ? "ltr" : "rtl"}
            className={`rounded-2xl border border-border/80 bg-card p-5 space-y-3 shadow-xs ${
              isEnQ ? "text-left" : "text-right"
            }`}
          >
            {currentQuestion.imageUrl && (
              <img
                src={currentQuestion.imageUrl}
                alt="Question"
                className="max-h-56 mx-auto rounded-xl border border-border object-contain"
              />
            )}
            <FormattedDuelPrompt text={currentQuestion.prompt} isEn={Boolean(isEnQ)} />
          </div>

          {/* Options (MCQ / True-False) */}
          {currentQuestion.questionType !== "matching" && currentQuestion.options && (
            <div className="space-y-2.5" dir={isEnQ ? "ltr" : "rtl"}>
              {currentQuestion.options.map((opt, oIdx) => (
                <button
                  key={oIdx}
                  type="button"
                  disabled={submitting || countdownSec > 0}
                  onClick={(e) => {
                    if (!isTrustedUserEvent(e)) return;
                    void submitAnswer({ selectedOptionIndex: oIdx });
                  }}
                  className={`w-full rounded-2xl border-2 border-border/80 hover:border-[#2563EB] bg-card hover:bg-[#EFF6FF]/60 dark:hover:bg-[#2563EB]/15 p-3.5 flex items-center gap-3 transition-all active:scale-[0.99] ${
                    isEnQ ? "text-left" : "text-right"
                  }`}
                >
                  <span className="h-8 w-8 shrink-0 rounded-xl bg-muted text-foreground font-black text-xs grid place-items-center">
                    {letters[oIdx] ?? oIdx + 1}
                  </span>
                  <FormattedDuelOption text={opt} isEn={Boolean(isEnQ)} />
                </button>
              ))}
            </div>
          )}

          {/* Matching Question Support */}
          {currentQuestion.questionType === "matching" &&
            currentQuestion.leftItems &&
            currentQuestion.rightItems && (
              <div className="space-y-3" dir={isEnQ ? "ltr" : "rtl"}>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-2">
                    {currentQuestion.leftItems.map((left, lIdx) => {
                      const paired = matchingMap[lIdx] !== undefined;
                      const isActive = activeLeftIdx === lIdx;
                      return (
                        <button
                          key={lIdx}
                          type="button"
                          onClick={() => setActiveLeftIdx(lIdx)}
                          className={`w-full rounded-xl border-2 p-2.5 text-xs font-bold text-start transition ${
                            isActive
                              ? "border-[#2563EB] bg-[#EFF6FF] dark:bg-[#2563EB]/20"
                              : paired
                                ? "border-emerald-400 bg-emerald-50/60 dark:bg-emerald-500/10"
                                : "border-border bg-card"
                          }`}
                        >
                          <BidiStatement text={left} />
                        </button>
                      );
                    })}
                  </div>
                  <div className="space-y-2">
                    {currentQuestion.rightItems.map((right, rIdx) => {
                      const used = Object.values(matchingMap).includes(rIdx);
                      return (
                        <button
                          key={rIdx}
                          type="button"
                          onClick={() => {
                            if (activeLeftIdx === null) return;
                            setMatchingMap((prev) => {
                              const next = { ...prev };
                              for (const [k, v] of Object.entries(next)) {
                                if (v === rIdx) delete next[Number(k)];
                              }
                              next[activeLeftIdx] = rIdx;
                              return next;
                            });
                            setActiveLeftIdx(null);
                          }}
                          className={`w-full rounded-xl border-2 p-2.5 text-xs font-bold text-start transition ${
                            used
                              ? "border-emerald-400 bg-emerald-50/60 dark:bg-emerald-500/10"
                              : "border-border bg-card hover:border-[#2563EB]"
                          }`}
                        >
                          <BidiStatement text={right} />
                        </button>
                      );
                    })}
                  </div>
                </div>
                <Button
                  disabled={
                    submitting ||
                    Object.keys(matchingMap).length < currentQuestion.leftItems.length
                  }
                  onClick={() => {
                    const sel = currentQuestion.leftItems!.map((_, i) => matchingMap[i] ?? -1);
                    void submitAnswer({ matchingSelection: sel });
                  }}
                  className="w-full h-11 rounded-2xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-black text-sm gap-1.5"
                >
                  <Check className="h-4 w-4" />
                  تأكيد التوصيل
                </Button>
              </div>
            )}

          {/* Mini Live Top 3 Strip Always Visible Under Question */}
          <div className="rounded-2xl border border-border/60 bg-muted/30 px-3.5 py-2.5 flex items-center justify-between gap-2 overflow-x-auto">
            <span className="text-[11px] font-black text-muted-foreground shrink-0 flex items-center gap-1">
              <Sparkles className="h-3.5 w-3.5 text-amber-500" />
              المتصدرين الآن:
            </span>
            <div className="flex items-center gap-2 shrink-0">
              {state.standings.slice(0, 3).map((s) => (
                <span
                  key={s.studentId}
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold tabular-nums ${
                    s.isMe
                      ? "bg-[#2563EB] text-white"
                      : "bg-card border border-border text-foreground"
                  }`}
                >
                  #{s.rank} {s.name.split(" ")[0]} ({s.score})
                </span>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
