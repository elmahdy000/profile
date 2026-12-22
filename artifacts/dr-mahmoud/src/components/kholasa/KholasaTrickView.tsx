import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Lightbulb,
  Search,
  Sparkles,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import type { LessonTrickSheet } from "./kholasaTricks";

interface KholasaTrickViewProps {
  sheet: LessonTrickSheet;
}

export function KholasaTrickView({ sheet }: KholasaTrickViewProps) {
  const [query, setQuery] = useState("");
  const [quizMode, setQuizMode] = useState(false);
  const [revealed, setRevealed] = useState<Record<number, boolean>>({});

  const q = query.trim().toLowerCase();

  const filteredTriggers = useMemo(() => {
    if (!q) return sheet.triggers.map((item, idx) => ({ item, idx }));
    return sheet.triggers
      .map((item, idx) => ({ item, idx }))
      .filter(
        ({ item }) =>
          item.ifSee.toLowerCase().includes(q) ||
          item.pick.toLowerCase().includes(q) ||
          (item.tag || "").toLowerCase().includes(q),
      );
  }, [sheet.triggers, q]);

  const filteredTraps = useMemo(() => {
    if (!q) return sheet.traps;
    return sheet.traps.filter(
      (t) =>
        t.falseClaim.toLowerCase().includes(q) ||
        t.truth.toLowerCase().includes(q),
    );
  }, [sheet.traps, q]);

  const toggleReveal = (idx: number) => {
    setRevealed((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  const revealAll = () => {
    const next: Record<number, boolean> = {};
    sheet.triggers.forEach((_, idx) => {
      next[idx] = true;
    });
    setRevealed(next);
  };

  const hideAll = () => {
    setRevealed({});
  };

  return (
    <div className="space-y-5 text-right" dir="rtl">
      {/* Hero Banner */}
      <div className="relative overflow-hidden rounded-3xl border border-amber-400/40 bg-gradient-to-l from-[#0a2472] via-[#10369c] to-[#1a1040] p-5 sm:p-6 text-white shadow-md space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1.5 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400 px-3 py-0.5 text-[11px] font-black text-[#0b1224]">
                <Zap className="h-3.5 w-3.5 fill-current" />
                التِركة · ليلة الامتحان
              </span>
              <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-bold text-blue-100">
                {sheet.triggers.length} مفتاح حل · {sheet.traps.length} مصيدة صح/غلط
              </span>
            </div>
            <h2 className="text-lg sm:text-xl font-black text-white leading-snug">
              لو شفت إيه ← اختار إيه؟
            </h2>
            <p className="text-xs sm:text-sm font-semibold text-blue-100/85">
              {sheet.lesson}
            </p>
          </div>

          <Button
            type="button"
            size="sm"
            onClick={() => {
              const next = !quizMode;
              setQuizMode(next);
              if (next) hideAll();
            }}
            className={`h-9 rounded-xl font-black text-xs gap-1.5 shrink-0 cursor-pointer transition ${
              quizMode
                ? "bg-white text-[#0b1224] hover:bg-blue-50"
                : "bg-amber-400 hover:bg-amber-300 text-[#0b1224]"
            }`}
          >
            {quizMode ? (
              <>
                <Eye className="h-3.5 w-3.5" /> اكشف الإجابات
              </>
            ) : (
              <>
                <EyeOff className="h-3.5 w-3.5" /> اختبر نفسك (اخفِ الإجابات)
              </>
            )}
          </Button>
        </div>

        {/* Golden Rule Strip */}
        <div className="rounded-2xl bg-white/10 border border-white/15 px-4 py-3 flex items-start gap-2.5">
          <Lightbulb className="h-5 w-5 text-amber-300 shrink-0 mt-0.5" />
          <p className="text-xs sm:text-[13px] font-bold text-amber-50 leading-relaxed">
            <span className="text-amber-300 font-black">القاعدة الذهبية: </span>
            {sheet.goldenRule}
          </p>
        </div>
      </div>

      {/* Search + Quick Actions Bar */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="h-4 w-4 text-muted-foreground absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="دوّر بكلمة في التركات أو المصائد..."
            className="w-full h-10 rounded-xl border border-border bg-card pr-9 pl-3 text-xs sm:text-sm font-semibold text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-blue-500/40"
          />
        </div>
        {quizMode && (
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={revealAll}
              className="h-10 rounded-xl text-xs font-bold cursor-pointer"
            >
              اكشف الكل
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={hideAll}
              className="h-10 rounded-xl text-xs font-bold cursor-pointer"
            >
              اخفِ الكل
            </Button>
          </div>
        )}
      </div>

      {/* Triggers Grid: If You See -> Pick */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm sm:text-base font-black text-foreground flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-amber-500" />
            <span>مفاتيح الاختيار السريع</span>
          </h3>
          {quizMode && (
            <span className="text-[11px] font-bold text-muted-foreground">
              اضغط على أي بطاقة لكشف الإجابة
            </span>
          )}
        </div>

        {filteredTriggers.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border p-6 text-center text-xs font-bold text-muted-foreground">
            مفيش تركة مطابقة للبحث ده — جرّب كلمة تانية.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredTriggers.map(({ item, idx }) => {
              const isHidden = quizMode && !revealed[idx];
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => quizMode && toggleReveal(idx)}
                  className={`text-right rounded-2xl border bg-card p-4 shadow-xs transition-all flex flex-col justify-between gap-3 ${
                    quizMode
                      ? "cursor-pointer hover:border-amber-400/70"
                      : "cursor-default border-border/80"
                  } ${isHidden ? "border-amber-300/60" : "border-border/80"}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <span className="inline-block text-[10px] font-extrabold text-muted-foreground">
                        لو شفت في السؤال…
                      </span>
                      <p className="text-xs sm:text-sm font-bold text-foreground leading-relaxed">
                        {item.ifSee}
                      </p>
                    </div>
                    {item.tag && (
                      <span className="shrink-0 rounded-full bg-blue-50 dark:bg-blue-500/15 border border-blue-200/80 dark:border-blue-500/30 px-2.5 py-0.5 text-[10px] font-black text-[#1D4ED8] dark:text-blue-300">
                        {item.tag}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 pt-2 border-t border-border/60">
                    <span className="h-6 w-6 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400 grid place-items-center shrink-0">
                      <ArrowLeft className="h-3.5 w-3.5" />
                    </span>
                    <span className="text-[10.5px] font-bold text-muted-foreground shrink-0">
                      اختار فورًا:
                    </span>
                    {isHidden ? (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-muted px-3 py-1 text-xs font-black text-muted-foreground">
                        <Eye className="h-3 w-3" /> اضغط للكشف
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-lg bg-emerald-500/12 border border-emerald-500/30 px-3 py-1 text-xs sm:text-[13px] font-black text-emerald-700 dark:text-emerald-300 leading-snug">
                        {item.pick}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* True / False Traps Section */}
      {filteredTraps.length > 0 && (
        <section className="space-y-3 pt-1">
          <h3 className="text-sm sm:text-base font-black text-foreground flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-rose-500" />
            <span>مصائد «صح وغلط» المشهورة في الدرس</span>
          </h3>
          <div className="space-y-2.5">
            {filteredTraps.map((trap, i) => (
              <div
                key={i}
                className="rounded-2xl border border-rose-200/80 dark:border-rose-500/30 bg-card p-4 space-y-2 shadow-xs"
              >
                <div className="flex items-start gap-2">
                  <span className="mt-0.5 shrink-0 rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-black text-rose-600 dark:text-rose-300">
                    مصيدة (خطأ)
                  </span>
                  <p className="text-xs sm:text-sm font-bold text-foreground leading-relaxed">
                    {trap.falseClaim}
                  </p>
                </div>
                <div className="flex items-start gap-2 pt-2 border-t border-border/60">
                  <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                  <p className="text-xs sm:text-[13px] font-semibold text-emerald-700 dark:text-emerald-300 leading-relaxed">
                    <span className="font-black">الصح: </span>
                    {trap.truth}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
