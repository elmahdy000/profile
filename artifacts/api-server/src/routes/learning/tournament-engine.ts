import type {
  TournamentFormat,
  TournamentRoundCode,
  TournamentStatus,
  TournamentWinReason,
} from "@workspace/db";

// ── Strict State Machine ────────────────────────────────────────────────────

const ALLOWED_TOURNAMENT_TRANSITIONS: Record<TournamentStatus, TournamentStatus[]> = {
  draft: ["registration_open", "cancelled"],
  registration_open: ["registration_closed", "qualifiers", "cancelled"],
  registration_closed: ["qualifiers", "cancelled"],
  qualifiers: ["knockout", "cancelled"],
  knockout: ["completed", "cancelled"],
  completed: [],
  cancelled: [],
};

export function canTransitionTournamentStatus(
  from: TournamentStatus,
  to: TournamentStatus,
): boolean {
  return ALLOWED_TOURNAMENT_TRANSITIONS[from]?.includes(to) ?? false;
}

// ── Server-Authoritative Scoring Engine (Exact Integer Arithmetic) ──────────

export interface ScoreOutcome {
  basePoints: number;
  speedBonus: number;
  totalPoints: number;
}

export function scoreTournamentAnswer(
  format: TournamentFormat,
  isCorrect: boolean,
  remainingTimeMs: number,
  allowedTimeMs: number,
): ScoreOutcome {
  if (!isCorrect) {
    return { basePoints: 0, speedBonus: 0, totalPoints: 0 };
  }
  const safeAllowed = Math.max(1, Math.floor(allowedTimeMs));
  const clampedRemaining = Math.max(0, Math.min(safeAllowed, Math.floor(remainingTimeMs)));
  const basePoints = 100;

  if (format === "accuracy") {
    return { basePoints, speedBonus: 0, totalPoints: basePoints };
  }
  if (format === "speed") {
    const speedBonus = Math.floor((50 * clampedRemaining) / safeAllowed);
    return { basePoints, speedBonus, totalPoints: basePoints + speedBonus };
  }
  // classic
  const speedBonus = Math.floor((20 * clampedRemaining) / safeAllowed);
  return { basePoints, speedBonus, totalPoints: basePoints + speedBonus };
}

// ── Effective Time (Unanswered counts as full allowance) ────────────────────

export function computeEffectiveTimeMs(
  answeredTimeMs: number,
  answeredCount: number,
  totalAssignedQuestions: number,
  perQuestionSec: number,
): number {
  const safeTotal = Math.max(0, totalAssignedQuestions);
  const safeAnswered = Math.max(0, Math.min(safeTotal, answeredCount));
  const unanswered = safeTotal - safeAnswered;
  return Math.max(0, Math.floor(answeredTimeMs)) + unanswered * Math.max(1, perQuestionSec) * 1000;
}

// ── Exact Ranking Comparator (Zero Rounded Percentages) ─────────────────────

export interface RankablePerformance {
  studentId: number;
  score: number;
  correctCount: number;
  effectiveTimeMs: number;
  seed?: number | null;
}

export function compareTournamentRankings(
  format: TournamentFormat,
  a: RankablePerformance,
  b: RankablePerformance,
): number {
  if (format === "accuracy") {
    // Primary: correctCount DESC; Secondary: effectiveTimeMs ASC
    if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
    if (a.effectiveTimeMs !== b.effectiveTimeMs) return a.effectiveTimeMs - b.effectiveTimeMs;
  } else {
    // classic / speed: score DESC -> correctCount DESC -> effectiveTimeMs ASC
    if (b.score !== a.score) return b.score - a.score;
    if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
    if (a.effectiveTimeMs !== b.effectiveTimeMs) return a.effectiveTimeMs - b.effectiveTimeMs;
  }
  // If seeds exist (knockout tie-break), lower seed number wins
  if (a.seed != null && b.seed != null && a.seed !== b.seed) {
    return a.seed - b.seed;
  }
  // Final deterministic, auditable tie-breaker (never favors registration order)
  return a.studentId - b.studentId;
}

