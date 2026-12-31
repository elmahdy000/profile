import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowRight,
  Clock,
  Flame,
  Layers,
  Loader2,
  RotateCcw,
  Shuffle,
  Sparkles,
  Swords,
  Target,
  Trophy,
  Volume2,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { studentApi } from "../kholasa/kholasa-api";
import {
  fireVictoryConfetti,
  playCorrectSound,
  playVictorySound,
  playWrongSound,
  unlockVictoryAudio,
} from "./duelEffects";
import { FormattedDuelPrompt, FormattedDuelOption } from "./FormattedDuelQuestion";
import { isTrustedUserEvent, useExamAntiCheat } from "@/components/security/ExamAntiCheat";
import type {
  ActiveDuelResponse,
  DuelAnswerFeedback,
  DuelUnitGroup,
  SanitizedDuelQuestion,
} from "./types";

type DifficultyId = "easy" | "medium" | "hard";

const DIFFICULTIES: Array<{
  id: DifficultyId;
  label: string;
  rivalName: string;
  pullEverySec: number;
  desc: string;
  accent: string;
}> = [
  {
    id: "easy",
    label: "هادي",
    rivalName: "ضغط الوقت",
    pullEverySec: 25,
    desc: "سحبة كل 25 ثانية",
    accent: "border-emerald-400/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  },
  {
    id: "medium",
    label: "متوازن",
    rivalName: "ضغط الوقت",
    pullEverySec: 20,
    desc: "سحبة كل 20 ثانية",
    accent: "border-amber-400/50 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  },
  {
    id: "hard",
    label: "سريع",
    rivalName: "ضغط الوقت",
    pullEverySec: 12,
    desc: "سحبة كل 12 ثانية",
    accent: "border-rose-400/50 bg-rose-500/10 text-rose-700 dark:text-rose-300",
  },
];

const WIN_TARGET = 4; // +4 player wins, -4 rival wins
const ARABIC_LETTERS = ["أ", "ب", "ج", "د", "هـ", "و"];
const ENGLISH_LETTERS = ["A", "B", "C", "D", "E", "F"];

function isEnglishText(str: string): boolean {
  const letters = (str || "").replace(/[^A-Za-z\u0600-\u06FF]/g, "");
  if (!letters) return false;
  const en = (letters.match(/[A-Za-z]/g) || []).length;
  return en / letters.length > 0.55;
}

interface TugOfWarViewProps {
  subject: string;
  track: "ar" | "en";
  studentName: string;
  studentAvatar?: string | null;
  units: DuelUnitGroup[];
  onBack: () => void;
  onFinished?: () => void;
}

type Phase = "setup" | "playing" | "finished";

export function TugOfWarView({
  subject,
  track,
  studentName,
  studentAvatar,
  units,
  onBack,
  onFinished,
}: TugOfWarViewProps) {
  const { toast } = useToast();
  const unlockedLessons = useMemo(
    () => units.flatMap((u) => u.lessons.filter((l) => l.unlocked && Math.max(l.mcqCount, l.trueFalseCount) >= 3)),
    [units],
  );

  const [pickedKey, setPickedKey] = useState<string>(() => {
    const first = unlockedLessons[0];
    return first ? `${first.unit}|||${first.lesson}` : "";
  });
  const [difficulty, setDifficulty] = useState<DifficultyId>("medium");
  const [phase, setPhase] = useState<Phase>("setup");
  const [starting, setStarting] = useState(false);

  // Active match state
  const [duelId, setDuelId] = useState<number | null>(null);
  const [questions, setQuestions] = useState<SanitizedDuelQuestion[]>([]);
  const [qCursor, setQCursor] = useState(0);
  const [ropePos, setRopePos] = useState(0); // -WIN_TARGET .. +WIN_TARGET
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [answeredCount, setAnsweredCount] = useState(0);
  const [totalXp, setTotalXp] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [rivalProgress, setRivalProgress] = useState(0); // 0..100
  const [submitting, setSubmitting] = useState(false);
  const [shakeKey, setShakeKey] = useState(0);
  const [burstText, setBurstText] = useState<{ id: number; text: string; tone: "win" | "power" | "rival" } | null>(null);
  const [lastResultTone, setLastResultTone] = useState<"idle" | "correct" | "wrong">("idle");
  const [winner, setWinner] = useState<"player" | "rival" | null>(null);

  const activeDiff = DIFFICULTIES.find((d) => d.id === difficulty) || DIFFICULTIES[1];
  const currentQuestion = questions[qCursor] || null;

  useExamAntiCheat({
    enabled: Boolean(phase === "playing" && currentQuestion),
    allowInputTyping: false,
    onViolation: (kind) => {
      if (kind === "copy_attempt" || kind === "devtools_shortcut" || kind === "extension_injected") {
        toast({
          variant: "destructive",
          title: "تنبيه حماية المنافسة",
          description: "ممنوع النسخ أو استخدام إضافات المساعدة أثناء التحدي.",
        });
      }
    },
  });
  const burstIdRef = useRef(0);
  const finishedOnceRef = useRef(false);
  const advanceTimerRef = useRef<number | null>(null);
  const duelIdRef = useRef<number | null>(null);
  const submittingRef = useRef(false);
  const rivalTimerMsRef = useRef(0);
  const ropePosRef = useRef(0);

  useEffect(() => {
    duelIdRef.current = duelId;
  }, [duelId]);

  useEffect(() => {
    submittingRef.current = submitting;
  }, [submitting]);

  useEffect(() => {
    return () => {
      if (advanceTimerRef.current) {
        window.clearTimeout(advanceTimerRef.current);
        advanceTimerRef.current = null;
      }
    };
  }, []);
  const updateRopePos = useCallback((delta: number): number => {
    const next = Math.max(-WIN_TARGET, Math.min(WIN_TARGET, ropePosRef.current + delta));
    ropePosRef.current = next;
    setRopePos(next);
    return next;
  }, []);

  const triggerBurst = useCallback((text: string, tone: "win" | "power" | "rival") => {
    burstIdRef.current += 1;
    const id = burstIdRef.current;
    setBurstText({ id, text, tone });
    window.setTimeout(() => {
      setBurstText((prev) => (prev?.id === id ? null : prev));
    }, 950);
  }, []);

  const endMatch = useCallback(
    (who: "player" | "rival") => {
      if (finishedOnceRef.current) return;
      finishedOnceRef.current = true;
      if (advanceTimerRef.current) {
        window.clearTimeout(advanceTimerRef.current);
        advanceTimerRef.current = null;
      }
      setSubmitting(false);
      setWinner(who);
      setPhase("finished");
      if (who === "player") {
        const played = playVictorySound();
        fireVictoryConfetti();
        try {
          window.dispatchEvent(
            new CustomEvent("edu:celebrate", {
              detail: {
                title: played === "siuuu" ? "SIUUU! كسبت شدّ الحبل!" : "لولولولولوي! كسبت شدّ الحبل!",
                message: played === "siuuu" ? "إيدو بيحتفل معاك بتحية الأبطال!" : "إيدو بيزغرّطلك على الفوز الجامد ده!",
                tone: played,
              },
            }),
          );
        } catch {
          // ignore
        }
        try {
          navigator.vibrate?.([40, 30, 80]);
        } catch {
          // ignore
        }
      } else {
        playWrongSound();
      }
      const activeId = duelIdRef.current;
      if (activeId) {
        // Properly finalize solo_trial on the server so it never lingers as "active"
        studentApi(`/api/learning/duels/${activeId}/finish-early`, {
          method: "POST",
        })
          .catch(() => {})
          .finally(() => {
            onFinished?.();
          });
      } else {
        onFinished?.();
      }
    },
    [onFinished],
  );

  // Start match using REAL curriculum questions from backend /solo-trial
  const startMatch = async (overrideKey?: string) => {
    unlockVictoryAudio();
    const targetKey = overrideKey || pickedKey;
    const targetLesson =
      unlockedLessons.find((l) => `${l.unit}|||${l.lesson}` === targetKey) ||
      unlockedLessons[0];
    if (!targetLesson) {
      toast({ title: "مفيش دروس متاحة حالياً", variant: "destructive" });
      return;
    }

    setStarting(true);
    try {
      if (advanceTimerRef.current) {
        window.clearTimeout(advanceTimerRef.current);
        advanceTimerRef.current = null;
      }
      const questionFilter: "mcq" | "true_false" =
        targetLesson.mcqCount >= 3 ? "mcq" : "true_false";
      const created = await studentApi<{ duelId: number }>("/api/learning/duels/solo-trial", {
        method: "POST",
        body: JSON.stringify({
          subject,
          unit: targetLesson.unit,
          lesson: targetLesson.lesson,
          questionCount: 15,
          questionFilter,
        }),
      });
      const detail = await studentApi<ActiveDuelResponse>(`/api/learning/duels/${created.duelId}`);
      // Keep strictly sequential displayIndex prefix so client never skips a server index (prevents 409)
      const sorted = [...(detail.questions || [])].sort((a, b) => a.displayIndex - b.displayIndex);
      const playable: typeof sorted = [];
      for (const q of sorted) {
        const isPlayable =
          (q.questionType === "mcq" || q.questionType === "true_false") &&
          Array.isArray(q.options) &&
          q.options.length >= 2;
        if (!isPlayable) break;
        playable.push(q);
      }
      if (playable.length === 0) {
        toast({ title: "الدرس ده مفيهوش أسئلة اختياري أو صح/غلط كفاية حالياً", variant: "destructive" });
        return;
      }

      finishedOnceRef.current = false;
      rivalTimerMsRef.current = 0;
      ropePosRef.current = 0;
      setSubmitting(false);
      setDuelId(created.duelId);
      setQuestions(playable);
      setQCursor(0);
      setRopePos(0);
      setStreak(0);
      setBestStreak(0);
      setCorrectCount(0);
      setAnsweredCount(0);
      setTotalXp(0);
      setElapsedSec(0);
      setRivalProgress(0);
      setWinner(null);
      setLastResultTone("idle");
      setBurstText(null);
      setPhase("playing");
    } catch (err: any) {
      toast({
        title: "تعذر بدء لعبة شدّ الحبل",
        description: err?.message || "حاول مرة أخرى",
        variant: "destructive",
      });
    } finally {
      setStarting(false);
    }
  };

  // Match clock + Rival AI pull loop
  useEffect(() => {
    if (phase !== "playing") return;
    const stepMs = 100;
    const pullMs = activeDiff.pullEverySec * 1000;
    const id = window.setInterval(() => {
      // Pause rival pressure while an answer request or feedback transition is in flight
      if (submittingRef.current || finishedOnceRef.current) return;
      rivalTimerMsRef.current += stepMs;
      setRivalProgress(Math.min(100, Math.round((rivalTimerMsRef.current / pullMs) * 100)));
      if (rivalTimerMsRef.current >= pullMs) {
        rivalTimerMsRef.current = 0;
        setRivalProgress(0);
        setShakeKey((k) => k + 1);
        triggerBurst("ضغط الوقت سحب خطوة!", "rival");
        const next = updateRopePos(-1);
        if (next <= -WIN_TARGET) {
          window.setTimeout(() => endMatch("rival"), 120);
        }
      }
    }, stepMs);
    const secId = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => {
      window.clearInterval(id);
      window.clearInterval(secId);
    };
  }, [phase, activeDiff.pullEverySec, endMatch, triggerBurst, updateRopePos]);

  const handleAnswer = async (optIdx: number) => {
    if (phase !== "playing" || !duelId || !currentQuestion || submitting || finishedOnceRef.current) return;
    unlockVictoryAudio();
    setSubmitting(true);
    let scheduledAdvance = false;
    try {
      const fb = await studentApi<DuelAnswerFeedback>(`/api/learning/duels/${duelId}/answer`, {
        method: "POST",
        body: JSON.stringify({
          displayIndex: currentQuestion.displayIndex,
          selectedOptionIndex: optIdx,
        }),
      });

      setAnsweredCount((c) => c + 1);
      setTotalXp((x) => x + (fb.pointsAwarded || 0));

      if (fb.isCorrect) {
        const nextStreak = streak + 1;
        const isPowerPull = nextStreak >= 3;
        const pullSteps = isPowerPull ? 2 : 1;
        setStreak(nextStreak);
        setBestStreak((b) => Math.max(b, nextStreak));
        setCorrectCount((c) => c + 1);
        setLastResultTone("correct");
        playCorrectSound(nextStreak);
        // Reset rival tension slightly on every correct answer!
        rivalTimerMsRef.current = Math.max(0, rivalTimerMsRef.current - 1800);
        triggerBurst(isPowerPull ? `شدّة خارقة ×2! 🔥` : `شدّيت الحبل! +1`, isPowerPull ? "power" : "win");

        const nextPos = updateRopePos(pullSteps);
        if (nextPos >= WIN_TARGET) {
          scheduledAdvance = true;
          advanceTimerRef.current = window.setTimeout(() => endMatch("player"), 220);
          return;
        }
      } else {
        setStreak(0);
        setLastResultTone("wrong");
        setShakeKey((k) => k + 1);
        playWrongSound();
        try {
          navigator.vibrate?.(70);
        } catch {
          // ignore
        }
        triggerBurst("غلطة! الحبل اتشد عليك", "rival");
        const nextPos = updateRopePos(-1);
        if (nextPos <= -WIN_TARGET) {
          scheduledAdvance = true;
          advanceTimerRef.current = window.setTimeout(() => endMatch("rival"), 220);
          return;
        }
      }

      // Keep submitting locked until qCursor advances to prevent duplicate POST /answer (409)
      scheduledAdvance = true;
      advanceTimerRef.current = window.setTimeout(() => {
        advanceTimerRef.current = null;
        setLastResultTone("idle");
        if (qCursor + 1 >= questions.length) {
          endMatch(ropePosRef.current >= 0 ? "player" : "rival");
        } else {
          setQCursor((c) => c + 1);
          setSubmitting(false);
        }
      }, 280);
    } catch (err: any) {
      toast({
        title: "تعذر إرسال الإجابة",
        description: err?.message || "حاول مرة أخرى",
        variant: "destructive",
      });
    } finally {
      if (!scheduledAdvance) {
        setSubmitting(false);
      }
    }
  };

  const accuracy = answeredCount > 0 ? Math.round((correctCount / answeredCount) * 100) : 0;

  // ── SETUP PHASE ─────────────────────────────────────────────────────────────
  if (phase === "setup") {
    const pickedObj = unlockedLessons.find((l) => `${l.unit}|||${l.lesson}` === pickedKey) || unlockedLessons[0];
    const studentInitial = (studentName || "أ").trim().charAt(0) || "أ";
    return (
      <div className="max-w-xl mx-auto space-y-4 pb-10" dir="rtl">
        {/* Top Bar */}
        <div className="flex items-center justify-between gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onBack}
            className="h-9 px-2 rounded-xl text-xs font-extrabold text-[#1D4ED8] dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-500/10 gap-1 cursor-pointer"
          >
            <ArrowRight className="h-4 w-4" /> الألعاب
          </Button>
          <h1 className="text-lg sm:text-xl font-black text-foreground">شدّ الحبل</h1>
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#1D4ED8] dark:text-blue-300">
            <Swords className="h-4 w-4" />
          </span>
        </div>

        {/* Rope Preview Card (Real student vs Timer pressure — no fake rival names/faces) */}
        <div className="rounded-3xl border border-blue-200/70 dark:border-blue-500/25 bg-gradient-to-l from-sky-50 via-blue-50/70 to-indigo-50/60 dark:from-[#0b1630] dark:via-[#102042] dark:to-[#121933] px-4 py-5 shadow-xs">
          <div className="flex items-center justify-between gap-3">
            {/* Student badge */}
            <div className="flex flex-col items-center gap-1 shrink-0">
              <div className="h-14 w-14 sm:h-16 sm:w-16 rounded-full ring-2 ring-[#2563EB] bg-white dark:bg-slate-800 overflow-hidden grid place-items-center shadow-sm">
                {studentAvatar ? (
                  <img src={studentAvatar} alt={studentName} className="h-full w-full object-cover" />
                ) : (
                  <span className="text-xl font-black text-[#1D4ED8]">{studentInitial}</span>
                )}
              </div>
              <span className="text-[10.5px] font-black text-foreground">أنت</span>
            </div>

            {/* 3D Rope visual + marker ticks */}
            <div className="flex-1 min-w-0 flex flex-col items-center gap-1.5">
              <div className="w-full h-12 rounded-2xl bg-white/95 overflow-hidden grid place-items-center shadow-xs border border-blue-100/80">
                <img
                  src="/images/games/icon-tug.webp"
                  decoding="async"
                  alt="شدّ الحبل"
                  className="h-full w-full object-contain scale-125"
                />
              </div>
              <div className="flex items-center justify-center gap-2.5">
                {Array.from({ length: 9 }).map((_, idx) => (
                  <span
                    key={idx}
                    className={`rounded-full ${
                      idx === 4
                        ? "h-3 w-1 bg-rose-500"
                        : "h-2 w-0.5 bg-blue-400/70"
                    }`}
                  />
                ))}
              </div>
            </div>

            {/* Timer pressure badge */}
            <div className="flex flex-col items-center gap-1 shrink-0">
              <div className="h-14 w-14 sm:h-16 sm:w-16 rounded-full ring-2 ring-orange-400 bg-white dark:bg-slate-800 grid place-items-center shadow-sm">
                <Clock className="h-7 w-7 text-orange-500" />
              </div>
              <span className="text-[10.5px] font-black text-foreground">الوقت</span>
            </div>
          </div>
        </div>

        {/* Crisp Rule Strips */}
        <div className="space-y-2">
          <div className="flex items-center gap-3 rounded-2xl border border-border/80 bg-card px-3.5 py-2.5 shadow-xs">
            <span className="h-9 w-9 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#2563EB] dark:text-blue-300 grid place-items-center shrink-0">
              <Target className="h-5 w-5" />
            </span>
            <p className="text-xs sm:text-sm font-black text-foreground">كل إجابة صح بتشد الحبل ناحيتك</p>
          </div>
          <div className="flex items-center gap-3 rounded-2xl border border-border/80 bg-card px-3.5 py-2.5 shadow-xs">
            <span className="h-9 w-9 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#2563EB] dark:text-blue-300 grid place-items-center shrink-0">
              <Layers className="h-5 w-5" />
            </span>
            <p className="text-xs sm:text-sm font-black text-foreground">3 إجابات صح متتالية تضاعف قوة السحب ×2</p>
          </div>
        </div>

        {/* Step 1: Lesson Picker with 3D Crystal Brain */}
        <div className="space-y-2.5 pt-1">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="h-6 w-6 rounded-lg bg-blue-50 dark:bg-blue-500/20 text-[#1D4ED8] dark:text-blue-300 text-xs font-black grid place-items-center">
                1
              </span>
              <h3 className="text-sm font-black text-foreground">اختار الدرس</h3>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                if (unlockedLessons.length === 0) return;
                const r = unlockedLessons[Math.floor(Math.random() * unlockedLessons.length)];
                setPickedKey(`${r.unit}|||${r.lesson}`);
              }}
              className="h-8 rounded-xl border-blue-300/80 text-[#1D4ED8] dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-500/10 text-[11px] font-black gap-1 cursor-pointer"
            >
              <Shuffle className="h-3.5 w-3.5" /> درس عشوائي
            </Button>
          </div>

          <div className="rounded-2xl border border-border/80 bg-card p-3 sm:p-3.5 flex items-center gap-3 shadow-xs">
            <div className="h-20 w-20 rounded-xl bg-white border border-blue-100 p-1 grid place-items-center shrink-0 overflow-hidden shadow-xs">
              <img
                src="/images/games/icon-brain.webp"
                decoding="async"
                alt="الدرس"
                className="h-full w-full object-contain"
              />
            </div>
            <div className="flex-1 min-w-0 space-y-1.5">
              {pickedObj && (
                <p className="text-[11px] font-extrabold text-muted-foreground truncate">
                  {pickedObj.unit}
                </p>
              )}
              <select
                value={pickedKey}
                onChange={(e) => setPickedKey(e.target.value)}
                className="w-full h-11 rounded-xl border border-blue-200/80 dark:border-blue-500/30 bg-background px-3 text-xs sm:text-sm font-black text-foreground"
              >
                {units.map((u) => {
                  const list = u.lessons.filter((l) => l.unlocked && Math.max(l.mcqCount, l.trueFalseCount) >= 3);
                  if (!list.length) return null;
                  return (
                    <optgroup key={u.unit} label={u.unit}>
                      {list.map((l) => (
                        <option key={`${l.unit}|||${l.lesson}`} value={`${l.unit}|||${l.lesson}`}>
                          {l.lesson}
                        </option>
                      ))}
                    </optgroup>
                  );
                })}
              </select>
            </div>
          </div>
        </div>

        {/* Step 2: Segmented Pull Speed Selector */}
        <div className="space-y-2.5 pt-1">
          <div className="flex items-center gap-2">
            <span className="h-6 w-6 rounded-lg bg-blue-50 dark:bg-blue-500/20 text-[#1D4ED8] dark:text-blue-300 text-xs font-black grid place-items-center">
              2
            </span>
            <h3 className="text-sm font-black text-foreground">سرعة السحب</h3>
          </div>
          <div className="grid grid-cols-3 rounded-2xl border border-blue-200/80 dark:border-border bg-card overflow-hidden shadow-xs divide-x divide-x-reverse divide-blue-100 dark:divide-border">
            {DIFFICULTIES.map((d) => {
              const active = difficulty === d.id;
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setDifficulty(d.id)}
                  className={`py-3 px-2 text-center transition cursor-pointer ${
                    active
                      ? "bg-[#0044CC] text-white font-black"
                      : "bg-card hover:bg-muted/50 text-foreground"
                  }`}
                >
                  <div className="text-sm font-black">{d.label}</div>
                  <div className={`text-[10.5px] font-semibold mt-0.5 leading-snug ${active ? "text-blue-100" : "text-muted-foreground"}`}>
                    {d.desc}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Primary CTA */}
        <div className="space-y-2 pt-1">
          <Button
            type="button"
            disabled={starting || unlockedLessons.length === 0}
            onClick={() => void startMatch()}
            className="w-full h-12 rounded-2xl bg-[#0055EE] hover:bg-[#0044CC] text-white font-black text-sm gap-2 shadow-md cursor-pointer"
          >
            {starting ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" /> بنجهّز الحلبة...
              </>
            ) : (
              <span>ابدأ اللعب</span>
            )}
          </Button>
          <p className="text-center text-[11px] font-bold text-muted-foreground">
            نقاط XP وزغروطة عند الفوز
          </p>
        </div>
      </div>
    );
  }

  // ── FINISHED PHASE ──────────────────────────────────────────────────────────
  if (phase === "finished") {
    const didWin = winner === "player";
    return (
      <div className="max-w-xl mx-auto space-y-5 pb-10" dir="rtl">
        <motion.div
          initial={{ opacity: 0, scale: 0.94, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ type: "spring", stiffness: 280, damping: 22 }}
          className={`rounded-3xl p-6 text-white text-center space-y-4 shadow-xl ${
            didWin
              ? "bg-gradient-to-bl from-emerald-600 via-[#2563EB] to-indigo-700"
              : "bg-gradient-to-bl from-slate-800 via-indigo-900 to-slate-900"
          }`}
        >
          <div className="mx-auto h-16 w-16 rounded-2xl bg-white/15 grid place-items-center">
            {didWin ? <Trophy className="h-9 w-9 text-amber-300" /> : <Swords className="h-9 w-9 text-rose-300" />}
          </div>
          <div>
            <h2 className="text-2xl font-black">
              {didWin ? "عاش يا بطل! شدّيت المنافس وغلبته!" : "قريب جداً! جولة تانية وهتشدّه!"}
            </h2>
            <p className="text-xs sm:text-sm text-white/85 font-semibold mt-1">
              {didWin
                ? "أداء خرافي وسرعة عالية — كمّل بنفس الحماس!"
                : "ركّز في أول 3 أسئلة عشان تفعّل الشدّة الخارقة ×2."}
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2.5 pt-2">
            <div className="rounded-2xl bg-white/10 p-3">
              <div className="text-xl font-black text-amber-300">{totalXp}</div>
              <div className="text-[11px] font-bold text-white/80">نقطة</div>
            </div>
            <div className="rounded-2xl bg-white/10 p-3">
              <div className="text-xl font-black text-emerald-300">{accuracy}%</div>
              <div className="text-[11px] font-bold text-white/80">نسبة الصح</div>
            </div>
            <div className="rounded-2xl bg-white/10 p-3">
              <div className="text-xl font-black text-sky-300">×{bestStreak}</div>
              <div className="text-[11px] font-bold text-white/80">أعلى سلسلة</div>
            </div>
          </div>

          {didWin && (
            <button
              type="button"
              onClick={() => {
                playVictorySound(true);
                fireVictoryConfetti();
              }}
              className="w-full rounded-xl bg-white/20 hover:bg-white/30 border border-white/30 px-4 py-2.5 text-xs font-extrabold text-white flex items-center justify-center gap-2 cursor-pointer"
            >
              <Volume2 className="h-4 w-4" />
              <span>اسمع الزغروطة والاحتفال</span>
            </button>
          )}
        </motion.div>

        <div className="grid grid-cols-2 gap-2.5">
          <Button
            type="button"
            onClick={() => void startMatch()}
            className="h-11 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-black text-xs gap-1.5 cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" />
            <span>{didWin ? "العب تاني" : "انتقم منه دلوقتي"}</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => setPhase("setup")}
            className="h-11 rounded-xl font-bold text-xs cursor-pointer"
          >
            اختر درس أو مستوى تاني
          </Button>
        </div>
      </div>
    );
  }

  // ── PLAYING PHASE (LIVE ROPE ARENA) ─────────────────────────────────────────
  const isEn = track === "en" || isEnglishText(currentQuestion?.prompt || "");
  const letters = isEn ? ENGLISH_LETTERS : ARABIC_LETTERS;

  return (
    <div className="max-w-2xl mx-auto space-y-4 pb-10" dir="rtl">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            if (advanceTimerRef.current) {
              window.clearTimeout(advanceTimerRef.current);
              advanceTimerRef.current = null;
            }
            const activeId = duelIdRef.current;
            finishedOnceRef.current = true;
            setSubmitting(false);
            setDuelId(null);
            setPhase("setup");
            if (activeId) {
              studentApi(`/api/learning/duels/${activeId}/finish-early`, {
                method: "POST",
              }).catch(() => {});
            }
          }}
          className="h-9 px-3 rounded-xl border border-border bg-card hover:bg-muted/60 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition"
        >
          <ArrowRight className="h-3.5 w-3.5" /> خروج
        </button>
        <div className="flex flex-wrap items-center gap-2 text-xs font-extrabold">
          {streak >= 2 && (
            <span
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1 ${
                streak >= 3
                  ? "bg-gradient-to-l from-amber-500 to-orange-500 text-white shadow-xs"
                  : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
              }`}
            >
              <Flame className="h-3.5 w-3.5" />
              <span>{streak >= 3 ? "شدّة خارقة ×2" : `سلسلة ×${streak}`}</span>
            </span>
          )}
          <span className="rounded-full border border-border bg-card px-3 py-1 font-mono text-foreground">
            <bdi dir="ltr">{elapsedSec}s</bdi>
          </span>
          <span className="rounded-full border border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 px-3 py-1 font-mono">
            <bdi dir="ltr">+{totalXp} XP</bdi>
          </span>
        </div>
      </div>

      {/* Sleek Modern Rope Arena (Zero overlap, BiDi-safe, Dark luxury frame) */}
      <motion.div
        key={shakeKey}
        animate={shakeKey > 0 ? { x: [0, -7, 7, -4, 4, 0] } : {}}
        transition={{ duration: 0.32 }}
        className={`relative rounded-3xl border p-5 sm:p-6 space-y-4 overflow-hidden shadow-lg transition-colors ${
          lastResultTone === "correct"
            ? "border-emerald-400/70 bg-gradient-to-l from-emerald-950 via-[#0d1c3d] to-[#0a1328]"
            : lastResultTone === "wrong"
              ? "border-rose-400/70 bg-gradient-to-l from-[#0d1c3d] via-[#1c1330] to-rose-950"
              : "border-white/15 bg-gradient-to-l from-[#0c1e42] via-[#0e1b38] to-[#1a1330]"
        } text-white`}
      >
        {/* Top Labels Row — Completely separated from the track! */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300">
              <Trophy className="h-4 w-4" />
            </span>
            <div className="leading-tight">
              <div className="text-xs font-black text-emerald-300">خط الفوز</div>
              <div className="text-[10px] font-semibold text-white/60">+{WIN_TARGET} خطوات</div>
            </div>
          </div>

          <div className="rounded-full border border-white/15 bg-white/10 px-3.5 py-1 text-xs font-black">
            {ropePos > 0 ? (
              <span className="text-emerald-300">
                متقدّم <bdi dir="ltr">+{ropePos}</bdi>
              </span>
            ) : ropePos < 0 ? (
              <span className="text-rose-300">
                متأخّر <bdi dir="ltr">{ropePos}</bdi>
              </span>
            ) : (
              <span className="text-amber-200">في النص (0)</span>
            )}
          </div>

          <div className="flex items-center gap-2 text-left" dir="ltr">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-rose-500/20 border border-rose-400/40 text-rose-300">
              <Zap className="h-4 w-4" />
            </span>
            <div className="leading-tight text-right">
              <div className="text-xs font-black text-rose-300">خط الخطر</div>
              <div className="text-[10px] font-semibold text-white/60">-{WIN_TARGET} خطوات</div>
            </div>
          </div>
        </div>

        {/* Dedicated Track Row — 9 glowing checkpoints + metallic gliding slider */}
        <div className="relative py-4" dir="ltr">
          {/* Base rail */}
          <div className="relative h-3 w-full rounded-full bg-white/10 overflow-hidden">
            <div
              className="absolute left-0 top-0 bottom-0 w-1/2"
              style={{ background: "linear-gradient(90deg, rgba(244,63,94,0.65) 0%, rgba(244,63,94,0.12) 100%)" }}
            />
            <div
              className="absolute right-0 top-0 bottom-0 w-1/2"
              style={{ background: "linear-gradient(270deg, rgba(16,185,129,0.75) 0%, rgba(56,189,248,0.18) 100%)" }}
            />
          </div>

          {/* 9 checkpoint dots (-4..+4) */}
          <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 flex items-center justify-between px-1 pointer-events-none">
            {Array.from({ length: WIN_TARGET * 2 + 1 }, (_, i) => {
              const val = i - WIN_TARGET;
              const isCenter = val === 0;
              const isEnd = Math.abs(val) === WIN_TARGET;
              return (
                <span
                  key={val}
                  className={`rounded-full transition ${
                    isCenter
                      ? "h-5 w-1 bg-white/50"
                      : isEnd
                        ? val > 0
                          ? "h-3.5 w-3.5 bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.8)]"
                          : "h-3.5 w-3.5 bg-rose-400 shadow-[0_0_10px_rgba(251,113,133,0.8)]"
                        : "h-2 w-2 bg-white/35"
                  }`}
                />
              );
            })}
          </div>

          {/* Glowing Gold/Blue Gliding Marker */}
          <motion.div
            animate={{ left: `${50 + (ropePos / WIN_TARGET) * 46}%` }}
            transition={{ type: "spring", stiffness: 280, damping: 20 }}
            className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 z-10"
          >
            <div
              className={`h-11 w-11 rounded-full border-2 border-white shadow-[0_0_24px_rgba(251,191,36,0.65)] grid place-items-center ${
                ropePos > 0
                  ? "bg-gradient-to-br from-emerald-300 via-teal-400 to-sky-500 text-[#061224]"
                  : ropePos < 0
                    ? "bg-gradient-to-br from-rose-400 via-pink-500 to-red-600 text-white"
                    : "bg-gradient-to-br from-amber-200 via-amber-400 to-yellow-600 text-[#0b1224]"
              }`}
            >
              <Sparkles className="h-5 w-5" />
            </div>
          </motion.div>
        </div>

        {/* Floating Burst Text */}
        <AnimatePresence>
          {burstText && (
            <motion.div
              key={burstText.id}
              initial={{ opacity: 0, y: 6, scale: 0.92 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12 }}
              className={`text-center text-xs font-black ${
                burstText.tone === "power"
                  ? "text-amber-300"
                  : burstText.tone === "win"
                    ? "text-emerald-300"
                    : "text-rose-300"
              }`}
            >
              {burstText.text}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Tension Bar */}
        <div className="space-y-1.5 pt-1">
          <div className="flex items-center justify-between text-[10.5px] font-bold text-white/70">
            <span>ضغط الوقت (العداد)</span>
            <span className="font-mono text-white/85">
              <bdi dir="ltr">{activeDiff.pullEverySec}s</bdi>
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-l from-rose-400 to-amber-400 transition-all duration-100"
              style={{ width: `${rivalProgress}%` }}
            />
          </div>
        </div>
      </motion.div>

      {/* Question Card */}
      {currentQuestion && (
        <motion.div
          key={`${duelId}-${qCursor}`}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-3xl border border-border bg-card p-5 space-y-4 shadow-xs"
          dir={isEn ? "ltr" : "rtl"}
        >
          <div className="flex items-center justify-between text-[11px] font-bold text-muted-foreground">
            <span>
              سؤال {qCursor + 1} / {questions.length}
            </span>
            {streak >= 2 && (
              <span className="text-amber-600 dark:text-amber-400 font-black">
                {streak >= 3 ? "الشدّة الجاية ×2!" : "إجابة صح كمان وتفعل ×2!"}
              </span>
            )}
          </div>

          <div className={`text-sm sm:text-base font-extrabold leading-relaxed ${isEn ? "text-left" : "text-right"}`}>
            <FormattedDuelPrompt text={currentQuestion.prompt} isEn={isEn} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {(currentQuestion.options || []).map((opt, idx) => (
              <button
                key={idx}
                type="button"
                disabled={submitting}
                onClick={(e) => {
                  if (!isTrustedUserEvent(e)) return;
                  void handleAnswer(idx);
                }}
                className="flex items-start gap-2.5 rounded-2xl border border-border bg-muted/35 hover:border-[#2563EB] hover:bg-[#EFF6FF] dark:hover:bg-[#2563EB]/15 px-3.5 py-3 text-xs sm:text-sm font-bold text-start transition cursor-pointer disabled:opacity-60"
              >
                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-background border border-border text-[11px] font-black text-muted-foreground">
                  {letters[idx] || idx + 1}
                </span>
                <span className="flex-1 leading-relaxed">
                  <FormattedDuelOption text={opt} isEn={isEn} />
                </span>
              </button>
            ))}
          </div>
        </motion.div>
      )}
    </div>
  );
}
