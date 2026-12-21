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

const SHIELD_IMAGE: Record<ShieldItem["tier"], string> = {
  bronze: "/images/shields/shield-bronze.jpg",
  silver: "/images/shields/shield-silver.jpg",
  gold: "/images/shields/shield-gold.jpg",
  emerald: "/images/shields/shield-emerald.jpg",
  ruby: "/images/shields/shield-ruby.jpg",
  diamond: "/images/shields/shield-diamond.jpg",
  legend: "/images/shields/shield-legend.jpg",
};

const TIER_FRAME: Record<
  ShieldItem["tier"],
  { border: string; glow: string; text: string }
> = {
  bronze: {
    border: "border-amber-700/60",
    glow: "0 12px 28px rgba(180, 105, 39, 0.32)",
    text: "#fde6c4",
  },
  silver: {
    border: "border-slate-400/60",
    glow: "0 12px 28px rgba(148, 163, 184, 0.30)",
    text: "#f1f5f9",
  },
  gold: {
    border: "border-amber-400/75",
    glow: "0 14px 32px rgba(245, 158, 11, 0.38)",
    text: "#fef08a",
  },
  emerald: {
    border: "border-emerald-400/70",
    glow: "0 14px 32px rgba(16, 185, 129, 0.34)",
    text: "#d1fae5",
  },
  ruby: {
    border: "border-rose-400/70",
    glow: "0 14px 32px rgba(225, 29, 72, 0.36)",
    text: "#ffe4e6",
  },
  diamond: {
    border: "border-sky-300/75",
    glow: "0 14px 34px rgba(56, 189, 248, 0.40)",
    text: "#e0f2fe",
  },
  legend: {
    border: "border-amber-300/90",
    glow: "0 16px 40px rgba(245, 158, 11, 0.48)",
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
  const frame = TIER_FRAME[item.tier];
  const isLegend = item.tier === "legend";

  return (
    <div className="flex flex-col items-center text-center group">
      {/* Photorealistic 3D Metallic Shield Display */}
      <button
        type="button"
        onClick={() => item.unlocked && onShare(item)}
        style={{
          boxShadow: item.unlocked ? frame.glow : "0 8px 20px rgba(2, 6, 23, 0.28)",
        }}
        className={`relative w-full max-w-[180px] aspect-square rounded-2xl overflow-hidden bg-[#091020] border transition-all duration-300 ${
          item.unlocked
            ? `${frame.border} cursor-pointer hover:-translate-y-1.5 hover:scale-[1.03]`
            : "border-slate-700/50 cursor-default"
        }`}
      >
        <img
          src={SHIELD_IMAGE[item.tier]}
          alt={item.title}
          loading="lazy"
          className={`h-full w-full object-cover object-center select-none pointer-events-none transition-transform duration-300 ${
            item.unlocked
              ? "group-hover:scale-105"
              : "grayscale brightness-[0.42] contrast-95"
          }`}
        />

        {/* Subtle inner vignette for crisp badge readability */}
        <div
          className={`absolute inset-0 pointer-events-none ${
            item.unlocked
              ? "bg-[radial-gradient(circle_at_50%_52%,rgba(4,9,20,0.42)_0%,transparent_58%)]"
              : "bg-slate-950/35"
          }`}
        />

        {/* Top-corner unlocked checkmark pill */}
        {item.unlocked && (
          <span
            className="absolute top-2.5 right-2.5 flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500/90 text-white shadow-md ring-2 ring-[#091020]"
            aria-label="درع مفتوح"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
          </span>
        )}

        {/* Centered engraved text inside the empty shield recess */}
        <div
          className={`absolute inset-0 flex flex-col items-center justify-center pointer-events-none px-4 ${
            isLegend ? "pt-10 sm:pt-11" : "pb-2"
          }`}
        >
          {item.unlocked ? (
            <>
              <span
                className={`font-black leading-none font-mono drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)] ${
                  isLegend ? "text-lg sm:text-xl" : "text-xl sm:text-2xl"
                }`}
                style={{ color: frame.text }}
                dir="ltr"
              >
                {item.badgeText}
              </span>
              <span
                className="mt-1 text-[9.5px] font-black tracking-wide drop-shadow-[0_1px_6px_rgba(0,0,0,0.9)] opacity-95"
                style={{ color: frame.text }}
              >
                {st.label}
              </span>
            </>
          ) : (
            <div className="flex flex-col items-center gap-1">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-900/80 border border-slate-400/30 shadow-md">
                <Lock className="h-4 w-4 text-slate-200/90" />
              </span>
              <span
                className="text-xs font-black text-slate-200/90 font-mono drop-shadow-[0_1px_6px_rgba(0,0,0,0.95)]"
                dir="ltr"
              >
                {item.badgeText}
              </span>
            </div>
          )}
        </div>
      </button>

      {/* Plaque beneath shield */}
      <div className="mt-3 w-full max-w-[180px] space-y-1.5">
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
