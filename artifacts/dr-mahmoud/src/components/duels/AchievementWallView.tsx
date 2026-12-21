import { useMemo, useState } from "react";
import { ArrowRight, Award, CheckCircle2, Lock, Share2, Sparkles, Trophy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { buildStudentShields, TIER_STYLES, type ShieldItem } from "./achievements";
import { PrideStoryCardModal } from "./PrideStoryCardModal";
import type { DuelUnitGroup } from "./types";

interface AchievementWallViewProps {
  studentName: string;
  studentGrade: string;
  avatarUrl?: string | null;
  totalPoints: number;
  solvedQuestions: number;
  units: DuelUnitGroup[];
  onBack: () => void;
}

const SHIELD_CLIP =
  "polygon(50% 0%, 95% 13%, 95% 58%, 77% 84%, 50% 100%, 23% 84%, 5% 58%, 5% 13%)";

const TIER_METALLIC: Record<
  ShieldItem["tier"],
  { outer: string; inner: string; glow: string; text: string }
> = {
  bronze: {
    outer: "linear-gradient(155deg, #f3c892 0%, #b46927 48%, #5e310c 100%)",
    inner: "linear-gradient(170deg, #4b280e 0%, #241307 100%)",
    glow: "0 14px 32px rgba(180, 105, 39, 0.38)",
    text: "#fde6c4",
  },
  silver: {
    outer: "linear-gradient(155deg, #ffffff 0%, #94a3b8 48%, #334155 100%)",
    inner: "linear-gradient(170deg, #334155 0%, #0f172a 100%)",
    glow: "0 14px 32px rgba(148, 163, 184, 0.38)",
    text: "#f1f5f9",
  },
  gold: {
    outer: "linear-gradient(155deg, #fef08a 0%, #f59e0b 48%, #92400e 100%)",
    inner: "linear-gradient(170deg, #1d4ed8 0%, #0b1630 100%)",
    glow: "0 16px 36px rgba(245, 158, 11, 0.45)",
    text: "#fef08a",
  },
  emerald: {
    outer: "linear-gradient(155deg, #a7f3d0 0%, #10b981 48%, #065f46 100%)",
    inner: "linear-gradient(170deg, #065f46 0%, #042f2e 100%)",
    glow: "0 16px 36px rgba(16, 185, 129, 0.42)",
    text: "#d1fae5",
  },
  ruby: {
    outer: "linear-gradient(155deg, #fecdd3 0%, #e11d48 48%, #881337 100%)",
    inner: "linear-gradient(170deg, #881337 0%, #3b071c 100%)",
    glow: "0 16px 36px rgba(225, 29, 72, 0.42)",
    text: "#ffe4e6",
  },
  diamond: {
    outer: "linear-gradient(155deg, #e0f2fe 0%, #38bdf8 48%, #1d4ed8 100%)",
    inner: "linear-gradient(170deg, #1e3a8a 0%, #091532 100%)",
    glow: "0 16px 38px rgba(56, 189, 248, 0.48)",
    text: "#e0f2fe",
  },
  legend: {
    outer: "linear-gradient(145deg, #fef08a 0%, #f59e0b 38%, #a855f7 72%, #38bdf8 100%)",
    inner: "linear-gradient(165deg, #312e81 0%, #090d1f 100%)",
    glow: "0 18px 46px rgba(245, 158, 11, 0.58)",
    text: "#fef08a",
  },
};

function ShieldPedestal({
  item,
  onShare,
}: {
  item: ShieldItem;
  onShare: (item: ShieldItem) => void;
}) {
  const st = TIER_STYLES[item.tier];
  const metal = TIER_METALLIC[item.tier];

  return (
    <div className="flex flex-col items-center text-center group">
      {/* Sculpted Metallic Shield Crest */}
      <button
        type="button"
        onClick={() => item.unlocked && onShare(item)}
        style={{
          filter: item.unlocked ? `drop-shadow(${metal.glow})` : "none",
        }}
        className={`relative w-32 h-36 sm:w-36 sm:h-40 transition-transform duration-300 ${
          item.unlocked ? "cursor-pointer hover:-translate-y-1.5 hover:scale-[1.03]" : "cursor-default opacity-55 grayscale"
        }`}
      >
        {/* Outer metallic frame */}
        <div
          className="absolute inset-0 flex items-center justify-center p-[6px]"
          style={{
            clipPath: SHIELD_CLIP,
            background: item.unlocked
              ? metal.outer
              : "linear-gradient(160deg, #94a3b8 0%, #475569 100%)",
          }}
        >
          {/* Inner sculpted crest */}
          <div
            className="w-full h-full flex flex-col items-center justify-center gap-1 px-2 pb-3"
            style={{
              clipPath: SHIELD_CLIP,
              background: item.unlocked
                ? metal.inner
                : "linear-gradient(170deg, #1e293b 0%, #0f172a 100%)",
            }}
          >
            {item.unlocked ? (
              <>
                <span className="text-[10px] font-black tracking-wide opacity-90" style={{ color: metal.text }}>
                  {st.label}
                </span>
                <span
                  className="text-2xl sm:text-[26px] font-black leading-none font-mono"
                  style={{ color: metal.text }}
                  dir="ltr"
                >
                  {item.badgeText}
                </span>
                <CheckCircle2 className="h-4 w-4 text-emerald-300 mt-1" />
              </>
            ) : (
              <>
                <Lock className="h-6 w-6 text-slate-300/80 mb-1" />
                <span className="text-sm font-black text-slate-200 font-mono" dir="ltr">
                  {item.badgeText}
                </span>
              </>
            )}
          </div>
        </div>
      </button>

      {/* Plaque beneath shield */}
      <div className="mt-2.5 w-full max-w-[190px] space-y-1.5">
        <h4 className="text-xs sm:text-[13px] font-black text-foreground leading-snug">
          {item.title}
        </h4>
        <p className="text-[10.5px] font-semibold text-muted-foreground leading-snug">
          {item.subtitle}
        </p>

        {/* Mini Progress Bar */}
        <div className="space-y-1 pt-0.5">
          <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                item.unlocked ? st.bar : "bg-muted-foreground/40"
              }`}
              style={{ width: `${item.progressPercent}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[10px] font-bold text-muted-foreground font-mono">
            <span>{item.progressPercent}%</span>
            <span dir="ltr">
              {Math.min(item.current, item.target).toLocaleString("en-US")}/{item.target.toLocaleString("en-US")}
            </span>
          </div>
        </div>

        {item.unlocked && (
          <Button
            type="button"
            size="sm"
            onClick={() => onShare(item)}
            className="w-full h-8 rounded-xl bg-amber-500 hover:bg-amber-600 text-[#0b1224] font-black text-[11px] gap-1 cursor-pointer mt-1"
          >
            <Share2 className="h-3 w-3" />
            شارك الدرع
          </Button>
        )}
      </div>
    </div>
  );
}

