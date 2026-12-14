import { useCallback, useEffect, useState } from "react";
import { useLocation, useRoute } from "wouter";
import { motion } from "framer-motion";
import {
  CheckCircle2,
  Clock,
  Crown,
  ExternalLink,
  Flame,
  KeyRound,
  Loader2,
  MessageCircle,
  Phone,
  Play,
  Sparkles,
  Swords,
  Trophy,
  User,
  Users,
  XCircle,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { BidiStatement, BilingualTextBlock } from "@/components/kholasa/BidiStatement";
import { FormattedDuelOption, FormattedDuelPrompt } from "@/components/duels/FormattedDuelQuestion";
import { GroupBattleView } from "@/components/duels/GroupBattleView";
import { useDuelsSocket, type IncomingDuelEvent } from "@/components/duels/useDuelsSocket";
import {
  fireVictoryConfetti,
  playCorrectSound,
  playTickSound,
  playVictorySound,
  playWrongSound,
} from "@/components/duels/duelEffects";
import type { ActiveDuelResponse, DuelResultResponse } from "@/components/duels/types";

const GUEST_DEVICE_KEY = "drelmahdy_guest_device_id";
const GUEST_SESSION_KEY = "drelmahdy_guest_active_session";
const AR_LETTERS = ["أ", "ب", "ج", "د", "هـ", "و"];
const EN_LETTERS = ["A", "B", "C", "D", "E", "F"];

function getOrCreateGuestDeviceId(): string {
  try {
    const existing = localStorage.getItem(GUEST_DEVICE_KEY);
    if (existing && existing.length >= 12) return existing;
    const generated = `gdev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
    localStorage.setItem(GUEST_DEVICE_KEY, generated);
    return generated;
  } catch {
    return `gdev_${Date.now().toString(36)}`;
  }
}

function isPrimarilyEnglish(text?: string | null): boolean {
  if (!text) return false;
  const latin = (text.match(/[A-Za-z]/g) ?? []).length;
  const arabic = (text.match(/[\u0600-\u06FF]/g) ?? []).length;
  return latin > 0 && latin >= arabic;
}

async function guestFetch<T>(url: string, init?: RequestInit, token?: string | null): Promise<T> {
  const deviceId = getOrCreateGuestDeviceId();
  const res = await fetch(url, {
    credentials: "include",
    ...init,
    headers: {
      "Content-Type": "application/json",
      "x-device-id": deviceId,
      ...(token ? { "x-student-token": token } : {}),
      ...(init?.headers ?? {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error || "حدث خطأ غير متوقع") as Error & { code?: string; payload?: any };
    err.code = data?.code;
    err.payload = data;
    throw err;
  }
  return data as T;
}

interface RoomPreview {
  ok: boolean;
  duelId: number;
  roomCode: string;
  isGroupBattle: boolean;
  status: string;
  inviterName: string;
  scopeLabel: string;
  scopeDetails?: Array<{ unit: string; lessons: string[] }>;
  questionTypesSummary?: string;
  track: "ar" | "en";
  totalQuestions: number;
  perQuestionSec: number;
  playerCount: number;
  maxTrials: number;
  whatsappNumber: string;
}

interface JoinedSession {
  token: string;
  duelId: number;
  isGroupBattle: boolean;
  roomCode: string;
  scopeLabel: string;
  track: "ar" | "en";
  name: string;
  trialsUsed: number;
  maxTrials: number;
  remainingTrials: number;
  whatsappNumber: string;
}

export default function GuestPlayPage() {
  const [, params] = useRoute("/play/:code");
  const [, navigate] = useLocation();
  const { toast } = useToast();

  const initialCode = String(params?.code || "").replace(/\D/g, "").slice(0, 4);
  const [codeInput, setCodeInput] = useState(initialCode);
  const [loadingPreview, setLoadingPreview] = useState(Boolean(initialCode));
  const [preview, setPreview] = useState<RoomPreview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [whatsappNumber, setWhatsappNumber] = useState("201066711545");

  // Guest registration form
  const [guestName, setGuestName] = useState(() => {
    try {
      return localStorage.getItem("drelmahdy_guest_name") || "";
    } catch {
      return "";
    }
  });
  const [guestPhone, setGuestPhone] = useState(() => {
    try {
      return localStorage.getItem("drelmahdy_guest_phone") || "";
    } catch {
      return "";
    }
  });
  const [joining, setJoining] = useState(false);
  const [exhausted, setExhausted] = useState(false);
  const [alreadySubscribedCode, setAlreadySubscribedCode] = useState<string | null>(null);

  // Active guest play session (restored across accidental page refresh via sessionStorage)
  const [session, setSession] = useState<JoinedSession | null>(() => {
    try {
      const raw = sessionStorage.getItem(GUEST_SESSION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as JoinedSession;
      if (parsed?.duelId && parsed?.token && (!initialCode || parsed.roomCode === initialCode)) {
        return parsed;
      }
      return null;
    } catch {
      return null;
    }
  });
  const [hasSubscriberLogin] = useState<boolean>(() => {
    try {
      return Boolean(
        localStorage.getItem("dr_mahmoud_student_token") || localStorage.getItem("dr_mahmoud_student_code"),
      );
    } catch {
      return false;
    }
  });
  const [wsSignal, setWsSignal] = useState(0);

  useEffect(() => {
    try {
      if (session) sessionStorage.setItem(GUEST_SESSION_KEY, JSON.stringify(session));
      else sessionStorage.removeItem(GUEST_SESSION_KEY);
    } catch {
      // ignore
    }
  }, [session]);

  // 1v1 Guest Arena state
  const [duel1v1, setDuel1v1] = useState<ActiveDuelResponse | null>(null);
  const [result1v1, setResult1v1] = useState<DuelResultResponse | null>(null);
  const [countdown1v1, setCountdown1v1] = useState(0);
  const [submitting1v1, setSubmitting1v1] = useState(false);
  const [tapped1v1, setTapped1v1] = useState<{ optionIndex?: number; isCorrect: boolean; pointsAwarded: number } | null>(null);
  const [combo1v1, setCombo1v1] = useState(0);
  const [qElapsedSec1v1, setQElapsedSec1v1] = useState(0);
  const [activeLeftIdx, setActiveLeftIdx] = useState<number | null>(null);
  const [matchingMap, setMatchingMap] = useState<Record<number, number>>({});

  const loadPreview = useCallback(async (code: string) => {
    const clean = code.replace(/\D/g, "").trim();
    if (clean.length !== 4) return;
    setLoadingPreview(true);
    setPreviewError(null);
    setAlreadySubscribedCode(null);
    try {
      const data = await guestFetch<RoomPreview>(`/api/learning/duels/guest/room/${clean}`);
      setPreview(data);
      if (data.whatsappNumber) setWhatsappNumber(data.whatsappNumber);
    } catch (err: any) {
      setPreview(null);
      setPreviewError(err?.message || "كود الغرفة غير صحيح أو انتهت مدته.");
      if (err?.payload?.whatsappNumber) setWhatsappNumber(err.payload.whatsappNumber);
    } finally {
      setLoadingPreview(false);
    }
  }, []);

  useEffect(() => {
    if (initialCode.length === 4) {
      void loadPreview(initialCode);
    }
  }, [initialCode, loadPreview]);

  const load1v1State = useCallback(async (duelId: number, token?: string | null) => {
    try {
      const data = await guestFetch<ActiveDuelResponse>(`/api/learning/duels/${duelId}`, undefined, token);
      setDuel1v1(data);
      setActiveLeftIdx(null);
      setMatchingMap({});
      if (data.startedAt && !data.me.finished) {
        const srv = data.serverNow ? new Date(data.serverNow).getTime() : Date.now();
        const st = new Date(data.startedAt).getTime();
        const diff = Math.ceil((st - srv) / 1000);
        setCountdown1v1(diff > 0 ? Math.min(5, diff) : 0);
      } else {
        setCountdown1v1(0);
      }
      if (data.me.finished || data.status === "completed") {
        const res = await guestFetch<DuelResultResponse>(`/api/learning/duels/${duelId}/result`, undefined, token);
        setResult1v1(res);
        if (res.outcome === "win") {
          fireVictoryConfetti();
          playVictorySound();
        }
      }
    } catch (err: any) {
      toast({
        title: "تعذر تحميل الجولة",
        description: err?.message || "حاول مرة تانية",
        variant: "destructive",
      });
    }
  }, [toast]);

  // Auto-load 1v1 state if restored from sessionStorage on refresh
  useEffect(() => {
    if (session && !session.isGroupBattle && !duel1v1 && !result1v1) {
      void load1v1State(session.duelId, session.token);
    }
  }, [session, duel1v1, result1v1, load1v1State]);

  const handleWsEvent = useCallback(
    (evt: IncomingDuelEvent) => {
      if (evt.payload?.isGroupBattle) {
        setWsSignal((s) => s + 1);
      } else if (session && !session.isGroupBattle && evt.type === "duel:started" && evt.payload?.isRematch && evt.payload?.duelId) {
        const nextDuelId = Number(evt.payload.duelId);
        if (nextDuelId > 0 && nextDuelId !== session.duelId) {
          setResult1v1(null);
          setDuel1v1(null);
          setCombo1v1(0);
          setTapped1v1(null);
          setSession((prev) =>
            prev
              ? {
                  ...prev,
                  duelId: nextDuelId,
                  trialsUsed: Math.min(prev.maxTrials, prev.trialsUsed + 1),
                  remainingTrials: Math.max(0, prev.remainingTrials - 1),
                }
              : prev,
          );
          void load1v1State(nextDuelId, session.token);
        }
      } else if (session && !session.isGroupBattle && Number(evt.payload?.duelId) === session.duelId) {
        if (evt.type === "duel:progress") {
          const actorId = Number(evt.payload?.studentId);
          setDuel1v1((prev) => {
            if (!prev || !prev.opponent || prev.opponent.studentId !== actorId) return prev;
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
          });
        } else if (evt.type === "duel:finished") {
          void load1v1State(session.duelId, session.token);
        }
      }
    },
    [session, load1v1State],
  );
  useDuelsSocket(handleWsEvent, {
    enabled: Boolean(session),
    tokenOverride: session?.token ?? null,
  });

  // Live per-question elapsed clock for 1v1 Guest Arena
  useEffect(() => {
    if (!duel1v1 || result1v1 || countdown1v1 > 0 || duel1v1.me.finished) return;
    setQElapsedSec1v1(0);
    const t = window.setInterval(() => setQElapsedSec1v1((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [duel1v1?.me.currentIndex, Boolean(result1v1), countdown1v1 > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  // 1v1 countdown tick
  useEffect(() => {
    if (countdown1v1 <= 0) return;
    playTickSound();
    const t = window.setTimeout(() => setCountdown1v1((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(t);
  }, [countdown1v1]);

  // Poll 1v1 result while waiting for friend to finish
  useEffect(() => {
    if (!session || session.isGroupBattle || !result1v1 || result1v1.outcome !== "waiting_opponent") return;
    const t = window.setInterval(() => {
      void guestFetch<DuelResultResponse>(`/api/learning/duels/${session.duelId}/result`, undefined, session.token)
        .then((r) => {
          setResult1v1(r);
          if (r.outcome === "win") {
            fireVictoryConfetti();
            playVictorySound();
          }
        })
        .catch(() => {});
    }, 3000);
    return () => clearInterval(t);
  }, [session, result1v1]);

  const handleJoinAsGuest = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = (preview?.roomCode || codeInput).replace(/\D/g, "").trim();
    if (cleanCode.length !== 4) {
      toast({ title: "اكتب كود الغرفة المكون من 4 أرقام" });
      return;
    }
    setJoining(true);
    setAlreadySubscribedCode(null);
    try {
      const deviceId = getOrCreateGuestDeviceId();
      try {
        localStorage.setItem("drelmahdy_guest_name", guestName.trim());
        localStorage.setItem("drelmahdy_guest_phone", guestPhone.trim());
      } catch {
        // ignore
      }
      const res = await guestFetch<JoinedSession & { token: string }>("/api/learning/duels/guest/join", {
        method: "POST",
        body: JSON.stringify({
          roomCode: cleanCode,
          name: guestName.trim(),
          phone: guestPhone.trim(),
          deviceId,
        }),
      });
      if (res.whatsappNumber) setWhatsappNumber(res.whatsappNumber);
      setSession(res);
      if (!res.isGroupBattle) {
        await load1v1State(res.duelId, res.token);
      }
    } catch (err: any) {
      if (err?.code === "GUEST_TRIAL_EXHAUSTED") {
        setExhausted(true);
        if (err?.payload?.whatsappNumber) setWhatsappNumber(err.payload.whatsappNumber);
      } else if (err?.code === "ALREADY_SUBSCRIBED") {
        setAlreadySubscribedCode(cleanCode);
      } else {
        toast({
          title: "تعذر دخول الغرفة",
          description: err?.message || "تأكد من البيانات وحاول تاني",
          variant: "destructive",
        });
      }
    } finally {
      setJoining(false);
    }
  };

  const handleSubmit1v1Answer = async (payload: { selectedOptionIndex?: number; matchingSelection?: number[] }) => {
    if (!session || !duel1v1 || submitting1v1 || tapped1v1 || countdown1v1 > 0) return;
    const q = duel1v1.questions[duel1v1.me.currentIndex];
    if (!q) return;
    setSubmitting1v1(true);
    try {
      const fb = await guestFetch<{
        isCorrect: boolean;
        pointsAwarded: number;
        currentIndex: number;
        score: number;
        correctCount: number;
        finished: boolean;
      }>(
        `/api/learning/duels/${session.duelId}/answer`,
        {
          method: "POST",
          body: JSON.stringify({
            displayIndex: q.displayIndex,
            ...payload,
          }),
        },
        session.token,
      );
      if (fb.isCorrect) {
        playCorrectSound();
        setCombo1v1((c) => c + 1);
      } else {
        playWrongSound();
        setCombo1v1(0);
      }

      setTapped1v1({
        optionIndex: payload.selectedOptionIndex,
        isCorrect: fb.isCorrect,
        pointsAwarded: fb.pointsAwarded,
      });

      // Brief 550ms visual feedback beat (feels super snappy + prevents accidental double-taps & rate-limit errors)
      window.setTimeout(async () => {
        setTapped1v1(null);
        setDuel1v1((prev) =>
          prev
            ? {
                ...prev,
                me: {
                  ...prev.me,
                  currentIndex: fb.currentIndex,
                  score: fb.score,
                  correctCount: fb.correctCount,
                  finished: fb.finished,
                },
              }
            : prev,
        );
        setActiveLeftIdx(null);
        setMatchingMap({});
        setSubmitting1v1(false);

        if (fb.finished) {
          try {
            const res = await guestFetch<DuelResultResponse>(
              `/api/learning/duels/${session.duelId}/result`,
              undefined,
              session.token,
            );
            setResult1v1(res);
            if (res.outcome === "win") {
              fireVictoryConfetti();
              playVictorySound();
            }
          } catch {
            void load1v1State(session.duelId, session.token);
          }
        }
      }, 550);
    } catch (err: any) {
      setSubmitting1v1(false);
      // If server reports already-answered (409) due to double-tap or network retry, silently sync state!
      if (String(err?.message || "").includes("مسبق") || String(err?.message || "").includes("بالفعل")) {
        void load1v1State(session.duelId, session.token);
        return;
      }
      toast({
        title: "تعذر تسجيل الإجابة",
        description: err?.message || "حاول تاني",
        variant: "destructive",
      });
    }
  };

  const openWhatsappSubscribe = () => {
    const msg = `أهلاً يا دكتور، جربت تحدّي الألعاب على منصة د. محمود المهدي (${guestName || "طالب"}) وحابب أشترك في المنصة عشان أفتح كل الدروس والألعاب!`;
    window.open(`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(msg)}`, "_blank", "noopener,noreferrer");
  };

  const SubscribeConversionCard = ({ title, subtitle }: { title: string; subtitle: string }) => (
    <div className="rounded-3xl border-2 border-[#2563EB]/30 bg-gradient-to-b from-[#EFF6FF] to-card dark:from-[#2563EB]/15 dark:to-card p-6 space-y-4 shadow-md text-center">
      <div className="h-14 w-14 mx-auto rounded-2xl bg-[#2563EB] text-white grid place-items-center shadow-md">
        <Crown className="h-7 w-7" />
      </div>
      <div className="space-y-1.5">
        <h2 className="text-xl font-black text-foreground">{title}</h2>
        <p className="text-xs sm:text-sm text-muted-foreground font-semibold leading-relaxed">{subtitle}</p>
      </div>
      <div className="grid grid-cols-2 gap-2 text-right text-xs font-bold">
        {[
          "كل دروس المنهج والشرح",
          "الخلاصة والمراجعة النهائية",
          "صوّر السؤال بالكاميرا",
          "كل الألعاب ولوحة الأبطال",
        ].map((perk) => (
          <div key={perk} className="rounded-xl bg-card border border-border/70 px-3 py-2 flex items-center gap-1.5">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            <span className="truncate">{perk}</span>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
        <Button
          onClick={openWhatsappSubscribe}
          className="h-12 rounded-2xl bg-emerald-600 hover:bg-emerald-700 border-b-2 border-emerald-800 text-white font-black text-sm gap-2"
        >
          <MessageCircle className="h-4 w-4" />
          اشترك دلوقتي على واتساب
        </Button>
        <Button
          variant="outline"
          onClick={() => navigate("/platform?action=register")}
          className="h-12 rounded-2xl font-black text-sm gap-2 border-[#2563EB]/40 text-[#2563EB]"
        >
          <ExternalLink className="h-4 w-4" />
          سجّل واشتراك من المنصة
        </Button>
      </div>
    </div>
  );

  // ═══════════════════════════════════════════════════════════════════════════
  // ACTIVE GUEST SESSION (GROUP BATTLE OR 1V1)
  // ═══════════════════════════════════════════════════════════════════════════
  if (session) {
    const trialBanner = (
      <div className="rounded-2xl border border-[#2563EB]/30 bg-[#EFF6FF]/90 dark:bg-[#2563EB]/15 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-extrabold text-[#1D4ED8] dark:text-blue-200">
          <Sparkles className="h-4 w-4 shrink-0" />
          <span>
            تجربة مجانية <strong>{session.trialsUsed}</strong> من <strong>{session.maxTrials}</strong>
            {session.remainingTrials > 0
              ? ` · باقي لك ${session.remainingTrials}`
              : " · دي آخر تجربة مجانية!"}
          </span>
        </div>
        <button
          type="button"
          onClick={openWhatsappSubscribe}
          className="rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white px-3 py-1 text-[11px] font-black transition-colors"
        >
          اشترك في المنصة
        </button>
      </div>
    );

    if (session.isGroupBattle) {
      return (
        <div className="min-h-screen bg-background px-4 py-6" dir="rtl">
          <div className="max-w-xl mx-auto space-y-4">
            {trialBanner}
            <GroupBattleView
              duelId={session.duelId}
              wsSignal={wsSignal}
              guestToken={session.token}
              onSwitchDuel={(newDuelId) => {
                if (session.remainingTrials <= 0) {
                  setSession(null);
                  setExhausted(true);
                  return;
                }
                setSession((prev) =>
                  prev
                    ? {
                        ...prev,
                        duelId: newDuelId,
                        trialsUsed: Math.min(prev.maxTrials, prev.trialsUsed + 1),
                        remainingTrials: Math.max(0, prev.remainingTrials - 1),
                      }
                    : prev,
                );
              }}
              onExit={() => {
                if (session.remainingTrials <= 0) {
                  setSession(null);
                  setExhausted(true);
                } else {
                  setSession(null);
                }
              }}
            />
            <SubscribeConversionCard
              title="عجبك التحدّي؟ انضم لأبطال المنصة!"
              subtitle="افتح كل الدروس، الخلاصة، صوّر السؤال بالكاميرا، والعب كل البطولات بدون حد أقصى."
            />
          </div>
        </div>
      );
    }

    // 1v1 Guest Result Screen
    if (result1v1) {
      const outcomeTitle =
        result1v1.outcome === "waiting_opponent"
          ? "خلصت جولاتك! مستني صاحبك يخلّص..."
          : result1v1.outcome === "win"
            ? "مبروك يا بطل! كسبت التحدّي!"
            : result1v1.outcome === "draw"
              ? "تعادل ناري بينكم!"
              : "جولة جامدة! جرّب تعوّضها في التحدّي الجاي!";

      return (
        <div className="min-h-screen bg-background px-4 py-6" dir="rtl">
          <div className="max-w-xl mx-auto space-y-5">
            {trialBanner}
            <div className="rounded-3xl bg-gradient-to-br from-[#2563EB] to-[#1D4ED8] text-white p-6 text-center space-y-4 shadow-lg">
              <div className="h-14 w-14 mx-auto rounded-2xl bg-white/15 grid place-items-center">
                <Trophy className="h-8 w-8 text-amber-300" />
              </div>
              <h1 className="text-xl font-black">{outcomeTitle}</h1>
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div className="rounded-2xl bg-white/15 p-3">
                  <p className="text-xs text-blue-100 font-bold">أنت ({result1v1.me.name})</p>
                  <p className="text-3xl font-black tabular-nums mt-1">{result1v1.me.correctCount}</p>
                  <p className="text-[11px] text-blue-100">{result1v1.me.score} نقطة</p>
                </div>
                <div className="rounded-2xl bg-white/15 p-3">
                  <p className="text-xs text-blue-100 font-bold">
                    {result1v1.opponent?.name || "صاحبك"}
                  </p>
                  <p className="text-3xl font-black tabular-nums mt-1">
                    {result1v1.outcome === "waiting_opponent" ? "..." : result1v1.opponent?.correctCount ?? 0}
                  </p>
                  <p className="text-[11px] text-blue-100">
                    {result1v1.outcome === "waiting_opponent"
                      ? "لسه بيلعب"
                      : `${result1v1.opponent?.score ?? 0} نقطة`}
                  </p>
                </div>
              </div>
            </div>

            {/* Mistakes Review */}
            {result1v1.review.some((r) => !r.isCorrect) && (
              <div className="space-y-2.5">
                <h3 className="text-sm font-black">مراجعة الأخطاء (اعرف الصح وليه)</h3>
                {result1v1.review
                  .filter((r) => !r.isCorrect)
                  .map((rev) => {
                    const isEn = isPrimarilyEnglish(rev.prompt);
                    return (
                      <div key={rev.displayIndex} className="rounded-2xl border border-border bg-card p-3.5 space-y-2">
                        <p className="text-sm font-bold" dir={isEn ? "ltr" : "rtl"}>
                          <BidiStatement text={rev.prompt} />
                        </p>
                        <div
                          className="rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200/70 p-2.5 text-xs font-semibold text-rose-700 dark:text-rose-300 space-y-0.5"
                        >
                          <span className="block text-[10px] font-black opacity-80">إجابتك:</span>
                          <div dir={isEn ? "ltr" : "rtl"}>
                            <BidiStatement text={rev.yourAnswerText} />
                          </div>
                        </div>
                        <div
                          className="rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200/70 p-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 space-y-0.5"
                        >
                          <span className="block text-[10px] font-black opacity-80">الإجابة الصح:</span>
                          <div dir={isEn ? "ltr" : "rtl"}>
                            <BidiStatement text={rev.correctAnswerText} />
                          </div>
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

            <SubscribeConversionCard
              title={
                session.remainingTrials > 0
                  ? `باقي لك ${session.remainingTrials} تجارب مجانية — عاوز تفتح المنصة كلها؟`
                  : "خلصت الـ 3 تجارب المجانية! اشترك دلوقتي وكمّل تحدّي صحابك"
              }
              subtitle="اشترك في منصة د. محمود المهدي وافتح كل الدروس، الخلاصة، صوّر السؤال بالكاميرا، وكل الألعاب."
            />

            {session.remainingTrials > 0 && (
              <Button
                variant="outline"
                onClick={() => {
                  setSession(null);
                  setDuel1v1(null);
                  setResult1v1(null);
                  setCodeInput("");
                  setPreview(null);
                }}
                className="w-full h-11 rounded-2xl font-bold text-sm"
              >
                ادخل غرفة تانية بكود جديد (باقي لك {session.remainingTrials} تجارب)
              </Button>
            )}
          </div>
        </div>
      );
    }

    // 1v1 Guest Live Arena
    const currentQ = duel1v1?.questions[duel1v1.me.currentIndex] ?? null;
    const isEnQ = currentQ && (session.track === "en" || isPrimarilyEnglish(currentQ.prompt));
    const letters = isEnQ ? EN_LETTERS : AR_LETTERS;

    return (
      <div className="min-h-screen bg-background px-4 py-6" dir="rtl">
        <div className="max-w-xl mx-auto space-y-4">
          {trialBanner}

          {countdown1v1 > 0 && (
            <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="text-center space-y-3 text-white">
                <p className="text-sm font-black text-blue-200">التحدّي المباشر 1 ضد 1 بيبدأ دلوقتي!</p>
                <motion.p
                  key={countdown1v1}
                  initial={{ scale: 0.4, opacity: 0 }}
                  animate={{ scale: 1.15, opacity: 1 }}
                  className="text-8xl font-black tabular-nums text-amber-400"
                >
                  {countdown1v1}
                </motion.p>
              </div>
            </div>
          )}

          {!duel1v1 || !currentQ ? (
            <div className="py-20 text-center space-y-3">
              <Loader2 className="h-8 w-8 animate-spin text-[#2563EB] mx-auto" />
              <p className="text-sm font-bold text-muted-foreground">بنحمّل أسئلة التحدّي...</p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Esports Broadcast Live Head-to-Head VS HUD */}
              <div className="rounded-3xl bg-gradient-to-br from-[#0F172A] via-[#1E3A8A] to-[#2563EB] text-white p-4 sm:p-5 shadow-xl border border-white/10 space-y-3.5 relative overflow-hidden">
                <div className="pointer-events-none absolute -top-12 -left-12 h-36 w-36 rounded-full bg-blue-400/20 blur-2xl" />
                <div className="pointer-events-none absolute -bottom-12 -right-12 h-36 w-36 rounded-full bg-amber-400/15 blur-2xl" />
                <div className="relative grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                  {/* Me */}
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="h-9 w-9 rounded-xl bg-white text-[#1D4ED8] font-black text-xs grid place-items-center shrink-0 shadow-xs">
                        {String(duel1v1.me.name || "أ").trim().slice(0, 2)}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-black truncate">{duel1v1.me.name} (أنت)</p>
                        <p className="text-[11px] text-blue-100 font-extrabold tabular-nums">
                          {duel1v1.me.score} نقطة · {duel1v1.me.correctCount} صح
                        </p>
                      </div>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-white/20 overflow-hidden">
                      <div
                        className="h-full bg-amber-300 rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.min(100, Math.round((duel1v1.me.currentIndex / Math.max(1, duel1v1.totalQuestions)) * 100))}%`,
                        }}
                      />
                    </div>
                  </div>

                  {/* VS Badge */}
                  <div className="flex flex-col items-center justify-center px-1">
                    <div className="h-9 w-9 rounded-full bg-white/15 border border-white/25 grid place-items-center">
                      <Swords className="h-4 w-4 text-amber-300" />
                    </div>
                    <span className="text-[10px] font-black text-blue-100 mt-0.5">VS</span>
                  </div>

                  {/* Opponent */}
                  <div className="space-y-1 min-w-0 text-left">
                    <div className="flex items-center justify-end gap-2 min-w-0">
                      <div className="min-w-0">
                        <p className="text-xs font-black truncate">{duel1v1.opponent?.name || "صاحبك"}</p>
                        <p className="text-[11px] text-blue-100 font-extrabold tabular-nums">
                          {duel1v1.opponent?.score ?? 0} نقطة · سؤال {Math.min((duel1v1.opponent?.currentIndex ?? 0) + 1, duel1v1.totalQuestions)}/{duel1v1.totalQuestions}
                        </p>
                      </div>
                      <div className="h-9 w-9 rounded-xl bg-white/15 border border-white/25 text-white font-black text-xs grid place-items-center shrink-0">
                        {String(duel1v1.opponent?.name || "ص").trim().slice(0, 2)}
                      </div>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-white/20 overflow-hidden">
                      <div
                        className="h-full bg-emerald-300 rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.min(100, Math.round(((duel1v1.opponent?.currentIndex ?? 0) / Math.max(1, duel1v1.totalQuestions)) * 100))}%`,
                        }}
                      />
                    </div>
                  </div>
                </div>

                {/* Progress + Clock + Combo Strip */}
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/15 text-[11px] font-extrabold">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-0.5 tabular-nums">
                    سؤال {duel1v1.me.currentIndex + 1} من {duel1v1.totalQuestions}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {combo1v1 >= 2 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-400 text-amber-950 px-2.5 py-0.5 font-black animate-bounce">
                        <Flame className="h-3.5 w-3.5" />
                        سلسلة ×{combo1v1}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 tabular-nums">
                      <Clock className="h-3.5 w-3.5" />
                      {qElapsedSec1v1} ث
                    </span>
                  </div>
                </div>
              </div>

              {/* Animated Question Card */}
              <motion.div
                key={currentQ.displayIndex}
                initial={{ opacity: 0, y: 12, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.22 }}
                className="rounded-3xl border-2 border-border/80 bg-card p-5 shadow-md space-y-4 relative overflow-hidden"
              >
                {/* Floating +Points Feedback Pill */}
                {tapped1v1 && (
                  <motion.div
                    initial={{ opacity: 0, y: 8, scale: 0.9 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    className={`rounded-2xl px-4 py-2.5 flex items-center justify-between text-xs font-black ${
                      tapped1v1.isCorrect
                        ? "bg-emerald-500 text-white"
                        : "bg-rose-500 text-white"
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      {tapped1v1.isCorrect ? (
                        <>
                          <CheckCircle2 className="h-4 w-4" />
                          إجابة صح يا بطل!
                        </>
                      ) : (
                        <>
                          <XCircle className="h-4 w-4" />
                          مش صح — ركّز في السؤال الجاي!
                        </>
                      )}
                    </span>
                    {tapped1v1.isCorrect && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-0.5 tabular-nums">
                        <Zap className="h-3.5 w-3.5" />
                        +{tapped1v1.pointsAwarded} نقطة
                      </span>
                    )}
                  </motion.div>
                )}

                <FormattedDuelPrompt text={currentQ.prompt} isEn={Boolean(isEnQ)} />

                {currentQ.questionType === "matching" && currentQ.leftItems && currentQ.rightItems ? (
                  <div className="space-y-3" dir={isEnQ ? "ltr" : "rtl"}>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="space-y-2">
                        {currentQ.leftItems.map((left, lIdx) => {
                          const paired = matchingMap[lIdx] !== undefined;
                          const active = activeLeftIdx === lIdx;
                          return (
                            <button
                              key={lIdx}
                              type="button"
                              onClick={() => setActiveLeftIdx(lIdx)}
                              className={`w-full rounded-xl border-2 p-2.5 text-xs font-bold text-start transition-all ${
                                active
                                  ? "border-[#2563EB] bg-[#EFF6FF] dark:bg-[#2563EB]/20"
                                  : paired
                                    ? "border-emerald-400 bg-emerald-50/70 dark:bg-emerald-500/15"
                                    : "border-border bg-muted/30"
                              }`}
                            >
                              <BidiStatement text={left} />
                            </button>
                          );
                        })}
                      </div>
                      <div className="space-y-2">
                        {currentQ.rightItems.map((right, rIdx) => {
                          const pairedLeft = Object.entries(matchingMap).find(([, r]) => r === rIdx)?.[0];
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
                              className={`w-full rounded-xl border-2 p-2.5 text-xs font-bold text-start transition-all ${
                                pairedLeft !== undefined
                                  ? "border-emerald-400 bg-emerald-50/70 dark:bg-emerald-500/15"
                                  : "border-border bg-muted/30"
                              }`}
                            >
                              <BidiStatement text={right} />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <Button
                      disabled={submitting1v1 || Boolean(tapped1v1) || Object.keys(matchingMap).length < currentQ.leftItems.length}
                      onClick={() => {
                        const sel = currentQ.leftItems!.map((_, i) => matchingMap[i] ?? -1);
                        void handleSubmit1v1Answer({ matchingSelection: sel });
                      }}
                      className="w-full h-11 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-black text-sm"
                    >
                      تأكيد التوصيل
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {(currentQ.options ?? []).map((opt, oIdx) => {
                      const isSelected = tapped1v1?.optionIndex === oIdx;
                      const optStyle = isSelected
                        ? tapped1v1?.isCorrect
                          ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-500/20 text-emerald-900 dark:text-emerald-100 scale-[1.01]"
                          : "border-rose-500 bg-rose-50 dark:bg-rose-500/20 text-rose-900 dark:text-rose-100"
                        : "border-border/80 bg-background hover:border-[#2563EB] hover:bg-[#EFF6FF]/60 dark:hover:bg-[#2563EB]/15";
                      const badgeStyle = isSelected
                        ? tapped1v1?.isCorrect
                          ? "bg-emerald-500 text-white"
                          : "bg-rose-500 text-white"
                        : "bg-muted text-foreground";
                      return (
                        <button
                          key={oIdx}
                          type="button"
                          disabled={submitting1v1 || Boolean(tapped1v1)}
                          onClick={() => void handleSubmit1v1Answer({ selectedOptionIndex: oIdx })}
                          dir={isEnQ ? "ltr" : "rtl"}
                          className={`w-full rounded-2xl border-2 px-4 py-3.5 text-start flex items-center gap-3 transition-all active:scale-[0.99] ${optStyle}`}
                        >
                          <span className={`h-8 w-8 rounded-xl font-black text-xs grid place-items-center shrink-0 transition-colors ${badgeStyle}`}>
                            {isSelected ? (
                              tapped1v1?.isCorrect ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />
                            ) : (
                              letters[oIdx] ?? oIdx + 1
                            )}
                          </span>
                          <FormattedDuelOption text={opt} isEn={Boolean(isEnQ)} />
                        </button>
                      );
                    })}
                  </div>
                )}
              </motion.div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // GUEST INVITE LANDING PAGE (/play/:code) — HIGH-IMPACT ESPORTS ARENA DESIGN
  // ═══════════════════════════════════════════════════════════════════════════
  return (
    <div
      className="min-h-screen bg-[radial-gradient(ellipse_at_top,_rgba(37,99,235,0.14),_transparent_55%)] bg-background px-4 py-6 sm:py-10"
      dir="rtl"
    >
      <div className="max-w-lg mx-auto space-y-5">
        {/* Bold Esports Arena Brand Header */}
        <div className="text-center space-y-2">
          <span className="inline-flex items-center gap-2 rounded-full bg-[#0F172A] text-white dark:bg-[#2563EB] px-4 py-1.5 text-xs font-black shadow-sm">
            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
            منصة د. محمود المهدي · ساحة التنافس لايف
          </span>
          <h1 className="text-2xl sm:text-3xl font-black text-foreground tracking-tight">
            قدّ التحدّي قصاد صحابك؟
          </h1>
          <div className="flex items-center justify-center gap-2 text-xs font-extrabold text-muted-foreground">
            <span>ليك <strong className="text-[#2563EB]">3 تجارب مجانية</strong> بدون اشتراك</span>
            <span className="inline-flex items-center gap-1">
              {[1, 2, 3].map((pip) => (
                <span key={pip} className="h-2 w-5 rounded-full bg-[#2563EB]/85 inline-block" />
              ))}
            </span>
          </div>
        </div>

        {/* Exhausted 3/3 Trials Conversion Screen */}
        {exhausted ? (
          <SubscribeConversionCard
            title="خلصت الـ 3 تجارب المجانية!"
            subtitle="سعدنا جداً بمشاركتك في التحدّي! اشترك الآن في منصة د. محمود المهدي عشان تكمل تحدّي صحابك بدون حدود وتفتح كل الدروس والملخصات."
          />
        ) : (
          <div className="rounded-3xl border border-border bg-card p-5 sm:p-6 shadow-lg space-y-5">
            {/* Room Code Finder (when no code in URL or error) */}
            {(!preview || previewError) && (
              <div className="space-y-2.5">
                <label className="text-xs font-extrabold text-foreground flex items-center gap-1.5">
                  <KeyRound className="h-4 w-4 text-[#2563EB]" />
                  كود الغرفة (4 أرقام)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    value={codeInput}
                    onChange={(e) => setCodeInput(e.target.value.replace(/\D/g, "").slice(0, 4))}
                    placeholder="مثلاً: 4821"
                    className="flex-1 h-12 rounded-2xl border border-border bg-muted/40 px-4 text-center text-lg font-black tracking-[0.25em] tabular-nums focus:outline-none focus:border-[#2563EB]"
                  />
                  <Button
                    type="button"
                    disabled={loadingPreview || codeInput.length !== 4}
                    onClick={() => void loadPreview(codeInput)}
                    className="h-12 px-5 rounded-2xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-black text-sm"
                  >
                    {loadingPreview ? <Loader2 className="h-4 w-4 animate-spin" /> : "ابحث"}
                  </Button>
                </div>
                {previewError && (
                  <p className="text-xs font-bold text-rose-600 flex items-center gap-1.5">
                    <XCircle className="h-4 w-4 shrink-0" />
                    {previewError}
                  </p>
                )}
              </div>
            )}

            {/* High-Impact Esports Room Preview Banner */}
            {preview && (
              <div className="rounded-2xl bg-gradient-to-br from-[#0F172A] via-[#1E3A8A] to-[#2563EB] p-5 text-white space-y-3.5 shadow-xl border border-white/10 relative overflow-hidden">
                <div className="pointer-events-none absolute -top-10 -left-10 h-32 w-32 rounded-full bg-blue-400/20 blur-2xl" />
                <div className="pointer-events-none absolute -bottom-10 -right-10 h-32 w-32 rounded-full bg-amber-400/15 blur-2xl" />

                <div className="relative flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 border border-white/20 px-3 py-1 text-[11px] font-black">
                    {preview.isGroupBattle ? <Users className="h-3.5 w-3.5 text-amber-300" /> : <Swords className="h-3.5 w-3.5 text-amber-300" />}
                    {preview.isGroupBattle ? "بطولة جماعية لايف (3 – 30 طالب)" : "مبارزة 1 ضد 1 لايف"}
                  </span>
                  <span className="rounded-full bg-amber-400 text-amber-950 px-3 py-1 text-xs font-black tabular-nums shadow-xs">
                    كود {preview.roomCode}
                  </span>
                </div>

                <div className="relative flex items-center gap-3">
                  <div className="h-12 w-12 rounded-2xl bg-white/15 border border-white/25 grid place-items-center shrink-0">
                    <Trophy className="h-6 w-6 text-amber-300" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold text-blue-200">دعوة تحدّي مباشرة من:</p>
                    <p className="text-lg font-black leading-snug truncate">
                      {preview.inviterName}
                    </p>
                  </div>
                </div>

                {/* Clear Breakdown of Exact Units & Lessons Included in the Challenge */}
                <div className="rounded-xl bg-white/12 border border-white/20 p-3 space-y-2 text-right">
                  <p className="text-[11px] font-black text-blue-100">
                    التحدّي على المحتوى ده بالتحديد:
                  </p>
                  {preview.scopeDetails && preview.scopeDetails.length > 0 ? (
                    <div className="space-y-2">
                      {preview.scopeDetails.map((item, uIdx) => (
                        <div key={uIdx} className="space-y-1">
                          <p
                            className="text-xs font-extrabold text-white"
                            dir={isPrimarilyEnglish(item.unit) ? "ltr" : "rtl"}
                          >
                            <BidiStatement text={item.unit} />
                          </p>
                          {item.lessons.length > 0 && (
                            <ul className="space-y-1 pr-2">
                              {item.lessons.map((lName, lIdx) => (
                                <li
                                  key={lIdx}
                                  className="text-[11px] font-semibold text-blue-50 flex items-start gap-1.5"
                                  dir={isPrimarilyEnglish(lName) ? "ltr" : "rtl"}
                                >
                                  <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-amber-300 shrink-0" />
                                  <span className="leading-snug">
                                    <BidiStatement text={lName} />
                                  </span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs font-bold text-white">
                      <BidiStatement text={preview.scopeLabel} />
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-blue-100">
                  <span className="rounded-lg bg-white/15 px-2 py-0.5">
                    {preview.track === "en" ? "مسار اللغات" : "المسار العام"}
                  </span>
                  <span className="rounded-lg bg-white/15 px-2 py-0.5">{preview.totalQuestions} سؤال</span>
                  {preview.questionTypesSummary && (
                    <span className="rounded-lg bg-white/15 px-2 py-0.5">{preview.questionTypesSummary}</span>
                  )}
                  {preview.isGroupBattle && (
                    <span className="rounded-lg bg-white/15 px-2 py-0.5 flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {preview.perQuestionSec}ث/سؤال · {preview.playerCount} في الغرفة
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Already Subscribed Notice */}
            {alreadySubscribedCode && (
              <div className="rounded-2xl border border-emerald-300 bg-emerald-50 dark:bg-emerald-500/15 p-4 space-y-2.5 text-center">
                <p className="text-sm font-black text-emerald-800 dark:text-emerald-200">
                  الرقم ده مشترك بالفعل في المنصة!
                </p>
                <p className="text-xs text-emerald-700 dark:text-emerald-300 font-semibold">
                  سجّل دخولك بحسابك وادخل الغرفة فوراً من غير قيود على عدد المرات.
                </p>
                <Button
                  onClick={() => navigate(`/platform/duels?room=${alreadySubscribedCode}`)}
                  className="w-full h-10 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs"
                >
                  افتح المنصة وادخل الغرفة ({alreadySubscribedCode})
                </Button>
              </div>
            )}

            {/* Logged-in Subscriber Quick-Entry Banner (prevents accidentally overwriting subscriber cookie!) */}
            {hasSubscriberLogin && preview && (
              <div className="rounded-2xl border-2 border-emerald-400/70 bg-emerald-50/90 dark:bg-emerald-500/15 p-4 space-y-2.5 text-center">
                <p className="text-sm font-black text-emerald-800 dark:text-emerald-200">
                  أنت مسجّل دخولك بالفعل في المنصة!
                </p>
                <p className="text-xs text-emerald-700 dark:text-emerald-300 font-semibold">
                  ادخل الغرفة من حسابك مباشرة بدون حد الـ 3 تجارب وبنقطك في لوحة الأبطال.
                </p>
                <Button
                  type="button"
                  onClick={() => navigate(`/platform/duels?room=${preview.roomCode}`)}
                  className="w-full h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm"
                >
                  ادخل الغرفة من حسابي الآن ({preview.roomCode})
                </Button>
              </div>
            )}

            {/* Fast 2-Field Guest Entry Form */}
            {preview && (
              <form onSubmit={handleJoinAsGuest} className="space-y-3.5">
                <div className="space-y-1.5">
                  <label className="text-xs font-extrabold text-foreground flex items-center gap-1.5">
                    <User className="h-3.5 w-3.5 text-[#2563EB]" />
                    اسمك اللي هيظهر في الترتيب
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={60}
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    placeholder="مثلاً: يوسف أحمد"
                    className="w-full h-11 rounded-xl border border-border bg-muted/30 px-3.5 text-sm font-bold focus:outline-none focus:border-[#2563EB] focus:bg-background"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-extrabold text-foreground flex items-center gap-1.5">
                    <Phone className="h-3.5 w-3.5 text-[#2563EB]" />
                    رقم موبايلك (لحفظ الـ 3 تجارب المجانية)
                  </label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    required
                    value={guestPhone}
                    onChange={(e) => setGuestPhone(e.target.value.replace(/[^\d+]/g, "").slice(0, 14))}
                    placeholder="01xxxxxxxxx"
                    dir="ltr"
                    className="w-full h-11 rounded-xl border border-border bg-muted/30 px-3.5 text-sm font-bold text-left tabular-nums focus:outline-none focus:border-[#2563EB] focus:bg-background"
                  />
                </div>

                <Button
                  type="submit"
                  disabled={joining}
                  className="w-full h-12 rounded-2xl bg-[#2563EB] hover:bg-[#1D4ED8] border-b-2 border-[#1E40AF] text-white font-black text-base gap-2 shadow-md"
                >
                  {joining ? <Loader2 className="h-5 w-5 animate-spin" /> : <Play className="h-5 w-5 fill-white" />}
                  ادخل التحدّي الآن مجاناً!
                </Button>

                <p className="text-center text-[11px] text-muted-foreground font-semibold">
                  مشترك بالفعل في المنصة؟{" "}
                  <button
                    type="button"
                    onClick={() => navigate(`/platform/duels?room=${preview.roomCode}`)}
                    className="text-[#2563EB] font-extrabold hover:underline"
                  >
                    ادخل من حسابك هنا
                  </button>
                </p>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
