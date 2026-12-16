import {
  pgTable,
  serial,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
  varchar,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { studentsTable, questionBankTable } from "./learning";

export type DuelMode = "live_1v1" | "deferred" | "solo_trial" | "unit_blitz";
export type DuelStatus = "pending" | "active" | "completed" | "expired" | "cancelled";
export type DuelQuestionType = "mcq" | "true_false" | "matching";

export interface DuelQuestionSnapshotItem {
  questionBankId: number | null;
  questionIndex: number;
  questionType: DuelQuestionType;
  prompt: string;
  imageUrl?: string | null;
  translation?: string | null;
  explanation?: string | null;
  unit?: string | null;
  lesson?: string | null;
  /** For mcq & true_false: canonical options array */
  options?: string[];
  /** Canonical correct option index (NEVER sent to client before answer submission) */
  correctIndex?: number;
  /** For matching: canonical pairs (NEVER sent in paired order to client) */
  matchingPairs?: Array<{ left: string; right: string }>;
}

/** Per-participant randomized order maps stored on server so each player gets shuffled order & options */
export interface DuelParticipantOrderMap {
  /** Maps displayed question index -> canonical questionIndex in duel.questionSnapshot */
  questionOrder: number[];
  /** For mcq/true_false: maps displayed question index -> array of canonical option indices */
  optionOrders: Record<number, number[]>;
  /** For matching: maps displayed question index -> shuffled right-column canonical indices */
  matchingRightOrders: Record<number, number[]>;
  /** Server-persisted Millionaire lifelines usage */
  usedLifelines?: {
    fifty_fifty?: boolean;
    hint?: boolean;
    skip?: boolean;
  };
  /** Persisted room metadata on host participant so 4-digit codes & settings survive server restarts */
  roomMeta?: {
    roomCode?: string;
    perQuestionSec?: number;
    maxPlayers?: number;
    scopeLabel?: string;
    rematchDuelId?: number;
  };
  /** Server-authoritative Sprint 60s clock & freeze state */
  sprintMeta?: {
    deadlineMs: number;
    freezesAvailable: number;
    frozenUntilMs?: number | null;
  };
  /** Tracks whether individual points/streak were already credited upon finishing a Group Battle */
  pointsCredited?: boolean;
}

export interface DuelSubmittedAnswer {
  /** For mcq & true_false: displayed option index chosen by player */
  selectedDisplayIndex?: number;
  /** Resolved canonical option index (computed server-side) */
  selectedCanonicalIndex?: number;
  /** For matching: array where index i (left item) maps to chosen displayed right index */
  matchingSelection?: number[];
  /** Resolved canonical right indices (computed server-side) */
  matchingCanonical?: number[];
}

export const duelProfilesTable = pgTable("duel_profiles", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id").notNull().references(() => studentsTable.id, { onDelete: "cascade" }),
  subject: text("subject").notNull().default("البرمجة والذكاء الاصطناعي"),
  track: varchar("track", { length: 16 }).notNull().default("ar"), // "ar" | "en"
  totalPoints: integer("total_points").notNull().default(0),
  weeklyPoints: integer("weekly_points").notNull().default(0),
  weekKey: varchar("week_key", { length: 16 }).notNull().default(""), // e.g. "2026-W49"
  currentStreak: integer("current_streak").notNull().default(0),
  bestStreak: integer("best_streak").notNull().default(0),
  lastActiveDate: varchar("last_active_date", { length: 16 }), // YYYY-MM-DD (Africa/Cairo)
  wins: integer("wins").notNull().default(0),
  losses: integer("losses").notNull().default(0),
  draws: integer("draws").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  studentSubjectTrackUnique: uniqueIndex("duel_profiles_student_subject_track_uidx").on(
    table.studentId,
    table.subject,
    table.track,
  ),
  leaderboardWeeklyIdx: index("duel_profiles_weekly_idx").on(table.subject, table.track, table.weekKey, table.weeklyPoints),
  leaderboardTotalIdx: index("duel_profiles_total_idx").on(table.subject, table.track, table.totalPoints),
}));

export type DuelProfile = typeof duelProfilesTable.$inferSelect;
export type InsertDuelProfile = typeof duelProfilesTable.$inferInsert;

export const duelLessonProgressTable = pgTable("duel_lesson_progress", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id").notNull().references(() => studentsTable.id, { onDelete: "cascade" }),
  subject: text("subject").notNull().default("البرمجة والذكاء الاصطناعي"),
  track: varchar("track", { length: 16 }).notNull().default("ar"),
  unit: text("unit").notNull(),
  lesson: text("lesson").notNull(),
  lessonOrder: integer("lesson_order").notNull().default(0),
  level: integer("level").notNull().default(1),
  unlocked: boolean("unlocked").notNull().default(false),
  winsCount: integer("wins_count").notNull().default(0),
  duelsPlayed: integer("duels_played").notNull().default(0),
  bestScore: integer("best_score").notNull().default(0),
  bestTimeMs: integer("best_time_ms"),
  unlockedAt: timestamp("unlocked_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  studentLessonUnique: uniqueIndex("duel_lesson_progress_uidx").on(
    table.studentId,
    table.subject,
    table.track,
    table.unit,
    table.lesson,
  ),
  subjectTrackUnitIdx: index("duel_lesson_progress_unit_idx").on(table.subject, table.track, table.unit),
}));

