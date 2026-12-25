export type DuelQuestionType = "mcq" | "true_false" | "matching";

export interface DuelProfileSummary {
  totalPoints: number;
  weeklyPoints: number;
  weekKey: string;
  currentStreak: number;
  bestStreak: number;
  streakProtectedToday?: boolean;
  wins: number;
  losses: number;
  draws: number;
}

export interface DuelLevelProgressSummary {
  currentLevel: number;
  totalLevels: number;
  unlockedLevels: number;
  completedLevels: number;
  progressPercent: number;
  totalStarsEarned?: number;
  maxStars?: number;
  totalCurriculumQuestions?: number;
  solvedCurriculumQuestions?: number;
  remainingCurriculumQuestions?: number;
  curriculumCoveragePercent?: number;
  xpLevel: number;
  xpInCurrentLevel: number;
  xpForNextLevel: number;
  xpProgressPercent: number;
}

export interface DuelLessonCard {
  unit: string;
  lesson: string;
  globalOrder: number;
  level: number;
  unlocked: boolean;
  completed: boolean;
  stars?: number;
  winsCount: number;
  duelsPlayed: number;
  bestScore: number;
  bestTimeMs: number | null;
  questionCount: number;
  solvedQuestionsCount?: number;
  remainingQuestionsCount?: number;
  coveragePercent?: number;
  mcqCount: number;
  trueFalseCount: number;
  matchingCount: number;
  waitingCount: number;
  champion?: {
    studentId: number;
    name: string;
    avatarUrl: string | null;
    bestScore: number;
  } | null;
}

export interface DuelUnitGroup {
  unit: string;
  unitOrder: number;
  unlockedCount: number;
  completedCount: number;
  totalCount: number;
  progressPercent: number;
  starsEarned?: number;
  maxStars?: number;
  solvedQuestionsCount?: number;
  totalQuestionsCount?: number;
  remainingQuestionsCount?: number;
  coveragePercent?: number;
  lessons: DuelLessonCard[];
}

export interface DuelOverviewResponse {
  track: "ar" | "en";
  subjects: string[];
  activeSubject: string;
  todayKey?: string;
  unresolvedMistakesCount?: number;
  dailyChallenge?: {
    todayKey: string;
    completed: boolean;
    duelId: number | null;
    correctCount: number;
    totalQuestions: number;
  };
  profile: DuelProfileSummary;
  levelProgress: DuelLevelProgressSummary;
  units: DuelUnitGroup[];
  activeDuels: Array<{
    id: number;
    mode?: string;
    status: string;
    unit: string;
    lesson: string;
    challengerId: number;
    opponentId: number | null;
    createdAt: string;
  }>;
}

export interface LobbyOpponent {
  queueId: number;
  studentId: number;
  name: string;
  avatarUrl: string | null;
  level: number;
  levelDiff: number;
  totalPoints: number;
  wins: number;
  todayMatchesCount: number;
  canChallenge: boolean;
  inActiveChallenge?: boolean;
  activeChallengeLabel?: string | null;
  spectatableDuelId?: number | null;
  isDemoOpponent: boolean;
  joinedAt: string;
}

export interface DeferredChallengeCard {
  duelId: number;
  challengerId: number;
  challengerName: string;
  challengerAvatar: string | null;
  totalQuestions: number;
  canAccept: boolean;
  createdAt: string;
  expiresAt: string;
}

export interface DuelLobbyResponse {
  subject: string;
  track: "ar" | "en";
  unit: string;
  lesson: string;
  myLevel: number;
  inQueue: boolean;
  myQueueExpiresAt: string | null;
  opponents: LobbyOpponent[];
  deferredChallenges?: DeferredChallengeCard[];
}

export interface SanitizedDuelQuestion {
  displayIndex: number;
  questionType: DuelQuestionType;
  prompt: string;
  imageUrl?: string | null;
  translation?: string | null;
  options?: string[];
  leftItems?: string[];
  rightItems?: string[];
}

export interface DuelPlayerProgress {
  studentId: number;
  name: string;
  avatarUrl: string | null;
  currentIndex: number;
  correctCount: number;
  score: number;
  totalTimeMs: number;
  finished: boolean;
}

export interface ActiveDuelResponse {
  id: number;
  mode: string;
  status: string;
  subject: string;
  track: "ar" | "en";
  unit: string;
  lesson: string;
  totalQuestions: number;
  soloTimeLimitMs?: number | null;
  liveQuestionTimeSec?: number | null;
  graceEndsAt?: string | null;
  sprintLimitMs?: number | null;
  sprintFreezeRemainingMs?: number | null;
  sprintFreezesAvailable?: number;
  heartsLeft?: number | null;
  usedLifelines?: {
    fifty_fifty?: boolean;
    hint?: boolean;
    skip?: boolean;
  };
  startedAt: string | null;
  serverNow?: string;
  finishedAt: string | null;
  winnerId: number | null;
  me: DuelPlayerProgress;
  opponent: DuelPlayerProgress | null;
  questions: SanitizedDuelQuestion[];
}

