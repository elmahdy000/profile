import { createHash, randomBytes } from "crypto";
import { Router, type IRouter, type Request, type Response, type NextFunction } from "express";
import { and, asc, desc, eq, gt, inArray, lt, sql } from "drizzle-orm";
import {
  db,
  duelsTable,
  duelParticipantsTable,
  questionBankTable,
  studentsTable,
  studentSessionsTable,
  studentNotificationsTable,
  tournamentsTable,
  tournamentRegistrationsTable,
  tournamentRoundsTable,
  tournamentMatchesTable,
  tournamentHallOfFameTable,
  tournamentAuditLogsTable,
  type DuelQuestionSnapshotItem,
  type TournamentAttemptAnswer,
  type TournamentFormat,
  type TournamentRoundCode,
  type TournamentStatus,
} from "@workspace/db";
import { requireAdmin } from "../../middleware/auth";
import { requireStudent, STUDENT_COOKIE, type ApprovedStudent } from "../../middleware/student-auth";
import { fixedWindowRateLimit } from "../../middleware/rate-limit";
import { getStudentTrack, normalizeQuestionPrompt } from "./shared";
import { broadcastTournamentUpdate } from "../../services/duels-ws";
import { sendPushToStudents } from "../../services/push-notifications";
import {
  buildSeededPairs,
  canTransitionTournamentStatus,
  chooseEffectiveBracketSize,
  compareTournamentRankings,
  computeEffectiveTimeMs,
  fisherYatesShuffle,
  getFirstKnockoutRound,
  getNextKnockoutRound,
  getRoundDisplayNameAr,
  getRoundOrder,
  resolveMatchWinner,
  scoreTournamentAnswer,
} from "./tournament-engine";

const router: IRouter = Router();

// Prevent browser/proxy 304 caching on live tournament routes
router.use(["/learning/tournaments", "/admin/tournaments"], (_req, res, next) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  res.setHeader("Pragma", "no-cache");
  next();
});

// ── Idempotent Schema Initialization (Promise-Memoized — Zero Race) ─────────

let tablesReady = false;
let tablesPromise: Promise<void> | null = null;

