import type { DuelUnitGroup } from "./types";

export type ShieldTier = "bronze" | "silver" | "gold" | "emerald" | "ruby" | "diamond" | "legend";

export interface ShieldItem {
  id: string;
  category: "questions" | "points" | "unit";
  title: string;
  subtitle: string;
  badgeText: string;
  tier: ShieldTier;
  target: number;
  current: number;
  unlocked: boolean;
  progressPercent: number;
  unitName?: string;
}

export const TIER_STYLES: Record<
  ShieldTier,
  {
    label: string;
    cardBg: string;
    border: string;
    badgeBg: string;
    badgeText: string;
    ring: string;
    bar: string;
    medalColor: string;
    accentHex: string;
  }
> = {
  bronze: {
    label: "برونزي",
    cardBg: "from-amber-100/80 to-orange-50/60 dark:from-amber-950/35 dark:to-stone-900/20",
    border: "border-amber-600/45",
    badgeBg: "bg-amber-600/15 dark:bg-amber-700/25",
    badgeText: "text-amber-800 dark:text-amber-300",
    ring: "ring-amber-600/30",
    bar: "bg-amber-600",
    medalColor: "#CD7F32",
    accentHex: "#D97706",
  },
  silver: {
    label: "فضي",
    cardBg: "from-slate-100 to-slate-50/70 dark:from-slate-600/25 dark:to-slate-900/20",
    border: "border-slate-400/50 dark:border-slate-300/45",
    badgeBg: "bg-slate-200/80 dark:bg-slate-400/20",
    badgeText: "text-slate-700 dark:text-slate-200",
    ring: "ring-slate-400/30",
    bar: "bg-slate-500 dark:bg-slate-300",
    medalColor: "#CBD5E1",
    accentHex: "#94A3B8",
  },
  gold: {
    label: "ذهبي",
    cardBg: "from-amber-100/90 to-yellow-50/70 dark:from-amber-500/20 dark:to-yellow-900/15",
    border: "border-amber-400/70 dark:border-amber-400/60",
    badgeBg: "bg-amber-400/25",
    badgeText: "text-amber-800 dark:text-amber-200",
    ring: "ring-amber-400/40",
    bar: "bg-amber-500 dark:bg-amber-400",
    medalColor: "#F59E0B",
    accentHex: "#FBBF24",
  },
  emerald: {
    label: "زمردي",
    cardBg: "from-emerald-100/80 to-teal-50/60 dark:from-emerald-600/20 dark:to-teal-950/20",
    border: "border-emerald-500/50 dark:border-emerald-400/55",
    badgeBg: "bg-emerald-500/15 dark:bg-emerald-500/20",
    badgeText: "text-emerald-800 dark:text-emerald-200",
    ring: "ring-emerald-400/35",
    bar: "bg-emerald-500 dark:bg-emerald-400",
    medalColor: "#10B981",
    accentHex: "#34D399",
  },
  ruby: {
    label: "ياقوتي",
    cardBg: "from-rose-100/80 to-red-50/60 dark:from-rose-600/20 dark:to-red-950/20",
    border: "border-rose-400/60 dark:border-rose-400/55",
    badgeBg: "bg-rose-500/15 dark:bg-rose-500/20",
    badgeText: "text-rose-800 dark:text-rose-200",
    ring: "ring-rose-400/35",
    bar: "bg-rose-500 dark:bg-rose-400",
    medalColor: "#F43F5E",
    accentHex: "#FB7185",
  },
  diamond: {
    label: "ماسي",
    cardBg: "from-sky-100/85 to-blue-50/60 dark:from-sky-500/20 dark:to-blue-950/25",
    border: "border-sky-400/65 dark:border-sky-300/60",
    badgeBg: "bg-sky-500/15 dark:bg-sky-400/20",
    badgeText: "text-sky-800 dark:text-sky-200",
    ring: "ring-sky-400/35",
    bar: "bg-sky-500 dark:bg-sky-400",
    medalColor: "#38BDF8",
    accentHex: "#38BDF8",
  },
  legend: {
    label: "أسطوري ملكي",
    cardBg: "from-amber-100 via-indigo-50 to-purple-50 dark:from-amber-400/25 dark:via-indigo-900/35 dark:to-purple-950/35",
    border: "border-amber-400/85 dark:border-amber-300/80",
    badgeBg: "bg-amber-400/25",
    badgeText: "text-amber-900 dark:text-amber-100",
    ring: "ring-amber-400/55",
    bar: "bg-gradient-to-l from-amber-400 via-yellow-500 to-sky-500",
    medalColor: "#FDE047",
    accentHex: "#FDE047",
  },
};