export interface DuelAnswerFeedback {
  isCorrect: boolean;
  isFirstTimeCorrect: boolean;
  answeredBefore?: boolean;
  basePoints: number;
  speedBonus: number;
  pointsAwarded: number;
  timeMs: number;
  currentIndex: number;
  totalQuestions: number;
  score: number;
  correctCount: number;
  heartsLeft?: number | null;
  heartRecovered?: boolean;
  freezeEarned?: boolean;
  sprintRemainingMs?: number;
  sprintFreezeRemainingMs?: number;
  sprintFreezesAvailable?: number;
  sprintSpeedBonusSec?: number;
  finished: boolean;
  duelCompleted: boolean;
}

export interface DuelReviewItem {
  displayIndex: number;
  questionType: DuelQuestionType;
  prompt: string;
  yourAnswerText: string;
  correctAnswerText: string;
  explanation: string | null;
  isCorrect: boolean;
  isFirstTimeCorrect: boolean;
  pointsAwarded: number;
  speedBonus: number;
  timeMs: number;
}

export interface DuelResultResponse {
  id: number;
  mode?: string;
  status: string;
  subject: string;
  track: "ar" | "en";
  unit: string;
  lesson: string;
  totalQuestions: number;
  outcome: "win" | "loss" | "draw" | "waiting_opponent" | "deferred_waiting";
  opponentGraceEndsAt?: string | null;
  serverNow?: string;
  pairPointsCapped?: boolean;
  unlockedNextLesson: boolean;
  accuracyPercent: number;
  fastestAnswerMs: number;
  unitBlitzEvaluation?: {
    tierLabel: string;
    tierGrade: "excellent" | "very_good" | "good" | "needs_review";
    lessonBreakdown: Array<{ lesson: string; correct: number; total: number; accuracy: number }>;
  } | null;
  lessonCoverage?: {
    totalQuestions: number;
    solvedQuestions: number;
    remainingQuestions: number;
    coveragePercent: number;
    nextBatchCount: number;
    estimatedBonusPoints: number;
  } | null;
  me: {
    studentId: number;
    name: string;
    avatarUrl: string | null;
    correctCount: number;
    score: number;
    totalTimeMs: number;
  };
  opponent: {
    studentId: number;
    name: string;
    avatarUrl: string | null;
    currentIndex?: number;
    correctCount: number;
    score: number;
    totalTimeMs: number;
    finished: boolean;
  } | null;
  review: DuelReviewItem[];
  mistakesCount: number;
}

export interface LeaderboardEntry {
  rank: number;
  studentId: number;
  name: string;
  avatarUrl: string | null;
  points: number;
  totalPoints: number;
  weeklyPoints: number;
  wins: number;
  losses: number;
  currentStreak: number;
  xpLevel: number;
}

export interface DuelLeaderboardResponse {
  subject: string;
  track: "ar" | "en";
  period: "weekly" | "last_week" | "all_time";
  weekKey: string;
  totalParticipants: number;
  top10: LeaderboardEntry[];
  myRank: LeaderboardEntry | null;
  nextRankNumber: number | null;
  pointsToNextRank: number;
  weeklyAwards?: {
    fastest: { studentId: number; name: string; avatarUrl: string | null; valueLabel: string } | null;
    mistakeCloser: { studentId: number; name: string; avatarUrl: string | null; valueLabel: string } | null;
    starCollector: { studentId: number; name: string; avatarUrl: string | null; valueLabel: string } | null;
  };
}

export interface DuelHistoryItem {
  duelId: number;
  mode: string;
  isHeadToHead: boolean;
  isGroupBattle?: boolean;
  playerCount?: number;
  unit: string;
  lesson: string;
  totalQuestions: number;
  myCorrect: number;
  myScore: number;
  myTimeMs: number;
  accuracyPercent: number;
  outcome: "win" | "loss" | "draw" | "completed";
  opponent: {
    studentId: number;
    name: string;
    avatarUrl: string | null;
    correctCount: number;
    score: number;
  } | null;
  playedAt: string;
}

export interface DuelHistoryResponse {
  summary: {
    totalPlayed: number;
    total1v1: number;
    totalWins: number;
    totalLosses: number;
    totalDraws: number;
    avgAccuracy: number;
  };
  items: DuelHistoryItem[];
}