// ── Official Seeded Knockout Bracket Pairings (2 / 4 / 8 / 16 / 32 / 64) ────

export type BracketSize = 2 | 4 | 8 | 16 | 32 | 64;

export function chooseEffectiveBracketSize(
  completedCount: number,
  configuredMax: 8 | 16 | 32 | 64,
): BracketSize {
  const capped = Math.max(2, Math.min(completedCount, configuredMax));
  if (capped <= 2) return 2;
  if (capped <= 4) return 4;
  if (capped <= 8) return 8;
  if (capped <= 16) return 16;
  if (capped <= 32) return 32;
  return 64;
}

function foldBracketPairs(prevPairs: Array<[number, number]>, nextSize: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (const [a, b] of prevPairs) {
    out.push([a, nextSize + 1 - a]);
    out.push([nextSize + 1 - b, b]);
  }
  return out;
}

export function buildSeededPairs(bracketSize: BracketSize): Array<[number, number]> {
  if (bracketSize === 2) {
    return [[1, 2]];
  }
  if (bracketSize === 4) {
    return [
      [1, 4],
      [2, 3],
    ];
  }
  if (bracketSize === 8) {
    return [
      [1, 8],
      [4, 5],
      [3, 6],
      [2, 7],
    ];
  }
  if (bracketSize === 16) {
    return [
      [1, 16],
      [8, 9],
      [5, 12],
      [4, 13],
      [3, 14],
      [6, 11],
      [7, 10],
      [2, 15],
    ];
  }
  const pairs32: Array<[number, number]> = [
    [1, 32],
    [16, 17],
    [9, 24],
    [8, 25],
    [5, 28],
    [12, 21],
    [13, 20],
    [4, 29],
    [3, 30],
    [14, 19],
    [11, 22],
    [6, 27],
    [7, 26],
    [10, 23],
    [15, 18],
    [2, 31],
  ];
  if (bracketSize === 32) return pairs32;
  return foldBracketPairs(pairs32, 64);
}

export function getFirstKnockoutRound(bracketSize: BracketSize): TournamentRoundCode {
  if (bracketSize === 64) return "r64";
  if (bracketSize === 32) return "r32";
  if (bracketSize === 16) return "r16";
  if (bracketSize === 8) return "qf";
  if (bracketSize === 4) return "sf";
  return "final";
}

export function getNextKnockoutRound(current: TournamentRoundCode): TournamentRoundCode | null {
  if (current === "r64") return "r32";
  if (current === "r32") return "r16";
  if (current === "r16") return "qf";
  if (current === "qf") return "sf";
  if (current === "sf") return "final";
  return null;
}

export function getRoundDisplayNameAr(code: TournamentRoundCode): string {
  switch (code) {
    case "qualifiers":
      return "التصفيات";
    case "r64":
      return "دور الـ 64";
    case "r32":
      return "دور الـ 32";
    case "r16":
      return "دور الـ 16";
    case "qf":
      return "ربع النهائي";
    case "sf":
      return "نصف النهائي";
    case "third_place":
      return "المركز الثالث";
    case "final":
      return "النهائي";
  }
}

export function getRoundOrder(code: TournamentRoundCode): number {
  switch (code) {
    case "qualifiers":
      return 0;
    case "r64":
      return 1;
    case "r32":
      return 2;
    case "r16":
      return 3;
    case "qf":
      return 4;
    case "sf":
      return 5;
    case "third_place":
      return 6;
    case "final":
      return 7;
  }
}

// ── Match Winner Resolution (BYE, Walkover, Double No-Show, Void, Tie) ──────

export interface MatchResolutionInput {
  format: TournamentFormat;
  player1Id: number | null;
  player2Id: number | null;
  player1Played: boolean;
  player2Played: boolean;
  player1Score: number;
  player2Score: number;
  player1CorrectCount: number;
  player2CorrectCount: number;
  player1EffectiveTimeMs: number;
  player2EffectiveTimeMs: number;
  player1Seed?: number | null;
  player2Seed?: number | null;
}