export async function ensureTournamentTables(): Promise<void> {
  if (tablesReady) return;
  if (tablesPromise) return tablesPromise;
  tablesPromise = (async () => {
    try {
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS tournaments (
          id SERIAL PRIMARY KEY,
          title TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          track VARCHAR(8) NOT NULL DEFAULT 'ar',
          grade TEXT NOT NULL DEFAULT '',
          subject TEXT NOT NULL DEFAULT 'البرمجة والذكاء الاصطناعي',
          format VARCHAR(24) NOT NULL DEFAULT 'classic',
          scope_type VARCHAR(16) NOT NULL DEFAULT 'all',
          scope_unit TEXT,
          scope_lesson TEXT,
          bracket_size INTEGER NOT NULL DEFAULT 16,
          questions_per_round INTEGER NOT NULL DEFAULT 10,
          per_question_sec INTEGER NOT NULL DEFAULT 20,
          round_window_hours INTEGER NOT NULL DEFAULT 24,
          third_place_enabled BOOLEAN NOT NULL DEFAULT true,
          min_participants INTEGER NOT NULL DEFAULT 2,
          max_participants INTEGER NOT NULL DEFAULT 500,
          reward_title TEXT NOT NULL DEFAULT 'بطل البطولة',
          registration_opens_at TIMESTAMP NOT NULL,
          registration_closes_at TIMESTAMP NOT NULL,
          starts_at TIMESTAMP NOT NULL,
          status VARCHAR(24) NOT NULL DEFAULT 'draft',
          created_by_admin_id INTEGER,
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS tournaments_status_track_idx ON tournaments(status, track);

        CREATE TABLE IF NOT EXISTS tournament_registrations (
          id SERIAL PRIMARY KEY,
          tournament_id INTEGER NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
          student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
          registered_at TIMESTAMP NOT NULL DEFAULT NOW(),
          qualifier_started_at TIMESTAMP,
          qualifier_completed_at TIMESTAMP,
          qualifier_question_order JSONB,
          qualifier_option_orders JSONB,
          qualifier_answers JSONB NOT NULL DEFAULT '[]'::jsonb,
          qualifier_score INTEGER NOT NULL DEFAULT 0,
          qualifier_correct_count INTEGER NOT NULL DEFAULT 0,
          qualifier_total_questions INTEGER NOT NULL DEFAULT 0,
          qualifier_time_ms INTEGER NOT NULL DEFAULT 0,
          seed INTEGER,
          qualified BOOLEAN NOT NULL DEFAULT false,
          eliminated_round VARCHAR(16)
        );
        CREATE UNIQUE INDEX IF NOT EXISTS tourn_reg_tourn_student_uidx ON tournament_registrations(tournament_id, student_id);
        CREATE INDEX IF NOT EXISTS tourn_reg_seed_idx ON tournament_registrations(tournament_id, qualified, seed);

        CREATE TABLE IF NOT EXISTS tournament_rounds (
          id SERIAL PRIMARY KEY,
          tournament_id INTEGER NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
          round_code VARCHAR(16) NOT NULL,
          round_order INTEGER NOT NULL DEFAULT 0,
          question_snapshot JSONB NOT NULL DEFAULT '[]'::jsonb,
          opens_at TIMESTAMP NOT NULL,
          closes_at TIMESTAMP NOT NULL,
          status VARCHAR(16) NOT NULL DEFAULT 'pending',
          created_at TIMESTAMP NOT NULL DEFAULT NOW()
        );
        CREATE UNIQUE INDEX IF NOT EXISTS tourn_round_tourn_code_uidx ON tournament_rounds(tournament_id, round_code);

        CREATE TABLE IF NOT EXISTS tournament_matches (
          id SERIAL PRIMARY KEY,
          tournament_id INTEGER NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
          round_id INTEGER NOT NULL REFERENCES tournament_rounds(id) ON DELETE CASCADE,
          match_order INTEGER NOT NULL DEFAULT 0,
          player1_id INTEGER REFERENCES students(id) ON DELETE SET NULL,
          player2_id INTEGER REFERENCES students(id) ON DELETE SET NULL,
          player1_started_at TIMESTAMP,
          player1_played_at TIMESTAMP,
          player1_question_order JSONB,
          player1_option_orders JSONB,
          player1_answers JSONB NOT NULL DEFAULT '[]'::jsonb,
          player1_score INTEGER NOT NULL DEFAULT 0,
          player1_correct_count INTEGER NOT NULL DEFAULT 0,
          player1_time_ms INTEGER NOT NULL DEFAULT 0,
          player2_started_at TIMESTAMP,
          player2_played_at TIMESTAMP,
          player2_question_order JSONB,
          player2_option_orders JSONB,
          player2_answers JSONB NOT NULL DEFAULT '[]'::jsonb,
          player2_score INTEGER NOT NULL DEFAULT 0,
          player2_correct_count INTEGER NOT NULL DEFAULT 0,
          player2_time_ms INTEGER NOT NULL DEFAULT 0,
          winner_id INTEGER REFERENCES students(id) ON DELETE SET NULL,
          win_reason VARCHAR(24),
          status VARCHAR(16) NOT NULL DEFAULT 'pending',
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        );
        CREATE UNIQUE INDEX IF NOT EXISTS tourn_match_round_order_uidx ON tournament_matches(round_id, match_order);
        CREATE INDEX IF NOT EXISTS tourn_match_tourn_idx ON tournament_matches(tournament_id);

        CREATE TABLE IF NOT EXISTS tournament_hall_of_fame (
          id SERIAL PRIMARY KEY,
          tournament_id INTEGER NOT NULL UNIQUE REFERENCES tournaments(id) ON DELETE CASCADE,
          track VARCHAR(8) NOT NULL DEFAULT 'ar',
          format VARCHAR(24) NOT NULL DEFAULT 'classic',
          tournament_title TEXT NOT NULL,
          champion_id INTEGER REFERENCES students(id) ON DELETE SET NULL,
          runner_up_id INTEGER REFERENCES students(id) ON DELETE SET NULL,
          third_place_id INTEGER REFERENCES students(id) ON DELETE SET NULL,
          champion_title TEXT NOT NULL DEFAULT 'بطل البطولة',
          total_participants INTEGER NOT NULL DEFAULT 0,
          crowned_at TIMESTAMP NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS tournament_audit_logs (
          id SERIAL PRIMARY KEY,
          tournament_id INTEGER NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
          actor_type VARCHAR(16) NOT NULL DEFAULT 'admin',
          actor_id INTEGER,
          action VARCHAR(64) NOT NULL,
          reason TEXT,
          metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
          created_at TIMESTAMP NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS tourn_audit_tourn_idx ON tournament_audit_logs(tournament_id, created_at);

        ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS round_window_minutes INTEGER NOT NULL DEFAULT 1440;
        ALTER TABLE tournament_registrations ADD COLUMN IF NOT EXISTS qualifier_question_started_at TIMESTAMP;
        ALTER TABLE tournament_matches ADD COLUMN IF NOT EXISTS player1_question_started_at TIMESTAMP;
        ALTER TABLE tournament_matches ADD COLUMN IF NOT EXISTS player2_question_started_at TIMESTAMP;
        ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS group_mode VARCHAR(24) NOT NULL DEFAULT 'simultaneous';
        ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS allow_external_guests BOOLEAN NOT NULL DEFAULT FALSE;
        ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS scope_units JSONB NOT NULL DEFAULT '[]'::jsonb;
        ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS scope_lessons JSONB NOT NULL DEFAULT '[]'::jsonb;
        ALTER TABLE tournament_registrations ADD COLUMN IF NOT EXISTS group_number INTEGER;
      `);
      tablesReady = true;
    } catch (err) {
      tablesPromise = null;
      throw err;
    }
  })();
  return tablesPromise;
}

// ── Helpers ─────────────────────────────────────────────────────────────────

function isRowMatchingTrack(
  row: { stage?: string | null; stages?: string[] | null; unit?: string | null },
  track: "ar" | "en",
): boolean {
  const stageStr = [row.stage || "", ...(Array.isArray(row.stages) ? row.stages : [])].join(" ");
  const isLang = /lang|لغات/i.test(stageStr) || /Unit\s*\d/i.test(row.unit || "");
  return track === "en" ? isLang : !isLang;
}

const DEPENDENT_OPTION_RE =
  /(all of the above|none of the above|both\s+[a-d1-4]|all of these|none of these|\b[a-d]\s*(?:and|&)\s*[a-d]\b|جميع ما سبق|كل ما سبق|لا شيء مما سبق|ليس مما سبق|[أابجده]\s*و\s*[أابجده]|كلاهما|الأولى والثانية|الأول والثاني|معاً|معا)/i;

function canShuffleOptions(options: string[]): boolean {
  if (options.length < 3) return false;
  return !options.some((o) => DEPENDENT_OPTION_RE.test(String(o || "")));
}

async function buildFrozenRoundQuestions(
  track: "ar" | "en",
  scopeType: string,
  scopeUnit: string | null,
  scopeLesson: string | null,
  count: number,
  excludeIds: Set<number> = new Set(),
  excludePrompts: Set<string> = new Set(),
  customScopes?: {
    units?: string[] | null;
    lessons?: Array<{ unit: string; lesson: string }> | null;
  },
): Promise<{ questions: DuelQuestionSnapshotItem[]; availableCount: number }> {
  const customUnitsSet = new Set(
    (customScopes?.units || []).map((u) => String(u || "").trim()).filter(Boolean),
  );
  const customLessonsSet = new Set(
    (customScopes?.lessons || [])
      .map((l) => `${String(l?.unit || "").trim()}||${String(l?.lesson || "").trim()}`)
      .filter((k) => k !== "||"),
  );
  const whereParts = [];
  if (scopeType === "unit" && scopeUnit) {
    whereParts.push(sql`btrim(coalesce(${questionBankTable.unit}, '')) = ${scopeUnit.trim()}`);
  } else if (scopeType === "lesson") {
    if (scopeUnit) whereParts.push(sql`btrim(coalesce(${questionBankTable.unit}, '')) = ${scopeUnit.trim()}`);
    if (scopeLesson) whereParts.push(sql`btrim(coalesce(${questionBankTable.lesson}, '')) = ${scopeLesson.trim()}`);
  }
  const baseQuery = db
    .select({
      id: questionBankTable.id,
      stage: questionBankTable.stage,
      stages: questionBankTable.stages,
      unit: questionBankTable.unit,
      lesson: questionBankTable.lesson,
      translation: questionBankTable.translation,
      question: questionBankTable.question,
    })
    .from(questionBankTable);
  const allRows = whereParts.length > 0 ? await baseQuery.where(and(...whereParts)) : await baseQuery;
  const eligible = allRows.filter((row) => {
    if (!isRowMatchingTrack(row, track)) return false;
    if (scopeType === "custom" && (customUnitsSet.size > 0 || customLessonsSet.size > 0)) {
      const u = String(row.unit || "").trim();
      const l = String(row.lesson || "").trim();
      if (!customUnitsSet.has(u) && !customLessonsSet.has(`${u}||${l}`)) return false;
    }
    const q = row.question as {
      questionType?: string;
      prompt?: string;
      options?: string[];
      correctIndex?: number;
      correctAnswer?: string;
      explanation?: string;
    };
    const qt = String(q?.questionType || "mcq").toLowerCase();
    if (qt === "matching" || qt === "match" || qt === "essay") return false;
    if (!q?.prompt || !Array.isArray(q.options) || q.options.length < 2) return false;
    if (scopeType === "unit" && scopeUnit && String(row.unit || "").trim() !== scopeUnit.trim()) return false;
    if (scopeType === "lesson") {
      if (scopeUnit && String(row.unit || "").trim() !== scopeUnit.trim()) return false;
      if (scopeLesson && String(row.lesson || "").trim() !== scopeLesson.trim()) return false;
    }
    return true;
  });

  // Deduplicate strictly by both row ID and normalized prompt
  const seenIds = new Set<number>();
  const seenPrompts = new Set<string>();
  const fresh: typeof eligible = [];
  const reused: typeof eligible = [];
  for (const row of fisherYatesShuffle(eligible)) {
    if (seenIds.has(row.id)) continue;
    const promptKey = normalizeQuestionPrompt(String(row.question?.prompt || ""));
    if (!promptKey || seenPrompts.has(promptKey)) continue;
    seenIds.add(row.id);
    seenPrompts.add(promptKey);
    if (excludeIds.has(row.id) || excludePrompts.has(promptKey)) reused.push(row);
    else fresh.push(row);
  }

  const orderedPool = [...fresh, ...reused];
  const picked = orderedPool.slice(0, count);

  const questions: DuelQuestionSnapshotItem[] = picked.map((row, idx) => {
    const q = row.question as {
      questionType?: string;
      prompt: string;
      imageUrl?: string | null;
      translation?: string | null;
      explanation?: string | null;
      options: string[];
      correctIndex?: number;
      correctAnswer?: string;
    };
    const qt = String(q.questionType || "mcq").toLowerCase() === "true_false" ? "true_false" : "mcq";
    let ci = typeof q.correctIndex === "number" ? q.correctIndex : 0;
    if (q.correctAnswer) {
      const exactIdx = q.options.findIndex((o) => String(o).trim() === String(q.correctAnswer).trim());
      if (exactIdx >= 0) ci = exactIdx;
    }
    return {
      questionBankId: row.id,
      questionIndex: idx,
      questionType: qt,
      prompt: q.prompt,
      imageUrl: q.imageUrl ?? null,
      translation: q.translation ?? row.translation ?? null,
      explanation: q.explanation ?? null,
      unit: row.unit ?? "",
      lesson: row.lesson ?? "",
      options: q.options.map((o) => String(o)),
      correctIndex: Math.max(0, Math.min(q.options.length - 1, ci)),
    };
  });

  return { questions, availableCount: orderedPool.length };
}

const TIMER_GRACE_MS = 3000;

function buildPublicAttemptQuestions(
  snapshot: DuelQuestionSnapshotItem[],
  qOrder: number[],
  optOrders: number[][],
  answers: TournamentAttemptAnswer[],
) {
  const answeredMap = new Map(answers.map((a) => [a.questionIndex, a]));
  const currentDisplayIdx = qOrder.findIndex((ci) => !answeredMap.has(ci));
  return qOrder.map((canonicalIdx, displayIdx) => {
    const q = snapshot[canonicalIdx];
    const ans = answeredMap.get(canonicalIdx);
    const isAnswered = Boolean(ans);
    const isRevealed = isAnswered || displayIdx === currentDisplayIdx;
    if (!isRevealed || !q) {
      // Never transmit future unseen questions to the client before their turn!
      return {
        displayIndex: displayIdx,
        questionType: q?.questionType ?? "mcq",
        prompt: "",
        imageUrl: null,
        unit: "",
        lesson: "",
        options: [],
        answered: false,
      };
    }
    const optOrder = optOrders[displayIdx] ?? (q.options ?? []).map((_, i) => i);
    return {
      displayIndex: displayIdx,
      questionType: q.questionType,
      prompt: q.prompt,
      imageUrl: q.imageUrl ?? null,
      unit: q.unit,
      lesson: q.lesson,
      options: optOrder.map((oi) => (q.options ?? [])[oi] ?? ""),
      answered: isAnswered,
      // Never leak correctIndex or explanation during an active attempt!
    };
  });
}

function reconcileCurrentQuestionExpiry(
  qOrder: number[],
  answers: TournamentAttemptAnswer[],
  questionStartedAt: Date | null,
  perQuestionSec: number,
  nowMs: number,
): {
  answers: TournamentAttemptAnswer[];
  timeDeltaMs: number;
  questionStartedAt: Date | null;
  remainingSec: number;
  finished: boolean;
  mutated: boolean;
} {
  const answeredSet = new Set(answers.map((a) => a.questionIndex));
  const currentDisplayIdx = qOrder.findIndex((ci) => !answeredSet.has(ci));
  if (currentDisplayIdx === -1) {
    return {
      answers,
      timeDeltaMs: 0,
      questionStartedAt: null,
      remainingSec: 0,
      finished: true,
      mutated: false,
    };
  }
  if (!questionStartedAt) {
    return {
      answers,
      timeDeltaMs: 0,
      questionStartedAt: new Date(nowMs),
      remainingSec: perQuestionSec,
      finished: false,
      mutated: true,
    };
  }
  const allowedMs = perQuestionSec * 1000;
  const elapsed = Math.max(0, nowMs - questionStartedAt.getTime());
  if (elapsed >= allowedMs + TIMER_GRACE_MS) {
    // Only the single currently-revealed question expires; unseen future questions stay intact!
    const nextAnswers: TournamentAttemptAnswer[] = [
      ...answers,
      {
        questionIndex: qOrder[currentDisplayIdx],
        selectedOptionIndex: -1,
        isCorrect: false,
        pointsAwarded: 0,
        speedBonus: 0,
        timeMs: allowedMs,
        answeredAt: new Date(nowMs).toISOString(),
      },
    ];
    const finished = nextAnswers.length >= qOrder.length;
    return {
      answers: nextAnswers,
      timeDeltaMs: allowedMs,
      questionStartedAt: finished ? null : new Date(nowMs),
      remainingSec: finished ? 0 : perQuestionSec,
      finished,
      mutated: true,
    };
  }
  const remainingSec = Math.max(1, Math.ceil(Math.max(500, allowedMs - elapsed) / 1000));
  return {
    answers,
    timeDeltaMs: 0,
    questionStartedAt,
    remainingSec,
    finished: false,
    mutated: false,
  };
}

async function notifyStudentsIdempotent(
  studentIds: number[],
  title: string,
  message: string,
  type = "duel",
): Promise<void> {
  const uniqueIds = Array.from(new Set(studentIds.filter((id) => Number.isInteger(id) && id > 0)));
  if (uniqueIds.length === 0) return;
  try {
    const existing = await db
      .select({ studentId: studentNotificationsTable.studentId })
      .from(studentNotificationsTable)
      .where(
        and(
          inArray(studentNotificationsTable.studentId, uniqueIds),
          eq(studentNotificationsTable.title, title),
          eq(studentNotificationsTable.message, message),
        ),
      );
    const alreadySent = new Set(existing.map((e) => e.studentId));
    const toInsert = uniqueIds
      .filter((id) => !alreadySent.has(id))
      .map((studentId) => ({ studentId, title, message, type }));
    if (toInsert.length > 0) {
      await db.insert(studentNotificationsTable).values(toInsert);
      void sendPushToStudents(
        toInsert.map((r) => r.studentId),
        {
          title,
          body: message,
          url: "/platform",
        },
      );
    }
  } catch (err) {
    console.error("[tournaments] notify error:", err);
  }
}

let lastAutoCloseCheckMs = 0;
async function autoCloseExpiredRegistrations(): Promise<void> {
  const nowMs = Date.now();
  if (nowMs - lastAutoCloseCheckMs < 10_000) return;
  lastAutoCloseCheckMs = nowMs;
  const now = new Date(nowMs);
  await db
    .update(tournamentsTable)
    .set({ status: "registration_closed", updatedAt: now })
    .where(
      and(
        eq(tournamentsTable.status, "registration_open"),
        sql`${tournamentsTable.registrationClosesAt} <= ${now}`,
      ),
    );
}

async function getPreviousTournamentUsedQuestions(
  track: "ar" | "en",
  excludeTournamentId: number,
): Promise<{ usedIds: Set<number>; usedPrompts: Set<string> }> {
  const usedIds = new Set<number>();
  const usedPrompts = new Set<string>();
  const prevTournaments = await db
    .select({ id: tournamentsTable.id })
    .from(tournamentsTable)
    .where(and(eq(tournamentsTable.track, track), sql`${tournamentsTable.id} <> ${excludeTournamentId}`))
    .orderBy(desc(tournamentsTable.id))
    .limit(15);
  const prevIds = prevTournaments.map((pt) => pt.id);
  if (prevIds.length === 0) return { usedIds, usedPrompts };
  const prevRounds = await db
    .select({ questionSnapshot: tournamentRoundsTable.questionSnapshot })
    .from(tournamentRoundsTable)
    .where(inArray(tournamentRoundsTable.tournamentId, prevIds));
  for (const r of prevRounds) {
    for (const q of r.questionSnapshot || []) {
      if (q.questionBankId) usedIds.add(q.questionBankId);
      const pk = normalizeQuestionPrompt(String(q.prompt || ""));
      if (pk) usedPrompts.add(pk);
    }
  }
  return { usedIds, usedPrompts };
}

// 1.5s shared read cache for high-concurrency tournament polling (85+ concurrent students)
const detailSnapshotCache = new Map<number, { ts: number; data: any }>();
function invalidateTournamentCache(tournamentId: number): void {
  detailSnapshotCache.delete(tournamentId);
  liveWallCache.delete(tournamentId);
  broadcastTournamentUpdate(tournamentId, "status_changed");
}

function chooseGroupCount(participantCount: number, bracketSize: number): number {
  if (participantCount >= 64 && bracketSize >= 32) return 16;
  if (participantCount >= 24 && bracketSize >= 16) return 8;
  if (participantCount >= 12 && bracketSize >= 8) return 4;
  if (participantCount >= 6) return 2;
  return 1;
}

function formatDurationAr(minutes: number): string {
  if (minutes < 60) return `${minutes} دقيقة`;
  const hrs = Math.round((minutes / 60) * 10) / 10;
  if (hrs === 1) return "ساعة واحدة";
  if (hrs === 2) return "ساعتان";
  return `${hrs} ساعة`;
}

function getTournamentRoundMinutes(t: {
  roundWindowMinutes?: number | null;
  roundWindowHours: number;
}): number {
  if (typeof t.roundWindowMinutes === "number" && t.roundWindowMinutes >= 5) {
    return t.roundWindowMinutes;
  }
  return Math.max(10, (t.roundWindowHours || 24) * 60);
}

// Anti-bot: per-student answer throttle (1.2s minimum between answers) + rapid auto-clicker detector
const tournAnswerThrottle = new Map<number, number>();
function checkAnswerThrottle(studentId: number, nowMs: number): boolean {
  const prevAt = tournAnswerThrottle.get(studentId) ?? 0;
  if (nowMs - prevAt < 1200) return false;
  if (tournAnswerThrottle.size > 2000) tournAnswerThrottle.clear();
  tournAnswerThrottle.set(studentId, nowMs);
  return true;
}

function hasRapidAutoClickPattern(prevAnswers: Array<{ timeMs?: number }>, currentTimeMs: number): boolean {
  if (currentTimeMs >= 1500 || prevAnswers.length < 3) return false;
  const recent3 = prevAnswers.slice(-3);
  return recent3.every((a) => typeof a.timeMs === "number" && a.timeMs < 1500);
}

// ═══════════════════════════════════════════════════════════════════════════
// STUDENT ENDPOINTS (Static routes BEFORE /:id!)
// ═══════════════════════════════════════════════════════════════════════════

// GET /api/learning/tournaments/hall-of-fame
router.get("/learning/tournaments/hall-of-fame", requireStudent, async (req, res, next) => {
  try {
    await ensureTournamentTables();
    const student = res.locals.student as ApprovedStudent;
    const trackFilter = String(req.query.track || getStudentTrack(student)).trim();
    const rows = await db
      .select()
      .from(tournamentHallOfFameTable)
      .where(trackFilter === "all" ? undefined : eq(tournamentHallOfFameTable.track, trackFilter))
      .orderBy(desc(tournamentHallOfFameTable.crownedAt))
      .limit(50);

    const ids = Array.from(
      new Set(
        rows.flatMap((r) => [r.championId, r.runnerUpId, r.thirdPlaceId].filter((x): x is number => Boolean(x))),
      ),
    );
    const studentRows =
      ids.length > 0
        ? await db.select({ id: studentsTable.id, name: studentsTable.name }).from(studentsTable).where(inArray(studentsTable.id, ids))
        : [];
    const nameMap = new Map(studentRows.map((s) => [s.id, s.name]));

    res.json({
      entries: rows.map((r) => ({
        id: r.id,
        tournamentId: r.tournamentId,
        tournamentTitle: r.tournamentTitle,
        track: r.track,
        format: r.format,
        championTitle: r.championTitle,
        totalParticipants: r.totalParticipants,
        crownedAt: r.crownedAt,
        champion: r.championId ? { id: r.championId, name: nameMap.get(r.championId) ?? "طالب" } : null,
        runnerUp: r.runnerUpId ? { id: r.runnerUpId, name: nameMap.get(r.runnerUpId) ?? "طالب" } : null,
        thirdPlace: r.thirdPlaceId ? { id: r.thirdPlaceId, name: nameMap.get(r.thirdPlaceId) ?? "طالب" } : null,
      })),
    });
  } catch (err) {
    next(err);
  }
});

// ── External Guest Helpers & Rate Limit ──────────────────────────────────────

const GUEST_NOTE_PREFIX = "[TOURNAMENT_GUEST]";

function isTournamentGuestStudent(student: { accessCode?: string | null; notes?: string | null }): boolean {
  return Boolean(
    student.accessCode?.startsWith("GUEST-") ||
      student.notes?.startsWith(GUEST_NOTE_PREFIX),
  );
}

function normalizeArabicDigits(raw: string): string {
  return String(raw || "")
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)));
}

function normalizeEgyptPhone(raw: string): string {
  let digits = normalizeArabicDigits(raw).replace(/[^\d+]/g, "");
  if (digits.startsWith("+20")) digits = "0" + digits.slice(3);
  else if (digits.startsWith("0020")) digits = "0" + digits.slice(4);
  else if (digits.startsWith("20") && digits.length === 12) digits = "0" + digits.slice(2);
  return digits;
}

function hashGuestPin(pin: string, phone: string): string {
  return createHash("sha256")
    .update(`${phone}:${pin}:dr-mahmoud-tournament-guest`)
    .digest("hex");
}

function parseGuestMeta(notes: string | null | undefined): { pinHash?: string; ref?: string | null } {
  if (!notes || !notes.startsWith(GUEST_NOTE_PREFIX)) return {};
  try {
    return JSON.parse(notes.slice(GUEST_NOTE_PREFIX.length)) || {};
  } catch {
    return {};
  }
}

const guestJoinRateLimit = fixedWindowRateLimit({
  name: "tournament-guest-join",
  limit: 10,
  windowMs: 15 * 60 * 1000,
});

// GET /api/public/tournaments/:id (Public invitation summary — no private data or questions)
router.get("/public/tournaments/:id", async (req, res, next) => {
  try {
    await ensureTournamentTables();
    await autoCloseExpiredRegistrations();
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "معرّف البطولة غير صالح." });
      return;
    }
    const [t] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, id)).limit(1);
    if (!t || t.status === "draft" || t.status === "cancelled") {
      res.status(404).json({ error: "هذه البطولة غير متاحة حالياً." });
      return;
    }
    const [{ count }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(tournamentRegistrationsTable)
      .where(eq(tournamentRegistrationsTable.tournamentId, t.id));

    res.json({
      serverNow: new Date().toISOString(),
      tournament: {
        id: t.id,
        title: t.title,
        description: t.description,
        track: t.track,
        format: t.format,
        scopeType: t.scopeType,
        scopeUnit: t.scopeUnit,
        scopeLesson: t.scopeLesson,
        bracketSize: t.bracketSize,
        questionsPerRound: t.questionsPerRound,
        perQuestionSec: t.perQuestionSec,
        roundWindowMinutes: getTournamentRoundMinutes(t),
        thirdPlaceEnabled: t.thirdPlaceEnabled,
        allowExternalGuests: Boolean(t.allowExternalGuests),
        rewardTitle: t.rewardTitle,
        registrationOpensAt: t.registrationOpensAt,
        registrationClosesAt: t.registrationClosesAt,
        startsAt: t.startsAt,
        status: t.status,
        registeredCount: count ?? 0,
        maxParticipants: t.maxParticipants,
      },
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/public/tournaments/:id/guest-join (Register or Login as External Tournament Guest)
router.post("/public/tournaments/:id/guest-join", guestJoinRateLimit, async (req, res, next) => {
  try {
    await ensureTournamentTables();
    await autoCloseExpiredRegistrations();
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "معرّف البطولة غير صالح." });
      return;
    }

    const [t] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, id)).limit(1);
    if (!t || t.status === "draft" || t.status === "cancelled") {
      res.status(404).json({ error: "هذه البطولة غير متاحة حالياً." });
      return;
    }
    if (!t.allowExternalGuests) {
      res.status(403).json({
        error: "هذه البطولة مخصصة لطلاب المنصة المشتركين فقط. سجّل دخولك كطالب من صفحة المنصة.",
        code: "PLATFORM_STUDENTS_ONLY",
      });
      return;
    }

    const mode = req.body?.mode === "login" ? "login" : "register";
    const phone = normalizeEgyptPhone(String(req.body?.phone || ""));
    const pin = normalizeArabicDigits(String(req.body?.pin || "")).trim();
    const refCode = req.body?.ref ? String(req.body.ref).trim().slice(0, 40) : null;

    if (!/^01[0125][0-9]{8}$/.test(phone)) {
      res.status(400).json({ error: "أدخل رقم موبايل مصري صحيح (11 رقم يبدأ بـ 010 أو 011 أو 012 أو 015)." });
      return;
    }
    if (!/^\d{4}$/.test(pin)) {
      res.status(400).json({ error: "اختر رمز أمان (PIN) مكون من 4 أرقام فقط." });
      return;
    }

    const pinHash = hashGuestPin(pin, phone);

    const [existing] = await db
      .select()
      .from(studentsTable)
      .where(eq(studentsTable.phone, phone))
      .limit(1);

    let guestStudent: ApprovedStudent;
    let isNewGuest = false;

    if (existing) {
      if (!isTournamentGuestStudent(existing)) {
        res.status(409).json({
          error: "هذا الرقم مسجل بالفعل كطالب في المنصة! سجّل دخولك بحسابك العادي من صفحة المنصة للمشاركة.",
          code: "EXISTING_PLATFORM_STUDENT",
        });
        return;
      }
      if (getStudentTrack(existing) !== t.track) {
        res.status(403).json({
          error: "حساب الضيف الخاص بك مسجل في مسار آخر، ولا يمكن خلط مسار عربي ولغات.",
        });
        return;
      }
      const meta = parseGuestMeta(existing.notes);
      if (!meta.pinHash || meta.pinHash !== pinHash) {
        res.status(401).json({
          error:
            mode === "register"
              ? "رقم الموبايل ده مسجل قبل كده كضيف! لو ده رقمك، اختر (سجّلت قبل كده) واكتب رمز الـ 4 أرقام الصحيح."
              : "رمز الـ PIN غير صحيح. تأكد من الـ 4 أرقام اللي أنشأتها وقت التسجيل.",
        });
        return;
      }
      guestStudent = existing;
    } else {
      if (mode === "login") {
        res.status(404).json({ error: "لم يتم العثور على تسجيل بهذا الرقم. اختر (تسجيل جديد) للمشاركة." });
        return;
      }
      const now = new Date();
      if (t.status !== "registration_open" || now >= t.registrationClosesAt) {
        res.status(400).json({ error: "انتهى وقت التسجيل في هذه البطولة." });
        return;
      }

      const rawName = String(req.body?.name || "").replace(/\s+/g, " ").trim();
      const nameWords = rawName.split(" ").filter((w) => w.length >= 2);
      if (rawName.length < 5 || rawName.length > 60 || nameWords.length < 2 || /https?:\/\/|www\.|[<>@#]/i.test(rawName)) {
        res.status(400).json({ error: "اكتب اسمك الحقيقي (الاسم الثنائي أو الثلاثي على الأقل) ليظهر بشكل صحيح في المنافسة والشهادة." });
        return;
      }

      const governorate = String(req.body?.governorate || "").trim().slice(0, 60) || null;
      const schoolName = String(req.body?.schoolName || "").trim().slice(0, 80) || null;
      const avatarPreset = req.body?.avatarPreset === "girl" ? "girl" : "boy";
      const defaultAvatarUrl =
        avatarPreset === "girl"
          ? "/images/avatars/girl-avatar.webp"
          : "/images/avatars/boy-avatar.webp";
      const accessCode = `GUEST-${randomBytes(3).toString("hex").toUpperCase()}`;
      const isEnTrack = t.track === "en";

      const [created] = await db
        .insert(studentsTable)
        .values({
          name: rawName,
          phone,
          accessCode,
          avatarUrl: defaultAvatarUrl,
          status: "approved",
          paymentStatus: "unpaid",
          learningMode: "online",
          languageTrack: isEnTrack ? "en" : "ar",
          grade: isEnTrack
            ? "البكالوريا · الصف الثاني (تانية بكالوريا) · مدارس لغات (Languages)"
            : "البكالوريا · الصف الثاني (تانية بكالوريا) · مدارس عربي",
          governorate,
          schoolName,
          notes:
            GUEST_NOTE_PREFIX +
            JSON.stringify({
              pinHash,
              originTournamentId: t.id,
              ref: refCode,
              joinedAt: now.toISOString(),
            }),
          approvedAt: now,
          lastLoginAt: now,
          lastActiveAt: now,
        })
        .returning();

      guestStudent = created;
      isNewGuest = true;
    }

    // Ensure guest is registered for this tournament (or already registered if tournament started)
    const [existingReg] = await db
      .select({ id: tournamentRegistrationsTable.id })
      .from(tournamentRegistrationsTable)
      .where(
        and(
          eq(tournamentRegistrationsTable.tournamentId, t.id),
          eq(tournamentRegistrationsTable.studentId, guestStudent.id),
        ),
      )
      .limit(1);

    if (!existingReg) {
      const now = new Date();
      if (t.status !== "registration_open" || now >= t.registrationClosesAt) {
        res.status(400).json({ error: "انتهى وقت التسجيل في هذه البطولة ولم يتم العثور على تسجيل مسبق لك فيها." });
        return;
      }
      const regOut = await db.transaction(async (tx) => {
        await tx.execute(sql`SELECT id FROM tournaments WHERE id = ${t.id} FOR UPDATE`);
        const [{ count }] = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(tournamentRegistrationsTable)
          .where(eq(tournamentRegistrationsTable.tournamentId, t.id));
        if (count >= t.maxParticipants) return { full: true };
        await tx
          .insert(tournamentRegistrationsTable)
          .values({ tournamentId: t.id, studentId: guestStudent.id })
          .onConflictDoNothing();
        return { full: false };
      });
      if (regOut.full) {
        res.status(409).json({ error: "اكتمل العدد الأقصى للمشاركين في هذه البطولة." });
        return;
      }
      await notifyStudentsIdempotent(
        [guestStudent.id],
        `تم تسجيلك في ${t.title}`,
        `أهلاً بك يا ${guestStudent.name}! تم تأكيد تسجيلك في البطولة بنجاح. تابع العد التنازلي هنا ولا تغادر عند بداية الجولة.`,
        "success",
      );
    }

    // Issue student session cookie + token (same mechanism as students-auth)
    const token = randomBytes(32).toString("hex");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);

    await db.transaction(async (tx) => {
      await tx
        .delete(studentSessionsTable)
        .where(
          and(
            eq(studentSessionsTable.studentId, guestStudent.id),
            lt(studentSessionsTable.expiresAt, now),
          ),
        );
      await tx.insert(studentSessionsTable).values({
        studentId: guestStudent.id,
        tokenHash,
        expiresAt,
      });
      await tx
        .update(studentsTable)
        .set({ lastLoginAt: now, lastActiveAt: now, updatedAt: now })
        .where(eq(studentsTable.id, guestStudent.id));
    });

    res.cookie(STUDENT_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      expires: expiresAt,
    });

    res.status(isNewGuest ? 201 : 200).json({
      ok: true,
      token,
      isNewGuest,
      tournamentId: t.id,
      student: {
        id: guestStudent.id,
        name: guestStudent.name,
        accessCode: guestStudent.accessCode,
        grade: guestStudent.grade,
        languageTrack: guestStudent.languageTrack,
        isTournamentGuest: true,
      },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/learning/tournaments
router.get("/learning/tournaments", requireStudent, async (_req, res, next) => {
  try {
    await ensureTournamentTables();
    await autoCloseExpiredRegistrations();
    const student = res.locals.student as ApprovedStudent;
    const track = getStudentTrack(student);
    const isGuest = isTournamentGuestStudent(student);

    const tournaments = await db
      .select()
      .from(tournamentsTable)
      .where(
        and(
          eq(tournamentsTable.track, track),
          sql`${tournamentsTable.status} <> 'draft'`,
          ...(isGuest ? [eq(tournamentsTable.allowExternalGuests, true)] : []),
        ),
      )
      .orderBy(desc(tournamentsTable.createdAt))
      .limit(30);

    const ids = tournaments.map((t) => t.id);
    const [regCounts, myRegs] = await Promise.all([
      ids.length > 0
        ? db
            .select({
              tournamentId: tournamentRegistrationsTable.tournamentId,
              count: sql<number>`count(*)::int`,
            })
            .from(tournamentRegistrationsTable)
            .where(inArray(tournamentRegistrationsTable.tournamentId, ids))
            .groupBy(tournamentRegistrationsTable.tournamentId)
        : Promise.resolve([]),
      ids.length > 0
        ? db
            .select()
            .from(tournamentRegistrationsTable)
            .where(
              and(
                inArray(tournamentRegistrationsTable.tournamentId, ids),
                eq(tournamentRegistrationsTable.studentId, student.id),
              ),
            )
        : Promise.resolve([]),
    ]);

    const countMap = new Map(regCounts.map((r) => [r.tournamentId, r.count]));
    const myRegMap = new Map(myRegs.map((r) => [r.tournamentId, r]));

    res.json({
      track,
      tournaments: tournaments.map((t) => {
        const myReg = myRegMap.get(t.id);
        return {
          id: t.id,
          title: t.title,
          description: t.description,
          track: t.track,
          format: t.format,
          scopeType: t.scopeType,
          scopeUnit: t.scopeUnit,
          scopeLesson: t.scopeLesson,
          bracketSize: t.bracketSize,
          questionsPerRound: t.questionsPerRound,
          perQuestionSec: t.perQuestionSec,
          roundWindowMinutes: getTournamentRoundMinutes(t),
          allowExternalGuests: Boolean(t.allowExternalGuests),
          rewardTitle: t.rewardTitle,
          registrationOpensAt: t.registrationOpensAt,
          registrationClosesAt: t.registrationClosesAt,
          startsAt: t.startsAt,
          status: t.status,
          registeredCount: countMap.get(t.id) ?? 0,
          maxParticipants: t.maxParticipants,
          myRegistration: myReg
            ? {
                registeredAt: myReg.registeredAt,
                qualifierCompleted: Boolean(myReg.qualifierCompletedAt),
                qualifierScore: myReg.qualifierScore,
                qualifierCorrectCount: myReg.qualifierCorrectCount,
                seed: myReg.seed,
                qualified: myReg.qualified,
                eliminatedRound: myReg.eliminatedRound,
              }
            : null,
        };
      }),
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/learning/tournaments/:id
router.get("/learning/tournaments/:id", requireStudent, async (req, res, next) => {
  try {
    await ensureTournamentTables();
    await autoCloseExpiredRegistrations();
    const student = res.locals.student as ApprovedStudent;
    const track = getStudentTrack(student);
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "معرّف البطولة غير صالح." });
      return;
    }

    const cached = detailSnapshotCache.get(id);
    const nowCacheMs = Date.now();
    let snap: { t: any; regs: any[]; rounds: any[]; matches: any[]; hofRows: any[] };
    if (cached && nowCacheMs - cached.ts < 1500) {
      snap = cached.data;
    } else {
      const [tRow] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, id)).limit(1);
      if (!tRow) {
        res.status(404).json({ error: "البطولة غير موجودة أو غير متاحة لمسارك." });
        return;
      }
      if (isTournamentGuestStudent(student) && !tRow.allowExternalGuests) {
        res.status(403).json({ error: "هذه البطولة مخصصة لطلاب المنصة المشتركين فقط." });
        return;
      }
      const [regsRows, roundsRows, matchesRows, hofRowsList] = await Promise.all([
        db
          .select({
            studentId: tournamentRegistrationsTable.studentId,
            studentName: studentsTable.name,
            qualifierScore: tournamentRegistrationsTable.qualifierScore,
            qualifierCorrectCount: tournamentRegistrationsTable.qualifierCorrectCount,
            qualifierTotalQuestions: tournamentRegistrationsTable.qualifierTotalQuestions,
            qualifierAnsweredCount: sql<number>`jsonb_array_length(${tournamentRegistrationsTable.qualifierAnswers})`,
            qualifierTimeMs: tournamentRegistrationsTable.qualifierTimeMs,
            qualifierStartedAt: tournamentRegistrationsTable.qualifierStartedAt,
            qualifierCompletedAt: tournamentRegistrationsTable.qualifierCompletedAt,
            seed: tournamentRegistrationsTable.seed,
            groupNumber: tournamentRegistrationsTable.groupNumber,
            qualified: tournamentRegistrationsTable.qualified,
            eliminatedRound: tournamentRegistrationsTable.eliminatedRound,
          })
          .from(tournamentRegistrationsTable)
          .innerJoin(studentsTable, eq(tournamentRegistrationsTable.studentId, studentsTable.id))
          .where(eq(tournamentRegistrationsTable.tournamentId, tRow.id)),
        db
          .select({
            id: tournamentRoundsTable.id,
            roundCode: tournamentRoundsTable.roundCode,
            roundOrder: tournamentRoundsTable.roundOrder,
            opensAt: tournamentRoundsTable.opensAt,
            closesAt: tournamentRoundsTable.closesAt,
            status: tournamentRoundsTable.status,
          })
          .from(tournamentRoundsTable)
          .where(eq(tournamentRoundsTable.tournamentId, tRow.id))
          .orderBy(asc(tournamentRoundsTable.roundOrder)),
        db
          .select()
          .from(tournamentMatchesTable)
          .where(eq(tournamentMatchesTable.tournamentId, tRow.id))
          .orderBy(asc(tournamentMatchesTable.matchOrder)),
        db
          .select()
          .from(tournamentHallOfFameTable)
          .where(eq(tournamentHallOfFameTable.tournamentId, tRow.id))
          .limit(1),
      ]);
      snap = { t: tRow, regs: regsRows, rounds: roundsRows, matches: matchesRows, hofRows: hofRowsList };
      detailSnapshotCache.set(id, { ts: nowCacheMs, data: snap });
    }

    const { t, regs, rounds, matches, hofRows } = snap;
    if (!t || t.track !== track || t.status === "draft") {
      res.status(404).json({ error: "البطولة غير موجودة أو غير متاحة لمسارك." });
      return;
    }

    const nameMap = new Map(regs.map((r) => [r.studentId, r.studentName]));
    const seedMap = new Map(regs.map((r) => [r.studentId, r.seed]));

    // Rank completed qualifier participants safely (including partial attempts once qualifiers close)
    const qualifiersRoundClosed = rounds.some(
      (r) => r.roundCode === "qualifiers" && r.status === "completed",
    );
    const rankedQualifiers = regs
      .filter(
        (r) =>
          Boolean(r.qualifierCompletedAt) ||
          (qualifiersRoundClosed && Number(r.qualifierAnsweredCount ?? 0) > 0),
      )
      .map((r) => ({
        ...r,
        effectiveTimeMs: computeEffectiveTimeMs(
          r.qualifierTimeMs,
          Number(r.qualifierAnsweredCount ?? r.qualifierTotalQuestions),
          t.questionsPerRound,
          t.perQuestionSec,
        ),
        accuracyPercent:
          t.questionsPerRound > 0 ? Math.round((r.qualifierCorrectCount / t.questionsPerRound) * 100) : 0,
      }))
      .sort((a, b) =>
        compareTournamentRankings(
          t.format as TournamentFormat,
          { studentId: a.studentId, score: a.qualifierScore, correctCount: a.qualifierCorrectCount, effectiveTimeMs: a.effectiveTimeMs },
          { studentId: b.studentId, score: b.qualifierScore, correctCount: b.qualifierCorrectCount, effectiveTimeMs: b.effectiveTimeMs },
        ),
      );

    const myReg = regs.find((r) => r.studentId === student.id) ?? null;

    // Only reveal match scores after match completes OR student is the player themselves
    const roundById = new Map(rounds.map((r) => [r.id, r]));
    const safeMatches = matches.map((m) => {
      const rInfo = roundById.get(m.roundId);
      const isMe1 = m.player1Id === student.id;
      const isMe2 = m.player2Id === student.id;
      const revealAll = m.status === "completed" || m.status === "void" || rInfo?.status === "completed";
      return {
        id: m.id,
        roundId: m.roundId,
        roundCode: rInfo?.roundCode ?? "",
        roundNameAr: getRoundDisplayNameAr((rInfo?.roundCode ?? "qf") as TournamentRoundCode),
        matchOrder: m.matchOrder,
        status: m.status,
        winnerId: m.winnerId,
        winReason: m.winReason,
        opensAt: rInfo?.opensAt,
        closesAt: rInfo?.closesAt,
        isMyMatch: isMe1 || isMe2,
        myPlayed: isMe1 ? Boolean(m.player1PlayedAt) : isMe2 ? Boolean(m.player2PlayedAt) : false,
        player1: m.player1Id
          ? {
              id: m.player1Id,
              name: nameMap.get(m.player1Id) ?? "طالب",
              seed: seedMap.get(m.player1Id) ?? null,
              played: revealAll || isMe1 ? Boolean(m.player1PlayedAt) : undefined,
              score: revealAll || isMe1 ? m.player1Score : null,
              correctCount: revealAll || isMe1 ? m.player1CorrectCount : null,
              timeMs: revealAll || isMe1 ? m.player1TimeMs : null,
            }
          : null,
        player2: m.player2Id
          ? {
              id: m.player2Id,
              name: nameMap.get(m.player2Id) ?? "طالب",
              seed: seedMap.get(m.player2Id) ?? null,
              played: revealAll || isMe2 ? Boolean(m.player2PlayedAt) : undefined,
              score: revealAll || isMe2 ? m.player2Score : null,
              correctCount: revealAll || isMe2 ? m.player2CorrectCount : null,
              timeMs: revealAll || isMe2 ? m.player2TimeMs : null,
            }
          : null,
      };
    });

    res.json({
      tournament: {
        id: t.id,
        title: t.title,
        description: t.description,
        track: t.track,
        format: t.format,
        scopeType: t.scopeType,
        scopeUnit: t.scopeUnit,
        scopeLesson: t.scopeLesson,
        bracketSize: t.bracketSize,
        questionsPerRound: t.questionsPerRound,
        perQuestionSec: t.perQuestionSec,
        roundWindowHours: t.roundWindowHours,
        roundWindowMinutes: getTournamentRoundMinutes(t),
        groupMode: t.groupMode || "simultaneous",
        allowExternalGuests: Boolean(t.allowExternalGuests),
        serverNow: new Date().toISOString(),
        thirdPlaceEnabled: t.thirdPlaceEnabled,
        rewardTitle: t.rewardTitle,
        registrationOpensAt: t.registrationOpensAt,
        registrationClosesAt: t.registrationClosesAt,
        startsAt: t.startsAt,
        status: t.status,
        registeredCount: regs.length,
        maxParticipants: t.maxParticipants,
      },
      myRegistration: myReg
        ? {
            studentId: myReg.studentId,
            qualifierCompleted: Boolean(myReg.qualifierCompletedAt),
            qualifierScore: myReg.qualifierScore,
            qualifierCorrectCount: myReg.qualifierCorrectCount,
            seed: myReg.seed,
            groupNumber: myReg.groupNumber ?? null,
            qualified: myReg.qualified,
            eliminatedRound: myReg.eliminatedRound,
          }
        : null,
      roundProgress: (() => {
        const activeRounds = rounds.filter((r) => r.status === "active");
        const primary =
          activeRounds.find((r) => r.roundCode === "final") ?? activeRounds[0] ?? null;
        if (!primary) return null;
        if (primary.roundCode === "qualifiers") {
          return {
            roundCode: primary.roundCode,
            roundNameAr: getRoundDisplayNameAr(primary.roundCode as TournamentRoundCode),
            opensAt: primary.opensAt,
            closesAt: primary.closesAt,
            totalCount: regs.length,
            startedCount: regs.filter((r) => Number(r.qualifierAnsweredCount ?? 0) > 0 || Boolean(r.qualifierCompletedAt)).length,
            completedCount: regs.filter((r) => Boolean(r.qualifierCompletedAt)).length,
            isBreak: primary.opensAt.getTime() > Date.now(),
          };
        }
        const activeIds = new Set(activeRounds.map((r) => r.id));
        const rMatches = matches.filter((m) => activeIds.has(m.roundId));
        const byeMatches = rMatches.filter((m) => m.winReason === "bye");
        const realMatches = rMatches.filter((m) => m.winReason !== "bye");
        return {
          roundCode: primary.roundCode,
          roundNameAr: getRoundDisplayNameAr(primary.roundCode as TournamentRoundCode),
          opensAt: primary.opensAt,
          closesAt: primary.closesAt,
          totalCount: realMatches.length > 0 ? realMatches.length : rMatches.length,
          startedCount: realMatches.filter((m) => Boolean(m.player1StartedAt) || Boolean(m.player2StartedAt) || m.status !== "pending").length,
          completedCount: realMatches.length > 0
            ? realMatches.filter((m) => m.status === "completed" || m.status === "void").length
            : rMatches.filter((m) => m.status === "completed" || m.status === "void").length,
          byeCount: byeMatches.length,
          isBreak: primary.opensAt.getTime() > Date.now(),
        };
      })(),
      rounds: rounds.map((r) => ({
        ...r,
        roundNameAr: getRoundDisplayNameAr(r.roundCode as TournamentRoundCode),
      })),
      groups: (() => {
        const grouped = new Map<number, typeof regs>();
        for (const r of regs) {
          if (typeof r.groupNumber === "number" && r.groupNumber > 0) {
            const arr = grouped.get(r.groupNumber) ?? [];
            arr.push(r);
            grouped.set(r.groupNumber, arr);
          }
        }
        if (grouped.size === 0) return [];
        const totalGroups = grouped.size;
        const advancePerGroup = Math.max(1, Math.floor(t.bracketSize / totalGroups));
        return Array.from(grouped.entries())
          .sort((a, b) => a[0] - b[0])
          .map(([groupNumber, members]) => {
            const sortedMembers = [...members]
              .map((m) => ({
                ...m,
                answeredCount: Number(m.qualifierAnsweredCount ?? 0),
                effectiveTimeMs: computeEffectiveTimeMs(
                  m.qualifierTimeMs,
                  Number(m.qualifierAnsweredCount ?? 0),
                  t.questionsPerRound,
                  t.perQuestionSec,
                ),
              }))
              .sort((a, b) => {
                const aAct = Boolean(a.qualifierCompletedAt) || a.answeredCount > 0 ? 1 : 0;
                const bAct = Boolean(b.qualifierCompletedAt) || b.answeredCount > 0 ? 1 : 0;
                if (bAct !== aAct) return bAct - aAct;
                return compareTournamentRankings(
                  t.format as TournamentFormat,
                  { studentId: a.studentId, score: a.qualifierScore, correctCount: a.qualifierCorrectCount, effectiveTimeMs: a.effectiveTimeMs },
                  { studentId: b.studentId, score: b.qualifierScore, correctCount: b.qualifierCorrectCount, effectiveTimeMs: b.effectiveTimeMs },
                );
              });
            return {
              groupNumber,
              labelAr: `المجموعة ${groupNumber}`,
              advanceCount: advancePerGroup,
              membersCount: sortedMembers.length,
              startedCount: sortedMembers.filter((m) => Boolean(m.qualifierStartedAt)).length,
              completedCount: sortedMembers.filter((m) => Boolean(m.qualifierCompletedAt)).length,
              standings: sortedMembers.map((m, idx) => ({
                groupRank: idx + 1,
                studentId: m.studentId,
                name: m.studentName,
                score: m.qualifierScore,
                correctCount: m.qualifierCorrectCount,
                answeredCount: m.answeredCount,
                totalQuestions: t.questionsPerRound,
                timeMs: m.qualifierTimeMs,
                started: Boolean(m.qualifierStartedAt),
                completed: Boolean(m.qualifierCompletedAt),
                qualified: m.qualified,
                inQualifyingZone: idx < advancePerGroup && (Boolean(m.qualifierCompletedAt) || m.answeredCount > 0),
              })),
            };
          });
      })(),
      qualifiersLeaderboard: rankedQualifiers.slice(0, 50).map((r, i) => ({
        rank: i + 1,
        studentId: r.studentId,
        name: r.studentName,
        score: r.qualifierScore,
        correctCount: r.qualifierCorrectCount,
        accuracyPercent: r.accuracyPercent,
        timeMs: r.qualifierTimeMs,
        seed: r.seed,
        qualified: r.qualified,
      })),
      matches: safeMatches,
      hallOfFame: hofRows[0]
        ? {
            champion: hofRows[0].championId ? { id: hofRows[0].championId, name: nameMap.get(hofRows[0].championId) ?? "طالب" } : null,
            runnerUp: hofRows[0].runnerUpId ? { id: hofRows[0].runnerUpId, name: nameMap.get(hofRows[0].runnerUpId) ?? "طالب" } : null,
            thirdPlace: hofRows[0].thirdPlaceId ? { id: hofRows[0].thirdPlaceId, name: nameMap.get(hofRows[0].thirdPlaceId) ?? "طالب" } : null,
            championTitle: hofRows[0].championTitle,
            crownedAt: hofRows[0].crownedAt,
          }
        : null,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/learning/tournaments/:id/live-wall (Cached 1.5s Broadcast Wall for all live & finished matches)
const liveWallCache = new Map<number, { ts: number; data: Record<string, unknown> }>();

router.get("/learning/tournaments/:id/live-wall", requireStudent, async (req, res, next) => {
  try {
    await ensureTournamentTables();
    const student = res.locals.student as ApprovedStudent;
    const track = getStudentTrack(student);
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "معرّف البطولة غير صالح." });
      return;
    }

    const cached = liveWallCache.get(id);
    if (cached && Date.now() - cached.ts < 1500) {
      const cData = cached.data as { track?: string; allowExternalGuests?: boolean };
      if (cData.track !== track) {
        res.status(404).json({ error: "البطولة غير متاحة لمسارك الدراسي." });
        return;
      }
      if (isTournamentGuestStudent(student) && !cData.allowExternalGuests) {
        res.status(403).json({ error: "هذه البطولة مخصصة لطلاب المنصة المشتركين فقط." });
        return;
      }
      res.json(cached.data);
      return;
    }

    const [t] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, id)).limit(1);
    if (!t || t.track !== track || t.status === "draft") {
      res.status(404).json({ error: "البطولة غير متاحة." });
      return;
    }
    if (isTournamentGuestStudent(student) && !t.allowExternalGuests) {
      res.status(403).json({ error: "هذه البطولة مخصصة لطلاب المنصة المشتركين فقط." });
      return;
    }

    const [rounds, regs, matches] = await Promise.all([
      db
        .select()
        .from(tournamentRoundsTable)
        .where(eq(tournamentRoundsTable.tournamentId, t.id))
        .orderBy(asc(tournamentRoundsTable.roundOrder)),
      db
        .select({
          studentId: tournamentRegistrationsTable.studentId,
          seed: tournamentRegistrationsTable.seed,
          groupNumber: tournamentRegistrationsTable.groupNumber,
          qualifierScore: tournamentRegistrationsTable.qualifierScore,
          qualifierCorrectCount: tournamentRegistrationsTable.qualifierCorrectCount,
          qualifierAnswers: tournamentRegistrationsTable.qualifierAnswers,
          qualifierStartedAt: tournamentRegistrationsTable.qualifierStartedAt,
          qualifierCompletedAt: tournamentRegistrationsTable.qualifierCompletedAt,
          name: studentsTable.name,
        })
        .from(tournamentRegistrationsTable)
        .innerJoin(studentsTable, eq(tournamentRegistrationsTable.studentId, studentsTable.id))
        .where(eq(tournamentRegistrationsTable.tournamentId, t.id)),
      db
        .select()
        .from(tournamentMatchesTable)
        .where(eq(tournamentMatchesTable.tournamentId, t.id))
        .orderBy(asc(tournamentMatchesTable.roundId), asc(tournamentMatchesTable.matchOrder)),
    ]);

    const regMap = new Map(regs.map((r) => [r.studentId, r]));
    const roundMap = new Map(rounds.map((r) => [r.id, r]));
    const knockoutRounds = rounds.filter((r) => r.roundCode !== "qualifiers");
    const activeRound =
      knockoutRounds.find((r) => r.status === "active") ??
      [...knockoutRounds].reverse().find((r) => r.status === "completed") ??
      rounds.find((r) => r.status === "active") ??
      rounds[0] ??
      null;

    const totalQ = t.questionsPerRound || 10;
    const buildWallPlayer = (
      pid: number | null,
      startedAt: Date | null,
      playedAt: Date | null,
      answers: TournamentAttemptAnswer[],
      score: number,
      correctCount: number,
    ) => {
      if (!pid) return null;
      const r = regMap.get(pid);
      const dots: Array<"correct" | "wrong" | "pending"> = Array.from({ length: totalQ }, (_, i) => {
        const a = answers[i];
        if (!a) return "pending";
        return a.isCorrect ? "correct" : "wrong";
      });
      return {
        id: pid,
        name: r?.name ?? `طالب #${pid}`,
        seed: r?.seed ?? null,
        score,
        correctCount,
        answeredCount: answers.length,
        totalQuestions: totalQ,
        started: Boolean(startedAt),
        finished: Boolean(playedAt),
        dots,
      };
    };

    const wallMatches = matches
      .filter((m) => !activeRound || activeRound.roundCode === "qualifiers" || m.roundId === activeRound.id)
      .map((m) => {
        const rnd = roundMap.get(m.roundId);
        return {
          id: m.id,
          roundCode: rnd?.roundCode ?? "qualifiers",
          roundNameAr: rnd ? getRoundDisplayNameAr(rnd.roundCode as TournamentRoundCode) : "",
          matchPosition: m.matchOrder,
          status: m.status,
          winnerId: m.winnerId,
          winReason: m.winReason,
          totalQuestions: totalQ,
          player1: buildWallPlayer(
            m.player1Id,
            m.player1StartedAt,
            m.player1PlayedAt,
            m.player1Answers || [],
            m.player1Score,
            m.player1CorrectCount,
          ),
          player2: buildWallPlayer(
            m.player2Id,
            m.player2StartedAt,
            m.player2PlayedAt,
            m.player2Answers || [],
            m.player2Score,
            m.player2CorrectCount,
          ),
        };
      });

    const groupMap = new Map<
      number,
      Array<{
        studentId: number;
        name: string;
        score: number;
        correctCount: number;
        answeredCount: number;
        finished: boolean;
      }>
    >();
    for (const r of regs) {
      if (!r.groupNumber) continue;
      if (!groupMap.has(r.groupNumber)) groupMap.set(r.groupNumber, []);
      groupMap.get(r.groupNumber)!.push({
        studentId: r.studentId,
        name: r.name,
        score: r.qualifierScore,
        correctCount: r.qualifierCorrectCount,
        answeredCount: (r.qualifierAnswers || []).length,
        finished: Boolean(r.qualifierCompletedAt),
      });
    }
    const groups = Array.from(groupMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([groupNumber, rows]) => ({
        groupNumber,
        students: rows
          .sort((a, b) => b.score - a.score || b.correctCount - a.correctCount || b.answeredCount - a.answeredCount)
          .slice(0, 6),
      }));

    const payload = {
      track: t.track,
      allowExternalGuests: Boolean(t.allowExternalGuests),
      tournamentId: t.id,
      title: t.title,
      status: t.status,
      activeRoundCode: activeRound?.roundCode ?? null,
      activeRoundNameAr: activeRound ? getRoundDisplayNameAr(activeRound.roundCode as TournamentRoundCode) : null,
      totalQuestions: totalQ,
      matches: wallMatches,
      groups,
      updatedAt: new Date().toISOString(),
    };
    liveWallCache.set(id, { ts: Date.now(), data: payload });
    res.json(payload);
  } catch (err) {
    next(err);
  }
});

// POST /api/learning/tournaments/:id/register
router.post("/learning/tournaments/:id/register", requireStudent, async (req, res, next) => {
  try {
    await ensureTournamentTables();
    await autoCloseExpiredRegistrations();
    const student = res.locals.student as ApprovedStudent;
    const track = getStudentTrack(student);
    const id = Number(req.params.id);

    const [t] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, id)).limit(1);
    if (!t || t.track !== track) {
      res.status(404).json({ error: "البطولة غير متاحة لمسارك الدراسي." });
      return;
    }
    if (isTournamentGuestStudent(student) && !t.allowExternalGuests) {
      res.status(403).json({ error: "هذه البطولة مخصصة لطلاب المنصة المشتركين فقط." });
      return;
    }
    const now = new Date();
    if (t.status !== "registration_open" || now >= t.registrationClosesAt) {
      res.status(400).json({ error: "انتهى وقت التسجيل في هذه البطولة." });
      return;
    }

    const regOut = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT id FROM tournaments WHERE id = ${t.id} FOR UPDATE`);
      const [{ count }] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(tournamentRegistrationsTable)
        .where(eq(tournamentRegistrationsTable.tournamentId, t.id));
      const existing = await tx
        .select({ id: tournamentRegistrationsTable.id })
        .from(tournamentRegistrationsTable)
        .where(
          and(
            eq(tournamentRegistrationsTable.tournamentId, t.id),
            eq(tournamentRegistrationsTable.studentId, student.id),
          ),
        )
        .limit(1);
      if (existing.length > 0) return { full: false, inserted: [] };
      if (count >= t.maxParticipants) return { full: true, inserted: [] };
      const rows = await tx
        .insert(tournamentRegistrationsTable)
        .values({ tournamentId: t.id, studentId: student.id })
        .onConflictDoNothing()
        .returning();
      return { full: false, inserted: rows };
    });
    if (regOut.full) {
      res.status(409).json({ error: "اكتمل العدد الأقصى للمشاركين في هذه البطولة." });
      return;
    }
    const inserted = regOut.inserted;

    if (inserted.length > 0) {
      await notifyStudentsIdempotent(
        [student.id],
        `تم تسجيلك في ${t.title}`,
        `تم تأكيد تسجيلك بنجاح! ستبدأ التصفيات بعد إغلاق التسجيل مباشرةً.`,
        "success",
      );
    }

    res.status(inserted.length > 0 ? 201 : 200).json({
      registered: true,
      alreadyRegistered: inserted.length === 0,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/learning/tournaments/:id/play-qualifier (Start or resume attempt)
router.post("/learning/tournaments/:id/play-qualifier", requireStudent, async (req, res, next) => {
  try {
    await ensureTournamentTables();
    const student = res.locals.student as ApprovedStudent;
    const id = Number(req.params.id);

    const [t] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, id)).limit(1);
    if (!t || t.status !== "qualifiers") {
      res.status(400).json({ error: "التصفيات غير مفتوحة حالياً." });
      return;
    }
    if (isTournamentGuestStudent(student) && !t.allowExternalGuests) {
      res.status(403).json({ error: "هذه البطولة مخصصة لطلاب المنصة المشتركين فقط." });
      return;
    }

    const [round] = await db
      .select()
      .from(tournamentRoundsTable)
      .where(and(eq(tournamentRoundsTable.tournamentId, t.id), eq(tournamentRoundsTable.roundCode, "qualifiers")))
      .limit(1);
    const openCheckNow = new Date();
    if (!round || round.status !== "active" || openCheckNow > round.closesAt) {
      res.status(400).json({ error: "انتهى وقت جولة التصفيات." });
      return;
    }
    if (openCheckNow < round.opensAt) {
      res.status(400).json({ error: "التصفيات في فترة استراحة قصيرة وهتبدأ بعد لحظات — استعد!" });
      return;
    }

    const [reg] = await db
      .select()
      .from(tournamentRegistrationsTable)
      .where(and(eq(tournamentRegistrationsTable.tournamentId, t.id), eq(tournamentRegistrationsTable.studentId, student.id)))
      .limit(1);
    if (!reg) {
      res.status(403).json({ error: "يجب أن تكون مسجلاً في البطولة أولاً." });
      return;
    }
    if (reg.qualifierCompletedAt) {
      res.status(409).json({ error: "لقد أنهيت محاولة التصفيات بالفعل." });
      return;
    }

    const snapshot = round.questionSnapshot || [];
    const nowMs = Date.now();
    const nowDate = new Date(nowMs);
    let qOrder = reg.qualifierQuestionOrder;
    let optOrders = reg.qualifierOptionOrders;
    let startedAt = reg.qualifierStartedAt;
    let answers = reg.qualifierAnswers || [];
    let totalTimeMs = reg.qualifierTimeMs;
    let remainingSec = t.perQuestionSec;
    let finished = false;
    let autoTimedOutCount = 0;

    if (!qOrder || !optOrders || !startedAt) {
      qOrder = fisherYatesShuffle(snapshot.map((_, i) => i));
      optOrders = qOrder.map((ci) => {
        const opts = snapshot[ci]?.options ?? [];
        return canShuffleOptions(opts) ? fisherYatesShuffle(opts.map((_, i) => i)) : opts.map((_, i) => i);
      });
      startedAt = nowDate;
      await db
        .update(tournamentRegistrationsTable)
        .set({
          qualifierStartedAt: startedAt,
          qualifierQuestionStartedAt: nowDate,
          qualifierQuestionOrder: qOrder,
          qualifierOptionOrders: optOrders,
          qualifierTotalQuestions: snapshot.length,
        })
        .where(eq(tournamentRegistrationsTable.id, reg.id));
    } else {
      const beforeLen = answers.length;
      const rec = reconcileCurrentQuestionExpiry(
        qOrder,
        answers,
        reg.qualifierQuestionStartedAt,
        t.perQuestionSec,
        nowMs,
      );
      answers = rec.answers;
      autoTimedOutCount = Math.max(0, answers.length - beforeLen);
      totalTimeMs += rec.timeDeltaMs;
      remainingSec = rec.remainingSec;
      finished = rec.finished;
      if (rec.mutated) {
        await db
          .update(tournamentRegistrationsTable)
          .set({
            qualifierAnswers: answers,
            qualifierTimeMs: totalTimeMs,
            qualifierQuestionStartedAt: rec.questionStartedAt,
            qualifierCompletedAt: finished ? nowDate : null,
          })
          .where(eq(tournamentRegistrationsTable.id, reg.id));
      }
    }

    res.json({
      contextType: "qualifier",
      tournamentId: t.id,
      title: t.title,
      roundNameAr: "التصفيات",
      format: t.format,
      perQuestionSec: t.perQuestionSec,
      remainingSec,
      finished,
      closesAt: round.closesAt,
      startedAt,
      totalQuestions: snapshot.length,
      answeredCount: answers.length,
      autoTimedOutCount,
      score: reg.qualifierScore,
      questions: buildPublicAttemptQuestions(snapshot, qOrder, optOrders, answers),
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/learning/tournaments/:id/answer-qualifier (Server-authoritative scoring & atomic lock!)
router.post("/learning/tournaments/:id/answer-qualifier", requireStudent, async (req, res, next) => {
  try {
    await ensureTournamentTables();
    const student = res.locals.student as ApprovedStudent;
    const id = Number(req.params.id);
    const displayIndex = Number(req.body?.displayIndex);
    const selectedDisplayOption = Number(req.body?.selectedOptionIndex);

    const nowMs = Date.now();
    if (selectedDisplayOption !== -1 && !checkAnswerThrottle(student.id, nowMs)) {
      res.status(429).json({ error: "بشويش! انتظر لحظة قبل الإجابة التالية." });
      return;
    }

    const [t] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, id)).limit(1);
    const [round] = t
      ? await db
          .select()
          .from(tournamentRoundsTable)
          .where(and(eq(tournamentRoundsTable.tournamentId, t.id), eq(tournamentRoundsTable.roundCode, "qualifiers")))
          .limit(1)
      : [undefined];
    if (!t || !round || round.status !== "active" || new Date(nowMs) > round.closesAt) {
      res.status(400).json({ error: "انتهى وقت التصفيات." });
      return;
    }
    if (new Date(nowMs) < round.opensAt) {
      res.status(400).json({ error: "التصفيات لسه ما فتحتش — استنى نهاية الاستراحة." });
      return;
    }

    const snapshot = round.questionSnapshot || [];
    const txOut = await db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT id FROM tournament_registrations WHERE tournament_id = ${t.id} AND student_id = ${student.id} FOR UPDATE`,
      );
      const [reg] = await tx
        .select()
        .from(tournamentRegistrationsTable)
        .where(
          and(
            eq(tournamentRegistrationsTable.tournamentId, t.id),
            eq(tournamentRegistrationsTable.studentId, student.id),
          ),
        )
        .limit(1);
      if (!reg || !reg.qualifierQuestionOrder || !reg.qualifierOptionOrders || reg.qualifierCompletedAt) {
        return { status: 409 as const, error: "المحاولة غير متاحة أو تم إنهاؤها بالفعل." };
      }

      const qOrder = reg.qualifierQuestionOrder;
      const optOrders = reg.qualifierOptionOrders;
      const answers = [...(reg.qualifierAnswers || [])];
      const answeredSet = new Set(answers.map((a) => a.questionIndex));
      const expectedDisplayIdx = qOrder.findIndex((ci) => !answeredSet.has(ci));

      if (!Number.isInteger(displayIndex) || displayIndex < 0 || displayIndex >= qOrder.length) {
        return { status: 400 as const, error: "رقم السؤال غير صحيح." };
      }
      const canonicalIdx = qOrder[displayIndex];
      if (answeredSet.has(canonicalIdx) || displayIndex !== expectedDisplayIdx) {
        return { status: 409 as const, error: "تم تسجيل إجابتك على هذا السؤال بالفعل." };
      }

      const q = snapshot[canonicalIdx];
      const optOrder = optOrders[displayIndex] ?? [];
      const isTimeoutSkip = selectedDisplayOption === -1;
      if (
        !isTimeoutSkip &&
        (!Number.isInteger(selectedDisplayOption) ||
          selectedDisplayOption < 0 ||
          selectedDisplayOption >= optOrder.length)
      ) {
        return { status: 400 as const, error: "الاختيار غير صالح." };
      }

      const allowedMs = t.perQuestionSec * 1000;
      const qStartMs =
        reg.qualifierQuestionStartedAt?.getTime() ??
        (answers.length > 0
          ? new Date(answers[answers.length - 1].answeredAt).getTime()
          : (reg.qualifierStartedAt?.getTime() ?? nowMs));
      const rawElapsedMs = Math.max(250, nowMs - qStartMs);
      const expiredOnServer = isTimeoutSkip || rawElapsedMs > allowedMs + TIMER_GRACE_MS;

      const canonicalSelected = expiredOnServer ? -1 : optOrder[selectedDisplayOption];
      const isCorrect = !expiredOnServer && canonicalSelected === q.correctIndex;
      const timeMs = expiredOnServer ? allowedMs : Math.min(allowedMs, rawElapsedMs);
      const remainingMs = expiredOnServer ? 0 : Math.max(0, allowedMs - timeMs);

      const outcome = scoreTournamentAnswer(
        t.format as TournamentFormat,
        isCorrect,
        remainingMs,
        allowedMs,
      );
      const autoClickSuspected = !expiredOnServer && hasRapidAutoClickPattern(answers, timeMs);
      const finalSpeedBonus = autoClickSuspected ? 0 : outcome.speedBonus;
      const finalPoints = autoClickSuspected ? Math.max(0, outcome.totalPoints - outcome.speedBonus) : outcome.totalPoints;

      answers.push({
        questionIndex: canonicalIdx,
        selectedOptionIndex: canonicalSelected,
        isCorrect,
        pointsAwarded: finalPoints,
        speedBonus: finalSpeedBonus,
        timeMs,
        answeredAt: new Date(nowMs).toISOString(),
        ...(autoClickSuspected ? { autoClickSuspected: true } : {}),
      });

      if (autoClickSuspected && !answers.slice(0, -1).some((a: any) => a?.autoClickSuspected)) {
        await tx.insert(tournamentAuditLogsTable).values({
          tournamentId: id,
          actorType: "system",
          action: "auto_click_suspected",
          metadata: { context: "qualifier", studentId: student.id, studentName: student.name, timeMs },
        });
      }

      const newScore = reg.qualifierScore + finalPoints;
      const newCorrect = reg.qualifierCorrectCount + (isCorrect ? 1 : 0);
      const newTimeMs = reg.qualifierTimeMs + timeMs;
      const finished = answers.length >= snapshot.length;
      const nowDate = new Date(nowMs);

      await tx
        .update(tournamentRegistrationsTable)
        .set({
          qualifierAnswers: answers,
          qualifierScore: newScore,
          qualifierCorrectCount: newCorrect,
          qualifierTimeMs: newTimeMs,
          qualifierQuestionStartedAt: finished ? null : nowDate,
          qualifierCompletedAt: finished ? nowDate : null,
        })
        .where(eq(tournamentRegistrationsTable.id, reg.id));

      return {
        status: 200 as const,
        payload: {
          accepted: true,
          timedOut: expiredOnServer,
          finished,
          score: newScore,
          correctCount: newCorrect,
          answeredCount: answers.length,
          totalQuestions: snapshot.length,
          nextCursor: finished ? displayIndex : displayIndex + 1,
          remainingSec: finished ? 0 : t.perQuestionSec,
          questions: buildPublicAttemptQuestions(snapshot, qOrder, optOrders, answers),
        },
      };
    });

    if (txOut.status !== 200) {
      res.status(txOut.status).json({ error: txOut.error });
      return;
    }
    broadcastTournamentUpdate(t.id, "answer_update");
    res.json(txOut.payload);
  } catch (err) {
    next(err);
  }
});

