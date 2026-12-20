export type MasteryLevel = "new" | "weak" | "strong" | "practice";

export type MasteryRow = {
  key: string;
  unit: string;
  lesson: string;
  pct: number | null;
  count: number;
  last: number | null;
  source: string | null;
  focus: string;
  repeats: number;
  review: boolean;
  level: MasteryLevel;
  available: number;
};

export type MasteryReport = {
  rows: MasteryRow[];
  recent: MasteryRow | null;
  priority: MasteryRow | null;
  week: number | null;
  previous: number | null;
  weekCount: number;
  previousCount: number;
  mastered: number;
  track: "ar" | "en";
  last: { score: number; total: number } | null;
};

export type MasteryFilter = "review" | "all" | "new" | "strong";

/** Mirrors the server's lessonKey(unit, lesson) so drill requests match the mastery catalog. */
export function lessonKeyOf(unit: string, lesson: string): string {
  return JSON.stringify([String(unit || "").trim(), String(lesson || "").trim()]);
}

export function formatMasteryPct(pct: number | null | undefined): string {
  if (pct === null || pct === undefined || !Number.isFinite(pct)) return "—";
  return `${Math.round(pct)}%`;
}

export type MasteryTone = {
  label: string;
  bar: string;
  text: string;
  badge: string;
};

export function masteryTone(pct: number | null | undefined): MasteryTone {
  if (pct === null || pct === undefined || !Number.isFinite(pct)) {
    return {
      label: "لسه جديد",
      bar: "bg-slate-300 dark:bg-slate-600",
      text: "text-muted-foreground",
      badge: "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-500/15 dark:text-slate-300 dark:border-slate-500/30",
    };
  }
  if (pct < 60) {
    return {
      label: "محتاج تقوية",
      bar: "bg-rose-500",
      text: "text-rose-600 dark:text-rose-400",
      badge: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30",
    };
  }
  if (pct < 80) {
    return {
      label: "محتاج تدريب",
      bar: "bg-amber-500",
      text: "text-amber-600 dark:text-amber-400",
      badge: "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30",
    };
  }
  return {
    label: "متقن",
    bar: "bg-emerald-500",
    text: "text-emerald-600 dark:text-emerald-400",
    badge: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30",
  };
}

/** Priority order: needs-review first, lowest mastery next, repeated mistakes before untouched rows. */
export function sortMasteryRows(rows: MasteryRow[]): MasteryRow[] {
  return [...rows].sort((a, b) => {
    if (a.review !== b.review) return a.review ? -1 : 1;
    if (a.pct === null && b.pct !== null) return 1;
    if (b.pct === null && a.pct !== null) return -1;
    if (a.pct !== null && b.pct !== null && a.pct !== b.pct) return a.pct - b.pct;
    if (b.repeats !== a.repeats) return b.repeats - a.repeats;
    return a.lesson.localeCompare(b.lesson, "ar");
  });
}

export function filterMasteryRows(rows: MasteryRow[], filter: MasteryFilter): MasteryRow[] {
  const sorted = sortMasteryRows(rows);
  switch (filter) {
    case "review":
      return sorted.filter((row) => row.review);
    case "new":
      return sorted.filter((row) => row.pct === null);
    case "strong":
      return sorted.filter((row) => row.level === "strong");
    case "all":
    default:
      return sorted;
  }
}

export function canDrillRow(row: MasteryRow): boolean {
  return Number.isFinite(row.available) && row.available > 0;
}

export type MasteryStats = {
  total: number;
  measured: number;
  weak: number;
  strong: number;
  untouched: number;
  drillable: number;
};

export function masteryStats(rows: MasteryRow[]): MasteryStats {
  let measured = 0;
  let weak = 0;
  let strong = 0;
  let untouched = 0;
  let drillable = 0;
  for (const row of rows) {
    if (canDrillRow(row)) drillable += 1;
    if (row.pct === null) {
      untouched += 1;
      continue;
    }
    measured += 1;
    if (row.pct < 80) weak += 1;
    if (row.level === "strong") strong += 1;
  }
  return { total: rows.length, measured, weak, strong, untouched, drillable };
}
