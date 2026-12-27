import { useEffect, useMemo, useState } from "react";
import { ArrowRight, CheckCircle2, Link2, Loader2, RotateCcw, Shuffle, Trophy, Volume2 } from "lucide-react";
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

interface MatchingGameViewProps {
  onBack: () => void;
  track?: "ar" | "en";
  initialScope?: "all" | { type: "unit"; unit: string } | { type: "lesson"; lesson: string; unit?: string };
  autoStart?: boolean;
}

type LocalGameScope = number | "all" | `unit:${string}`;

interface MatchPair {
  id: number;
  term: string;
  desc: string;
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function resolveInitialMatchingScope(
  sheetsList: LessonTrickSheet[],
  initialScope?: MatchingGameViewProps["initialScope"],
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

function buildMatchSet(sheetsList: LessonTrickSheet[], scope: LocalGameScope, count = 6): MatchPair[] {
  const sheets =
    scope === "all"
      ? sheetsList
      : typeof scope === "string" && scope.startsWith("unit:")
        ? sheetsList.filter((s) => s.unit === scope.slice(5))
        : sheetsList.filter((s) => s.materialId === scope);
  const safeSheets = sheets.length > 0 ? sheets : sheetsList;
  const raw: Array<{ term: string; desc: string }> = [];
  const seenTerms = new Set<string>();
  const seenDescs = new Set<string>();
  for (const s of safeSheets) {
    for (const t of s.triggers) {
      const term = t.pick.trim();
      const desc = t.ifSee.trim();
      if (!term || !desc || seenTerms.has(term) || seenDescs.has(desc)) continue;
      seenTerms.add(term);
      seenDescs.add(desc);
      raw.push({ term, desc });
    }
  }
  return shuffle(raw)
    .slice(0, Math.min(count, raw.length))
    .map((p, idx) => ({ id: idx + 1, ...p }));
}

type Phase = "setup" | "playing" | "finished";

export function MatchingGameView({ onBack, track = "ar", initialScope, autoStart }: MatchingGameViewProps) {
  const { sheets, loading: sheetsLoading } = useTrackTrickSheets(track);
  const [scopeId, setScopeId] = useState<LocalGameScope>(() => resolveInitialMatchingScope(sheets, initialScope));
  const [phase, setPhase] = useState<Phase>(() => (autoStart && sheets.length > 0 ? "playing" : "setup"));
  const [pairs, setPairs] = useState<MatchPair[]>(() =>
    autoStart && sheets.length > 0 ? buildMatchSet(sheets, resolveInitialMatchingScope(sheets, initialScope), 6) : [],
  );
  const [rightOrder, setRightOrder] = useState<MatchPair[]>(() =>
    autoStart && pairs.length ? shuffle(pairs) : [],
  );
  const [selectedLeft, setSelectedLeft] = useState<number | null>(null);
  const [matchedIds, setMatchedIds] = useState<number[]>([]);
  const [mistakes, setMistakes] = useState(0);
  const [wrongFlash, setWrongFlash] = useState<number | null>(null);
  const [lastCelebration, setLastCelebration] = useState<"siuuu" | "zagharouta" | null>(null);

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
    const set = buildMatchSet(sheets, overrideScope ?? scopeId, 6);
    setPairs(set);
    setRightOrder(shuffle(set));
    setSelectedLeft(null);
    setMatchedIds([]);
    setMistakes(0);
    setWrongFlash(null);
    setLastCelebration(null);
    setPhase("playing");
  };

  useEffect(() => {
    if (sheets.length === 0) return;
    const resolved = resolveInitialMatchingScope(sheets, initialScope);
    setScopeId(resolved);
    if (autoStart && pairs.length === 0) {
      const set = buildMatchSet(sheets, resolved, 6);
      setPairs(set);
      setRightOrder(shuffle(set));
      setPhase("playing");
    }
  }, [sheets, initialScope, autoStart, pairs.length]);

  useEffect(() => {
    if (autoStart && pairs.length > 0 && rightOrder.length === 0) {
      setRightOrder(shuffle(pairs));
    }
  }, [autoStart, pairs, rightOrder.length]);

  const handleSelectRight = (rightId: number) => {
    if (selectedLeft === null || matchedIds.includes(rightId)) return;
    unlockVictoryAudio();
    if (selectedLeft === rightId) {
      const nextMatched = [...matchedIds, rightId];
      setMatchedIds(nextMatched);
      setSelectedLeft(null);
      playCorrectSound(nextMatched.length);
      if (nextMatched.length === pairs.length) {
        window.setTimeout(() => {
          setPhase("finished");
          const played = playVictorySound();
          setLastCelebration(played);
          fireVictoryConfetti();
          try {
            window.dispatchEvent(
              new CustomEvent("edu:celebrate", {
                detail:
                  played === "siuuu"
                    ? {
                        title: "SIUUU! وصّلتهم كلهم صح ⚽",
                        message: "توصيل سريع بدون لخبطة — عاش يا بطل!",
                        tone: "siuuu",
                      }
                    : {
                        title: "لولولولولوي! وصّلت كل المصطلحات 🎉",
                        message: "تركيز ممتاز — إيدو بيزغرّطلك!",
                        tone: "zagharouta",
                      },
              }),
            );
          } catch {
            // ignore
          }
        }, 350);
      }
    } else {
      setMistakes((m) => m + 1);
      setWrongFlash(rightId);
      playWrongSound();
      window.setTimeout(() => setWrongFlash(null), 500);
    }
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
          <h1 className="text-lg font-black text-foreground">توصيل المصطلحات</h1>
          <span className="h-9 w-9 rounded-xl bg-blue-50 dark:bg-blue-500/15 grid place-items-center text-[#1D4ED8] dark:text-blue-300">
            <Link2 className="h-4 w-4" />
          </span>
        </div>

        <div className="rounded-3xl border border-blue-200/80 dark:border-blue-500/30 bg-gradient-to-l from-blue-50 via-amber-50/40 to-white dark:from-[#0b1630] dark:via-[#141e38] dark:to-[#0f172a] p-5 flex items-center gap-4 shadow-xs">
          <div className="h-20 w-20 rounded-2xl bg-gradient-to-br from-[#0055EE] via-indigo-600 to-amber-500 text-white shadow-lg ring-2 ring-amber-300/60 shrink-0 grid place-items-center">
            <Link2 className="h-9 w-9 drop-shadow-sm" />
          </div>
          <div className="space-y-1">
            <h2 className="text-base sm:text-lg font-black text-foreground">وصّل العمود (أ) بالعمود (ب)</h2>
            <p className="text-xs font-semibold text-muted-foreground leading-relaxed">
              اضغط على المصطلح ثم اضغط على وصفه الصح — توصيل تفاعلي سهل وسريع على الموبايل والكمبيوتر!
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
          className="w-full h-12 rounded-2xl bg-[#0055EE] hover:bg-[#0044CC] text-white font-black text-sm shadow-md cursor-pointer gap-2"
        >
          {sheetsLoading && <Loader2 className="h-4 w-4 animate-spin" />}
          ابدأ التوصيل (6 أزواج)
        </Button>
      </div>
    );
  }