// POST /api/learning/tournaments/matches/:matchId/play (Start or resume knockout match)
router.post("/learning/tournaments/matches/:matchId/play", requireStudent, async (req, res, next) => {
  try {
    await ensureTournamentTables();
    const student = res.locals.student as ApprovedStudent;
    const matchId = Number(req.params.matchId);

    const [m] = await db.select().from(tournamentMatchesTable).where(eq(tournamentMatchesTable.id, matchId)).limit(1);
    if (!m || (m.player1Id !== student.id && m.player2Id !== student.id)) {
      res.status(403).json({ error: "أنت لست طرفاً في هذه المباراة." });
      return;
    }

    const [[t], [round]] = await Promise.all([
      db.select().from(tournamentsTable).where(eq(tournamentsTable.id, m.tournamentId)).limit(1),
      db.select().from(tournamentRoundsTable).where(eq(tournamentRoundsTable.id, m.roundId)).limit(1),
    ]);
    const matchOpenNow = new Date();
    if (!t || !round || round.status !== "active" || matchOpenNow > round.closesAt) {
      res.status(400).json({ error: "انتهى وقت هذه الجولة." });
      return;
    }
    if (isTournamentGuestStudent(student) && !t.allowExternalGuests) {
      res.status(403).json({ error: "هذه البطولة مخصصة لطلاب المنصة المشتركين فقط." });
      return;
    }
    if (matchOpenNow < round.opensAt) {
      res.status(400).json({ error: "الجولة في استراحة قصيرة قبل البدء — جهّز نفسك للمواجهة!" });
      return;
    }
    if (m.status === "completed" || m.status === "void") {
      res.status(409).json({ error: "انتهت هذه المباراة بالفعل." });
      return;
    }

    const isP1 = m.player1Id === student.id;
    const alreadyPlayed = isP1 ? m.player1PlayedAt : m.player2PlayedAt;
    if (alreadyPlayed) {
      res.status(409).json({ error: "لقد أنهيت محاولتك في هذه المباراة بالفعل." });
      return;
    }

    const snapshot = round.questionSnapshot || [];
    const nowMs = Date.now();
    const nowDate = new Date(nowMs);
    let qOrder = isP1 ? m.player1QuestionOrder : m.player2QuestionOrder;
    let optOrders = isP1 ? m.player1OptionOrders : m.player2OptionOrders;
    let startedAt = isP1 ? m.player1StartedAt : m.player2StartedAt;
    let answers = (isP1 ? m.player1Answers : m.player2Answers) || [];
    let totalTimeMs = isP1 ? m.player1TimeMs : m.player2TimeMs;
    const qStartedAt = isP1 ? m.player1QuestionStartedAt : m.player2QuestionStartedAt;
    let remainingSec = t.perQuestionSec;
    let finished = false;
    let autoTimedOutCount = 0;

    if (!qOrder || !optOrders || !startedAt) {
      qOrder = fisherYatesShuffle(snapshot.map((_, i) => i));
      optOrders = qOrder.map((ci) => {
        const opts = snapshot[ci]?.options ?? [];
        return canShuffleOptions(opts) ? fisherYatesShuffle(opts.map((_, i) => i)) : opts.map((_, i) => i);
      });
      startedAt = nowDate;
      await db
        .update(tournamentMatchesTable)
        .set(
          isP1
            ? {
                player1StartedAt: startedAt,
                player1QuestionStartedAt: nowDate,
                player1QuestionOrder: qOrder,
                player1OptionOrders: optOrders,
                status: "active",
                updatedAt: nowDate,
              }
            : {
                player2StartedAt: startedAt,
                player2QuestionStartedAt: nowDate,
                player2QuestionOrder: qOrder,
                player2OptionOrders: optOrders,
                status: "active",
                updatedAt: nowDate,
              },
        )
        .where(eq(tournamentMatchesTable.id, m.id));
    } else {
      const beforeLen = answers.length;
      const rec = reconcileCurrentQuestionExpiry(
        qOrder,
        answers,
        qStartedAt,
        t.perQuestionSec,
        nowMs,
      );
      answers = rec.answers;
      autoTimedOutCount = Math.max(0, answers.length - beforeLen);
      totalTimeMs += rec.timeDeltaMs;
      remainingSec = rec.remainingSec;
      finished = rec.finished;
      if (rec.mutated) {
        await db.transaction(async (tx) => {
          await tx.execute(sql`SELECT id FROM tournament_matches WHERE id = ${m.id} FOR UPDATE`);
          const [fresh] = await tx
            .update(tournamentMatchesTable)
            .set(
              isP1
                ? {
                    player1Answers: answers,
                    player1TimeMs: totalTimeMs,
                    player1QuestionStartedAt: rec.questionStartedAt,
                    player1PlayedAt: finished ? nowDate : null,
                    updatedAt: nowDate,
                  }
                : {
                    player2Answers: answers,
                    player2TimeMs: totalTimeMs,
                    player2QuestionStartedAt: rec.questionStartedAt,
                    player2PlayedAt: finished ? nowDate : null,
                    updatedAt: nowDate,
                  },
            )
            .where(eq(tournamentMatchesTable.id, m.id))
            .returning();

          if (finished && fresh && fresh.player1PlayedAt && fresh.player2PlayedAt && fresh.status !== "completed") {
            const regRows = await tx
              .select({ studentId: tournamentRegistrationsTable.studentId, seed: tournamentRegistrationsTable.seed })
              .from(tournamentRegistrationsTable)
              .where(eq(tournamentRegistrationsTable.tournamentId, t.id));
            const seedById = new Map(regRows.map((r) => [r.studentId, r.seed]));
            const result = resolveMatchWinner({
              format: t.format as TournamentFormat,
              player1Id: fresh.player1Id,
              player2Id: fresh.player2Id,
              player1Played: true,
              player2Played: true,
              player1Score: fresh.player1Score,
              player2Score: fresh.player2Score,
              player1CorrectCount: fresh.player1CorrectCount,
              player2CorrectCount: fresh.player2CorrectCount,
              player1EffectiveTimeMs: computeEffectiveTimeMs(fresh.player1TimeMs, fresh.player1Answers.length, snapshot.length, t.perQuestionSec),
              player2EffectiveTimeMs: computeEffectiveTimeMs(fresh.player2TimeMs, fresh.player2Answers.length, snapshot.length, t.perQuestionSec),
              player1Seed: fresh.player1Id ? seedById.get(fresh.player1Id) : null,
              player2Seed: fresh.player2Id ? seedById.get(fresh.player2Id) : null,
            });
            await tx
              .update(tournamentMatchesTable)
              .set({ winnerId: result.winnerId, winReason: result.winReason, status: result.status, updatedAt: nowDate })
              .where(eq(tournamentMatchesTable.id, fresh.id));
            if (result.loserId && round.roundCode !== "third_place") {
              await tx
                .update(tournamentRegistrationsTable)
                .set({ eliminatedRound: round.roundCode })
                .where(and(eq(tournamentRegistrationsTable.tournamentId, t.id), eq(tournamentRegistrationsTable.studentId, result.loserId)));
            }
          }
        });
      }
    }

    res.json({
      contextType: "match",
      tournamentId: t.id,
      matchId: m.id,
      title: t.title,
      roundNameAr: getRoundDisplayNameAr(round.roundCode as TournamentRoundCode),
      format: t.format,
      perQuestionSec: t.perQuestionSec,
      remainingSec,
      finished,
      closesAt: round.closesAt,
      startedAt,
      totalQuestions: snapshot.length,
      answeredCount: answers.length,
      autoTimedOutCount,
      score: isP1 ? m.player1Score : m.player2Score,
      questions: buildPublicAttemptQuestions(snapshot, qOrder, optOrders, answers),
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/learning/tournaments/matches/:matchId/answer (Server-authoritative & atomic lock!)
router.post("/learning/tournaments/matches/:matchId/answer", requireStudent, async (req, res, next) => {
  try {
    await ensureTournamentTables();
    const student = res.locals.student as ApprovedStudent;
    const matchId = Number(req.params.matchId);
    const displayIndex = Number(req.body?.displayIndex);
    const selectedDisplayOption = Number(req.body?.selectedOptionIndex);

    const nowMs = Date.now();
    if (selectedDisplayOption !== -1 && !checkAnswerThrottle(student.id, nowMs)) {
      res.status(429).json({ error: "بشويش! انتظر لحظة قبل الإجابة التالية." });
      return;
    }

    const [mCheck] = await db
      .select({ id: tournamentMatchesTable.id, tournamentId: tournamentMatchesTable.tournamentId, roundId: tournamentMatchesTable.roundId, player1Id: tournamentMatchesTable.player1Id, player2Id: tournamentMatchesTable.player2Id })
      .from(tournamentMatchesTable)
      .where(eq(tournamentMatchesTable.id, matchId))
      .limit(1);
    if (!mCheck || (mCheck.player1Id !== student.id && mCheck.player2Id !== student.id)) {
      res.status(403).json({ error: "أنت لست طرفاً في هذه المباراة." });
      return;
    }

    const [[t], [round]] = await Promise.all([
      db.select().from(tournamentsTable).where(eq(tournamentsTable.id, mCheck.tournamentId)).limit(1),
      db.select().from(tournamentRoundsTable).where(eq(tournamentRoundsTable.id, mCheck.roundId)).limit(1),
    ]);
    if (!t || !round || round.status !== "active" || new Date(nowMs) > round.closesAt) {
      res.status(400).json({ error: "انتهى وقت هذه الجولة." });
      return;
    }
    if (new Date(nowMs) < round.opensAt) {
      res.status(400).json({ error: "الجولة لسه في وقت الاستراحة." });
      return;
    }

    const snapshot = round.questionSnapshot || [];
    const txOut = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT id FROM tournament_matches WHERE id = ${matchId} FOR UPDATE`);
      const [m] = await tx
        .select()
        .from(tournamentMatchesTable)
        .where(eq(tournamentMatchesTable.id, matchId))
        .limit(1);
      if (!m) return { status: 404 as const, error: "المباراة غير موجودة." };

      const isP1 = m.player1Id === student.id;
      const qOrder = isP1 ? m.player1QuestionOrder : m.player2QuestionOrder;
      const optOrders = isP1 ? m.player1OptionOrders : m.player2OptionOrders;
      const startedAt = isP1 ? m.player1StartedAt : m.player2StartedAt;
      const qStartedAt = isP1 ? m.player1QuestionStartedAt : m.player2QuestionStartedAt;
      const alreadyPlayed = isP1 ? m.player1PlayedAt : m.player2PlayedAt;
      if (!qOrder || !optOrders || alreadyPlayed) {
        return { status: 409 as const, error: "المحاولة غير متاحة أو تم إنهاؤها بالفعل." };
      }

      const answers = [...((isP1 ? m.player1Answers : m.player2Answers) || [])];
      const answeredSet = new Set(answers.map((a) => a.questionIndex));
      const expectedDisplayIdx = qOrder.findIndex((ci) => !answeredSet.has(ci));

      if (!Number.isInteger(displayIndex) || displayIndex < 0 || displayIndex >= qOrder.length) {
        return { status: 400 as const, error: "رقم السؤال غير صحيح." };
      }
      const canonicalIdx = qOrder[displayIndex];
      if (answeredSet.has(canonicalIdx) || displayIndex !== expectedDisplayIdx) {
        return { status: 409 as const, error: "تم تسجيل إجابتك على هذا السؤال بالفعل." };
      }

      const q = snapshot[canonicalIdx];
      const optOrder = optOrders[displayIndex] ?? [];
      const isTimeoutSkip = selectedDisplayOption === -1;
      if (
        !isTimeoutSkip &&
        (!Number.isInteger(selectedDisplayOption) ||
          selectedDisplayOption < 0 ||
          selectedDisplayOption >= optOrder.length)
      ) {
        return { status: 400 as const, error: "الاختيار غير صالح." };
      }

      const allowedMs = t.perQuestionSec * 1000;
      const qStartMs =
        qStartedAt?.getTime() ??
        (answers.length > 0
          ? new Date(answers[answers.length - 1].answeredAt).getTime()
          : (startedAt?.getTime() ?? nowMs));
      const rawElapsedMs = Math.max(250, nowMs - qStartMs);
      const expiredOnServer = isTimeoutSkip || rawElapsedMs > allowedMs + TIMER_GRACE_MS;

      const canonicalSelected = expiredOnServer ? -1 : optOrder[selectedDisplayOption];
      const isCorrect = !expiredOnServer && canonicalSelected === q.correctIndex;
      const timeMs = expiredOnServer ? allowedMs : Math.min(allowedMs, rawElapsedMs);
      const remainingMs = expiredOnServer ? 0 : Math.max(0, allowedMs - timeMs);

      const outcome = scoreTournamentAnswer(
        t.format as TournamentFormat,
        isCorrect,
        remainingMs,
        allowedMs,
      );
      const autoClickSuspected = !expiredOnServer && hasRapidAutoClickPattern(answers, timeMs);
      const finalSpeedBonus = autoClickSuspected ? 0 : outcome.speedBonus;
      const finalPoints = autoClickSuspected ? Math.max(0, outcome.totalPoints - outcome.speedBonus) : outcome.totalPoints;

      answers.push({
        questionIndex: canonicalIdx,
        selectedOptionIndex: canonicalSelected,
        isCorrect,
        pointsAwarded: finalPoints,
        speedBonus: finalSpeedBonus,
        timeMs,
        answeredAt: new Date(nowMs).toISOString(),
        ...(autoClickSuspected ? { autoClickSuspected: true } : {}),
      });

      if (autoClickSuspected && !answers.slice(0, -1).some((a: any) => a?.autoClickSuspected)) {
        await tx.insert(tournamentAuditLogsTable).values({
          tournamentId: m.tournamentId,
          actorType: "system",
          action: "auto_click_suspected",
          metadata: { context: "match", matchId, studentId: student.id, studentName: student.name, timeMs },
        });
      }

      const newScore = (isP1 ? m.player1Score : m.player2Score) + finalPoints;
      const newCorrect = (isP1 ? m.player1CorrectCount : m.player2CorrectCount) + (isCorrect ? 1 : 0);
      const newTimeMs = (isP1 ? m.player1TimeMs : m.player2TimeMs) + timeMs;
      const finished = answers.length >= snapshot.length;
      const nowDate = new Date(nowMs);

      const [fresh] = await tx
        .update(tournamentMatchesTable)
        .set(
          isP1
            ? {
                player1Answers: answers,
                player1Score: newScore,
                player1CorrectCount: newCorrect,
                player1TimeMs: newTimeMs,
                player1QuestionStartedAt: finished ? null : nowDate,
                player1PlayedAt: finished ? nowDate : null,
                updatedAt: nowDate,
              }
            : {
                player2Answers: answers,
                player2Score: newScore,
                player2CorrectCount: newCorrect,
                player2TimeMs: newTimeMs,
                player2QuestionStartedAt: finished ? null : nowDate,
                player2PlayedAt: finished ? nowDate : null,
                updatedAt: nowDate,
              },
        )
        .where(eq(tournamentMatchesTable.id, m.id))
        .returning();

      // If BOTH players have now finished, resolve match immediately inside the same transaction!
      if (finished && fresh && fresh.player1PlayedAt && fresh.player2PlayedAt && fresh.status !== "completed") {
        const regRows = await tx
          .select({ studentId: tournamentRegistrationsTable.studentId, seed: tournamentRegistrationsTable.seed })
          .from(tournamentRegistrationsTable)
          .where(eq(tournamentRegistrationsTable.tournamentId, t.id));
        const seedById = new Map(regRows.map((r) => [r.studentId, r.seed]));

        const result = resolveMatchWinner({
          format: t.format as TournamentFormat,
          player1Id: fresh.player1Id,
          player2Id: fresh.player2Id,
          player1Played: true,
          player2Played: true,
          player1Score: fresh.player1Score,
          player2Score: fresh.player2Score,
          player1CorrectCount: fresh.player1CorrectCount,
          player2CorrectCount: fresh.player2CorrectCount,
          player1EffectiveTimeMs: computeEffectiveTimeMs(fresh.player1TimeMs, fresh.player1Answers.length, snapshot.length, t.perQuestionSec),
          player2EffectiveTimeMs: computeEffectiveTimeMs(fresh.player2TimeMs, fresh.player2Answers.length, snapshot.length, t.perQuestionSec),
          player1Seed: fresh.player1Id ? seedById.get(fresh.player1Id) : null,
          player2Seed: fresh.player2Id ? seedById.get(fresh.player2Id) : null,
        });

        await tx
          .update(tournamentMatchesTable)
          .set({ winnerId: result.winnerId, winReason: result.winReason, status: result.status, updatedAt: nowDate })
          .where(eq(tournamentMatchesTable.id, fresh.id));

        if (result.loserId && round.roundCode !== "third_place") {
          await tx
            .update(tournamentRegistrationsTable)
            .set({ eliminatedRound: round.roundCode })
            .where(
              and(
                eq(tournamentRegistrationsTable.tournamentId, t.id),
                eq(tournamentRegistrationsTable.studentId, result.loserId),
              ),
            );
        }
      }

      return {
        status: 200 as const,
        payload: {
          accepted: true,
          timedOut: expiredOnServer,
          finished,
          score: newScore,
          correctCount: newCorrect,
          answeredCount: answers.length,
          totalQuestions: snapshot.length,
          nextCursor: finished ? displayIndex : displayIndex + 1,
          remainingSec: finished ? 0 : t.perQuestionSec,
          questions: buildPublicAttemptQuestions(snapshot, qOrder, optOrders, answers),
        },
      };
    });

    if (txOut.status !== 200) {
      res.status(txOut.status).json({ error: txOut.error });
      return;
    }
    broadcastTournamentUpdate(t.id, "answer_update");
    res.json(txOut.payload);
  } catch (err) {
    next(err);
  }
});

// GET /api/learning/tournaments/matches/:matchId/spectate (Student Live Spectator — zero answer leak!)
router.get("/learning/tournaments/matches/:matchId/spectate", requireStudent, async (req, res, next) => {
  try {
    await ensureTournamentTables();
    const student = res.locals.student as ApprovedStudent;
    const track = getStudentTrack(student);
    const matchId = Number(req.params.matchId);
    if (!Number.isInteger(matchId) || matchId <= 0) {
      res.status(400).json({ error: "معرّف المباراة غير صالح." });
      return;
    }

    const [m] = await db
      .select()
      .from(tournamentMatchesTable)
      .where(eq(tournamentMatchesTable.id, matchId))
      .limit(1);
    if (!m) {
      res.status(404).json({ error: "المباراة غير موجودة." });
      return;
    }

    const [[t], [round], regs] = await Promise.all([
      db.select().from(tournamentsTable).where(eq(tournamentsTable.id, m.tournamentId)).limit(1),
      db.select().from(tournamentRoundsTable).where(eq(tournamentRoundsTable.id, m.roundId)).limit(1),
      db
        .select({ studentId: tournamentRegistrationsTable.studentId, seed: tournamentRegistrationsTable.seed })
        .from(tournamentRegistrationsTable)
        .where(eq(tournamentRegistrationsTable.tournamentId, m.tournamentId)),
    ]);
    if (!t || !round || t.track !== track || t.status === "draft") {
      res.status(404).json({ error: "المباراة غير متاحة لمسارك الدراسي." });
      return;
    }
    if (isTournamentGuestStudent(student) && !t.allowExternalGuests) {
      res.status(403).json({ error: "هذه البطولة مخصصة لطلاب المنصة المشتركين فقط." });
      return;
    }

    const pIds = [m.player1Id, m.player2Id].filter((x): x is number => x !== null);
    const studentRows =
      pIds.length > 0
        ? await db
            .select({ id: studentsTable.id, name: studentsTable.name })
            .from(studentsTable)
            .where(inArray(studentsTable.id, pIds))
        : [];
    const nameMap = new Map(studentRows.map((s) => [s.id, s.name]));
    const seedMap = new Map(regs.map((r) => [r.studentId, r.seed]));

    const snapshot = round.questionSnapshot || [];
    const totalQ = snapshot.length || t.questionsPerRound;
    const isCompleted = m.status === "completed" || m.status === "void" || round.status === "completed";

    const buildPlayerWatch = (
      pid: number | null,
      startedAt: Date | null,
      playedAt: Date | null,
      answers: TournamentAttemptAnswer[],
      score: number,
      correctCount: number,
    ) => {
      if (!pid) return null;
      const dots: Array<"correct" | "wrong" | "pending"> = Array.from({ length: totalQ }, (_, i) => {
        const a = answers[i];
        if (!a) return "pending";
        return a.isCorrect ? "correct" : "wrong";
      });
      return {
        id: pid,
        name: nameMap.get(pid) ?? `طالب #${pid}`,
        seed: seedMap.get(pid) ?? null,
        started: Boolean(startedAt),
        finished: Boolean(playedAt),
        currentIndex: answers.length,
        score,
        correctCount,
        dots,
      };
    };

    const p1 = buildPlayerWatch(
      m.player1Id,
      m.player1StartedAt,
      m.player1PlayedAt,
      m.player1Answers || [],
      m.player1Score,
      m.player1CorrectCount,
    );
    const p2 = buildPlayerWatch(
      m.player2Id,
      m.player2StartedAt,
      m.player2PlayedAt,
      m.player2Answers || [],
      m.player2Score,
      m.player2CorrectCount,
    );

    const p1Len = (m.player1Answers || []).length;
    const p2Len = (m.player2Answers || []).length;
    const leadIdx = Math.min(Math.max(0, totalQ - 1), Math.max(p1Len, p2Len));
    const leadOrder = p1Len >= p2Len ? m.player1QuestionOrder : m.player2QuestionOrder;
    const canonicalLeadIdx = leadOrder && typeof leadOrder[leadIdx] === "number" ? leadOrder[leadIdx] : leadIdx;
    const featQ = snapshot[canonicalLeadIdx] ?? snapshot[leadIdx] ?? snapshot[0];

    res.json({
      source: "tournament",
      matchId: m.id,
      title: t.title,
      subtitle: `${getRoundDisplayNameAr(round.roundCode as TournamentRoundCode)} · مباراة #${m.matchOrder + 1}`,
      status: m.status,
      winnerId: m.winnerId,
      winReason: m.winReason,
      totalQuestions: totalQ,
      perQuestionSec: t.perQuestionSec,
      spectatorCount: 1,
      isAdminView: false,
      player1: p1,
      player2: p2,
      featuredQuestion: featQ
        ? {
            questionNumber: leadIdx + 1,
            prompt: featQ.prompt,
            lesson: featQ.lesson || "",
            options: featQ.options || [],
            correctIndex: isCompleted ? (featQ.correctIndex ?? null) : null,
          }
        : null,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/learning/tournaments/:id/review?context=qualifier|match&matchId=...
// Strictly releases answer keys & approved explanations ONLY after the round is closed/completed!
router.get("/learning/tournaments/:id/review", requireStudent, async (req, res, next) => {
  try {
    await ensureTournamentTables();
    const student = res.locals.student as ApprovedStudent;
    const id = Number(req.params.id);
    const context = String(req.query.context || "qualifier");
    const matchId = Number(req.query.matchId || 0);

    const [t] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, id)).limit(1);
    if (!t) {
      res.status(404).json({ error: "البطولة غير موجودة." });
      return;
    }
    if (isTournamentGuestStudent(student) && !t.allowExternalGuests) {
      res.status(403).json({ error: "هذه البطولة مخصصة لطلاب المنصة المشتركين فقط." });
      return;
    }

    let round: typeof tournamentRoundsTable.$inferSelect | undefined;
    let answers: TournamentAttemptAnswer[] = [];
    let score = 0;
    let correctCount = 0;
    let timeMs = 0;
    let roundNameAr = "التصفيات";

    if (context === "match" && Number.isInteger(matchId) && matchId > 0) {
      const [m] = await db.select().from(tournamentMatchesTable).where(eq(tournamentMatchesTable.id, matchId)).limit(1);
      if (!m || m.tournamentId !== t.id || (m.player1Id !== student.id && m.player2Id !== student.id)) {
        res.status(403).json({ error: "غير مسموح بعرض تقرير هذه المباراة." });
        return;
      }
      const [r] = await db.select().from(tournamentRoundsTable).where(eq(tournamentRoundsTable.id, m.roundId)).limit(1);
      round = r;
      if (!round || round.status === "active") {
        res.status(403).json({ error: "التقرير التعليمي يُفتح بعد انتهاء الجولة الرسمية لحماية نزاهة البطولة." });
        return;
      }
      const isP1 = m.player1Id === student.id;
      answers = (isP1 ? m.player1Answers : m.player2Answers) || [];
      score = isP1 ? m.player1Score : m.player2Score;
      correctCount = isP1 ? m.player1CorrectCount : m.player2CorrectCount;
      timeMs = isP1 ? m.player1TimeMs : m.player2TimeMs;
      roundNameAr = getRoundDisplayNameAr(round.roundCode as TournamentRoundCode);
    } else {
      const [r] = await db
        .select()
        .from(tournamentRoundsTable)
        .where(and(eq(tournamentRoundsTable.tournamentId, t.id), eq(tournamentRoundsTable.roundCode, "qualifiers")))
        .limit(1);
      round = r;
      if (!round || round.status === "active") {
        res.status(403).json({ error: "التقرير التعليمي يُفتح بعد انتهاء جولة التصفيات لحماية نزاهة البطولة." });
        return;
      }
      const [reg] = await db
        .select()
        .from(tournamentRegistrationsTable)
        .where(and(eq(tournamentRegistrationsTable.tournamentId, t.id), eq(tournamentRegistrationsTable.studentId, student.id)))
        .limit(1);
      if (!reg) {
        res.status(403).json({ error: "أنت غير مسجّل في هذه البطولة." });
        return;
      }
      answers = reg.qualifierAnswers || [];
      score = reg.qualifierScore;
      correctCount = reg.qualifierCorrectCount;
      timeMs = reg.qualifierTimeMs;
      roundNameAr = "التصفيات";
    }

    const snapshot = round.questionSnapshot || [];
    const ansMap = new Map(answers.map((a) => [a.questionIndex, a]));
    const weakLessonCounts = new Map<string, { unit: string; lesson: string; wrongCount: number; totalCount: number }>();

    const items = snapshot.map((q, idx) => {
      const a = ansMap.get(idx);
      const isAnswered = Boolean(a && a.selectedOptionIndex >= 0);
      const isCorrect = Boolean(a?.isCorrect);
      const lessonKey = `${q.unit}::${q.lesson}`;
      const stat = weakLessonCounts.get(lessonKey) ?? {
        unit: q.unit || "",
        lesson: q.lesson || "درس عام",
        wrongCount: 0,
        totalCount: 0,
      };
      stat.totalCount += 1;
      if (!isCorrect) stat.wrongCount += 1;
      weakLessonCounts.set(lessonKey, stat);

      return {
        questionIndex: idx,
        prompt: q.prompt,
        unit: q.unit || "",
        lesson: q.lesson || "",
        options: q.options || [],
        selectedOptionIndex: isAnswered ? a!.selectedOptionIndex : null,
        correctIndex: q.correctIndex,
        isCorrect,
        isAnswered,
        explanation: q.explanation ?? null,
        translation: q.translation ?? null,
        timeMs: a?.timeMs ?? null,
      };
    });

    const totalQuestions = snapshot.length;
    const incorrectCount = items.filter((i) => i.isAnswered && !i.isCorrect).length;
    const unansweredCount = items.filter((i) => !i.isAnswered).length;
    const accuracyPercent = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;
    const avgTimeSec = answers.length > 0 ? Math.round((timeMs / answers.length / 1000) * 10) / 10 : 0;

    const weakLessons = Array.from(weakLessonCounts.values())
      .filter((l) => l.wrongCount > 0)
      .sort((a, b) => b.wrongCount - a.wrongCount);

    res.json({
      tournamentTitle: t.title,
      roundNameAr,
      summary: {
        score,
        correctCount,
        incorrectCount,
        unansweredCount,
        totalQuestions,
        accuracyPercent,
        avgTimeSec,
      },
      weakLessons,
      items,
    });
  } catch (err) {
    next(err);
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// ADMIN ENDPOINTS
// ═══════════════════════════════════════════════════════════════════════════

// GET /api/admin/tournaments/scopes?track=ar|en (Static route BEFORE /:id!)
router.get("/admin/tournaments/scopes", requireAdmin, async (req, res, next) => {
  try {
    await ensureTournamentTables();
    const track: "ar" | "en" = String(req.query.track || "ar") === "en" ? "en" : "ar";
    const allRows = await db.select().from(questionBankTable);
    const seenPrompts = new Set<string>();
    const unitMap = new Map<string, { unit: string; count: number; lessons: Map<string, number> }>();
    let totalCount = 0;

    for (const row of allRows) {
      if (!isRowMatchingTrack(row, track)) continue;
      const q = row.question as { questionType?: string; prompt?: string; options?: string[] };
      const qt = String(q?.questionType || "mcq").toLowerCase();
      if (qt === "matching" || qt === "match" || qt === "essay") continue;
      if (!q?.prompt || !Array.isArray(q.options) || q.options.length < 2) continue;
      const pk = normalizeQuestionPrompt(String(q.prompt));
      if (!pk || seenPrompts.has(pk)) continue;
      seenPrompts.add(pk);

      totalCount += 1;
      const unitName = String(row.unit || "").trim() || "بدون وحدة";
      const lessonName = String(row.lesson || "").trim() || "بدون درس";
      let u = unitMap.get(unitName);
      if (!u) {
        u = { unit: unitName, count: 0, lessons: new Map() };
        unitMap.set(unitName, u);
      }
      u.count += 1;
      u.lessons.set(lessonName, (u.lessons.get(lessonName) ?? 0) + 1);
    }

    const units = Array.from(unitMap.values())
      .map((u) => ({
        unit: u.unit,
        count: u.count,
        lessons: Array.from(u.lessons.entries())
          .map(([lesson, count]) => ({ lesson, count }))
          .sort((a, b) => a.lesson.localeCompare(b.lesson, "ar")),
      }))
      .sort((a, b) => a.unit.localeCompare(b.unit, "ar"));

    res.json({ track, totalCount, units });
  } catch (err) {
    next(err);
  }
});

// GET /api/admin/tournaments/hall-of-fame (All tracks, static route BEFORE /:id!)
router.get("/admin/tournaments/hall-of-fame", requireAdmin, async (_req, res, next) => {
  try {
    await ensureTournamentTables();
    const entries = await db
      .select()
      .from(tournamentHallOfFameTable)
      .orderBy(desc(tournamentHallOfFameTable.crownedAt))
      .limit(50);
    const ids = Array.from(
      new Set(
        entries.flatMap((e) =>
          [e.championId, e.runnerUpId, e.thirdPlaceId].filter((v): v is number => v !== null),
        ),
      ),
    );
    const studentRows =
      ids.length > 0
        ? await db
            .select({ id: studentsTable.id, name: studentsTable.name })
            .from(studentsTable)
            .where(inArray(studentsTable.id, ids))
        : [];
    const nameMap = new Map(studentRows.map((s) => [s.id, s.name]));
    res.json({
      entries: entries.map((e) => ({
        id: e.id,
        tournamentId: e.tournamentId,
        tournamentTitle: e.tournamentTitle,
        track: e.track,
        format: e.format,
        championTitle: e.championTitle,
        totalParticipants: e.totalParticipants,
        crownedAt: e.crownedAt,
        champion: e.championId ? { id: e.championId, name: nameMap.get(e.championId) ?? `#${e.championId}` } : null,
        runnerUp: e.runnerUpId ? { id: e.runnerUpId, name: nameMap.get(e.runnerUpId) ?? `#${e.runnerUpId}` } : null,
        thirdPlace: e.thirdPlaceId ? { id: e.thirdPlaceId, name: nameMap.get(e.thirdPlaceId) ?? `#${e.thirdPlaceId}` } : null,
      })),
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/admin/tournaments
// GET /api/admin/tournaments/live-control (All live & recent duels + tournament matches + anomaly flags, cached 1.5s)
let adminLiveControlCache: { ts: number; data: Record<string, unknown> } | null = null;

router.get("/admin/tournaments/live-control", requireAdmin, async (_req, res, next) => {
  try {
    await ensureTournamentTables();
    if (adminLiveControlCache && Date.now() - adminLiveControlCache.ts < 1500) {
      res.json(adminLiveControlCache.data);
      return;
    }

    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
    const [recentDuels, activeTournaments] = await Promise.all([
      db
        .select({
          id: duelsTable.id,
          mode: duelsTable.mode,
          subject: duelsTable.subject,
          track: duelsTable.track,
          unit: duelsTable.unit,
          lesson: duelsTable.lesson,
          status: duelsTable.status,
          totalQuestions: duelsTable.totalQuestions,
          winnerId: duelsTable.winnerId,
          createdAt: duelsTable.createdAt,
          startedAt: duelsTable.startedAt,
        })
        .from(duelsTable)
        .where(
          and(
            inArray(duelsTable.status, ["active", "completed"]),
            gt(duelsTable.createdAt, twoHoursAgo),
          ),
        )
        .orderBy(desc(duelsTable.createdAt))
        .limit(60),
      db
        .select()
        .from(tournamentsTable)
        .where(inArray(tournamentsTable.status, ["qualifiers", "knockout", "completed"]))
        .orderBy(desc(tournamentsTable.updatedAt))
        .limit(5),
    ]);

    const duelIds = recentDuels.map((d) => d.id);
    const tIds = activeTournaments.map((t) => t.id);

    const [duelParts, tMatches, tRounds, tRegs] = await Promise.all([
      duelIds.length > 0
        ? db
            .select({
              duelId: duelParticipantsTable.duelId,
              studentId: duelParticipantsTable.studentId,
              name: studentsTable.name,
              score: duelParticipantsTable.score,
              correctCount: duelParticipantsTable.correctCount,
              currentIndex: duelParticipantsTable.currentIndex,
              finishedAt: duelParticipantsTable.finishedAt,
            })
            .from(duelParticipantsTable)
            .innerJoin(studentsTable, eq(duelParticipantsTable.studentId, studentsTable.id))
            .where(inArray(duelParticipantsTable.duelId, duelIds))
        : Promise.resolve([]),
      tIds.length > 0
        ? db
            .select()
            .from(tournamentMatchesTable)
            .where(inArray(tournamentMatchesTable.tournamentId, tIds))
            .orderBy(desc(tournamentMatchesTable.updatedAt))
            .limit(80)
        : Promise.resolve([]),
      tIds.length > 0
        ? db
            .select()
            .from(tournamentRoundsTable)
            .where(inArray(tournamentRoundsTable.tournamentId, tIds))
        : Promise.resolve([]),
      tIds.length > 0
        ? db
            .select({
              tournamentId: tournamentRegistrationsTable.tournamentId,
              studentId: tournamentRegistrationsTable.studentId,
              name: studentsTable.name,
              groupNumber: tournamentRegistrationsTable.groupNumber,
              qualifierScore: tournamentRegistrationsTable.qualifierScore,
              qualifierCorrectCount: tournamentRegistrationsTable.qualifierCorrectCount,
              qualifierTimeMs: tournamentRegistrationsTable.qualifierTimeMs,
              qualifierAnswers: tournamentRegistrationsTable.qualifierAnswers,
              qualifierStartedAt: tournamentRegistrationsTable.qualifierStartedAt,
              qualifierCompletedAt: tournamentRegistrationsTable.qualifierCompletedAt,
              qualified: tournamentRegistrationsTable.qualified,
              seed: tournamentRegistrationsTable.seed,
            })
            .from(tournamentRegistrationsTable)
            .innerJoin(studentsTable, eq(tournamentRegistrationsTable.studentId, studentsTable.id))
            .where(inArray(tournamentRegistrationsTable.tournamentId, tIds))
        : Promise.resolve([]),
    ]);

    const tMap = new Map(activeTournaments.map((t) => [t.id, t]));
    const roundMap = new Map(tRounds.map((r) => [r.id, r]));
    const nameMap = new Map<number, string>();
    for (const r of tRegs) nameMap.set(r.studentId, r.name);
    for (const p of duelParts) nameMap.set(p.studentId, p.name);

    const missingIds = Array.from(
      new Set(
        tMatches
          .flatMap((m) => [m.player1Id, m.player2Id])
          .filter((id): id is number => typeof id === "number" && !nameMap.has(id)),
      ),
    );
    if (missingIds.length > 0) {
      const extraStudents = await db
        .select({ id: studentsTable.id, name: studentsTable.name })
        .from(studentsTable)
        .where(inArray(studentsTable.id, missingIds));
      for (const s of extraStudents) nameMap.set(s.id, s.name);
    }

    const partsByDuel = new Map<number, Array<(typeof duelParts)[number]>>();
    for (const p of duelParts) {
      if (!partsByDuel.has(p.duelId)) partsByDuel.set(p.duelId, []);
      partsByDuel.get(p.duelId)!.push(p);
    }

    const alerts: Array<{ kind: string; studentName: string; detail: string; targetType: "duel" | "tournament"; targetId: number }> = [];

    const duelsOut = recentDuels.map((d) => {
      const players = (partsByDuel.get(d.id) || []).map((p) => ({
        studentId: p.studentId,
        name: p.name,
        score: p.score,
        correctCount: p.correctCount,
        currentIndex: p.currentIndex,
        finished: Boolean(p.finishedAt),
      }));
      return {
        id: d.id,
        mode: d.mode,
        track: d.track,
        unit: d.unit,
        lesson: d.lesson,
        status: d.status,
        totalQuestions: d.totalQuestions,
        winnerId: d.winnerId,
        createdAt: d.createdAt,
        players,
      };
    });

    const countTimeouts = (ans: TournamentAttemptAnswer[] | null | undefined) =>
      (ans || []).filter((a) => a.selectedOptionIndex === -1).length;

    const matchesOut = tMatches.map((m) => {
      const t = tMap.get(m.tournamentId);
      const rnd = roundMap.get(m.roundId);
      const totalQ = t?.questionsPerRound ?? 10;
      const p1Timeouts = countTimeouts(m.player1Answers);
      const p2Timeouts = countTimeouts(m.player2Answers);
      if (p1Timeouts >= 3 && m.player1CorrectCount === 0 && m.player1Id) {
        alerts.push({
          kind: "timeout_streak",
          studentName: nameMap.get(m.player1Id) ?? `طالب #${m.player1Id}`,
          detail: `${p1Timeouts} أسئلة انتهى وقتها بدون إجابة (${t?.title ?? "بطولة"})`,
          targetType: "tournament",
          targetId: m.id,
        });
      }
      if (p2Timeouts >= 3 && m.player2CorrectCount === 0 && m.player2Id) {
        alerts.push({
          kind: "timeout_streak",
          studentName: nameMap.get(m.player2Id) ?? `طالب #${m.player2Id}`,
          detail: `${p2Timeouts} أسئلة انتهى وقتها بدون إجابة (${t?.title ?? "بطولة"})`,
          targetType: "tournament",
          targetId: m.id,
        });
      }
      return {
        id: m.id,
        tournamentId: m.tournamentId,
        tournamentTitle: t?.title ?? `بطولة #${m.tournamentId}`,
        roundNameAr: rnd ? getRoundDisplayNameAr(rnd.roundCode as TournamentRoundCode) : "",
        matchOrder: m.matchOrder,
        status: m.status,
        winnerId: m.winnerId,
        winReason: m.winReason,
        totalQuestions: totalQ,
        player1: m.player1Id
          ? {
              id: m.player1Id,
              name: nameMap.get(m.player1Id) ?? `طالب #${m.player1Id}`,
              score: m.player1Score,
              correctCount: m.player1CorrectCount,
              answeredCount: (m.player1Answers || []).length,
              timeoutCount: p1Timeouts,
              finished: Boolean(m.player1PlayedAt),
            }
          : null,
        player2: m.player2Id
          ? {
              id: m.player2Id,
              name: nameMap.get(m.player2Id) ?? `طالب #${m.player2Id}`,
              score: m.player2Score,
              correctCount: m.player2CorrectCount,
              answeredCount: (m.player2Answers || []).length,
              timeoutCount: p2Timeouts,
              finished: Boolean(m.player2PlayedAt),
            }
          : null,
      };
    });

    for (const r of tRegs) {
      const t = tMap.get(r.tournamentId);
      if (!t || t.status !== "qualifiers") continue;
      const toCnt = countTimeouts(r.qualifierAnswers);
      if (toCnt >= 3 && r.qualifierCorrectCount === 0) {
        alerts.push({
          kind: "qualifier_timeouts",
          studentName: r.name,
          detail: `${toCnt} أسئلة انتهى وقتها في تصفيات ${t.title}`,
          targetType: "tournament",
          targetId: t.id,
        });
      }
    }

    const groupBucket = new Map<string, typeof tRegs>();
    for (const r of tRegs) {
      if (typeof r.groupNumber !== "number" || r.groupNumber <= 0) continue;
      const key = `${r.tournamentId}:${r.groupNumber}`;
      const arr = groupBucket.get(key) ?? [];
      arr.push(r);
      groupBucket.set(key, arr);
    }

    const tournamentGroups = Array.from(groupBucket.entries())
      .map(([key, members]) => {
        const [tidStr, gStr] = key.split(":");
        const tid = Number(tidStr);
        const groupNumber = Number(gStr);
        const t = tMap.get(tid);
        const totalQ = t?.questionsPerRound ?? 15;
        const sortedMembers = [...members]
          .sort((a, b) => {
            const aAct = Boolean(a.qualifierCompletedAt) || Boolean(a.qualifierStartedAt) ? 1 : 0;
            const bAct = Boolean(b.qualifierCompletedAt) || Boolean(b.qualifierStartedAt) ? 1 : 0;
            if (bAct !== aAct) return bAct - aAct;
            if (b.qualifierScore !== a.qualifierScore) return b.qualifierScore - a.qualifierScore;
            if (b.qualifierCorrectCount !== a.qualifierCorrectCount) {
              return b.qualifierCorrectCount - a.qualifierCorrectCount;
            }
            return a.qualifierTimeMs - b.qualifierTimeMs;
          })
          .map((m) => ({
            studentId: m.studentId,
            name: m.name,
            score: m.qualifierScore,
            correctCount: m.qualifierCorrectCount,
            answeredCount: (m.qualifierAnswers || []).length,
            timeoutCount: countTimeouts(m.qualifierAnswers),
            timeMs: m.qualifierTimeMs,
            started: Boolean(m.qualifierStartedAt),
            completed: Boolean(m.qualifierCompletedAt),
            qualified: Boolean(m.qualified),
            seed: m.seed ?? null,
          }));
        const playingNowCount = sortedMembers.filter((m) => m.started && !m.completed).length;
        const completedCount = sortedMembers.filter((m) => m.completed).length;
        return {
          tournamentId: tid,
          tournamentTitle: t?.title ?? `بطولة #${tid}`,
          tournamentStatus: t?.status ?? "qualifiers",
          totalQuestions: totalQ,
          groupNumber,
          labelAr: `المجموعة ${groupNumber}`,
          membersCount: sortedMembers.length,
          playingNowCount,
          completedCount,
          members: sortedMembers,
        };
      })
      .sort((a, b) => {
        if (b.tournamentId !== a.tournamentId) return b.tournamentId - a.tournamentId;
        return a.groupNumber - b.groupNumber;
      });

    const payload = {
      duels: duelsOut,
      tournamentMatches: matchesOut,
      tournamentGroups,
      alerts: alerts.slice(0, 25),
      updatedAt: new Date().toISOString(),
    };
    adminLiveControlCache = { ts: Date.now(), data: payload };
    res.json(payload);
  } catch (err) {
    next(err);
  }
});

router.get("/admin/tournaments", requireAdmin, async (_req, res, next) => {
  try {
    await ensureTournamentTables();
    await autoCloseExpiredRegistrations();
    const list = await db.select().from(tournamentsTable).orderBy(desc(tournamentsTable.createdAt)).limit(50);
    const ids = list.map((t) => t.id);
    const counts =
      ids.length > 0
        ? await db
            .select({
              tournamentId: tournamentRegistrationsTable.tournamentId,
              count: sql<number>`count(*)::int`,
            })
            .from(tournamentRegistrationsTable)
            .where(inArray(tournamentRegistrationsTable.tournamentId, ids))
            .groupBy(tournamentRegistrationsTable.tournamentId)
        : [];
    const countMap = new Map(counts.map((c) => [c.tournamentId, c.count]));
    res.json({
      tournaments: list.map((t) => ({ ...t, registeredCount: countMap.get(t.id) ?? 0 })),
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/admin/tournaments (Create Draft)
router.post("/admin/tournaments", requireAdmin, async (req, res, next) => {
  try {
    await ensureTournamentTables();
    const title = String(req.body?.title || "").trim();
    if (!title) {
      res.status(400).json({ error: "اسم البطولة مطلوب." });
      return;
    }
    const track: "ar" | "en" = req.body?.track === "en" ? "en" : "ar";
    const format: TournamentFormat =
      req.body?.format === "speed" || req.body?.format === "accuracy" ? req.body.format : "classic";
    const rawBracket = Number(req.body?.bracketSize);
    const bracketSize: 8 | 16 | 32 | 64 =
      rawBracket === 8 ? 8 : rawBracket === 32 ? 32 : rawBracket === 64 ? 64 : 16;
    const rawScope = req.body?.scopeType;
    const scopeType =
      rawScope === "lesson" || rawScope === "unit" || rawScope === "custom" ? rawScope : "all";
    const scopeUnits: string[] = Array.isArray(req.body?.scopeUnits)
      ? Array.from(new Set(req.body.scopeUnits.map((u: unknown) => String(u || "").trim()).filter(Boolean)))
      : [];
    const scopeLessons: Array<{ unit: string; lesson: string }> = Array.isArray(req.body?.scopeLessons)
      ? req.body.scopeLessons
          .map((item: any) => ({
            unit: String(item?.unit || "").trim(),
            lesson: String(item?.lesson || "").trim(),
          }))
          .filter((item: { unit: string; lesson: string }) => Boolean(item.unit && item.lesson))
      : [];
    if (scopeType === "custom" && scopeUnits.length === 0 && scopeLessons.length === 0) {
      res.status(400).json({ error: "اختر وحدة واحدة على الأقل أو درساً واحداً على الأقل." });
      return;
    }
    const customLabel =
      scopeType === "custom"
        ? [
            ...scopeUnits,
            ...(scopeLessons.length > 0 ? [`${scopeLessons.length} دروس محددة`] : []),
          ].join(" + ")
        : null;
    const scopeUnit =
      scopeType === "custom"
        ? customLabel
        : req.body?.scopeUnit
          ? String(req.body.scopeUnit).trim()
          : null;
    const scopeLesson = req.body?.scopeLesson ? String(req.body.scopeLesson).trim() : null;
    const questionsPerRound = Math.max(5, Math.min(25, Number(req.body?.questionsPerRound) || 10));
    const perQuestionSec = [15, 20, 25, 30, 45, 60].includes(Number(req.body?.perQuestionSec))
      ? Number(req.body.perQuestionSec)
      : format === "speed"
        ? 15
        : format === "accuracy"
          ? 45
          : 20;
    const rawMinutes = Number(req.body?.roundWindowMinutes);
    const fallbackHours = Math.max(1, Math.min(72, Number(req.body?.roundWindowHours) || 24));
    const roundWindowMinutes =
      Number.isFinite(rawMinutes) && rawMinutes >= 10
        ? Math.min(4320, Math.round(rawMinutes))
        : fallbackHours * 60;
    const roundWindowHours = Math.max(1, Math.ceil(roundWindowMinutes / 60));
    const now = new Date();
    const regOpens = req.body?.registrationOpensAt ? new Date(req.body.registrationOpensAt) : now;
    const regCloses = req.body?.registrationClosesAt
      ? new Date(req.body.registrationClosesAt)
      : new Date(now.getTime() + 60 * 60 * 1000);
    const startsAt = req.body?.startsAt ? new Date(req.body.startsAt) : regCloses;

    if (Number.isNaN(regCloses.getTime()) || regCloses.getTime() - regOpens.getTime() < 5 * 60 * 1000) {
      res.status(400).json({ error: "موعد غلق التسجيل يجب أن يكون بعد 5 دقائق على الأقل من الآن." });
      return;
    }

    // Validate question bank availability BEFORE saving!
    const check = await buildFrozenRoundQuestions(
      track,
      scopeType,
      scopeUnit,
      scopeLesson,
      questionsPerRound,
      new Set(),
      new Set(),
      { units: scopeUnits, lessons: scopeLessons },
    );
    if (check.availableCount < questionsPerRound) {
      res.status(400).json({
        error: `عدد الأسئلة المتاحة (${check.availableCount}) أقل من المطلوب للجولة (${questionsPerRound}).`,
      });
      return;
    }

    const [created] = await db
      .insert(tournamentsTable)
      .values({
        title,
        description: String(req.body?.description || "").trim(),
        track,
        grade: String(req.body?.grade || "").trim(),
        subject: String(req.body?.subject || "البرمجة والذكاء الاصطناعي").trim(),
        format,
        scopeType,
        scopeUnit,
        scopeLesson,
        scopeUnits,
        scopeLessons,
        bracketSize,
        questionsPerRound,
        perQuestionSec,
        roundWindowHours,
        roundWindowMinutes,
        groupMode: req.body?.groupMode === "sequential" ? "sequential" : "simultaneous",
        allowExternalGuests: Boolean(req.body?.allowExternalGuests),
        thirdPlaceEnabled: req.body?.thirdPlaceEnabled !== false,
        minParticipants: Math.max(2, Number(req.body?.minParticipants) || 2),
        maxParticipants: Math.max(bracketSize, Number(req.body?.maxParticipants) || 500),
        rewardTitle: String(req.body?.rewardTitle || "بطل البطولة").trim(),
        registrationOpensAt: regOpens,
        registrationClosesAt: regCloses,
        startsAt,
        status: "draft",
      })
      .returning();

    await db.insert(tournamentAuditLogsTable).values({
      tournamentId: created.id,
      actorType: "admin",
      action: "create_draft",
      metadata: { track, format, bracketSize, availableQuestions: check.availableCount },
    });

    res.status(201).json({ tournament: created, availableQuestions: check.availableCount });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/admin/tournaments/:id/toggle-guests
router.patch("/admin/tournaments/:id/toggle-guests", requireAdmin, async (req, res, next) => {
  try {
    await ensureTournamentTables();
    const id = Number(req.params.id);
    const [t] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, id)).limit(1);
    if (!t) {
      res.status(404).json({ error: "البطولة غير موجودة." });
      return;
    }
    const allowExternalGuests =
      typeof req.body?.allowExternalGuests === "boolean"
        ? req.body.allowExternalGuests
        : !t.allowExternalGuests;
    await db
      .update(tournamentsTable)
      .set({ allowExternalGuests, updatedAt: new Date() })
      .where(eq(tournamentsTable.id, t.id));
    detailSnapshotCache.delete(t.id);
    await db.insert(tournamentAuditLogsTable).values({
      tournamentId: t.id,
      actorType: "admin",
      action: "toggle_external_guests",
      metadata: { allowExternalGuests },
    });
    res.json({ ok: true, allowExternalGuests });
  } catch (err) {
    next(err);
  }
});

// POST /api/admin/tournaments/:id/publish (Open Registration + Notify Track Students)
router.post("/admin/tournaments/:id/publish", requireAdmin, async (req, res, next) => {
  try {
    await ensureTournamentTables();
    const id = Number(req.params.id);
    const [t] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, id)).limit(1);
    if (!t || !canTransitionTournamentStatus(t.status as TournamentStatus, "registration_open")) {
      res.status(400).json({ error: "لا يمكن نشر هذه البطولة في حالتها الحالية." });
      return;
    }

    await db
      .update(tournamentsTable)
      .set({ status: "registration_open", updatedAt: new Date() })
      .where(eq(tournamentsTable.id, t.id));

    // Notify approved students of this track only
    const allApproved = await db
      .select({ id: studentsTable.id, languageTrack: studentsTable.languageTrack, grade: studentsTable.grade })
      .from(studentsTable)
      .where(eq(studentsTable.status, "approved"));
    const targetIds = allApproved
      .filter((s) => getStudentTrack(s as ApprovedStudent) === t.track)
      .map((s) => s.id);

    await notifyStudentsIdempotent(
      targetIds,
      `بطولة جديدة مفتوحة للتسجيل: ${t.title}`,
      `سجّل الآن في ساحة الأبطال قبل إغلاق التسجيل! الجائزة: ${t.rewardTitle}.`,
      "info",
    );

    await db.insert(tournamentAuditLogsTable).values({
      tournamentId: t.id,
      actorType: "admin",
      action: "publish_registration_open",
      metadata: { notifiedCount: targetIds.length },
    });

    invalidateTournamentCache(t.id);
    res.json({ ok: true, status: "registration_open", notifiedCount: targetIds.length });
  } catch (err) {
    next(err);
  }
});

// POST /api/admin/tournaments/:id/start-qualifiers
const startQualifiersHandler = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    await ensureTournamentTables();
    const id = Number(req.params.id);
    const [t] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, id)).limit(1);
    if (!t || !canTransitionTournamentStatus(t.status as TournamentStatus, "qualifiers")) {
      res.status(400).json({ error: "لا يمكن بدء التصفيات لهذه البطولة الآن." });
      return;
    }

    const regs = await db
      .select({ studentId: tournamentRegistrationsTable.studentId })
      .from(tournamentRegistrationsTable)
      .where(eq(tournamentRegistrationsTable.tournamentId, t.id));
    if (regs.length < t.minParticipants) {
      res.status(400).json({
        error: `عدد المسجلين (${regs.length}) أقل من الحد الأدنى المطلوب (${t.minParticipants}).`,
      });
      return;
    }

    const prevUsed = await getPreviousTournamentUsedQuestions(t.track as "ar" | "en", t.id);
    const { questions, availableCount } = await buildFrozenRoundQuestions(
      t.track as "ar" | "en",
      t.scopeType,
      t.scopeUnit,
      t.scopeLesson,
      t.questionsPerRound,
      prevUsed.usedIds,
      prevUsed.usedPrompts,
      { units: t.scopeUnits, lessons: t.scopeLessons },
    );
    if (questions.length < t.questionsPerRound) {
      res.status(400).json({
        error: `بنك الأسئلة غير كافٍ: المتاح ${availableCount} والمطلوب ${t.questionsPerRound}.`,
      });
      return;
    }

    const actorType = (req as Request & { __actorType?: "admin" | "system" }).__actorType === "system" ? "system" : "admin";
    const now = new Date();
    const durMins = getTournamentRoundMinutes(t);
    const closesAt = new Date(now.getTime() + durMins * 60 * 1000);

    const startedOk = await db.transaction(async (tx) => {
      const flipped = await tx
        .update(tournamentsTable)
        .set({ status: "qualifiers", startsAt: now, updatedAt: now })
        .where(
          and(
            eq(tournamentsTable.id, t.id),
            inArray(tournamentsTable.status, ["registration_open", "registration_closed"]),
          ),
        )
        .returning({ id: tournamentsTable.id });
      if (flipped.length === 0) return false;

      const numGroups = chooseGroupCount(regs.length, t.bracketSize);
      const shuffledIds = fisherYatesShuffle(regs.map((r) => r.studentId));
      for (let i = 0; i < shuffledIds.length; i++) {
        const gNum = (i % numGroups) + 1;
        await tx
          .update(tournamentRegistrationsTable)
          .set({ groupNumber: gNum })
          .where(
            and(
              eq(tournamentRegistrationsTable.tournamentId, t.id),
              eq(tournamentRegistrationsTable.studentId, shuffledIds[i]),
            ),
          );
      }

      await tx
        .insert(tournamentRoundsTable)
        .values({
          tournamentId: t.id,
          roundCode: "qualifiers",
          roundOrder: 0,
          questionSnapshot: questions,
          opensAt: now,
          closesAt,
          status: "active",
        })
        .onConflictDoNothing();

      await tx.insert(tournamentAuditLogsTable).values({
        tournamentId: t.id,
        actorType,
        action: "start_qualifiers",
        metadata: { participants: regs.length, groups: numGroups, questionsCount: questions.length, closesAt: closesAt.toISOString() },
      });
      return true;
    });

    if (!startedOk) {
      res.status(409).json({ error: "تم بدء التصفيات بالفعل." });
      return;
    }

    await notifyStudentsIdempotent(
      regs.map((r) => r.studentId),
      `بدأت التصفيات: ${t.title}`,
      `لديك ${formatDurationAr(durMins)} لإتمام جولة التصفيات (${t.questionsPerRound} سؤال). ابدأ الآن من ساحة الأبطال!`,
      "info",
    );

    invalidateTournamentCache(t.id);
    res.json({ ok: true, status: "qualifiers", participants: regs.length, closesAt });
  } catch (err) {
    next(err);
  }
};
router.post("/admin/tournaments/:id/start-qualifiers", requireAdmin, startQualifiersHandler);

// POST /api/admin/tournaments/:id/advance-round
const advanceRoundHandler = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    await ensureTournamentTables();
    const id = Number(req.params.id);
    const [t] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, id)).limit(1);
    if (!t || (t.status !== "qualifiers" && t.status !== "knockout")) {
      res.status(400).json({ error: "البطولة ليست في مرحلة تصفيات أو إقصائيات نشطة." });
      return;
    }

    const rounds = await db
      .select()
      .from(tournamentRoundsTable)
      .where(eq(tournamentRoundsTable.tournamentId, t.id))
      .orderBy(asc(tournamentRoundsTable.roundOrder));
    // Prefer 'final' when both 'final' and 'third_place' are active in parallel
    const activeRound =
      rounds.find((r) => r.status === "active" && r.roundCode === "final") ??
      rounds.find((r) => r.status === "active");
    if (!activeRound) {
      res.status(400).json({ error: "لا توجد جولة نشطة لإغلاقها." });
      return;
    }

    const actorType = (req as Request & { __actorType?: "admin" | "system" }).__actorType === "system" ? "system" : "admin";
    const breakSec = actorType === "system" ? ROUND_BREAK_SECONDS : 0;
    const prevUsed = await getPreviousTournamentUsedQuestions(t.track as "ar" | "en", t.id);
    const usedQuestionIds = new Set<number>(prevUsed.usedIds);
    const usedQuestionPrompts = new Set<string>(prevUsed.usedPrompts);
    for (const r of rounds) {
      for (const q of r.questionSnapshot || []) {
        if (q.questionBankId) usedQuestionIds.add(q.questionBankId);
        const pk = normalizeQuestionPrompt(String(q.prompt || ""));
        if (pk) usedQuestionPrompts.add(pk);
      }
    }

    const now = new Date();
    const nextOpensAt = new Date(now.getTime() + breakSec * 1000);
    const durMins = getTournamentRoundMinutes(t);
    const closesAt = new Date(nextOpensAt.getTime() + durMins * 60 * 1000);

    // ── CASE A: Closing Qualifiers -> Generate First Knockout Bracket ──
    if (activeRound.roundCode === "qualifiers") {
      const regs = await db
        .select()
        .from(tournamentRegistrationsTable)
        .where(eq(tournamentRegistrationsTable.tournamentId, t.id));

      // Preserve partial attempts (answers.length > 0) so disconnected students are never discarded!
      const completedRegs = regs
        .filter((r) => Boolean(r.qualifierCompletedAt) || (r.qualifierAnswers || []).length > 0)
        .map((r) => ({
          ...r,
          effectiveTimeMs: computeEffectiveTimeMs(
            r.qualifierTimeMs,
            (r.qualifierAnswers || []).length,
            t.questionsPerRound,
            t.perQuestionSec,
          ),
        }))
        .sort((a, b) =>
          compareTournamentRankings(
            t.format as TournamentFormat,
            { studentId: a.studentId, score: a.qualifierScore, correctCount: a.qualifierCorrectCount, effectiveTimeMs: a.effectiveTimeMs },
            { studentId: b.studentId, score: b.qualifierScore, correctCount: b.qualifierCorrectCount, effectiveTimeMs: b.effectiveTimeMs },
          ),
        );

      if (completedRegs.length < 2) {
        res.status(400).json({ error: "عدد الطلاب المشاركين في التصفيات أقل من 2 — لا يمكن توليد الشجرة." });
        return;
      }

      const configuredMax: 8 | 16 | 32 | 64 =
        t.bracketSize === 64 ? 64 : t.bracketSize === 32 ? 32 : t.bracketSize === 8 ? 8 : 16;
      const actualBracketSize = chooseEffectiveBracketSize(completedRegs.length, configuredMax);

      // If students were divided into Groups, qualify top-K from EACH group first,
      // then fill any remaining slots (if a group had absences) with best runners-up!
      const distinctGroupNums = Array.from(
        new Set(regs.map((r) => r.groupNumber).filter((g): g is number => typeof g === "number" && g > 0)),
      ).sort((a, b) => a - b);

      let qualifiers = completedRegs.slice(0, actualBracketSize);
      if (distinctGroupNums.length > 1) {
        const perGroup = Math.max(1, Math.floor(actualBracketSize / distinctGroupNums.length));
        const pickedIds = new Set<number>();
        const groupWinners: typeof completedRegs = [];
        for (const gNum of distinctGroupNums) {
          const gMembers = completedRegs.filter((r) => r.groupNumber === gNum).slice(0, perGroup);
          for (const gm of gMembers) {
            pickedIds.add(gm.studentId);
            groupWinners.push(gm);
          }
        }
        // Fill remaining spots with best non-picked runners-up across all groups
        for (const r of completedRegs) {
          if (groupWinners.length >= actualBracketSize) break;
          if (!pickedIds.has(r.studentId)) {
            pickedIds.add(r.studentId);
            groupWinners.push(r);
          }
        }
        // Sort final qualifiers by overall performance for fair 1..N seeding across bracket halves
        qualifiers = groupWinners.sort((a, b) =>
          compareTournamentRankings(
            t.format as TournamentFormat,
            { studentId: a.studentId, score: a.qualifierScore, correctCount: a.qualifierCorrectCount, effectiveTimeMs: a.effectiveTimeMs },
            { studentId: b.studentId, score: b.qualifierScore, correctCount: b.qualifierCorrectCount, effectiveTimeMs: b.effectiveTimeMs },
          ),
        );
      }
      const nonQualifiers = regs.filter((r) => !qualifiers.some((q) => q.studentId === r.studentId));
      const firstRoundCode = getFirstKnockoutRound(actualBracketSize);

      const { questions } = await buildFrozenRoundQuestions(
        t.track as "ar" | "en",
        t.scopeType,
        t.scopeUnit,
        t.scopeLesson,
        t.questionsPerRound,
        usedQuestionIds,
        usedQuestionPrompts,
        { units: t.scopeUnits, lessons: t.scopeLessons },
      );

      const lockedOk = await db.transaction(async (tx) => {
        const closed = await tx
          .update(tournamentRoundsTable)
          .set({ status: "completed", closesAt: now })
          .where(
            and(
              eq(tournamentRoundsTable.id, activeRound.id),
              eq(tournamentRoundsTable.status, "active"),
            ),
          )
          .returning({ id: tournamentRoundsTable.id });
        if (closed.length === 0) return false;

        for (let i = 0; i < qualifiers.length; i++) {
          await tx
            .update(tournamentRegistrationsTable)
            .set({
              seed: i + 1,
              qualified: true,
              eliminatedRound: null,
              qualifierCompletedAt: qualifiers[i].qualifierCompletedAt ?? now,
              qualifierQuestionStartedAt: null,
            })
            .where(eq(tournamentRegistrationsTable.id, qualifiers[i].id));
        }
        for (const nq of nonQualifiers) {
          await tx
            .update(tournamentRegistrationsTable)
            .set({
              qualified: false,
              eliminatedRound: "qualifiers",
              qualifierCompletedAt:
                nq.qualifierCompletedAt ??
                ((nq.qualifierAnswers || []).length > 0 ? now : null),
              qualifierQuestionStartedAt: null,
            })
            .where(eq(tournamentRegistrationsTable.id, nq.id));
        }

        const [nextRound] = await tx
          .insert(tournamentRoundsTable)
          .values({
            tournamentId: t.id,
            roundCode: firstRoundCode,
            roundOrder: getRoundOrder(firstRoundCode),
            questionSnapshot: questions,
            opensAt: nextOpensAt,
            closesAt,
            status: "active",
          })
          .returning();

        const pairs = buildSeededPairs(actualBracketSize);
        for (let i = 0; i < pairs.length; i++) {
          const [s1, s2] = pairs[i];
          const p1 = qualifiers[s1 - 1]?.studentId ?? null;
          const p2 = qualifiers[s2 - 1]?.studentId ?? null;
          const isBye = (p1 !== null && p2 === null) || (p2 !== null && p1 === null);
          await tx.insert(tournamentMatchesTable).values({
            tournamentId: t.id,
            roundId: nextRound.id,
            matchOrder: i,
            player1Id: p1,
            player2Id: p2,
            winnerId: isBye ? (p1 ?? p2) : null,
            winReason: isBye ? "bye" : null,
            status: isBye ? "completed" : p1 && p2 ? "pending" : "void",
          });
        }

        await tx
          .update(tournamentsTable)
          .set({ status: "knockout", bracketSize: actualBracketSize, updatedAt: now })
          .where(eq(tournamentsTable.id, t.id));

        await tx.insert(tournamentAuditLogsTable).values({
          tournamentId: t.id,
          actorType,
          action: "advance_qualifiers_to_knockout",
          metadata: { qualified: qualifiers.length, bracketSize: actualBracketSize, firstRoundCode, breakSec },
        });
        return true;
      });

      if (!lockedOk) {
        res.status(409).json({ error: "تم إغلاق جولة التصفيات بالفعل." });
        return;
      }

    await notifyStudentsIdempotent(
      qualifiers.map((q) => q.studentId),
      `مبروك! تأهلت إلى ${getRoundDisplayNameAr(firstRoundCode)}`,
      breakSec > 0
        ? `استراحة ${breakSec} ثانية واستعد! مواجهتك في "${t.title}" هتفتح تلقائي وبعدها عندك ${formatDurationAr(durMins)} للحل.`
        : `مواجهتك في بطولة "${t.title}" جاهزة الآن! لديك ${formatDurationAr(durMins)} لإنهاء المباراة.`,
      "success",
    );

      invalidateTournamentCache(t.id);
      res.json({ ok: true, nextRound: firstRoundCode, qualifiedCount: qualifiers.length });
      return;
    }

    // ── CASE B: Closing a Knockout Round (Atomic Transaction!) ──
    const currentCode = activeRound.roundCode as TournamentRoundCode;
    const nextCode = getNextKnockoutRound(currentCode);
    const nextRoundQuestions = nextCode
      ? (
          await buildFrozenRoundQuestions(
            t.track as "ar" | "en",
            t.scopeType,
            t.scopeUnit,
            t.scopeLesson,
            t.questionsPerRound,
            usedQuestionIds,
            usedQuestionPrompts,
            { units: t.scopeUnits, lessons: t.scopeLessons },
          )
        ).questions
      : [];

    const koOut = await db.transaction(async (tx) => {
      const closed = await tx
        .update(tournamentRoundsTable)
        .set({ status: "completed", closesAt: now })
        .where(
          and(
            eq(tournamentRoundsTable.id, activeRound.id),
            eq(tournamentRoundsTable.status, "active"),
          ),
        )
        .returning({ id: tournamentRoundsTable.id });
      if (closed.length === 0) return null;

      const [currentMatches, regs] = await Promise.all([
        tx
          .select()
          .from(tournamentMatchesTable)
          .where(eq(tournamentMatchesTable.roundId, activeRound.id))
          .orderBy(asc(tournamentMatchesTable.matchOrder)),
        tx
          .select({ studentId: tournamentRegistrationsTable.studentId, seed: tournamentRegistrationsTable.seed })
          .from(tournamentRegistrationsTable)
          .where(eq(tournamentRegistrationsTable.tournamentId, t.id)),
      ]);
      const seedById = new Map(regs.map((r) => [r.studentId, r.seed]));
      const snapLen = activeRound.questionSnapshot?.length || t.questionsPerRound;

      const resolvedMatches: Array<{ winnerId: number | null; loserId: number | null }> = [];
      for (const m of currentMatches) {
        const p1HasValidAttempt = Boolean(m.player1PlayedAt) || (m.player1Answers || []).length > 0;
        const p2HasValidAttempt = Boolean(m.player2PlayedAt) || (m.player2Answers || []).length > 0;

        const outcome = resolveMatchWinner({
          format: t.format as TournamentFormat,
          player1Id: m.player1Id,
          player2Id: m.player2Id,
          player1Played: p1HasValidAttempt,
          player2Played: p2HasValidAttempt,
          player1Score: m.player1Score,
          player2Score: m.player2Score,
          player1CorrectCount: m.player1CorrectCount,
          player2CorrectCount: m.player2CorrectCount,
          player1EffectiveTimeMs: computeEffectiveTimeMs(m.player1TimeMs, (m.player1Answers || []).length, snapLen, t.perQuestionSec),
          player2EffectiveTimeMs: computeEffectiveTimeMs(m.player2TimeMs, (m.player2Answers || []).length, snapLen, t.perQuestionSec),
          player1Seed: m.player1Id ? seedById.get(m.player1Id) : null,
          player2Seed: m.player2Id ? seedById.get(m.player2Id) : null,
        });

        const finalWinner = m.status === "completed" ? m.winnerId : outcome.winnerId;
        const finalReason = m.status === "completed" ? m.winReason : outcome.winReason;
        const finalStatus = m.status === "completed" ? "completed" : outcome.status;
        const finalLoser =
          finalWinner && m.player1Id && m.player2Id
            ? finalWinner === m.player1Id
              ? m.player2Id
              : m.player1Id
            : null;

        await tx
          .update(tournamentMatchesTable)
          .set({
            winnerId: finalWinner,
            winReason: finalReason,
            status: finalStatus,
            player1PlayedAt: m.player1PlayedAt ?? (p1HasValidAttempt ? now : null),
            player2PlayedAt: m.player2PlayedAt ?? (p2HasValidAttempt ? now : null),
            player1QuestionStartedAt: null,
            player2QuestionStartedAt: null,
            updatedAt: now,
          })
          .where(eq(tournamentMatchesTable.id, m.id));

        if (finalLoser && currentCode !== "third_place") {
          await tx
            .update(tournamentRegistrationsTable)
            .set({ eliminatedRound: currentCode })
            .where(and(eq(tournamentRegistrationsTable.tournamentId, t.id), eq(tournamentRegistrationsTable.studentId, finalLoser)));
        }
        resolvedMatches.push({ winnerId: finalWinner, loserId: finalLoser });
      }

      if (!nextCode) {
        const finalMatch = resolvedMatches[0];
        const championId = finalMatch?.winnerId ?? null;
        const runnerUpId = finalMatch?.loserId ?? null;

        let thirdPlaceId: number | null = null;
        const thirdRound = rounds.find((r) => r.roundCode === "third_place");
        if (thirdRound) {
          const [tm] = await tx
            .select()
            .from(tournamentMatchesTable)
            .where(eq(tournamentMatchesTable.roundId, thirdRound.id))
            .limit(1);
          if (tm) {
            const tp1Valid = Boolean(tm.player1PlayedAt) || (tm.player1Answers || []).length > 0;
            const tp2Valid = Boolean(tm.player2PlayedAt) || (tm.player2Answers || []).length > 0;
            const tOut = resolveMatchWinner({
              format: t.format as TournamentFormat,
              player1Id: tm.player1Id,
              player2Id: tm.player2Id,
              player1Played: tp1Valid,
              player2Played: tp2Valid,
              player1Score: tm.player1Score,
              player2Score: tm.player2Score,
              player1CorrectCount: tm.player1CorrectCount,
              player2CorrectCount: tm.player2CorrectCount,
              player1EffectiveTimeMs: computeEffectiveTimeMs(tm.player1TimeMs, (tm.player1Answers || []).length, snapLen, t.perQuestionSec),
              player2EffectiveTimeMs: computeEffectiveTimeMs(tm.player2TimeMs, (tm.player2Answers || []).length, snapLen, t.perQuestionSec),
              player1Seed: tm.player1Id ? seedById.get(tm.player1Id) : null,
              player2Seed: tm.player2Id ? seedById.get(tm.player2Id) : null,
            });
            const wasDone = tm.status === "completed";
            thirdPlaceId = wasDone ? tm.winnerId : tOut.winnerId;
            await tx
              .update(tournamentMatchesTable)
              .set({
                winnerId: thirdPlaceId,
                winReason: wasDone ? (tm.winReason ?? tOut.winReason) : tOut.winReason,
                status: wasDone ? "completed" : tOut.status,
                player1PlayedAt: tm.player1PlayedAt ?? (tp1Valid ? now : null),
                player2PlayedAt: tm.player2PlayedAt ?? (tp2Valid ? now : null),
                player1QuestionStartedAt: null,
                player2QuestionStartedAt: null,
                updatedAt: now,
              })
              .where(eq(tournamentMatchesTable.id, tm.id));
            await tx
              .update(tournamentRoundsTable)
              .set({ status: "completed", closesAt: now })
              .where(eq(tournamentRoundsTable.id, thirdRound.id));
          }
        }

        // Never award an unearned Hall of Fame championship if both finalists were absent!
        if (championId !== null) {
          await tx
            .insert(tournamentHallOfFameTable)
            .values({
              tournamentId: t.id,
              track: t.track,
              format: t.format,
              tournamentTitle: t.title,
              championId,
              runnerUpId,
              thirdPlaceId,
              championTitle: t.rewardTitle,
              totalParticipants: regs.length,
              crownedAt: now,
            })
            .onConflictDoNothing();
        }

        await tx
          .update(tournamentsTable)
          .set({ status: "completed", updatedAt: now })
          .where(eq(tournamentsTable.id, t.id));

        return {
          completed: true as const,
          championId,
          runnerUpId,
          thirdPlaceId,
          advancingIds: [] as number[],
          thirdPlayers: [] as number[],
        };
      }

      const [nextRound] = await tx
        .insert(tournamentRoundsTable)
        .values({
          tournamentId: t.id,
          roundCode: nextCode,
          roundOrder: getRoundOrder(nextCode),
          questionSnapshot: nextRoundQuestions,
          opensAt: nextOpensAt,
          closesAt,
          status: "active",
        })
        .returning();

      const advancingIds: number[] = [];
      for (let i = 0; i < resolvedMatches.length; i += 2) {
        const p1 = resolvedMatches[i]?.winnerId ?? null;
        const p2 = resolvedMatches[i + 1]?.winnerId ?? null;
        if (p1) advancingIds.push(p1);
        if (p2) advancingIds.push(p2);
        const isBye = (p1 !== null && p2 === null) || (p2 !== null && p1 === null);
        await tx.insert(tournamentMatchesTable).values({
          tournamentId: t.id,
          roundId: nextRound.id,
          matchOrder: Math.floor(i / 2),
          player1Id: p1,
          player2Id: p2,
          winnerId: isBye ? (p1 ?? p2) : null,
          winReason: isBye ? "bye" : null,
          status: isBye ? "completed" : p1 && p2 ? "pending" : "void",
        });
      }

      let thirdPlayers: number[] = [];
      if (currentCode === "sf" && t.thirdPlaceEnabled && resolvedMatches.length >= 2) {
        const l1 = resolvedMatches[0]?.loserId ?? null;
        const l2 = resolvedMatches[1]?.loserId ?? null;
        if (l1 || l2) {
          const [thirdRound] = await tx
            .insert(tournamentRoundsTable)
            .values({
              tournamentId: t.id,
              roundCode: "third_place",
              roundOrder: getRoundOrder("third_place"),
              questionSnapshot: nextRoundQuestions,
              opensAt: nextOpensAt,
              closesAt,
              status: "active",
            })
            .returning();
          const isBye = (l1 !== null && l2 === null) || (l2 !== null && l1 === null);
          await tx.insert(tournamentMatchesTable).values({
            tournamentId: t.id,
            roundId: thirdRound.id,
            matchOrder: 0,
            player1Id: l1,
            player2Id: l2,
            winnerId: isBye ? (l1 ?? l2) : null,
            winReason: isBye ? "bye" : null,
            status: isBye ? "completed" : "pending",
          });
          if (!isBye) {
            thirdPlayers = [l1, l2].filter((x): x is number => x !== null);
          }
        }
      }

      return {
        completed: false as const,
        championId: null,
        runnerUpId: null,
        thirdPlaceId: null,
        advancingIds,
        thirdPlayers,
      };
    });

    if (!koOut) {
      res.status(409).json({ error: "تم إغلاق هذه الجولة بالفعل." });
      return;
    }

    if (koOut.completed) {
      if (koOut.championId) {
        await notifyStudentsIdempotent(
          [koOut.championId],
          `مبروك يا بطل! تُوّجت بلقب ${t.title}`,
          `تم تسجيل اسمك في قاعة الأبطال (Hall of Fame) بلقب "${t.rewardTitle}"!`,
          "success",
        );
      }
      if (koOut.runnerUpId) {
        await notifyStudentsIdempotent(
          [koOut.runnerUpId],
          `مبروك المركز الثاني في ${t.title}`,
          `أداء رائع! حققت الوصافة وتم تسجيل اسمك في قاعة الأبطال.`,
          "success",
        );
      }
      if (koOut.thirdPlaceId) {
        await notifyStudentsIdempotent(
          [koOut.thirdPlaceId],
          `مبروك المركز الثالث في ${t.title}`,
          `ميدالية برونزية مستحقة! تم تسجيل اسمك على منصة التتويج في قاعة الأبطال.`,
          "success",
        );
      }
      res.json({
        ok: true,
        status: "completed",
        championId: koOut.championId,
        runnerUpId: koOut.runnerUpId,
        thirdPlaceId: koOut.thirdPlaceId,
      });
      return;
    }

    if (koOut.thirdPlayers.length > 0) {
      await notifyStudentsIdempotent(
        koOut.thirdPlayers,
        `مباراة تحديد المركز الثالث — ${t.title}`,
        `مواجهتك لتحديد المركز الثالث جاهزة الآن في ساحة الأبطال! لديك ${formatDurationAr(durMins)} لإنهاء المباراة.`,
        "info",
      );
    }

    await notifyStudentsIdempotent(
      koOut.advancingIds,
      `تأهلت إلى ${getRoundDisplayNameAr(nextCode!)}`,
      breakSec > 0
        ? `استراحة ${breakSec} ثانية واستعد! مواجهتك القادمة في "${t.title}" هتفتح تلقائي وبعدها عندك ${formatDurationAr(durMins)} للحل.`
        : `مواجهتك القادمة في "${t.title}" جاهزة الآن! لديك ${formatDurationAr(durMins)} لإنهاء المباراة.`,
      "success",
    );

    invalidateTournamentCache(t.id);
    res.json({ ok: true, nextRound: nextCode, advancingCount: koOut.advancingIds.length });
  } catch (err) {
    next(err);
  }
};
router.post("/admin/tournaments/:id/advance-round", requireAdmin, advanceRoundHandler);

// GET /api/admin/tournaments/:id/questions (Review eligible & frozen questions before/during tournament)
router.get("/admin/tournaments/:id/questions", requireAdmin, async (req, res, next) => {
  try {
    await ensureTournamentTables();
    const id = Number(req.params.id);
    const [t] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, id)).limit(1);
    if (!t) {
      res.status(404).json({ error: "البطولة غير موجودة." });
      return;
    }

    const prevUsed = await getPreviousTournamentUsedQuestions(t.track as "ar" | "en", t.id);
    const poolRes = await buildFrozenRoundQuestions(
      t.track as "ar" | "en",
      t.scopeType,
      t.scopeUnit,
      t.scopeLesson,
      5000,
      prevUsed.usedIds,
      prevUsed.usedPrompts,
      { units: t.scopeUnits, lessons: t.scopeLessons },
    );

    const rounds = await db
      .select({
        id: tournamentRoundsTable.id,
        roundCode: tournamentRoundsTable.roundCode,
        status: tournamentRoundsTable.status,
        questionSnapshot: tournamentRoundsTable.questionSnapshot,
      })
      .from(tournamentRoundsTable)
      .where(eq(tournamentRoundsTable.tournamentId, t.id))
      .orderBy(asc(tournamentRoundsTable.roundOrder));

    const eligibleQuestions = poolRes.questions.map((q) => {
      const pk = normalizeQuestionPrompt(String(q.prompt || ""));
      const wasUsedBefore =
        (q.questionBankId ? prevUsed.usedIds.has(q.questionBankId) : false) ||
        (pk ? prevUsed.usedPrompts.has(pk) : false);
      return {
        questionBankId: q.questionBankId,
        unit: q.unit,
        lesson: q.lesson,
        questionType: q.questionType,
        prompt: q.prompt,
        options: q.options,
        correctIndex: q.correctIndex,
        explanation: q.explanation,
        wasUsedBefore,
      };
    });

    res.json({
      tournamentId: t.id,
      title: t.title,
      track: t.track,
      scopeType: t.scopeType,
      scopeUnit: t.scopeUnit,
      totalEligible: poolRes.availableCount,
      freshCount: eligibleQuestions.filter((q) => !q.wasUsedBefore).length,
      previouslyUsedCount: eligibleQuestions.filter((q) => q.wasUsedBefore).length,
      rounds: rounds.map((r) => ({
        id: r.id,
        roundCode: r.roundCode,
        roundNameAr: getRoundDisplayNameAr(r.roundCode as TournamentRoundCode),
        status: r.status,
        questions: r.questionSnapshot || [],
      })),
      questions: eligibleQuestions,
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/admin/tournaments/:id/questions/:questionBankId (Edit question in bank + active/pending round snapshots)
router.patch("/admin/tournaments/:id/questions/:questionBankId", requireAdmin, async (req, res, next) => {
  try {
    await ensureTournamentTables();
    const id = Number(req.params.id);
    const qId = Number(req.params.questionBankId);
    if (!Number.isInteger(id) || !Number.isInteger(qId) || qId <= 0) {
      res.status(400).json({ error: "معرّف غير صالح." });
      return;
    }

    const [t] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, id)).limit(1);
    const [qbRow] = await db.select().from(questionBankTable).where(eq(questionBankTable.id, qId)).limit(1);
    if (!t || !qbRow) {
      res.status(404).json({ error: "البطولة أو السؤال غير موجود." });
      return;
    }

    const prompt = String(req.body?.prompt || "").trim();
    const options = Array.isArray(req.body?.options)
      ? req.body.options.map((o: unknown) => String(o || "").trim()).filter(Boolean)
      : [];
    const correctIndex = Number(req.body?.correctIndex);
    const explanation = String(req.body?.explanation || "").trim();

    if (prompt.length < 5 || options.length < 2 || !Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex >= options.length) {
      res.status(400).json({ error: "تأكد من كتابة نص السؤال، وجود اختيارين على الأقل، وتحديد رقم الإجابة الصحيحة." });
      return;
    }

    const oldJson = (qbRow.question || {}) as Record<string, unknown>;
    const updatedJson = {
      ...oldJson,
      prompt,
      question: prompt,
      options,
      correctIndex,
      correctAnswer: options[correctIndex],
      explanation,
    };

    await db
      .update(questionBankTable)
      .set({ question: updatedJson as any, updatedAt: new Date() })
      .where(eq(questionBankTable.id, qId));

    // Also update frozen snapshots in any non-completed round of this tournament
    const rounds = await db
      .select()
      .from(tournamentRoundsTable)
      .where(eq(tournamentRoundsTable.tournamentId, t.id));
    for (const r of rounds) {
      if (r.status === "completed") continue;
      const snap = r.questionSnapshot || [];
      let changed = false;
      const nextSnap = snap.map((item) => {
        if (item.questionBankId !== qId) return item;
        changed = true;
        return {
          ...item,
          prompt,
          options,
          correctIndex,
          explanation,
        };
      });
      if (changed) {
        await db
          .update(tournamentRoundsTable)
          .set({ questionSnapshot: nextSnap })
          .where(eq(tournamentRoundsTable.id, r.id));
      }
    }

    invalidateTournamentCache(t.id);
    await db.insert(tournamentAuditLogsTable).values({
      tournamentId: t.id,
      actorType: "admin",
      action: "edit_tournament_question",
      metadata: { questionBankId: qId },
    });

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// GET /api/admin/tournaments/:id/monitor (Live Admin Monitoring)
router.get("/admin/tournaments/:id/monitor", requireAdmin, async (req, res, next) => {
  try {
    await ensureTournamentTables();
    const id = Number(req.params.id);
    const [t] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, id)).limit(1);
    if (!t) {
      res.status(404).json({ error: "البطولة غير موجودة." });
      return;
    }

    const [regs, rounds, matches, hofRows] = await Promise.all([
      db
        .select()
        .from(tournamentRegistrationsTable)
        .where(eq(tournamentRegistrationsTable.tournamentId, t.id))
        .orderBy(asc(tournamentRegistrationsTable.registeredAt)),
      db
        .select()
        .from(tournamentRoundsTable)
        .where(eq(tournamentRoundsTable.tournamentId, t.id))
        .orderBy(asc(tournamentRoundsTable.roundOrder)),
      db
        .select()
        .from(tournamentMatchesTable)
        .where(eq(tournamentMatchesTable.tournamentId, t.id))
        .orderBy(asc(tournamentMatchesTable.roundId), asc(tournamentMatchesTable.matchOrder)),
      db
        .select()
        .from(tournamentHallOfFameTable)
        .where(eq(tournamentHallOfFameTable.tournamentId, t.id))
        .limit(1),
    ]);

    const hof = hofRows[0] ?? null;
    const studentIds = Array.from(
      new Set([
        ...regs.map((r) => r.studentId),
        ...matches.flatMap((m) => [m.player1Id, m.player2Id].filter((v): v is number => v !== null)),
        ...[hof?.championId, hof?.runnerUpId, hof?.thirdPlaceId].filter((v): v is number => typeof v === "number"),
      ]),
    );
    const studentRows =
      studentIds.length > 0
        ? await db
            .select({
              id: studentsTable.id,
              name: studentsTable.name,
              phone: studentsTable.phone,
              accessCode: studentsTable.accessCode,
              notes: studentsTable.notes,
            })
            .from(studentsTable)
            .where(inArray(studentsTable.id, studentIds))
        : [];
    const nameMap = new Map(studentRows.map((s) => [s.id, s.name]));
    const studentInfoMap = new Map(studentRows.map((s) => [s.id, s]));
    const roundMap = new Map(rounds.map((r) => [r.id, r]));

    const startedCount = regs.filter((r) => Boolean(r.qualifierStartedAt)).length;
    const completedCount = regs.filter((r) => Boolean(r.qualifierCompletedAt)).length;
    const notStartedCount = Math.max(0, regs.length - startedCount);
    const qualifiedCount = regs.filter((r) => r.qualified).length;
    const activeRounds = rounds.filter((r) => r.status === "active");
    const activeRound =
      activeRounds.find((r) => r.roundCode === "final") ?? activeRounds[0] ?? null;
    const activeRoundIds = new Set(activeRounds.map((r) => r.id));

    const countTimeouts = (ans: TournamentAttemptAnswer[] | null | undefined) =>
      (ans || []).filter((a) => a.selectedOptionIndex === -1).length;

    const allMatches = matches.map((m) => {
      const rnd = roundMap.get(m.roundId);
      const rCode = (rnd?.roundCode ?? "r16") as TournamentRoundCode;
      return {
        id: m.id,
        roundId: m.roundId,
        roundCode: rCode,
        roundNameAr: getRoundDisplayNameAr(rCode),
        matchOrder: m.matchOrder,
        status: m.status,
        winnerId: m.winnerId,
        winReason: m.winReason,
        totalQuestions: t.questionsPerRound,
        player1: m.player1Id
          ? {
              id: m.player1Id,
              name: nameMap.get(m.player1Id) ?? `طالب #${m.player1Id}`,
              played: Boolean(m.player1PlayedAt),
              score: m.player1Score,
              correctCount: m.player1CorrectCount,
              answeredCount: (m.player1Answers || []).length,
              timeoutCount: countTimeouts(m.player1Answers),
            }
          : null,
        player2: m.player2Id
          ? {
              id: m.player2Id,
              name: nameMap.get(m.player2Id) ?? `طالب #${m.player2Id}`,
              played: Boolean(m.player2PlayedAt),
              score: m.player2Score,
              correctCount: m.player2CorrectCount,
              answeredCount: (m.player2Answers || []).length,
              timeoutCount: countTimeouts(m.player2Answers),
            }
          : null,
      };
    });

    const activeMatches =
      activeRoundIds.size > 0
        ? allMatches.filter((m) => activeRoundIds.has(m.roundId))
        : [];

    const groupMap = new Map<
      number,
      Array<{
        studentId: number;
        name: string;
        score: number;
        correctCount: number;
        answeredCount: number;
        started: boolean;
        completed: boolean;
        qualified: boolean;
        seed: number | null;
      }>
    >();
    for (const r of regs) {
      if (!r.groupNumber) continue;
      if (!groupMap.has(r.groupNumber)) groupMap.set(r.groupNumber, []);
      groupMap.get(r.groupNumber)!.push({
        studentId: r.studentId,
        name: nameMap.get(r.studentId) ?? `طالب #${r.studentId}`,
        score: r.qualifierScore,
        correctCount: r.qualifierCorrectCount,
        answeredCount: (r.qualifierAnswers || []).length,
        started: Boolean(r.qualifierStartedAt),
        completed: Boolean(r.qualifierCompletedAt),
        qualified: r.qualified,
        seed: r.seed,
      });
    }
    const groups = Array.from(groupMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([groupNumber, students]) => ({
        groupNumber,
        students: students.sort(
          (a, b) =>
            (a.qualified === b.qualified ? 0 : a.qualified ? -1 : 1) ||
            b.score - a.score ||
            b.correctCount - a.correctCount ||
            b.answeredCount - a.answeredCount,
        ),
      }));

    res.json({
      tournament: {
        id: t.id,
        title: t.title,
        description: t.description,
        status: t.status,
        track: t.track,
        format: t.format,
        bracketSize: t.bracketSize,
        rewardTitle: t.rewardTitle,
        scopeType: t.scopeType,
        scopeUnit: t.scopeUnit,
        scopeLesson: t.scopeLesson,
        questionsPerRound: t.questionsPerRound,
        perQuestionSec: t.perQuestionSec,
        startsAt: t.startsAt,
        registrationClosesAt: t.registrationClosesAt,
      },
      hallOfFame: hof
        ? {
            champion: hof.championId
              ? { id: hof.championId, name: nameMap.get(hof.championId) ?? `طالب #${hof.championId}` }
              : null,
            runnerUp: hof.runnerUpId
              ? { id: hof.runnerUpId, name: nameMap.get(hof.runnerUpId) ?? `طالب #${hof.runnerUpId}` }
              : null,
            thirdPlace: hof.thirdPlaceId
              ? { id: hof.thirdPlaceId, name: nameMap.get(hof.thirdPlaceId) ?? `طالب #${hof.thirdPlaceId}` }
              : null,
            championTitle: hof.championTitle,
            totalParticipants: hof.totalParticipants,
            crownedAt: hof.crownedAt,
          }
        : null,
      rounds: rounds.map((r) => ({
        id: r.id,
        roundCode: r.roundCode,
        roundNameAr: getRoundDisplayNameAr(r.roundCode as TournamentRoundCode),
        status: r.status,
        opensAt: r.opensAt,
        closesAt: r.closesAt,
      })),
      activeRound: activeRound
        ? {
            roundCode: activeRound.roundCode,
            roundNameAr: getRoundDisplayNameAr(activeRound.roundCode as TournamentRoundCode),
            opensAt: activeRound.opensAt,
            closesAt: activeRound.closesAt,
            isBreak: activeRound.opensAt.getTime() > Date.now(),
            questionCount: (activeRound.questionSnapshot || []).length,
          }
        : null,
      stats: {
        registeredCount: regs.length,
        startedCount,
        completedCount,
        notStartedCount,
        qualifiedCount,
        pendingMatchesCount: activeMatches.filter((m) => m.status !== "completed" && m.status !== "void").length,
      },
      groups,
      participants: regs.map((r) => {
        const stInfo = studentInfoMap.get(r.studentId);
        const isExternalGuest = stInfo ? isTournamentGuestStudent(stInfo) : false;
        return {
          studentId: r.studentId,
          name: nameMap.get(r.studentId) ?? `طالب #${r.studentId}`,
          isExternalGuest,
          phone: isExternalGuest ? stInfo?.phone ?? null : null,
          groupNumber: r.groupNumber,
          qualifierStarted: Boolean(r.qualifierStartedAt),
          qualifierCompleted: Boolean(r.qualifierCompletedAt),
          qualifierScore: r.qualifierScore,
          qualifierCorrectCount: r.qualifierCorrectCount,
          seed: r.seed,
          qualified: r.qualified,
          eliminatedRound: r.eliminatedRound,
        };
      }),
      activeMatches,
      allMatches,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/admin/tournaments/:id/remind (Idempotent reminder to pending students)
router.post("/admin/tournaments/:id/remind", requireAdmin, async (req, res, next) => {
  try {
    await ensureTournamentTables();
    const id = Number(req.params.id);
    const [t] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, id)).limit(1);
    if (!t || (t.status !== "qualifiers" && t.status !== "knockout")) {
      res.status(400).json({ error: "التذكير متاح فقط أثناء دور المجموعات أو الأدوار النهائية." });
      return;
    }

    const rounds = await db
      .select()
      .from(tournamentRoundsTable)
      .where(eq(tournamentRoundsTable.tournamentId, t.id));
    const activeRounds = rounds.filter((r) => r.status === "active");
    const activeRound =
      activeRounds.find((r) => r.roundCode === "final") ?? activeRounds[0];
    if (!activeRound) {
      res.status(400).json({ error: "لا توجد جولة نشطة حالياً." });
      return;
    }

    let pendingStudentIds: number[] = [];
    if (activeRound.roundCode === "qualifiers") {
      const regs = await db
        .select()
        .from(tournamentRegistrationsTable)
        .where(eq(tournamentRegistrationsTable.tournamentId, t.id));
      pendingStudentIds = regs.filter((r) => !r.qualifierCompletedAt).map((r) => r.studentId);
    } else {
      const activeIds = activeRounds.map((r) => r.id);
      const matches = await db
        .select()
        .from(tournamentMatchesTable)
        .where(inArray(tournamentMatchesTable.roundId, activeIds));
      for (const m of matches) {
        if (m.status === "completed" || m.status === "void") continue;
        if (m.player1Id && !m.player1PlayedAt) pendingStudentIds.push(m.player1Id);
        if (m.player2Id && !m.player2PlayedAt) pendingStudentIds.push(m.player2Id);
      }
    }

    const uniquePending = Array.from(new Set(pendingStudentIds));
    if (uniquePending.length === 0) {
      res.json({ ok: true, remindedCount: 0, message: "جميع الطلاب المشاركين أتموا الجولة بالفعل." });
      return;
    }

    const roundName = getRoundDisplayNameAr(activeRound.roundCode as TournamentRoundCode);
    await notifyStudentsIdempotent(
      uniquePending,
      `تذكير: لم تُكمل ${roundName} في ${t.title}`,
      `سارع بالدخول إلى ساحة الأبطال وإتمام محاولتك قبل إغلاق الجولة الرسمية.`,
      "warning",
    );

    await db.insert(tournamentAuditLogsTable).values({
      tournamentId: t.id,
      actorType: "admin",
      action: "send_reminder",
      metadata: { roundCode: activeRound.roundCode, count: uniquePending.length },
    });

    res.json({ ok: true, remindedCount: uniquePending.length });
  } catch (err) {
    next(err);
  }
});

// POST /api/admin/tournaments/:id/cancel
router.post("/admin/tournaments/:id/cancel", requireAdmin, async (req, res, next) => {
  try {
    await ensureTournamentTables();
    const id = Number(req.params.id);
    const reason = String(req.body?.reason || "إلغاء من الإدارة").trim();
    const [t] = await db.select().from(tournamentsTable).where(eq(tournamentsTable.id, id)).limit(1);
    if (!t || !canTransitionTournamentStatus(t.status as TournamentStatus, "cancelled")) {
      res.status(400).json({ error: "لا يمكن إلغاء هذه البطولة." });
      return;
    }

    await db.transaction(async (tx) => {
      await tx
        .update(tournamentsTable)
        .set({ status: "cancelled", updatedAt: new Date() })
        .where(eq(tournamentsTable.id, t.id));
      await tx
        .update(tournamentRoundsTable)
        .set({ status: "cancelled", closesAt: new Date() })
        .where(
          and(
            eq(tournamentRoundsTable.tournamentId, t.id),
            eq(tournamentRoundsTable.status, "active"),
          ),
        );
      await tx
        .update(tournamentMatchesTable)
        .set({ status: "void", winReason: "void", updatedAt: new Date() })
        .where(
          and(
            eq(tournamentMatchesTable.tournamentId, t.id),
            inArray(tournamentMatchesTable.status, ["pending", "active"]),
          ),
        );
      await tx.insert(tournamentAuditLogsTable).values({
        tournamentId: t.id,
        actorType: "admin",
        action: "cancel",
        reason,
      });
    });

    const regs = await db
      .select({ studentId: tournamentRegistrationsTable.studentId })
      .from(tournamentRegistrationsTable)
      .where(eq(tournamentRegistrationsTable.tournamentId, t.id));
    await notifyStudentsIdempotent(
      regs.map((r) => r.studentId),
      `تم إلغاء بطولة ${t.title}`,
      `اتلغت البطولة من الإدارة (${reason}). هنعلن عن بطولة جديدة ومواعيد أوضح قريب جداً!`,
      "info",
    );

    invalidateTournamentCache(t.id);
    res.json({ ok: true, status: "cancelled" });
  } catch (err) {
    next(err);
  }
});

// GET /api/admin/tournaments/matches/:matchId/watch (Admin Live Match Broadcast)
router.get("/admin/tournaments/matches/:matchId/watch", requireAdmin, async (req, res, next) => {
  try {
    await ensureTournamentTables();
    const matchId = Number(req.params.matchId);
    const [m] = await db
      .select()
      .from(tournamentMatchesTable)
      .where(eq(tournamentMatchesTable.id, matchId))
      .limit(1);
    if (!m) {
      res.status(404).json({ error: "المباراة غير موجودة." });
      return;
    }

    const [[t], [round], regs] = await Promise.all([
      db.select().from(tournamentsTable).where(eq(tournamentsTable.id, m.tournamentId)).limit(1),
      db.select().from(tournamentRoundsTable).where(eq(tournamentRoundsTable.id, m.roundId)).limit(1),
      db
        .select({ studentId: tournamentRegistrationsTable.studentId, seed: tournamentRegistrationsTable.seed })
        .from(tournamentRegistrationsTable)
        .where(eq(tournamentRegistrationsTable.tournamentId, m.tournamentId)),
    ]);
    if (!t || !round) {
      res.status(404).json({ error: "بيانات البطولة غير مكتملة." });
      return;
    }

    const pIds = [m.player1Id, m.player2Id].filter((x): x is number => x !== null);
    const studentRows =
      pIds.length > 0
        ? await db
            .select({ id: studentsTable.id, name: studentsTable.name })
            .from(studentsTable)
            .where(inArray(studentsTable.id, pIds))
        : [];
    const nameMap = new Map(studentRows.map((s) => [s.id, s.name]));
    const seedMap = new Map(regs.map((r) => [r.studentId, r.seed]));

    const snapshot = round.questionSnapshot || [];
    const totalQ = snapshot.length || t.questionsPerRound;

    const buildPlayerWatch = (
      pid: number | null,
      startedAt: Date | null,
      playedAt: Date | null,
      answers: TournamentAttemptAnswer[],
      score: number,
      correctCount: number,
    ) => {
      if (!pid) return null;
      const dots: Array<"correct" | "wrong" | "pending"> = Array.from({ length: totalQ }, (_, i) => {
        const a = answers[i];
        if (!a) return "pending";
        return a.isCorrect ? "correct" : "wrong";
      });
      return {
        id: pid,
        name: nameMap.get(pid) ?? `طالب #${pid}`,
        seed: seedMap.get(pid) ?? null,
        started: Boolean(startedAt),
        finished: Boolean(playedAt),
        currentIndex: answers.length,
        score,
        correctCount,
        dots,
      };
    };

    const p1 = buildPlayerWatch(
      m.player1Id,
      m.player1StartedAt,
      m.player1PlayedAt,
      m.player1Answers || [],
      m.player1Score,
      m.player1CorrectCount,
    );
    const p2 = buildPlayerWatch(
      m.player2Id,
      m.player2StartedAt,
      m.player2PlayedAt,
      m.player2Answers || [],
      m.player2Score,
      m.player2CorrectCount,
    );

    const p1Len = (m.player1Answers || []).length;
    const p2Len = (m.player2Answers || []).length;
    const leadIdx = Math.min(Math.max(0, totalQ - 1), Math.max(p1Len, p2Len));
    const leadOrder = p1Len >= p2Len ? m.player1QuestionOrder : m.player2QuestionOrder;
    const canonicalLeadIdx = leadOrder && typeof leadOrder[leadIdx] === "number" ? leadOrder[leadIdx] : leadIdx;
    const featQ = snapshot[canonicalLeadIdx] ?? snapshot[leadIdx] ?? snapshot[0];

    res.json({
      source: "tournament",
      matchId: m.id,
      title: t.title,
      subtitle: `${getRoundDisplayNameAr(round.roundCode as TournamentRoundCode)} · مباراة #${m.matchOrder + 1}`,
      status: m.status,
      winnerId: m.winnerId,
      winReason: m.winReason,
      totalQuestions: totalQ,
      perQuestionSec: t.perQuestionSec,
      spectatorCount: 1,
      isAdminView: true,
      player1: p1,
      player2: p2,
      featuredQuestion: featQ
        ? {
            questionNumber: leadIdx + 1,
            prompt: featQ.prompt,
            lesson: featQ.lesson || "",
            options: featQ.options || [],
            correctIndex: featQ.correctIndex ?? null,
          }
        : null,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/admin/tournaments/matches/:matchId/override
router.post("/admin/tournaments/matches/:matchId/override", requireAdmin, async (req, res, next) => {
  try {
    await ensureTournamentTables();
    const matchId = Number(req.params.matchId);
    const winnerId = Number(req.body?.winnerId);
    const reason = String(req.body?.reason || "").trim();
    if (!reason) {
      res.status(400).json({ error: "يجب ذكر سبب التدخل الإداري." });
      return;
    }

    const [m] = await db.select().from(tournamentMatchesTable).where(eq(tournamentMatchesTable.id, matchId)).limit(1);
    if (!m || (winnerId !== m.player1Id && winnerId !== m.player2Id)) {
      res.status(400).json({ error: "الفائز المختار ليس ضمن طرفي المباراة." });
      return;
    }
    const [[tCheck], [rCheck]] = await Promise.all([
      db.select({ status: tournamentsTable.status }).from(tournamentsTable).where(eq(tournamentsTable.id, m.tournamentId)).limit(1),
      db.select({ roundCode: tournamentRoundsTable.roundCode }).from(tournamentRoundsTable).where(eq(tournamentRoundsTable.id, m.roundId)).limit(1),
    ]);
    if (!tCheck || tCheck.status === "completed" || tCheck.status === "cancelled") {
      res.status(409).json({ error: "لا يمكن تعديل نتيجة مباراة بعد اكتمال أو إلغاء البطولة." });
      return;
    }
    const loserId = m.player1Id === winnerId ? m.player2Id : m.player1Id;
    await db.transaction(async (tx) => {
      await tx
        .update(tournamentMatchesTable)
        .set({ winnerId, winReason: "admin_override", status: "completed", updatedAt: new Date() })
        .where(eq(tournamentMatchesTable.id, m.id));
      if (loserId && rCheck && rCheck.roundCode !== "third_place") {
        await tx
          .update(tournamentRegistrationsTable)
          .set({ eliminatedRound: rCheck.roundCode })
          .where(and(eq(tournamentRegistrationsTable.tournamentId, m.tournamentId), eq(tournamentRegistrationsTable.studentId, loserId)));
      }
    });

    await db.insert(tournamentAuditLogsTable).values({
      tournamentId: m.tournamentId,
      actorType: "admin",
      action: "match_override",
      reason,
      metadata: { matchId: m.id, winnerId },
    });

    res.json({ ok: true, matchId: m.id, winnerId });
  } catch (err) {
    next(err);
  }
});

// ── AUTOMATIC SCHEDULER ───────────────────────────────────────────────────
// Runs the exact same atomic admin handlers (start-qualifiers / advance-round)
// when the clock says so, so tournaments progress without the admin clicking.
const ROUND_BREAK_SECONDS = 60;
const AUTO_ADVANCE_GRACE_MS = 15_000;
const AUTO_EARLY_CLOSE_BUFFER_MS = 8_000;
const AUTO_MAX_FAILURES = 3;
const autoFailures = new Map<string, number>();
let autoReconciling = false;

async function runHandlerInternally(
  handler: (req: Request, res: Response, next: NextFunction) => Promise<void>,
  tournamentId: number,
): Promise<{ status: number; body: unknown }> {
  let status = 200;
  let body: unknown = null;
  const fakeRes = {
    status(code: number) {
      status = code;
      return fakeRes;
    },
    json(payload: unknown) {
      body = payload;
      return fakeRes;
    },
    locals: {},
  } as unknown as Response;
  const fakeReq = { params: { id: String(tournamentId) }, body: {}, query: {}, __actorType: "system" } as unknown as Request;
  let nextErr: unknown = null;
  await handler(fakeReq, fakeRes, (err?: unknown) => {
    if (err) nextErr = err;
  });
  if (nextErr) throw nextErr;
  return { status, body };
}

async function autoCancelTournament(tournamentId: number, action: string, message: string, reason: string): Promise<void> {
  const now = new Date();
  const changed = await db
    .update(tournamentsTable)
    .set({ status: "cancelled", updatedAt: now })
    .where(
      and(
        eq(tournamentsTable.id, tournamentId),
        inArray(tournamentsTable.status, ["registration_open", "registration_closed", "qualifiers"]),
      ),
    )
    .returning({ id: tournamentsTable.id, title: tournamentsTable.title });
  if (changed.length === 0) return;
  await db.insert(tournamentAuditLogsTable).values({
    tournamentId,
    actorType: "system",
    action,
    reason,
    metadata: {},
  });
  const regs = await db
    .select({ studentId: tournamentRegistrationsTable.studentId })
    .from(tournamentRegistrationsTable)
    .where(eq(tournamentRegistrationsTable.tournamentId, tournamentId));
  await notifyStudentsIdempotent(
    regs.map((r) => r.studentId),
    `تم إلغاء ${changed[0].title}`,
    message,
    "info",
  );
}

export async function autoReconcileTournaments(): Promise<void> {
  if (autoReconciling) return;
  autoReconciling = true;
  try {
    await ensureTournamentTables();
    const nowMs = Date.now();
    const live = await db
      .select()
      .from(tournamentsTable)
      .where(inArray(tournamentsTable.status, ["registration_open", "registration_closed", "qualifiers", "knockout"]));

    for (const t of live) {
      try {
        if (t.status === "registration_open" || t.status === "registration_closed") {
          if (t.startsAt.getTime() > nowMs) {
            if (t.status === "registration_open" && t.registrationClosesAt.getTime() <= nowMs) {
              await db
                .update(tournamentsTable)
                .set({ status: "registration_closed", updatedAt: new Date() })
                .where(and(eq(tournamentsTable.id, t.id), eq(tournamentsTable.status, "registration_open")));
            }
            continue;
          }
          const [{ count }] = await db
            .select({ count: sql<number>`count(*)::int` })
            .from(tournamentRegistrationsTable)
            .where(eq(tournamentRegistrationsTable.tournamentId, t.id));
          if (count < t.minParticipants) {
            await autoCancelTournament(
              t.id,
              "auto_cancel_insufficient_registrations",
              "اتلغت البطولة لأن عدد المسجلين مكملش الحد الأدنى. هنعلن عن بطولة جديدة قريب.",
              `registrations ${count} < min ${t.minParticipants}`,
            );
            continue;
          }
          const key = `start:${t.id}`;
          if ((autoFailures.get(key) ?? 0) >= AUTO_MAX_FAILURES) continue;
          const out = await runHandlerInternally(startQualifiersHandler, t.id);
          if (out.status >= 400) {
            autoFailures.set(key, (autoFailures.get(key) ?? 0) + 1);
            console.error("[tournaments] auto start failed", t.id, out.status, out.body);
          } else {
            console.log("[tournaments] auto started qualifiers", t.id);
          }
          continue;
        }

        // qualifiers / knockout: close on deadline (+grace) OR early when 100% of players finished!
        const activeRounds = await db
          .select()
          .from(tournamentRoundsTable)
          .where(and(eq(tournamentRoundsTable.tournamentId, t.id), eq(tournamentRoundsTable.status, "active")));
        if (activeRounds.length === 0) continue;
        const latestOpen = Math.max(...activeRounds.map((r) => r.opensAt.getTime()));
        const latestClose = Math.max(...activeRounds.map((r) => r.closesAt.getTime()));
        if (nowMs < latestOpen) continue; // still in the break window before round opens

        const timeExpired = nowMs >= latestClose + AUTO_ADVANCE_GRACE_MS;
        const isQualifiers = activeRounds.some((r) => r.roundCode === "qualifiers");
        let earlyReady = false;

        if (isQualifiers) {
          const regs = await db
            .select({
              done: tournamentRegistrationsTable.qualifierCompletedAt,
              answers: tournamentRegistrationsTable.qualifierAnswers,
            })
            .from(tournamentRegistrationsTable)
            .where(eq(tournamentRegistrationsTable.tournamentId, t.id));
          const completedAll = regs.length >= 2 && regs.every((r) => Boolean(r.done));
          if (completedAll && nowMs >= latestOpen + AUTO_EARLY_CLOSE_BUFFER_MS) {
            earlyReady = true;
          }
          if (!timeExpired && !earlyReady) continue;

          const participated = regs.filter((r) => Boolean(r.done) || (r.answers || []).length > 0).length;
          if (participated < 2) {
            await autoCancelTournament(
              t.id,
              "auto_cancel_insufficient_qualifier_participation",
              "اتلغت البطولة لأن عدد اللي لعبوا التصفيات كان أقل من 2. هنعلن عن بطولة جديدة قريب.",
              `qualifier participants ${participated} < 2`,
            );
            continue;
          }
        }

        if (!isQualifiers) {
          const activeIds = activeRounds.map((r) => r.id);
          const rMatches = await db
            .select({ status: tournamentMatchesTable.status })
            .from(tournamentMatchesTable)
            .where(inArray(tournamentMatchesTable.roundId, activeIds));
          const allDone =
            rMatches.length > 0 &&
            rMatches.every((m) => m.status === "completed" || m.status === "void");
          if (allDone && nowMs >= latestOpen + AUTO_EARLY_CLOSE_BUFFER_MS) {
            earlyReady = true;
          }
          if (!timeExpired && !earlyReady) continue;
        }

        const key = `advance:${t.id}:${activeRounds.map((r) => r.id).join(",")}`;
        if ((autoFailures.get(key) ?? 0) >= AUTO_MAX_FAILURES) continue;
        const out = await runHandlerInternally(advanceRoundHandler, t.id);
        if (out.status >= 400 && out.status !== 409) {
          autoFailures.set(key, (autoFailures.get(key) ?? 0) + 1);
          console.error("[tournaments] auto advance failed", t.id, out.status, out.body);
        } else {
          console.log("[tournaments] auto advanced round", t.id);
        }
      } catch (err) {
        console.error("[tournaments] auto reconcile error for tournament", t.id, err);
      }
    }
  } catch (err) {
    console.error("[tournaments] auto reconcile tick failed:", err);
  } finally {
    autoReconciling = false;
  }
}

const autoTimer = setInterval(() => {
  void autoReconcileTournaments();
}, 15_000);
autoTimer.unref?.();

export default router;
