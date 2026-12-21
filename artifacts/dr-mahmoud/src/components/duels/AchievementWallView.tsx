import { useMemo, useState } from "react";
import { ArrowRight, Award, CheckCircle2, Lock, Share2, Shield, Sparkles, Trophy } from "lucide-react";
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

function ShieldCard({
  item,
  onShare,
}: {
  item: ShieldItem;
  onShare: (item: ShieldItem) => void;
}) {
  const st = TIER_STYLES[item.tier];
  return (
    <div
      className={`relative rounded-2xl border p-4 flex flex-col gap-3 transition ${
        item.unlocked
          ? `bg-gradient-to-br ${st.cardBg} ${st.border} ring-1 ${st.ring} shadow-sm`
          : "border-border/70 bg-muted/30 opacity-80"
      }`}
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`relative h-12 w-12 shrink-0 rounded-2xl flex items-center justify-center font-black text-xs border ${
              item.unlocked
                ? `${st.badgeBg} ${st.border} ${st.badgeText}`
                : "bg-muted border-border text-muted-foreground"
            }`}
          >
            {item.unlocked ? (
              <div className="flex flex-col items-center leading-none">
                <Shield className="h-5 w-5 mb-0.5" />
                <span className="text-[9px] font-black">{item.badgeText}</span>
              </div>
            ) : (
              <Lock className="h-5 w-5 opacity-60" />
            )}
          </div>
          <div className="min-w-0">
            <h4 className="text-xs sm:text-sm font-black text-foreground leading-snug break-words">
              {item.title}
            </h4>
            <p className="text-[11px] font-semibold text-muted-foreground mt-0.5">
              {item.subtitle}
            </p>
          </div>
        </div>

        <span
          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
            item.unlocked
              ? `${st.badgeBg} ${st.badgeText}`
              : "bg-muted text-muted-foreground"
          }`}
        >
          {item.unlocked ? st.label : "مقفول"}
        </span>
      </div>

      {/* Progress Bar */}
      <div className="space-y-1">
        <div className="flex items-center justify-between text-[10.5px] font-bold text-muted-foreground">
          <span>
            {Math.min(item.current, item.target).toLocaleString("en-US")} /{" "}
            {item.target.toLocaleString("en-US")}
          </span>
          <span className="font-mono">{item.progressPercent}%</span>
        </div>
        <div className="h-2 w-full rounded-full bg-background/60 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              item.unlocked ? st.bar : "bg-muted-foreground/40"
            }`}
            style={{ width: `${item.progressPercent}%` }}
          />
        </div>
      </div>

      {item.unlocked && (
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-3.5 w-3.5" />
            مفتوح!
          </span>
          <Button
            type="button"
            size="sm"
            onClick={() => onShare(item)}
            className="h-8 rounded-xl bg-amber-500 hover:bg-amber-600 text-[#0b1224] font-black text-[11px] gap-1 px-3 cursor-pointer"
          >
            <Share2 className="h-3 w-3" />
            شارك الدرع
          </Button>
        </div>
      )}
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
    <div className="space-y-6 pb-10" dir="rtl">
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
              <span>جدار الدروع والإنجازات</span>
            </h1>
            <p className="text-xs text-muted-foreground font-semibold">
              فتحت {summary.unlockedCount} من أصل {summary.totalCount} درع — كمّل وهتجيب درع الأساطير!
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
                أعلى درع وصلت له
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

      {/* Points Shields (1K -> 400K) */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Award className="h-5 w-5 text-amber-500" />
          <h3 className="text-sm sm:text-base font-black text-foreground">
            سلسلة دروع النقاط (من 1,000 حتى 400,000 نقطة)
          </h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {summary.pointShields.map((item) => (
            <ShieldCard key={item.id} item={item} onShare={openShare} />
          ))}
        </div>
      </section>

      {/* Questions Shields (100 -> 2,000) */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Shield className="h-5 w-5 text-sky-500" />
          <h3 className="text-sm sm:text-base font-black text-foreground">
            سلسلة دروع الأسئلة (من 100 حتى 2,000 سؤال)
          </h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {summary.questionShields.map((item) => (
            <ShieldCard key={item.id} item={item} onShare={openShare} />
          ))}
        </div>
      </section>

      {/* Unit Shields */}
      {summary.unitShields.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <Trophy className="h-5 w-5 text-emerald-500" />
            <h3 className="text-sm sm:text-base font-black text-foreground">
              دروع الوحدات (تفتح لما تقفّل 100% من أسئلة الوحدة)
            </h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {summary.unitShields.map((item) => (
              <ShieldCard key={item.id} item={item} onShare={openShare} />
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