  if (phase === "finished") {
    return (
      <div className="max-w-lg mx-auto space-y-4 pb-10 text-center" dir="rtl">
        <div className="rounded-3xl bg-gradient-to-bl from-[#0b1630] via-[#133b7a] to-amber-600 p-6 text-white shadow-lg space-y-3">
          <div className="h-14 w-14 mx-auto rounded-2xl bg-amber-400 text-[#0b1224] grid place-items-center shadow-md">
            <Trophy className="h-8 w-8" />
          </div>
          <h2 className="text-xl font-black">
            {mistakes === 0 ? "توصيل مثالي بدون ولا غلطة! 🔥" : "عاش! وصّلت كل المصطلحات!"}
          </h2>
          <p className="text-sm font-bold text-blue-100">
            تم توصيل {pairs.length} / {pairs.length} · عدد الأخطاء: {mistakes}
          </p>
          <Button
            type="button"
            size="sm"
            onClick={() => playVictorySound(true, lastCelebration || undefined)}
            className="rounded-xl bg-amber-400 hover:bg-amber-300 text-[#0b1224] font-black text-xs gap-1.5 cursor-pointer"
          >
            <Volume2 className="h-4 w-4" />
            اسمع الاحتفال تاني
          </Button>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <Button
            type="button"
            onClick={() => startRound()}
            className="h-11 rounded-xl bg-[#0055EE] hover:bg-[#0044CC] text-white font-black text-xs gap-1.5 cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" /> جولة جديدة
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
    <div className="max-w-3xl mx-auto space-y-4 pb-10 text-right" dir="rtl">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setPhase("setup")}
          className="h-9 px-3 rounded-xl border border-border bg-card text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <ArrowRight className="h-3.5 w-3.5" /> خروج
        </button>
        <div className="flex items-center gap-2 text-xs font-black">
          <span className="rounded-full bg-rose-500/12 text-rose-600 dark:text-rose-300 px-2.5 py-1 tabular-nums">
            أخطاء: {mistakes}
          </span>
          <span className="rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 px-3 py-1 tabular-nums">
            {matchedIds.length} / {pairs.length}
          </span>
        </div>
      </div>

      <p className="text-xs font-bold text-muted-foreground text-center">
        {selectedLeft === null
          ? "1) اضغط على مصطلح من العمود (أ)"
          : "2) دلوقتي اضغط على الوصف المناسب له من العمود (ب)"}
      </p>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {/* Column A: Terms */}
        <div className="space-y-2">
          <div className="text-xs font-black text-[#1D4ED8] dark:text-blue-300 px-1">العمود (أ) — المصطلح</div>
          {pairs.map((p) => {
            const done = matchedIds.includes(p.id);
            const active = selectedLeft === p.id;
            return (
              <button
                key={`L-${p.id}`}
                type="button"
                disabled={done}
                onClick={() => setSelectedLeft(active ? null : p.id)}
                dir="auto"
                style={{ unicodeBidi: "plaintext" }}
                className={`w-full min-h-[52px] px-3.5 py-2.5 rounded-2xl border-2 text-xs sm:text-sm font-black text-right transition flex items-center justify-between gap-2 cursor-pointer ${
                  done
                    ? "border-emerald-400/60 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 opacity-75 cursor-default"
                    : active
                      ? "border-[#0055EE] bg-blue-50 dark:bg-blue-500/20 text-[#0044CC] dark:text-blue-200 shadow-sm"
                      : "border-border bg-card hover:border-blue-300 text-foreground"
                }`}
              >
                <span className="leading-snug">{p.term}</span>
                {done && <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />}
              </button>
            );
          })}
        </div>

        {/* Column B: Descriptions */}
        <div className="space-y-2">
          <div className="text-xs font-black text-amber-600 dark:text-amber-300 px-1">العمود (ب) — المعنى / المفتاح</div>
          {rightOrder.map((p) => {
            const done = matchedIds.includes(p.id);
            const isWrong = wrongFlash === p.id;
            return (
              <button
                key={`R-${p.id}`}
                type="button"
                disabled={done || selectedLeft === null}
                onClick={() => handleSelectRight(p.id)}
                className={`w-full min-h-[52px] px-3.5 py-2.5 rounded-2xl border-2 text-xs font-semibold text-right transition flex items-center justify-between gap-2 ${
                  done
                    ? "border-emerald-400/60 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 opacity-75 cursor-default"
                    : isWrong
                      ? "border-rose-500 bg-rose-500/15 text-rose-700 dark:text-rose-300"
                      : selectedLeft !== null
                        ? "border-amber-300/80 bg-card hover:border-amber-500 hover:bg-amber-50/50 dark:hover:bg-amber-500/10 text-foreground cursor-pointer"
                        : "border-border bg-card/70 text-foreground/85 cursor-default"
                }`}
              >
                <span className="leading-relaxed">{p.desc}</span>
                {done && <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