export interface MatchResolutionOutput {
  winnerId: number | null;
  loserId: number | null;
  winReason: TournamentWinReason;
  status: "completed" | "void";
}

export function resolveMatchWinner(input: MatchResolutionInput): MatchResolutionOutput {
  const { player1Id, player2Id, player1Played, player2Played } = input;

  // Both slots empty -> void
  if (player1Id == null && player2Id == null) {
    return { winnerId: null, loserId: null, winReason: "void", status: "void" };
  }

  // BYE (empty bracket slot)
  if (player1Id != null && player2Id == null) {
    return { winnerId: player1Id, loserId: null, winReason: "bye", status: "completed" };
  }
  if (player2Id != null && player1Id == null) {
    return { winnerId: player2Id, loserId: null, winReason: "bye", status: "completed" };
  }

  // Both slots filled (player1Id != null && player2Id != null)
  const p1 = player1Id!;
  const p2 = player2Id!;

  // Double No-Show -> do NOT fabricate a winner
  if (!player1Played && !player2Played) {
    return { winnerId: null, loserId: null, winReason: "double_no_show", status: "void" };
  }

  // Single Walkover
  if (player1Played && !player2Played) {
    return { winnerId: p1, loserId: p2, winReason: "walkover", status: "completed" };
  }
  if (player2Played && !player1Played) {
    return { winnerId: p2, loserId: p1, winReason: "walkover", status: "completed" };
  }

  // Both played -> apply official mode criteria
  if (input.format === "accuracy") {
    if (input.player1CorrectCount !== input.player2CorrectCount) {
      const p1Wins = input.player1CorrectCount > input.player2CorrectCount;
      return {
        winnerId: p1Wins ? p1 : p2,
        loserId: p1Wins ? p2 : p1,
        winReason: "accuracy",
        status: "completed",
      };
    }
    if (input.player1EffectiveTimeMs !== input.player2EffectiveTimeMs) {
      const p1Wins = input.player1EffectiveTimeMs < input.player2EffectiveTimeMs;
      return {
        winnerId: p1Wins ? p1 : p2,
        loserId: p1Wins ? p2 : p1,
        winReason: "response_time",
        status: "completed",
      };
    }
  } else {
    if (input.player1Score !== input.player2Score) {
      const p1Wins = input.player1Score > input.player2Score;
      return {
        winnerId: p1Wins ? p1 : p2,
        loserId: p1Wins ? p2 : p1,
        winReason: "score",
        status: "completed",
      };
    }
    if (input.player1CorrectCount !== input.player2CorrectCount) {
      const p1Wins = input.player1CorrectCount > input.player2CorrectCount;
      return {
        winnerId: p1Wins ? p1 : p2,
        loserId: p1Wins ? p2 : p1,
        winReason: "accuracy",
        status: "completed",
      };
    }
    if (input.player1EffectiveTimeMs !== input.player2EffectiveTimeMs) {
      const p1Wins = input.player1EffectiveTimeMs < input.player2EffectiveTimeMs;
      return {
        winnerId: p1Wins ? p1 : p2,
        loserId: p1Wins ? p2 : p1,
        winReason: "response_time",
        status: "completed",
      };
    }
  }

  // Final deterministic tie-breaker: higher qualification seed (smaller number)
  if (input.player1Seed != null && input.player2Seed != null && input.player1Seed !== input.player2Seed) {
    const p1Wins = input.player1Seed < input.player2Seed;
    return {
      winnerId: p1Wins ? p1 : p2,
      loserId: p1Wins ? p2 : p1,
      winReason: "qualification_seed",
      status: "completed",
    };
  }

  const p1Wins = p1 < p2;
  return {
    winnerId: p1Wins ? p1 : p2,
    loserId: p1Wins ? p2 : p1,
    winReason: "qualification_seed",
    status: "completed",
  };
}

// ── Unbiased Fisher-Yates Shuffle ───────────────────────────────────────────

export function fisherYatesShuffle<T>(items: readonly T[]): T[] {
  const arr = items.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}