const QUESTION_MILESTONES: Array<{ target: number; title: string; tier: ShieldTier; badgeText: string }> = [
  { target: 100, title: "درع الـ 100 سؤال", tier: "bronze", badgeText: "100" },
  { target: 300, title: "درع الـ 300 سؤال", tier: "silver", badgeText: "300" },
  { target: 600, title: "درع الـ 600 سؤال", tier: "gold", badgeText: "600" },
  { target: 1000, title: "درع الـ 1,000 سؤال", tier: "ruby", badgeText: "1K" },
  { target: 2000, title: "درع الـ 2,000 سؤال", tier: "diamond", badgeText: "2K" },
];

const POINT_MILESTONES: Array<{ target: number; title: string; tier: ShieldTier; badgeText: string }> = [
  { target: 1000, title: "درع 1,000 نقطة", tier: "bronze", badgeText: "1K" },
  { target: 5000, title: "درع 5,000 نقطة", tier: "silver", badgeText: "5K" },
  { target: 15000, title: "درع 15,000 نقطة", tier: "gold", badgeText: "15K" },
  { target: 50000, title: "درع 50,000 نقطة", tier: "emerald", badgeText: "50K" },
  { target: 100000, title: "درع 100,000 نقطة", tier: "ruby", badgeText: "100K" },
  { target: 200000, title: "درع 200,000 نقطة", tier: "diamond", badgeText: "200K" },
  { target: 400000, title: "درع الأساطير 400,000 نقطة", tier: "legend", badgeText: "400K" },
];

function pct(current: number, target: number): number {
  if (target <= 0) return 0;
  return Math.min(100, Math.round((Math.max(0, current) / target) * 100));
}

export function buildStudentShields(input: {
  totalPoints: number;
  solvedQuestions: number;
  units: DuelUnitGroup[];
}): {
  questionShields: ShieldItem[];
  pointShields: ShieldItem[];
  unitShields: ShieldItem[];
  allShields: ShieldItem[];
  unlockedCount: number;
  totalCount: number;
  highestUnlocked: ShieldItem | null;
  nextLocked: ShieldItem | null;
} {
  const safePts = Math.max(0, Math.floor(input.totalPoints || 0));
  const safeSolved = Math.max(0, Math.floor(input.solvedQuestions || 0));

  const questionShields: ShieldItem[] = QUESTION_MILESTONES.map((m) => ({
    id: `q-${m.target}`,
    category: "questions",
    title: m.title,
    subtitle: `حلّ ${m.target.toLocaleString("en-US")} سؤال صح`,
    badgeText: m.badgeText,
    tier: m.tier,
    target: m.target,
    current: safeSolved,
    unlocked: safeSolved >= m.target,
    progressPercent: pct(safeSolved, m.target),
  }));

  const pointShields: ShieldItem[] = POINT_MILESTONES.map((m) => ({
    id: `p-${m.target}`,
    category: "points",
    title: m.title,
    subtitle: `اجمع ${m.target.toLocaleString("en-US")} نقطة`,
    badgeText: m.badgeText,
    tier: m.tier,
    target: m.target,
    current: safePts,
    unlocked: safePts >= m.target,
    progressPercent: pct(safePts, m.target),
  }));

  const UNIT_TIERS: ShieldTier[] = ["gold", "ruby", "diamond", "emerald", "legend"];
  const unitShields: ShieldItem[] = (input.units || []).map((u, idx) => {
    const totalQ = Math.max(0, u.totalQuestionsCount ?? u.lessons.reduce((s, l) => s + (l.questionCount || 0), 0));
    const solvedQ = Math.max(0, u.solvedQuestionsCount ?? u.lessons.reduce((s, l) => s + (l.solvedQuestionsCount || 0), 0));
    const unlocked = totalQ > 0 && solvedQ >= totalQ;
    return {
      id: `u-${idx}-${u.unit}`,
      category: "unit",
      title: `درع ${u.unit}`,
      subtitle: totalQ > 0 ? `خلّص كل أسئلة الوحدة (${totalQ} سؤال)` : "وحدة قيد الإضافة",
      badgeText: String(idx + 1).padStart(2, "0"),
      tier: UNIT_TIERS[idx % UNIT_TIERS.length],
      target: totalQ || 1,
      current: solvedQ,
      unlocked,
      progressPercent: totalQ > 0 ? pct(solvedQ, totalQ) : 0,
      unitName: u.unit,
    };
  });

  const allShields = [...pointShields, ...questionShields, ...unitShields];
  const unlockedAll = allShields.filter((s) => s.unlocked);
  const highestPoints = [...pointShields].reverse().find((s) => s.unlocked) || null;
  const highestQ = [...questionShields].reverse().find((s) => s.unlocked) || null;
  const highestUnlocked = highestPoints || highestQ || unlockedAll[0] || null;
  const nextLocked =
    pointShields.find((s) => !s.unlocked) ||
    questionShields.find((s) => !s.unlocked) ||
    unitShields.find((s) => !s.unlocked) ||
    null;

  return {
    questionShields,
    pointShields,
    unitShields,
    allShields,
    unlockedCount: unlockedAll.length,
    totalCount: allShields.length,
    highestUnlocked,
    nextLocked,
  };
}
