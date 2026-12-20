/**
 * Pure, dependency-free game rules for Duels & Solo challenge modes.
 * Shared by the API router and unit tests.
 */

export const XP_PER_LEVEL = 250;
export const SURVIVAL_STARTING_HEARTS = 3;
export const SURVIVAL_RECOVERY_STREAK = 5;
export const SPRINT_FREEZE_STREAK = 5;
/** Max times the same question awards XP/speed bonus per student per day in solo grind modes. */
export const DAILY_REPEAT_XP_CAP = 2;

export function isAntiFarmMode(mode: string | null | undefined): boolean {
  return mode === "survival" || mode === "sprint60" || mode === "definitions";
}

export interface AnswerPointsResult {
  basePoints: number;
  speedBonus: number;
  pointsAwarded: number;
  repeatXpCapped: boolean;
}

/**
 * Computes points for a single duel answer, enforcing the daily repeat XP cap
 * on high-volume solo grind modes (survival, sprint60, definitions) so repeating
 * the same memorized question still allows practice without farming leaderboard XP.
 */
export function computeAnswerPoints(input: {
  mode: string;
  isCorrect: boolean;
  isFirstTimeCorrect: boolean;
  priorCorrectToday: number;
  timeMs: number;
}): AnswerPointsResult {
  if (!input.isCorrect) {
    return { basePoints: 0, speedBonus: 0, pointsAwarded: 0, repeatXpCapped: false };
  }
  const safePrior = Number.isFinite(input.priorCorrectToday)
    ? Math.max(0, Math.floor(input.priorCorrectToday))
    : 0;
  if (isAntiFarmMode(input.mode) && safePrior >= DAILY_REPEAT_XP_CAP) {
    return { basePoints: 0, speedBonus: 0, pointsAwarded: 0, repeatXpCapped: true };
  }
  const basePoints = input.isFirstTimeCorrect || input.mode === "definitions" ? 15 : 10;
  const speedBonus = computeSpeedBonus(input.timeMs);
  return {
    basePoints,
    speedBonus,
    pointsAwarded: basePoints + speedBonus,
    repeatXpCapped: false,
  };
}

export function computeSpeedBonus(timeMs: number): number {
  if (!Number.isFinite(timeMs) || timeMs < 0) return 0;
  if (timeMs <= 6_000) return 5;
  if (timeMs <= 12_000) return 4;
  if (timeMs <= 18_000) return 3;
  if (timeMs <= 25_000) return 2;
  if (timeMs <= 35_000) return 1;
  return 0;
}

export function computeXpProgress(totalPoints: number) {
  const safePts = Math.max(0, Number.isFinite(totalPoints) ? totalPoints : 0);
  const xpLevel = Math.floor(safePts / XP_PER_LEVEL) + 1;
  const xpInCurrentLevel = safePts % XP_PER_LEVEL;
  const xpForNextLevel = XP_PER_LEVEL;
  const xpProgressPercent = Math.round((xpInCurrentLevel / XP_PER_LEVEL) * 100);
  return {
    xpLevel,
    xpInCurrentLevel,
    xpForNextLevel,
    xpProgressPercent,
  };
}

export interface SurvivalState {
  heartsLeft: number;
  streak: number;
  heartRecovered: boolean;
}

/**
 * Recomputes remaining hearts in Survival mode from ordered answer history.
 * Starts at 3 hearts; wrong answers cost 1 heart; every 5 consecutive correct
 * answers recovers +1 heart (capped at 3) while the player is still alive.
 */
export function evaluateSurvivalState(
  history: ReadonlyArray<{ isCorrect: boolean }>,
): SurvivalState {
  let hearts = SURVIVAL_STARTING_HEARTS;
  let streak = 0;
  let lastRecovered = false;
  for (const h of history) {
    lastRecovered = false;
    if (h.isCorrect) {
      streak += 1;
      if (
        streak % SURVIVAL_RECOVERY_STREAK === 0 &&
        hearts > 0 &&
        hearts < SURVIVAL_STARTING_HEARTS
      ) {
        hearts += 1;
        lastRecovered = true;
      }
    } else {
      streak = 0;
      hearts = Math.max(0, hearts - 1);
    }
  }
  return {
    heartsLeft: hearts,
    streak,
    heartRecovered: lastRecovered,
  };
}

/**
 * Returns true when the latest correct answer hits a multiple of 5 in the
 * player's current Sprint60 consecutive streak.
 */
export function evaluateSprintFreezeEarned(
  history: ReadonlyArray<{ isCorrect: boolean }>,
  latestIsCorrect: boolean,
): boolean {
  if (!latestIsCorrect) return false;
  let streak = 0;
  for (const h of history) {
    streak = h.isCorrect ? streak + 1 : 0;
  }
  return streak > 0 && streak % SPRINT_FREEZE_STREAK === 0;
}

/** Strips non-digits and returns a 4-digit room code or null if invalid. */
export function normalizeDuelRoomCode(raw: unknown): string | null {
  const digits = String(raw ?? "").replace(/\D/g, "").trim();
  return digits.length === 4 ? digits : null;
}