export type DuelLessonProgress = typeof duelLessonProgressTable.$inferSelect;

export const duelQueueTable = pgTable("duel_queue", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id").notNull().references(() => studentsTable.id, { onDelete: "cascade" }),
  subject: text("subject").notNull().default("البرمجة والذكاء الاصطناعي"),
  track: varchar("track", { length: 16 }).notNull().default("ar"),
  unit: text("unit").notNull(),
  lesson: text("lesson").notNull(),
  level: integer("level").notNull().default(1),
  status: varchar("status", { length: 24 }).notNull().default("waiting"), // waiting | matched | cancelled | expired
  matchedDuelId: integer("matched_duel_id"),
  joinedAt: timestamp("joined_at").notNull().defaultNow(),
  expiresAt: timestamp("expires_at").notNull(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  studentActiveIdx: index("duel_queue_student_status_idx").on(table.studentId, table.status),
  lobbyLookupIdx: index("duel_queue_lobby_idx").on(table.subject, table.track, table.unit, table.lesson, table.status),
}));

export type DuelQueueEntry = typeof duelQueueTable.$inferSelect;

export const duelsTable = pgTable("duels", {
  id: serial("id").primaryKey(),
  mode: varchar("mode", { length: 24 }).notNull().default("live_1v1"), // live_1v1 | deferred | solo_trial | unit_blitz
  subject: text("subject").notNull().default("البرمجة والذكاء الاصطناعي"),
  track: varchar("track", { length: 16 }).notNull().default("ar"),
  unit: text("unit").notNull(),
  lesson: text("lesson").notNull(),
  challengerId: integer("challenger_id").notNull().references(() => studentsTable.id, { onDelete: "cascade" }),
  opponentId: integer("opponent_id").references(() => studentsTable.id, { onDelete: "cascade" }),
  status: varchar("status", { length: 24 }).notNull().default("pending"), // pending | active | completed | expired | cancelled
  totalQuestions: integer("total_questions").notNull().default(10),
  questionSnapshot: jsonb("question_snapshot").$type<DuelQuestionSnapshotItem[]>().notNull().default([]),
  startedAt: timestamp("started_at"),
  finishedAt: timestamp("finished_at"),
  winnerId: integer("winner_id").references(() => studentsTable.id, { onDelete: "set null" }),
  expiresAt: timestamp("expires_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  challengerIdx: index("duels_challenger_idx").on(table.challengerId, table.createdAt),
  opponentIdx: index("duels_opponent_idx").on(table.opponentId, table.createdAt),
  statusIdx: index("duels_status_idx").on(table.status, table.subject, table.track),
}));

export type DuelRecord = typeof duelsTable.$inferSelect;

export const duelParticipantsTable = pgTable("duel_participants", {
  id: serial("id").primaryKey(),
  duelId: integer("duel_id").notNull().references(() => duelsTable.id, { onDelete: "cascade" }),
  studentId: integer("student_id").notNull().references(() => studentsTable.id, { onDelete: "cascade" }),
  orderMap: jsonb("order_map").$type<DuelParticipantOrderMap>().notNull(),
  currentIndex: integer("current_index").notNull().default(0),
  correctCount: integer("correct_count").notNull().default(0),
  score: integer("score").notNull().default(0),
  totalTimeMs: integer("total_time_ms").notNull().default(0),
  questionStartedAt: timestamp("question_started_at"),
  finishedAt: timestamp("finished_at"),
  isWinner: boolean("is_winner").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  duelStudentUnique: uniqueIndex("duel_participants_duel_student_uidx").on(table.duelId, table.studentId),
  studentIdx: index("duel_participants_student_idx").on(table.studentId),
}));

export type DuelParticipant = typeof duelParticipantsTable.$inferSelect;

export const duelAnswersTable = pgTable("duel_answers", {
  id: serial("id").primaryKey(),
  duelId: integer("duel_id").notNull().references(() => duelsTable.id, { onDelete: "cascade" }),
  studentId: integer("student_id").notNull().references(() => studentsTable.id, { onDelete: "cascade" }),
  questionBankId: integer("question_bank_id").references(() => questionBankTable.id, { onDelete: "set null" }),
  questionIndex: integer("question_index").notNull(), // canonical index in duel.questionSnapshot
  displayIndex: integer("display_index").notNull(), // index shown to this participant
  submittedAnswer: jsonb("submitted_answer").$type<DuelSubmittedAnswer>().notNull(),
  isCorrect: boolean("is_correct").notNull().default(false),
  isFirstTimeCorrect: boolean("is_first_time_correct").notNull().default(false),
  pointsAwarded: integer("points_awarded").notNull().default(0),
  speedBonus: integer("speed_bonus").notNull().default(0),
  timeMs: integer("time_ms").notNull().default(0),
  answeredAt: timestamp("answered_at").notNull().defaultNow(),
}, (table) => ({
  duelStudentQuestionUnique: uniqueIndex("duel_answers_duel_student_q_uidx").on(
    table.duelId,
    table.studentId,
    table.questionIndex,
  ),
  studentQuestionCorrectIdx: index("duel_answers_student_qb_correct_idx").on(
    table.studentId,
    table.questionBankId,
    table.isCorrect,
  ),
  questionWrongAnalyticsIdx: index("duel_answers_qb_correct_idx").on(table.questionBankId, table.isCorrect),
}));

export type DuelAnswer = typeof duelAnswersTable.$inferSelect;
