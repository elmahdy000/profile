import {
  pgTable,
  serial,
  integer,
  text,
  varchar,
  boolean,
  timestamp,
  jsonb,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { studentsTable } from "./learning";
import { type DuelQuestionSnapshotItem } from "./duels";

export type TournamentFormat = "classic" | "speed" | "accuracy";
export type TournamentScopeType = "lesson" | "unit" | "all";
export type TournamentStatus =
  | "draft"
  | "registration_open"
  | "registration_closed"
  | "qualifiers"
  | "knockout"
  | "completed"
  | "cancelled";
export type TournamentRoundCode =
  | "qualifiers"
  | "r64"
  | "r32"
  | "r16"
  | "qf"
  | "sf"
  | "third_place"
  | "final";
export type TournamentRoundStatus = "pending" | "active" | "completed" | "cancelled";
export type TournamentMatchStatus = "pending" | "active" | "completed" | "void" | "cancelled";
export type TournamentWinReason =
  | "score"
  | "accuracy"
  | "response_time"
  | "qualification_seed"
  | "walkover"
  | "bye"
  | "double_no_show"
  | "void"
  | "admin_override";

export interface TournamentAttemptAnswer {
  questionIndex: number;
  selectedOptionIndex: number;
  isCorrect: boolean;
  pointsAwarded: number;
  speedBonus: number;
  timeMs: number;
  answeredAt: string;
}

export const tournamentsTable = pgTable(
  "tournaments",
  {
    id: serial("id").primaryKey(),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    track: varchar("track", { length: 8 }).notNull().default("ar"), // ar | en
    grade: text("grade").notNull().default(""),
    subject: text("subject").notNull().default("البرمجة والذكاء الاصطناعي"),
    format: varchar("format", { length: 24 }).notNull().default("classic"), // classic | speed | accuracy
    scopeType: varchar("scope_type", { length: 16 }).notNull().default("all"), // lesson | unit | all | custom
    scopeUnit: text("scope_unit"),
    scopeLesson: text("scope_lesson"),
    scopeUnits: jsonb("scope_units").$type<string[]>().notNull().default([]),
    scopeLessons: jsonb("scope_lessons").$type<Array<{ unit: string; lesson: string }>>().notNull().default([]),
    bracketSize: integer("bracket_size").notNull().default(16), // 8 | 16
    questionsPerRound: integer("questions_per_round").notNull().default(10),
    perQuestionSec: integer("per_question_sec").notNull().default(20),
    roundWindowHours: integer("round_window_hours").notNull().default(24),
    roundWindowMinutes: integer("round_window_minutes").notNull().default(1440),
    groupMode: varchar("group_mode", { length: 24 }).notNull().default("simultaneous"), // simultaneous | sequential
    allowExternalGuests: boolean("allow_external_guests").notNull().default(false),
    thirdPlaceEnabled: boolean("third_place_enabled").notNull().default(true),
    minParticipants: integer("min_participants").notNull().default(2),
    maxParticipants: integer("max_participants").notNull().default(500),
    rewardTitle: text("reward_title").notNull().default("بطل البطولة"),
    registrationOpensAt: timestamp("registration_opens_at").notNull(),
    registrationClosesAt: timestamp("registration_closes_at").notNull(),
    startsAt: timestamp("starts_at").notNull(),
    status: varchar("status", { length: 24 }).notNull().default("draft"),
    createdByAdminId: integer("created_by_admin_id"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => ({
    statusTrackIdx: index("tournaments_status_track_idx").on(table.status, table.track),
  }),
);

export type TournamentRecord = typeof tournamentsTable.$inferSelect;

export const tournamentRegistrationsTable = pgTable(
  "tournament_registrations",
  {
    id: serial("id").primaryKey(),
    tournamentId: integer("tournament_id")
      .notNull()
      .references(() => tournamentsTable.id, { onDelete: "cascade" }),
    studentId: integer("student_id")
      .notNull()
      .references(() => studentsTable.id, { onDelete: "cascade" }),
    registeredAt: timestamp("registered_at").notNull().defaultNow(),
    // Qualifier attempt state (server-authoritative)
    qualifierStartedAt: timestamp("qualifier_started_at"),
    qualifierQuestionStartedAt: timestamp("qualifier_question_started_at"),
    qualifierCompletedAt: timestamp("qualifier_completed_at"),
    qualifierQuestionOrder: jsonb("qualifier_question_order").$type<number[]>(),
    qualifierOptionOrders: jsonb("qualifier_option_orders").$type<number[][]>(),
    qualifierAnswers: jsonb("qualifier_answers").$type<TournamentAttemptAnswer[]>().notNull().default([]),
    qualifierScore: integer("qualifier_score").notNull().default(0),
    qualifierCorrectCount: integer("qualifier_correct_count").notNull().default(0),
    qualifierTotalQuestions: integer("qualifier_total_questions").notNull().default(0),
    qualifierTimeMs: integer("qualifier_time_ms").notNull().default(0),
    seed: integer("seed"),
    groupNumber: integer("group_number"),
    qualified: boolean("qualified").notNull().default(false),
    eliminatedRound: varchar("eliminated_round", { length: 16 }),
  },
  (table) => ({
    tournamentStudentUnique: uniqueIndex("tourn_reg_tourn_student_uidx").on(
      table.tournamentId,
      table.studentId,
    ),
    seedIdx: index("tourn_reg_seed_idx").on(table.tournamentId, table.qualified, table.seed),
  }),
);

export type TournamentRegistrationRecord = typeof tournamentRegistrationsTable.$inferSelect;

export const tournamentRoundsTable = pgTable(
  "tournament_rounds",
  {
    id: serial("id").primaryKey(),
    tournamentId: integer("tournament_id")
      .notNull()
      .references(() => tournamentsTable.id, { onDelete: "cascade" }),
    roundCode: varchar("round_code", { length: 16 }).notNull(),
    roundOrder: integer("round_order").notNull().default(0),
    questionSnapshot: jsonb("question_snapshot").$type<DuelQuestionSnapshotItem[]>().notNull().default([]),
    opensAt: timestamp("opens_at").notNull(),
    closesAt: timestamp("closes_at").notNull(),
    status: varchar("status", { length: 16 }).notNull().default("pending"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => ({
    tournamentRoundUnique: uniqueIndex("tourn_round_tourn_code_uidx").on(
      table.tournamentId,
      table.roundCode,
    ),
  }),
);

export type TournamentRoundRecord = typeof tournamentRoundsTable.$inferSelect;

export const tournamentMatchesTable = pgTable(
  "tournament_matches",
  {
    id: serial("id").primaryKey(),
    tournamentId: integer("tournament_id")
      .notNull()
      .references(() => tournamentsTable.id, { onDelete: "cascade" }),
    roundId: integer("round_id")
      .notNull()
      .references(() => tournamentRoundsTable.id, { onDelete: "cascade" }),
    matchOrder: integer("match_order").notNull().default(0),
    player1Id: integer("player1_id").references(() => studentsTable.id, { onDelete: "set null" }),
    player2Id: integer("player2_id").references(() => studentsTable.id, { onDelete: "set null" }),
    // Player 1 server-authoritative attempt
    player1StartedAt: timestamp("player1_started_at"),
    player1QuestionStartedAt: timestamp("player1_question_started_at"),
    player1PlayedAt: timestamp("player1_played_at"),
    player1QuestionOrder: jsonb("player1_question_order").$type<number[]>(),
    player1OptionOrders: jsonb("player1_option_orders").$type<number[][]>(),
    player1Answers: jsonb("player1_answers").$type<TournamentAttemptAnswer[]>().notNull().default([]),
    player1Score: integer("player1_score").notNull().default(0),
    player1CorrectCount: integer("player1_correct_count").notNull().default(0),
    player1TimeMs: integer("player1_time_ms").notNull().default(0),
    // Player 2 server-authoritative attempt
    player2StartedAt: timestamp("player2_started_at"),
    player2QuestionStartedAt: timestamp("player2_question_started_at"),
    player2PlayedAt: timestamp("player2_played_at"),
    player2QuestionOrder: jsonb("player2_question_order").$type<number[]>(),
    player2OptionOrders: jsonb("player2_option_orders").$type<number[][]>(),
    player2Answers: jsonb("player2_answers").$type<TournamentAttemptAnswer[]>().notNull().default([]),
    player2Score: integer("player2_score").notNull().default(0),
    player2CorrectCount: integer("player2_correct_count").notNull().default(0),
    player2TimeMs: integer("player2_time_ms").notNull().default(0),
    // Resolution
    winnerId: integer("winner_id").references(() => studentsTable.id, { onDelete: "set null" }),
    winReason: varchar("win_reason", { length: 24 }),
    status: varchar("status", { length: 16 }).notNull().default("pending"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => ({
    roundOrderUnique: uniqueIndex("tourn_match_round_order_uidx").on(
      table.roundId,
      table.matchOrder,
    ),
    tournamentIdx: index("tourn_match_tourn_idx").on(table.tournamentId),
  }),
);

export type TournamentMatchRecord = typeof tournamentMatchesTable.$inferSelect;

export const tournamentHallOfFameTable = pgTable("tournament_hall_of_fame", {
  id: serial("id").primaryKey(),
  tournamentId: integer("tournament_id")
    .notNull()
    .unique()
    .references(() => tournamentsTable.id, { onDelete: "cascade" }),
  track: varchar("track", { length: 8 }).notNull().default("ar"),
  format: varchar("format", { length: 24 }).notNull().default("classic"),
  tournamentTitle: text("tournament_title").notNull(),
  championId: integer("champion_id").references(() => studentsTable.id, { onDelete: "set null" }),
  runnerUpId: integer("runner_up_id").references(() => studentsTable.id, { onDelete: "set null" }),
  thirdPlaceId: integer("third_place_id").references(() => studentsTable.id, { onDelete: "set null" }),
  championTitle: text("champion_title").notNull().default("بطل البطولة"),
  totalParticipants: integer("total_participants").notNull().default(0),
  crownedAt: timestamp("crowned_at").notNull().defaultNow(),
});

export type TournamentHallOfFameRecord = typeof tournamentHallOfFameTable.$inferSelect;

export const tournamentAuditLogsTable = pgTable(
  "tournament_audit_logs",
  {
    id: serial("id").primaryKey(),
    tournamentId: integer("tournament_id")
      .notNull()
      .references(() => tournamentsTable.id, { onDelete: "cascade" }),
    actorType: varchar("actor_type", { length: 16 }).notNull().default("admin"), // admin | system
    actorId: integer("actor_id"),
    action: varchar("action", { length: 64 }).notNull(),
    reason: text("reason"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => ({
    tournamentIdx: index("tourn_audit_tourn_idx").on(table.tournamentId, table.createdAt),
  }),
);
