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
  bronze: "/images/shields/shield-bronze.webp",
  silver: "/images/shields/shield-silver.webp",
  gold: "/images/shields/shield-gold.webp",
  emerald: "/images/shields/shield-emerald.webp",
  ruby: "/images/shields/shield-ruby.webp",
  diamond: "/images/shields/shield-diamond.webp",
  legend: "/images/shields/shield-legend.webp",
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
  const isUnit = item.category === "unit";
  const subLabel = isUnit ? "وحدة" : st.label;

  return (
    <div className="flex flex-col items-center text-center group">
      {/* Seamless 3D Shield floating on obsidian museum wall */}
      <button
        type="button"
        onClick={() => item.unlocked && onShare(item)}
        className={`relative w-full max-w-[180px] aspect-square rounded-2xl overflow-hidden bg-[#091020] transition-all duration-300 ${
          item.unlocked
            ? "cursor-pointer hover:-translate-y-1.5 hover:scale-[1.04]"
            : "cursor-default"
        }`}
        style={
          item.unlocked
            ? { filter: `drop-shadow(${frame.glow})` }
            : undefined
        }
      >
        <img
          src={SHIELD_IMAGE[item.tier]}
          alt={item.title}
          loading="lazy"
          decoding="async"
          className={`h-full w-full object-cover object-center select-none pointer-events-none transition-all duration-300 ${
            item.unlocked
              ? "group-hover:scale-105 brightness-105"
              : "opacity-55 saturate-[0.35] group-hover:opacity-70"
          }`}
        />

        {/* Soft radial center vignette for crisp engraved number readability */}
        <div className="absolute inset-0 pointer-events-none bg-[radial-gradient(circle_at_50%_52%,rgba(4,9,20,0.34)_0%,transparent_54%)]" />

        {/* Subtle corner status badge (never covers center crest) */}
        {item.unlocked ? (
          <span
            className="absolute top-2 right-2 flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500/95 text-white shadow-md ring-2 ring-[#091020]"
            aria-label="درع مفتوح"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
          </span>
        ) : (
          <span
            className="absolute top-2 left-2 flex h-6 w-6 items-center justify-center rounded-full bg-slate-900/85 border border-white/15 text-slate-300 shadow"
            aria-label="درع مقفول"
          >
            <Lock className="h-3 w-3" />
          </span>
        )}

        {/* Centered engraved text inside the empty shield recess */}
        <div
          className={`absolute inset-0 flex flex-col items-center justify-center pointer-events-none px-4 ${
            isLegend ? "pt-10 sm:pt-11" : "pb-2"
          }`}
        >
          <span
            className={`font-black leading-none font-mono drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)] ${
              isLegend
                ? "text-lg sm:text-xl"
                : isUnit
                  ? "text-2xl sm:text-[28px]"
                  : "text-xl sm:text-2xl"
            } ${item.unlocked ? "" : "opacity-80"}`}
            style={{ color: item.unlocked ? frame.text : "#cbd5e1" }}
            dir="ltr"
          >
            {item.badgeText}
          </span>
          <span
            className={`mt-1 text-[10px] font-black tracking-wide drop-shadow-[0_1px_6px_rgba(0,0,0,0.95)] ${
              item.unlocked ? "opacity-95" : "opacity-65"
            }`}
            style={{ color: item.unlocked ? frame.text : "#94a3b8" }}
          >
            {subLabel}
          </span>
        </div>
      </button>

      {/* Plaque beneath shield (high-contrast for obsidian gallery wall) */}
      <div className="mt-2.5 w-full max-w-[180px] space-y-1.5">
        <h4 className="text-xs sm:text-[13px] font-black text-white leading-snug">
          {item.title}
        </h4>
        <p className="text-[10.5px] font-semibold text-slate-300/80 leading-snug">
          {item.subtitle}
        </p>

        {/* Mini Progress Bar */}
        <div className="space-y-1 pt-0.5">
          <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                item.unlocked ? st.bar : "bg-slate-400/50"
              }`}
              style={{ width: `${item.progressPercent}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[10px] font-bold text-slate-300/85 font-mono">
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
            className="w-full h-8 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#0b1224] font-black text-[11px] gap-1 cursor-pointer mt-1"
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
              src="/images/pride-shield-3d.webp"
              alt="درع التميّز"
              decoding="async"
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
      <section className="rounded-3xl border border-amber-400/20 bg-[#091020] p-5 sm:p-7 space-y-6 shadow-xl">
        <div className="flex items-center gap-2 border-b border-white/10 pb-3">
          <Award className="h-5 w-5 text-amber-400" />
          <h3 className="text-sm sm:text-base font-black text-white">
            دروع النقاط (من 1,000 حتى 400,000 نقطة)
          </h3>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-5 gap-y-8">
          {summary.pointShields.map((item) => (
            <ShieldPedestal key={item.id} item={item} onShare={openShare} />
          ))}
        </div>
      </section>

      {/* Questions Shields Wall (100 -> 2,000) */}
      <section className="rounded-3xl border border-sky-400/20 bg-[#091020] p-5 sm:p-7 space-y-6 shadow-xl">
        <div className="flex items-center gap-2 border-b border-white/10 pb-3">
          <Trophy className="h-5 w-5 text-sky-400" />
          <h3 className="text-sm sm:text-base font-black text-white">
            دروع الأسئلة (من 100 حتى 2,000 سؤال)
          </h3>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-x-5 gap-y-8">
          {summary.questionShields.map((item) => (
            <ShieldPedestal key={item.id} item={item} onShare={openShare} />
          ))}
        </div>
      </section>

      {/* Unit Shields Wall */}
      {summary.unitShields.length > 0 && (
        <section className="rounded-3xl border border-emerald-400/20 bg-[#091020] p-5 sm:p-7 space-y-6 shadow-xl">
          <div className="flex items-center gap-2 border-b border-white/10 pb-3">
            <Sparkles className="h-5 w-5 text-emerald-400" />
            <h3 className="text-sm sm:text-base font-black text-white">
              دروع الوحدات (تفتح لما تقفّل 100% من أسئلة الوحدة)
            </h3>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-5 gap-y-8">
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
