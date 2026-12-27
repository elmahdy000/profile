import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowRight,
  CheckCircle2,
  Flame,
  Loader2,
  PenLine,
  RotateCcw,
  Shuffle,
  Sparkles,
  Trophy,
  Volume2,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import type { LessonTrickSheet } from "../kholasa/kholasaTricks";
import { useTrackTrickSheets } from "./localGameData";
import {
  fireVictoryConfetti,
  playCorrectSound,
  playVictorySound,
  playWrongSound,
  unlockVictoryAudio,
} from "./duelEffects";

interface FillBlankGameViewProps {
  onBack: () => void;
  track?: "ar" | "en";
  initialScope?: "all" | { type: "unit"; unit: string } | { type: "lesson"; lesson: string; unit?: string };
  autoStart?: boolean;
}

type LocalGameScope = number | "all" | `unit:${string}`;

interface BlankQuestion {
  id: string;
  unit: string;
  lesson: string;
  prompt: string;
  answer: string;
  tag?: string;
  choices: string[];
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function resolveInitialFillScope(
  sheetsList: LessonTrickSheet[],
  initialScope?: FillBlankGameViewProps["initialScope"],
): LocalGameScope {
  if (!initialScope || initialScope === "all") return "all";
  if (initialScope.type === "unit") {
    const matchUnit = sheetsList.find(
      (s) => s.unit === initialScope.unit || s.unit.includes(initialScope.unit) || initialScope.unit.includes(s.unit),
    );
    return matchUnit ? `unit:${matchUnit.unit}` : "all";
  }
  const matchLesson = sheetsList.find(
    (s) => s.lesson === initialScope.lesson || s.lesson.includes(initialScope.lesson) || initialScope.lesson.includes(s.lesson),
  );
  if (matchLesson) return matchLesson.materialId;
  if (initialScope.unit) {
    const matchUnit = sheetsList.find(
      (s) => s.unit === initialScope.unit || s.unit.includes(initialScope.unit!) || initialScope.unit!.includes(s.unit),
    );
    if (matchUnit) return `unit:${matchUnit.unit}`;
  }
  return "all";
}

function buildRound(sheetsList: LessonTrickSheet[], scope: LocalGameScope, count = 10): BlankQuestion[] {
  const matchedSheets =
    scope === "all"
      ? sheetsList
      : typeof scope === "string" && scope.startsWith("unit:")
        ? sheetsList.filter((s) => s.unit === scope.slice(5))
        : sheetsList.filter((s) => s.materialId === scope);
  const poolSheets = matchedSheets.length > 0 ? matchedSheets : sheetsList;

  const allPicks = Array.from(
    new Set(sheetsList.flatMap((s) => s.triggers.map((t) => t.pick.trim())).filter(Boolean)),
  );

  const raw: Array<{ unit: string; lesson: string; ifSee: string; pick: string; tag?: string }> = [];
  for (const s of poolSheets) {
    for (const t of s.triggers) {
      raw.push({
        unit: s.unit,
        lesson: s.lesson,
        ifSee: t.ifSee,
        pick: t.pick.trim(),
        tag: t.tag,
      });
    }
  }

  const chosen = shuffle(raw).slice(0, Math.min(count, raw.length));
  return chosen.map((item, idx) => {
    const sameUnit = Array.from(
      new Set(
        sheetsList.filter((s) => s.unit === item.unit)
          .flatMap((s) => s.triggers.map((t) => t.pick.trim()))
          .filter((p) => p && p !== item.pick),
      ),
    );
    const other = allPicks.filter((p) => p !== item.pick && !sameUnit.includes(p));
    const distractors = [...shuffle(sameUnit), ...shuffle(other)].slice(0, 3);
    return {
      id: `${idx}-${item.pick}`,
      unit: item.unit,
      lesson: item.lesson,
      prompt: `________ : ${item.ifSee}`,
      answer: item.pick,
      tag: item.tag,
      choices: shuffle([item.pick, ...distractors]),
    };
  });
}

type Phase = "setup" | "playing" | "finished";

export function FillBlankGameView({ onBack, track = "ar", initialScope, autoStart }: FillBlankGameViewProps) {
  const { sheets, loading: sheetsLoading } = useTrackTrickSheets(track);
  const [scopeId, setScopeId] = useState<LocalGameScope>(() => resolveInitialFillScope(sheets, initialScope));
  const [phase, setPhase] = useState<Phase>(() => (autoStart && sheets.length > 0 ? "playing" : "setup"));
  const [questions, setQuestions] = useState<BlankQuestion[]>(() =>
    autoStart && sheets.length > 0 ? buildRound(sheets, resolveInitialFillScope(sheets, initialScope), 10) : [],
  );
  const [cursor, setCursor] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [correctCount, setCorrectCount] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [lastCelebration, setLastCelebration] = useState<"siuuu" | "zagharouta" | null>(null);

  const current = questions[cursor] || null;
  const accuracy = questions.length > 0 ? Math.round((correctCount / questions.length) * 100) : 0;

  const groupedUnits = useMemo(() => {
    const map = new Map<string, LessonTrickSheet[]>();
    for (const s of sheets) {
      if (!map.has(s.unit)) map.set(s.unit, []);
      map.get(s.unit)!.push(s);
    }
    return Array.from(map.entries());
  }, [sheets]);

  const startRound = (overrideScope?: LocalGameScope) => {
    if (sheets.length === 0) return;
    unlockVictoryAudio();
    const target = overrideScope ?? scopeId;
    const round = buildRound(sheets, target, 10);
    setQuestions(round);
    setCursor(0);
    setPicked(null);
    setCorrectCount(0);
    setStreak(0);
    setBestStreak(0);
    setLastCelebration(null);
    setPhase("playing");
  };

  useEffect(() => {
    if (sheets.length === 0) return;
    const resolved = resolveInitialFillScope(sheets, initialScope);
    setScopeId(resolved);
    if (autoStart && questions.length === 0) {
      setQuestions(buildRound(sheets, resolved, 10));
      setPhase("playing");
    }
  }, [sheets, initialScope, autoStart, questions.length]);

  const handlePick = (choice: string) => {
    if (!current || picked !== null) return;
    unlockVictoryAudio();
    setPicked(choice);
    const isRight = choice === current.answer;
    if (isRight) {
      const nextStreak = streak + 1;
      setStreak(nextStreak);
      setBestStreak((b) => Math.max(b, nextStreak));
      setCorrectCount((c) => c + 1);
      playCorrectSound(nextStreak);
    } else {
      setStreak(0);
      playWrongSound();
    }

    window.setTimeout(() => {
      if (cursor + 1 >= questions.length) {
        const finalCorrect = correctCount + (isRight ? 1 : 0);
        const finalPct = Math.round((finalCorrect / questions.length) * 100);
        setPhase("finished");
        if (finalPct >= 70) {
          const played = playVictorySound();
          setLastCelebration(played);
          fireVictoryConfetti();
          try {
            window.dispatchEvent(
              new CustomEvent("edu:celebrate", {
                detail:
                  played === "siuuu"
                    ? {
                        title: "SIUUU! بطل املأ الفراغات ⚽",
                        message: `قفّلت ${finalPct}% في لعبة املأ الفراغات!`,
                        tone: "siuuu",
                      }
                    : {
                        title: "لولولولولوي! شاطر يا بطل 🎉",
                        message: `جبت ${finalPct}% في لعبة املأ الفراغات!`,
                        tone: "zagharouta",
                      },
              }),
            );
          } catch {
            // ignore
          }
        }
      } else {
        setCursor((c) => c + 1);
        setPicked(null);
      }
    }, isRight ? 520 : 1050);
  };

  if (phase === "setup") {
    return (
      <div className="max-w-xl mx-auto space-y-4 pb-10 text-right" dir="rtl">
        <div className="flex items-center justify-between gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onBack}
            className="h-9 px-2 rounded-xl text-xs font-extrabold text-[#1D4ED8] dark:text-blue-300 gap-1 cursor-pointer"
          >
            <ArrowRight className="h-4 w-4" /> الألعاب
          </Button>
          <h1 className="text-lg font-black text-foreground">املأ الفراغات</h1>
          <span className="h-9 w-9 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 grid place-items-center text-emerald-600 dark:text-emerald-300">
            <Sparkles className="h-4 w-4" />
          </span>
        </div>

        <div className="rounded-3xl border border-emerald-200/80 dark:border-emerald-500/30 bg-gradient-to-l from-emerald-50 via-sky-50/70 to-white dark:from-[#0a201c] dark:via-[#0d1c2e] dark:to-[#0f172a] p-5 flex items-center gap-4 shadow-xs">
          <div className="h-20 w-20 rounded-2xl bg-gradient-to-br from-emerald-500 via-teal-500 to-sky-600 text-white shadow-lg ring-2 ring-emerald-300/60 shrink-0 grid place-items-center">
            <PenLine className="h-9 w-9 drop-shadow-sm" />
          </div>
          <div className="space-y-1">
            <h2 className="text-base sm:text-lg font-black text-foreground">كمّل الجملة بالمصطلح الصح</h2>
            <p className="text-xs font-semibold text-muted-foreground leading-relaxed">
              بنك كلمات سريع من كل دروس المنهج — اختار المصطلح المناسب للفراغ واضبط حفظك ليلة الامتحان!
            </p>
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 space-y-3 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <label className="text-sm font-black text-foreground">اختار الدرس أو جولة شاملة</label>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                if (sheets.length === 0) return;
                const rand = sheets[Math.floor(Math.random() * sheets.length)];
                setScopeId(rand.materialId);
              }}
              className="h-8 rounded-xl text-[11px] font-bold gap-1 cursor-pointer"
            >
              <Shuffle className="h-3.5 w-3.5" /> درس عشوائي
            </Button>
          </div>
          <select
            value={scopeId === "all" ? "all" : String(scopeId)}
            onChange={(e) => {
              const v = e.target.value;
              setScopeId(v === "all" ? "all" : v.startsWith("unit:") ? (`unit:${v.slice(5)}` as LocalGameScope) : Number(v));
            }}
            className="w-full h-11 rounded-xl border border-border bg-background px-3 text-xs sm:text-sm font-bold"
          >
            <option value="all">
              {track === "en" ? "جولة شاملة من كل دروس اللغات" : "جولة شاملة من كل الـ 14 درس عربي"}
            </option>
            {groupedUnits.map(([unit, list]) => (
              <optgroup key={unit} label={unit}>
                <option value={`unit:${unit}`}>وحدة كاملة: {unit}</option>
                {list.map((s) => (
                  <option key={s.materialId} value={String(s.materialId)}>
                    {s.lesson}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>

        <Button
          type="button"
          disabled={sheetsLoading || sheets.length === 0}
          onClick={() => startRound()}
          className="w-full h-12 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm shadow-md cursor-pointer gap-2"
        >
          {sheetsLoading && <Loader2 className="h-4 w-4 animate-spin" />}
          ابدأ املأ الفراغات (10 جُمل)
        </Button>
      </div>
    );
  }

  if (phase === "finished") {
    const isWin = accuracy >= 70;
    return (
      <div className="max-w-lg mx-auto space-y-4 pb-10 text-center" dir="rtl">
        <div
          className={`rounded-3xl p-6 text-white shadow-lg space-y-3 ${
            isWin
              ? "bg-gradient-to-bl from-[#0b1630] via-[#133b7a] to-emerald-700"
              : "bg-gradient-to-bl from-slate-800 to-slate-900"
          }`}
        >
          <div className="h-14 w-14 mx-auto rounded-2xl bg-amber-400 text-[#0b1224] grid place-items-center shadow-md">
            <Trophy className="h-8 w-8" />
          </div>
          <h2 className="text-xl font-black">
            {accuracy === 100
              ? "قفّلتها 100%! عالمي يا بطل 🔥"
              : isWin
                ? "شغل عالي جدًا في املأ الفراغات!"
                : "بداية حلوة — راجع وجرّب تاني"}
          </h2>
          <p className="text-sm font-bold text-blue-100">
            جاوبت {correctCount} من {questions.length} صح ({accuracy}%) · أطول سلسلة: {bestStreak}
          </p>
          {isWin && (
            <Button
              type="button"
              size="sm"
              onClick={() => playVictorySound(true, lastCelebration || undefined)}
              className="rounded-xl bg-amber-400 hover:bg-amber-300 text-[#0b1224] font-black text-xs gap-1.5 cursor-pointer"
            >
              <Volume2 className="h-4 w-4" />
              اسمع الاحتفال تاني
            </Button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <Button
            type="button"
            onClick={() => startRound()}
            className="h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs gap-1.5 cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" /> العب تاني
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => setPhase("setup")}
            className="h-11 rounded-xl font-bold text-xs cursor-pointer"
          >
            اختار درس تاني
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-xl mx-auto space-y-4 pb-10 text-right" dir="rtl">
      {/* Header & Progress */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setPhase("setup")}
          className="h-9 px-3 rounded-xl border border-border bg-card text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <ArrowRight className="h-3.5 w-3.5" /> خروج
        </button>
        <div className="flex items-center gap-2 text-xs font-black">
          {streak >= 2 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-orange-500/15 text-orange-600 dark:text-orange-300 px-2.5 py-1">
              <Flame className="h-3.5 w-3.5" /> {streak}×
            </span>
          )}
          <span className="rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 px-3 py-1 tabular-nums">
            {cursor + 1} / {questions.length}
          </span>
        </div>
      </div>

      <div className="h-2 rounded-full bg-muted overflow-hidden">
        <div
          className="h-full bg-gradient-to-l from-emerald-500 to-[#2563EB] transition-all duration-300"
          style={{ width: `${Math.round(((cursor + 1) / questions.length) * 100)}%` }}
        />
      </div>

      {current && (
        <motion.div
          key={current.id}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-3xl border border-border bg-card p-5 shadow-sm space-y-5"
        >
          <div className="space-y-2">
            <span className="inline-block rounded-full bg-blue-50 dark:bg-blue-500/15 text-[#1D4ED8] dark:text-blue-300 px-2.5 py-0.5 text-[10.5px] font-black">
              {current.lesson}
            </span>
            <p className="text-base sm:text-lg font-black text-foreground leading-loose">
              <span
                className={`inline-flex items-center justify-center min-w-[110px] px-3 py-1 mx-1 rounded-xl border-2 border-dashed text-sm font-black align-middle transition ${
                  picked === null
                    ? "border-emerald-400 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                    : picked === current.answer
                      ? "border-emerald-500 bg-emerald-500 text-white border-solid"
                      : "border-rose-500 bg-rose-500 text-white border-solid"
                }`}
              >
                {picked === null ? "؟" : current.answer}
              </span>
              <span> : {current.prompt.replace("________ : ", "")}</span>
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {current.choices.map((choice) => {
              const isSelected = picked === choice;
              const isRightOpt = choice === current.answer;
              let cls =
                "border-border bg-background hover:border-emerald-400 hover:bg-emerald-50/50 dark:hover:bg-emerald-500/10 text-foreground";
              if (picked !== null) {
                if (isRightOpt) {
                  cls = "border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-black";
                } else if (isSelected) {
                  cls = "border-rose-500 bg-rose-500/15 text-rose-700 dark:text-rose-300";
                } else {
                  cls = "border-border/50 bg-muted/30 text-muted-foreground opacity-60";
                }
              }
              return (
                <button
                  key={choice}
                  type="button"
                  disabled={picked !== null}
                  onClick={() => handlePick(choice)}
                  dir="auto"
                  style={{ unicodeBidi: "plaintext" }}
                  className={`min-h-[48px] px-4 py-2.5 rounded-2xl border-2 text-xs sm:text-sm font-bold transition flex items-center justify-between gap-2 cursor-pointer ${cls}`}
                >
                  <span className="leading-snug text-right flex-1">{choice}</span>
                  {picked !== null && isRightOpt && <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />}
                  {picked !== null && isSelected && !isRightOpt && <XCircle className="h-4 w-4 shrink-0 text-rose-600" />}
                </button>
              );
            })}
          </div>
        </motion.div>
      )}
    </div>
  );
}