export function AchievementWallView({
  studentName,
  studentGrade,
  avatarUrl,
  totalPoints,
  solvedQuestions,
  units,
  onBack,
}: AchievementWallViewProps) {
  const [shareShield, setShareShield] = useState<ShieldItem | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const summary = useMemo(
    () => buildStudentShields({ totalPoints, solvedQuestions, units }),
    [totalPoints, solvedQuestions, units],
  );

  const openShare = (item: ShieldItem | null) => {
    setShareShield(item);
    setModalOpen(true);
  };

  return (
    <div className="space-y-7 pb-10" dir="rtl">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onBack}
            className="h-9 rounded-xl text-xs font-bold gap-1.5 cursor-pointer"
          >
            <ArrowRight className="h-4 w-4" /> رجوع للألعاب
          </Button>
          <div>
            <h1 className="text-lg sm:text-xl font-black text-foreground flex items-center gap-2">
              <Trophy className="h-5 w-5 text-amber-500" />
              <span>حائط الإنجازات</span>
            </h1>
            <p className="text-xs text-muted-foreground font-semibold">
              معلّق على حائطك {summary.unlockedCount} من أصل {summary.totalCount} درع — كمّل وهتفتح درع الأساطير!
            </p>
          </div>
        </div>

        <Button
          type="button"
          onClick={() => openShare(summary.highestUnlocked)}
          className="h-10 rounded-xl bg-gradient-to-l from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-[#0b1224] font-black text-xs gap-1.5 px-4 cursor-pointer shadow-sm"
        >
          <Share2 className="h-4 w-4" />
          <span>شارك درع فخر الأسبوع ستوري</span>
        </Button>
      </div>

      {/* Hero Showcase Banner */}
      <div className="relative overflow-hidden rounded-3xl border border-amber-400/35 bg-gradient-to-bl from-[#0b1630] via-[#10224a] to-[#060c1d] p-5 sm:p-7 text-white shadow-lg">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="flex items-center gap-4">
            <img
              src="/images/pride-shield-3d.jpg"
              alt="درع التميّز"
              className="h-24 w-20 rounded-2xl object-cover object-center border border-amber-300/40 shadow-lg shrink-0"
            />
            <div className="space-y-1.5">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 border border-amber-300/40 px-3 py-0.5 text-[11px] font-black text-amber-200">
                <Sparkles className="h-3.5 w-3.5" />
                أعلى درع معلّق على حائطك
              </span>
              <h2 className="text-lg sm:text-2xl font-black text-white">
                {summary.highestUnlocked ? summary.highestUnlocked.title : "لسه بتبدأ رحلتك!"}
              </h2>
              <p className="text-xs sm:text-sm font-semibold text-blue-100/85">
                {totalPoints.toLocaleString("en-US")} نقطة · {solvedQuestions.toLocaleString("en-US")} سؤال خلّصتهم
              </p>
            </div>
          </div>

          {summary.nextLocked && (
            <div className="sm:w-64 rounded-2xl bg-white/10 border border-white/15 p-3.5 space-y-2">
              <div className="flex items-center justify-between text-[11px] font-bold text-amber-200">
                <span>الدرع الجاي</span>
                <span className="font-mono">{summary.nextLocked.progressPercent}%</span>
              </div>
              <p className="text-xs font-black text-white truncate">{summary.nextLocked.title}</p>
              <div className="h-2 w-full rounded-full bg-white/15 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-l from-amber-300 to-yellow-500"
                  style={{ width: `${summary.nextLocked.progressPercent}%` }}
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Points Shields Wall (1K -> 400K) */}
      <section className="rounded-3xl border border-border/80 bg-card/60 p-5 sm:p-6 space-y-5">
        <div className="flex items-center gap-2 border-b border-border/60 pb-3">
          <Award className="h-5 w-5 text-amber-500" />
          <h3 className="text-sm sm:text-base font-black text-foreground">
            دروع النقاط (من 1,000 حتى 400,000 نقطة)
          </h3>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-4 gap-y-7">
          {summary.pointShields.map((item) => (
            <ShieldPedestal key={item.id} item={item} onShare={openShare} />
          ))}
        </div>
      </section>

      {/* Questions Shields Wall (100 -> 2,000) */}
      <section className="rounded-3xl border border-border/80 bg-card/60 p-5 sm:p-6 space-y-5">
        <div className="flex items-center gap-2 border-b border-border/60 pb-3">
          <Trophy className="h-5 w-5 text-sky-500" />
          <h3 className="text-sm sm:text-base font-black text-foreground">
            دروع الأسئلة (من 100 حتى 2,000 سؤال)
          </h3>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-x-4 gap-y-7">
          {summary.questionShields.map((item) => (
            <ShieldPedestal key={item.id} item={item} onShare={openShare} />
          ))}
        </div>
      </section>

      {/* Unit Shields Wall */}
      {summary.unitShields.length > 0 && (
        <section className="rounded-3xl border border-border/80 bg-card/60 p-5 sm:p-6 space-y-5">
          <div className="flex items-center gap-2 border-b border-border/60 pb-3">
            <Sparkles className="h-5 w-5 text-emerald-500" />
            <h3 className="text-sm sm:text-base font-black text-foreground">
              دروع الوحدات (تفتح لما تقفّل 100% من أسئلة الوحدة)
            </h3>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-7">
            {summary.unitShields.map((item) => (
              <ShieldPedestal key={item.id} item={item} onShare={openShare} />
            ))}
          </div>
        </section>
      )}

      <PrideStoryCardModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        studentName={studentName}
        studentGrade={studentGrade}
        avatarUrl={avatarUrl}
        totalPoints={totalPoints}
        solvedQuestions={solvedQuestions}
        rank={null}
        shield={shareShield}
      />
    </div>
  );
}
