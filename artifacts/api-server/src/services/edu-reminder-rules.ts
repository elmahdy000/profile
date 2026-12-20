/**
 * Pure rules for Edu's proactive web-push reminders.
 * Kept dependency-free so the scheduler and the unit tests can share them.
 */

export type EduReminderKind = "streak" | "nudge";

export type EduReminder = {
  kind: EduReminderKind;
  title: string;
  body: string;
};

export type EduReminderInput = {
  name: string;
  /** Questions answered today across all learning sources. */
  solvedToday: number;
  /** Consecutive active days ending today or yesterday. */
  streakDays: number;
  /** Days since the last active day, or null when the student has no activity. */
  daysSinceLastActive: number | null;
};

export function eduFirstName(name: string): string {
  const clean = String(name || "").trim();
  if (!clean) return "بطل";
  return clean.split(/\s+/)[0] || "بطل";
}

function streakLabel(days: number): string {
  if (days === 2) return "يومين";
  if (days <= 10) return `${days} أيام`;
  return `${days} يوم`;
}

/**
 * Decides whether a student deserves an Edu reminder right now.
 * Never nags a student who already solved something today, and never
 * messages students who have been inactive for more than a week.
 */
export function pickEduReminder(input: EduReminderInput): EduReminder | null {
  if (!Number.isFinite(input.solvedToday) || input.solvedToday > 0) return null;

  const name = eduFirstName(input.name);
  const streak = Number.isFinite(input.streakDays) ? Math.max(0, Math.floor(input.streakDays)) : 0;

  if (streak >= 2) {
    return {
      kind: "streak",
      title: `سلسلتك يا ${name} 🔥`,
      body: `فاضل شوية والسلسلة الـ ${streakLabel(streak)} تتكسر — حل سؤال سريع مع إيدو دلوقتي وخلّي الرقم يكبر.`,
    };
  }

  if (streak === 1) {
    return {
      kind: "streak",
      title: `كمّل سلسلتك يا ${name} 🔥`,
      body: "حلّيت امبارح — النهارده ناقصك سؤال واحد بس عشان تبدأ سلسلة يومين وتفضل ماشي.",
    };
  }

  const days = input.daysSinceLastActive;
  if (days === null || !Number.isFinite(days) || days < 1 || days > 7) return null;

  return {
    kind: "nudge",
    title: `إيدو وحشك يا ${name} 💙`,
    body:
      days === 1
        ? "لسه ما حلّتش النهارده — سؤال سريع واحد بس وإيدو يرجع يتابع مستواك."
        : `بقالك ${days === 2 ? "يومين" : `${days} أيام`} ما حلّتش — ابدأ بسؤال سريع النهارده وخلي إيدو يشوف تقدمك.`,
  };
}

/** Evening window in Cairo local time (18:00 → 20:59). */
export function isEduReminderWindow(cairoHour: number): boolean {
  return Number.isInteger(cairoHour) && cairoHour >= 18 && cairoHour <= 20;
}
