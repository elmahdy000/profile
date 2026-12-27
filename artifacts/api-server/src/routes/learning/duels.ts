import { createHash, randomBytes } from "crypto";
import { Router, type IRouter, type Request } from "express";
import { and, asc, desc, eq, gt, gte, inArray, isNull, ne, or, sql } from "drizzle-orm";
import {
  db,
  duelAnswersTable,
  duelLessonProgressTable,
  duelParticipantsTable,
  duelProfilesTable,
  duelQueueTable,
  duelsTable,
  lessonKholasaMaterialsTable,
  questionBankTable,
  siteSettingsTable,
  studentMistakesTable,
  studentNotificationsTable,
  studentSessionsTable,
  studentsTable,
  type DuelParticipantOrderMap,
  type DuelQuestionSnapshotItem,
  type DuelQuestionType,
  type DuelSubmittedAnswer,
  type QuizQuestion,
} from "@workspace/db";
import { requireStudent, type ApprovedStudent } from "../../middleware/student-auth";
import { requireAdmin } from "../../middleware/auth";
import {
  getCairoDayKey,
  recordSubmissionMistakes,
  resolveCorrectOptionIndex,
  type MistakeRecordingItem,
} from "../../lib/kholasa-helpers";
import {
  normalizeDuelPrompt,
  selectSmartDuelItems,
  type QuestionHistoryEntry,
} from "./duel-selection";
import {
  XP_PER_LEVEL,
  computeAnswerPoints,
  computeSpeedBonus,
  computeXpProgress,
  evaluateSprintFreezeEarned,
  evaluateSurvivalState,
} from "./duel-rules";
import {
  getStudentTrack,
  matchStudentToStage,
  parseLessonSortOrder,
  parseUnitSortOrder,
} from "./shared";
import {
  emitDuelEventToStudents,
  getOnlineDuelStudentIds,
  isStudentOnlineInDuels,
} from "../../services/duels-ws";
import { sendPushToStudent } from "../../services/push-notifications";

const router: IRouter = Router();

const DUEL_QUESTION_COUNT = 10;
const MAX_DUEL_QUESTION_COUNT = 30;
const MIN_DUEL_QUESTION_COUNT = 5;

function parseRequestedQuestionCount(raw: unknown, fallback = DUEL_QUESTION_COUNT): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.max(MIN_DUEL_QUESTION_COUNT, Math.min(MAX_DUEL_QUESTION_COUNT, Math.round(n)));
}
const DAILY_POINTS_CAP_SAME_OPPONENT = 3; // First 3 completed 1v1 matches/day vs same friend award points; unlimited friendly rematches after!
const QUEUE_TTL_MS = 60 * 1000;
const PRIVATE_ROOM_TTL_MS = 15 * 60 * 1000;

// In-memory 4-digit room code index & host presence heartbeat (tracks active host waiting in room)
const privateLiveRooms = new Map<string, { duelId: number; expiresAt: number }>();
const roomHostLastSeen = new Map<number, number>();
const roomScopeMeta = new Map<
  number,
  {
    selectedUnits: string[];
    selectedLessons: Array<{ unit: string; lesson: string }>;
    questionFilter: DuelQuestionFilter;
    questionCount: number;
    scopeLabel: string;
  }
>();
const groupBattleMeta = new Map<
  number,
  {
    roomCode: string;
    perQuestionSec: number;
    maxPlayers: number;
    scopeLabel: string;
    rematchDuelId?: number;
  }
>();
const LIVE_MATCH_COUNTDOWN_MS = 4000; // 4-second synchronized 3..2..1 countdown for all players

function allocateRoomCode(duelId: number, expiresAtMs: number): string {
  const now = Date.now();
  for (const [k, v] of privateLiveRooms.entries()) {
    if (v.expiresAt <= now) privateLiveRooms.delete(k);
  }
  for (let attempt = 0; attempt < 30; attempt++) {
    const code = String(1000 + Math.floor(Math.random() * 9000));
    if (!privateLiveRooms.has(code)) {
      privateLiveRooms.set(code, { duelId, expiresAt: expiresAtMs });
      return code;
    }
  }
  const fallback = String(1000 + (duelId % 9000));
  privateLiveRooms.set(fallback, { duelId, expiresAt: expiresAtMs });
  return fallback;
}
const SOLO_TRIAL_PASS_RATIO = 0.7; // 70% correct required in solo time-trial to unlock next level
const SOLO_TRIAL_MS_PER_QUESTION = 20_000; // 20s per question (e.g. 200s for 10 questions)
const LIVE_1V1_PER_QUESTION_MS = 25_000; // 25s per question anti-AFK timer in live 1v1
const LIVE_1V1_GRACE_MS = 40_000; // 40s decisive countdown once the first player finishes live 1v1
const UNIT_BLITZ_MAX_QUESTIONS = 15;
const DEFERRED_CHALLENGE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const DEFAULT_SUBJECT_AR = "البرمجة والذكاء الاصطناعي";
const DEFAULT_SUBJECT_EN = "Programming & AI";

const ACTIVE_CHALLENGE_STALE_MS = 15 * 60 * 1000; // 15 min safety window so abandoned matches never lock a player

function getActiveChallengeModeLabel(mode: string | null | undefined): string {
  switch (mode) {
    case "live_1v1":
    case "deferred":
      return "مبارزة 1 ضد 1";
    case "group_battle":
      return "بطولة جماعية";
    case "survival":
      return "تحدي الـ 3 قلوب";
    case "sprint60":
    case "sprint_60":
      return "سباق 60 ثانية";
    case "millionaire":
      return "تحدي المليونير";
    case "daily_challenge":
      return "تحدي النهارده";
    case "definitions":
      return "تحدي التعريفات";
    case "matching":
      return "تحدي التوصيل";
    default:
      return "تحدي نشط";
  }
}

async function getActiveChallengeStateForStudents(
  studentIds: number[],
  excludeDuelId?: number,
): Promise<Map<number, { duelId: number; mode: string; modeLabel: string }>> {
  const result = new Map<number, { duelId: number; mode: string; modeLabel: string }>();
  const uniqueIds = Array.from(new Set(studentIds.filter((id) => Number.isInteger(id) && id > 0)));
  if (uniqueIds.length === 0) return result;
  try {
    const cutoff = new Date(Date.now() - ACTIVE_CHALLENGE_STALE_MS);
    const conditions = [
      inArray(duelParticipantsTable.studentId, uniqueIds),
      isNull(duelParticipantsTable.finishedAt),
      inArray(duelsTable.status, ["active", "in_progress", "countdown"]),
      gte(duelsTable.startedAt, cutoff),
    ];
    if (excludeDuelId && excludeDuelId > 0) {
      conditions.push(ne(duelsTable.id, excludeDuelId));
    }
    const rows = await db
      .select({
        studentId: duelParticipantsTable.studentId,
        duelId: duelsTable.id,
        mode: duelsTable.mode,
      })
      .from(duelParticipantsTable)
      .innerJoin(duelsTable, eq(duelParticipantsTable.duelId, duelsTable.id))
      .where(and(...conditions));

    for (const r of rows) {
      if (!result.has(r.studentId)) {
        result.set(r.studentId, {
          duelId: r.duelId,
          mode: r.mode,
          modeLabel: getActiveChallengeModeLabel(r.mode),
        });
      }
    }
  } catch {
    // Non-fatal fallback
  }
  return result;
}

async function sendDuelNotification(
  studentId: number,
  title: string,
  message: string,
  type = "duel",
) {
  try {
    // Never interrupt a student with challenge invites while they are actively playing a challenge
    if (type === "duel_challenge" || type === "duel_schedule") {
      const busyMap = await getActiveChallengeStateForStudents([studentId]);
      if (busyMap.has(studentId)) {
        return;
      }
    }
    await db.insert(studentNotificationsTable).values({
      studentId,
      title,
      message,
      type,
    });
    void sendPushToStudent(studentId, { title, body: message, url: "/platform/duels" }).catch(() => {});
  } catch {
    // Non-fatal
  }
}

const DUELS_PUBLIC_SETTING_KEY = "duels_public_enabled";
let cachedDuelsPublic: { value: boolean; fetchedAt: number } | null = null;

export async function getDuelsPublicEnabled(): Promise<boolean> {
  if (process.env.DUELS_PUBLIC_ENABLED === "true") return true;
  const now = Date.now();
  if (cachedDuelsPublic && now - cachedDuelsPublic.fetchedAt < 5_000) {
    return cachedDuelsPublic.value;
  }
  try {
    const [row] = await db
      .select({ value: siteSettingsTable.value })
      .from(siteSettingsTable)
      .where(eq(siteSettingsTable.key, DUELS_PUBLIC_SETTING_KEY))
      .limit(1);
    const enabled = row?.value === "true";
    cachedDuelsPublic = { value: enabled, fetchedAt: now };
    return enabled;
  } catch {
    return false;
  }
}

/**
 * Beta/Preview Gate: Duels remain hidden from regular students until enabled via Admin Dashboard
 * (site_settings.duels_public_enabled = "true") or DUELS_PUBLIC_ENABLED=true.
 * Only test accounts (accessCode starting with DUEL-TEST- or DUEL-DEMO-) can access during testing.
 */
export async function isDuelsEnabledForStudent(student: { accessCode?: string | null; status?: string | null }): Promise<boolean> {
  if (student.status === "guest_trial") return true;
  if (await getDuelsPublicEnabled()) return true;
  const code = String(student.accessCode || "").trim().toUpperCase();
  return code.startsWith("DUEL-TEST-") || code.startsWith("DUEL-DEMO-");
}

async function requireDuelsAccess(
  req: Request,
  res: import("express").Response,
  next: import("express").NextFunction,
) {
  const student = res.locals.student as ApprovedStudent | undefined;
  if (!student || !(await isDuelsEnabledForStudent(student))) {
    res.status(403).json({
      error: "ساحة التنافس قيد التجربة حاليًا ولم يتم تفعيلها لجميع الطلاب بعد.",
      code: "DUELS_BETA_LOCKED",
    });
    return;
  }
  next();
}

// ── 0. Student Duels Feature Config (Always accessible to logged-in students) ─
router.get("/learning/duels/config", requireStudent, async (_req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    const isPublic = await getDuelsPublicEnabled();
    const enabledForStudent = isPublic || (await isDuelsEnabledForStudent(student));
    res.json({ enabledForStudent, isPublic });
  } catch (err) {
    next(err);
  }
});

// In-memory rate limiter for answer submissions (anti-cheat / anti-bot)
const answerRateState = new Map<number, { lastAt: number; windowStart: number; count: number }>();
const soloStartRateState = new Map<number, { windowStart: number; count: number }>();

const MIN_ANSWER_INTERVAL_MS = 450;
const MAX_ANSWERS_PER_MIN = 30;
const MAX_SOLO_STARTS_PER_MIN = 6;

function checkAnswerRateLimit(studentId: number): { allowed: boolean; retryAfterMs?: number } {
  const now = Date.now();
  const state = answerRateState.get(studentId);
  if (!state) {
    answerRateState.set(studentId, { lastAt: now, windowStart: now, count: 1 });
    return { allowed: true };
  }
  if (now - state.lastAt < MIN_ANSWER_INTERVAL_MS) {
    return { allowed: false, retryAfterMs: MIN_ANSWER_INTERVAL_MS - (now - state.lastAt) };
  }
  if (now - state.windowStart > 60_000) {
    state.windowStart = now;
    state.count = 1;
    state.lastAt = now;
    return { allowed: true };
  }
  if (state.count >= MAX_ANSWERS_PER_MIN) {
    return { allowed: false, retryAfterMs: 60_000 - (now - state.windowStart) };
  }
  state.count += 1;
  state.lastAt = now;
  return { allowed: true };
}

function checkSoloStartRateLimit(studentId: number): boolean {
  const now = Date.now();
  const state = soloStartRateState.get(studentId);
  if (!state || now - state.windowStart > 60_000) {
    soloStartRateState.set(studentId, { windowStart: now, count: 1 });
    return true;
  }
  if (state.count >= MAX_SOLO_STARTS_PER_MIN) {
    return false;
  }
  state.count += 1;
  return true;
}

const ALLOWED_PER_QUESTION_SEC = [15, 20, 25, 30, 45, 60] as const;

function parsePerQuestionSec(raw: unknown, fallback = 25): number {
  const n = Number(raw);
  return (ALLOWED_PER_QUESTION_SEC as readonly number[]).includes(n) ? n : fallback;
}

function getParticipantPerQuestionSec(orderMap: { roomMeta?: { perQuestionSec?: number } } | null | undefined, fallback = 25): number {
  const n = Number(orderMap?.roomMeta?.perQuestionSec);
  return (ALLOWED_PER_QUESTION_SEC as readonly number[]).includes(n) ? n : fallback;
}

function getCairoWeekKey(date = new Date()): string {
  const dayKey = getCairoDayKey(date); // YYYY-MM-DD
  const [y, m, d] = dayKey.split("-").map(Number);
  const utc = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

function getCairoDayStartDate(date = new Date()): Date {
  const dayKey = getCairoDayKey(date);
  return new Date(`${dayKey}T00:00:00+02:00`);
}

function getPreviousCairoDayKey(dayKey: string): string {
  const [y, m, d] = dayKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) - 1));
  return dt.toISOString().slice(0, 10);
}

function shuffleIndices(length: number): number[] {
  const arr = Array.from({ length }, (_, i) => i);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function resolveQuestionType(q: QuizQuestion): DuelQuestionType | null {
  const rawType = String(q.questionType || "").trim().toLowerCase();
  if (rawType === "essay" || rawType === "short_answer") return null;
  if (rawType === "matching" && Array.isArray(q.matchingPairs) && q.matchingPairs.length >= 2) {
    return "matching";
  }
  if (rawType === "true_false") {
    return Array.isArray(q.options) && q.options.length >= 2 ? "true_false" : null;
  }
  if (Array.isArray(q.options) && q.options.length >= 2) {
    if (q.options.length === 2) {
      const joined = q.options.join(" ").toLowerCase();
      if (
        (joined.includes("صح") && (joined.includes("خطأ") || joined.includes("غلط"))) ||
        (joined.includes("true") && joined.includes("false"))
      ) {
        return "true_false";
      }
    }
    return "mcq";
  }
  return null;
}

function normalizeSubjectForTrack(rawSubject: string | null | undefined, track: "ar" | "en"): string {
  const trimmed = String(rawSubject || "").trim();
  const canonical = track === "en" ? DEFAULT_SUBJECT_EN : DEFAULT_SUBJECT_AR;
  if (!trimmed) return canonical;
  const lower = trimmed.toLowerCase();
  // Unify all Programming & AI subject naming variants so Unit 1-4 stay in one curriculum
  if (
    trimmed === DEFAULT_SUBJECT_AR ||
    lower === DEFAULT_SUBJECT_EN.toLowerCase() ||
    lower === "programming and artificial intelligence" ||
    lower === "programming & artificial intelligence" ||
    (lower.includes("programming") && lower.includes("artificial")) ||
    (trimmed.includes("البرمجة") && trimmed.includes("الذكاء"))
  ) {
    return canonical;
  }
  return trimmed;
}

function isRowForStudentTrack(
  row: { stage?: string | null; stages?: string[] | null; category?: string | null },
  student: ApprovedStudent,
): boolean {
  const track = getStudentTrack(student);
  const stageList = [
    row.stage,
    ...(Array.isArray(row.stages) ? row.stages : []),
  ].filter((s): s is string => typeof s === "string" && s.trim().length > 0);

  if (stageList.length > 0) {
    return stageList.some((st) => matchStudentToStage(st, student));
  }
  const cat = String(row.category || "").toLowerCase();
  const isLang = cat.includes("لغات") || cat.includes("languages") || cat.includes("english");
  if (track === "en") return isLang;
  return !isLang;
}

function buildOrderMap(snapshot: DuelQuestionSnapshotItem[]): DuelParticipantOrderMap {
  const questionOrder = shuffleIndices(snapshot.length);
  const optionOrders: Record<number, number[]> = {};
  const matchingRightOrders: Record<number, number[]> = {};

  questionOrder.forEach((canonicalIdx, displayIdx) => {
    const q = snapshot[canonicalIdx];
    if (!q) return;
    if (q.questionType === "matching" && Array.isArray(q.matchingPairs)) {
      matchingRightOrders[displayIdx] = shuffleIndices(q.matchingPairs.length);
    } else if (Array.isArray(q.options)) {
      // Keep true/false options in clean order or shuffled; shuffle MCQ options strictly
      optionOrders[displayIdx] =
        q.questionType === "mcq"
          ? shuffleIndices(q.options.length)
          : Array.from({ length: q.options.length }, (_, i) => i);
    }
  });

  return { questionOrder, optionOrders, matchingRightOrders };
}

function sanitizeQuestionsForParticipant(
  snapshot: DuelQuestionSnapshotItem[],
  orderMap: DuelParticipantOrderMap,
) {
  return orderMap.questionOrder.map((canonicalIdx, displayIndex) => {
    const q = snapshot[canonicalIdx];
    if (!q) {
      return {
        displayIndex,
        questionType: "mcq" as DuelQuestionType,
        prompt: "",
        options: [] as string[],
      };
    }
    if (q.questionType === "matching" && Array.isArray(q.matchingPairs)) {
      const rightOrder =
        orderMap.matchingRightOrders[displayIndex] ??
        Array.from({ length: q.matchingPairs.length }, (_, i) => i);
      return {
        displayIndex,
        questionType: "matching" as DuelQuestionType,
        prompt: q.prompt,
        imageUrl: q.imageUrl ?? null,
        translation: q.translation ?? null,
        leftItems: q.matchingPairs.map((pair) => pair.left),
        rightItems: rightOrder.map((rIdx) => q.matchingPairs![rIdx]?.right ?? ""),
      };
    }

    const optOrder =
      orderMap.optionOrders[displayIndex] ??
      Array.from({ length: q.options?.length ?? 0 }, (_, i) => i);
    return {
      displayIndex,
      questionType: q.questionType,
      prompt: q.prompt,
      imageUrl: q.imageUrl ?? null,
      translation: q.translation ?? null,
      options: optOrder.map((oIdx) => q.options?.[oIdx] ?? ""),
    };
  });
}

async function ensureDuelProfile(studentId: number, subject: string, track: "ar" | "en") {
  const weekKey = getCairoWeekKey();
  const [existing] = await db
    .select()
    .from(duelProfilesTable)
    .where(
      and(
        eq(duelProfilesTable.studentId, studentId),
        eq(duelProfilesTable.subject, subject),
        eq(duelProfilesTable.track, track),
      ),
    )
    .limit(1);

  if (existing) {
    if (existing.weekKey !== weekKey) {
      const [reset] = await db
        .update(duelProfilesTable)
        .set({ weekKey, weeklyPoints: 0, updatedAt: new Date() })
        .where(eq(duelProfilesTable.id, existing.id))
        .returning();
      return reset;
    }
    return existing;
  }

  const [created] = await db
    .insert(duelProfilesTable)
    .values({
      studentId,
      subject,
      track,
      weekKey,
    })
    .onConflictDoNothing()
    .returning();

  if (created) return created;

  const [refetched] = await db
    .select()
    .from(duelProfilesTable)
    .where(
      and(
        eq(duelProfilesTable.studentId, studentId),
        eq(duelProfilesTable.subject, subject),
        eq(duelProfilesTable.track, track),
      ),
    )
    .limit(1);
  return refetched;
}

interface CatalogLesson {
  subject: string;
  unit: string;
  lesson: string;
  unitOrder: number;
  lessonOrder: number;
  globalOrder: number;
  questionCount: number;
  mcqCount: number;
  trueFalseCount: number;
  matchingCount: number;
  questionBankIds: number[];
}

let catalogMetaCache: { ts: number; rows: Array<any> } | null = null;
async function getCachedCatalogRows() {
  const now = Date.now();
  if (catalogMetaCache && now - catalogMetaCache.ts < 60_000) {
    return catalogMetaCache.rows;
  }
  const rows = await db
    .select({
      id: questionBankTable.id,
      stage: questionBankTable.stage,
      stages: questionBankTable.stages,
      subject: questionBankTable.subject,
      unit: questionBankTable.unit,
      lesson: questionBankTable.lesson,
      question: sql<any>`jsonb_build_object(
        'questionType', ${questionBankTable.question}->>'questionType',
        'prompt', left(coalesce(${questionBankTable.question}->>'prompt', ''), 120),
        'options', coalesce(${questionBankTable.question}->'options', '[]'::jsonb),
        'pairs', coalesce(${questionBankTable.question}->'pairs', '[]'::jsonb),
        'unit', ${questionBankTable.question}->>'unit',
        'lesson', ${questionBankTable.question}->>'lesson'
      )`,
    })
    .from(questionBankTable);
  catalogMetaCache = { ts: now, rows };
  return rows;
}

const championMapCache = new Map<string, { ts: number; map: Map<string, { studentId: number; name: string; avatarUrl: string | null; bestScore: number }> }>();
const leaderboardSharedCache = new Map<string, { ts: number; data: any }>();

async function getStudentDuelCatalog(student: ApprovedStudent, requestedSubject?: string) {
  const track = getStudentTrack(student);
  const allRows = await getCachedCatalogRows();

  const trackRows = allRows.filter((row) => isRowForStudentTrack(row, student));
  const subjectsSet = new Set<string>();
  for (const row of trackRows) {
    const qType = resolveQuestionType(row.question);
    if (!qType) continue;
    subjectsSet.add(normalizeSubjectForTrack(row.subject, track));
  }

  const subjects = Array.from(subjectsSet);
  const activeSubject =
    requestedSubject && subjects.includes(requestedSubject)
      ? requestedSubject
      : subjects[0] ?? normalizeSubjectForTrack(null, track);

  const lessonMap = new Map<string, CatalogLesson>();

  for (const row of trackRows) {
    const qType = resolveQuestionType(row.question);
    if (!qType) continue;
    const subj = normalizeSubjectForTrack(row.subject, track);
    if (subj !== activeSubject) continue;

    const unit = String(row.unit || row.question?.unit || "الوحدة الأولى").trim();
    const lesson = String(row.lesson || row.question?.lesson || "الدرس الأول").trim();
    const key = `${unit}|||${lesson}`;

    let entry = lessonMap.get(key);
    if (!entry) {
      entry = {
        subject: subj,
        unit,
        lesson,
        unitOrder: parseUnitSortOrder(unit),
        lessonOrder: parseLessonSortOrder(lesson),
        globalOrder: 0,
        questionCount: 0,
        mcqCount: 0,
        trueFalseCount: 0,
        matchingCount: 0,
        questionBankIds: [],
      };
      lessonMap.set(key, entry);
    }
    entry.questionCount += 1;
    entry.questionBankIds.push(row.id);
    if (qType === "mcq") entry.mcqCount += 1;
    else if (qType === "true_false") entry.trueFalseCount += 1;
    else if (qType === "matching") entry.matchingCount += 1;
  }

  const orderedLessons = Array.from(lessonMap.values()).sort((a, b) => {
    if (a.unitOrder !== b.unitOrder) return a.unitOrder - b.unitOrder;
    if (a.lessonOrder !== b.lessonOrder) return a.lessonOrder - b.lessonOrder;
    return a.lesson.localeCompare(b.lesson, "ar");
  });

  orderedLessons.forEach((item, idx) => {
    item.globalOrder = idx + 1;
  });

  return {
    track,
    subjects: subjects.length > 0 ? subjects : [activeSubject],
    activeSubject,
    orderedLessons,
  };
}

async function getDailyMatchesCountBetween(studentA: number, studentB: number): Promise<number> {
  const dayStart = getCairoDayStartDate();
  const rows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(duelsTable)
    .where(
      and(
        gte(duelsTable.createdAt, dayStart),
        ne(duelsTable.status, "cancelled"),
        ne(duelsTable.status, "expired"),
        or(
          and(eq(duelsTable.challengerId, studentA), eq(duelsTable.opponentId, studentB)),
          and(eq(duelsTable.challengerId, studentB), eq(duelsTable.opponentId, studentA)),
        ),
      ),
    );
  return rows[0]?.count ?? 0;
}

async function getCompletedDailyMatchesBetween(studentA: number, studentB: number): Promise<number> {
  const dayStart = getCairoDayStartDate();
  const rows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(duelsTable)
    .where(
      and(
        gte(duelsTable.createdAt, dayStart),
        eq(duelsTable.status, "completed"),
        or(
          and(eq(duelsTable.challengerId, studentA), eq(duelsTable.opponentId, studentB)),
          and(eq(duelsTable.challengerId, studentB), eq(duelsTable.opponentId, studentA)),
        ),
      ),
    );
  return rows[0]?.count ?? 0;
}

type DuelQuestionFilter = "all" | "mcq" | "true_false";

function parseQuestionFilter(raw: unknown): DuelQuestionFilter {
  const s = String(raw || "").trim().toLowerCase();
  if (s === "mcq" || s === "true_false") return s;
  return "all";
}

async function loadStudentQuestionHistory(studentId: number): Promise<{
  historyByBankId: Map<number, QuestionHistoryEntry>;
  recentPrompts: Set<string>;
}> {
  const [priorRows, recentDuels] = await Promise.all([
    db
      .select({
        questionBankId: duelAnswersTable.questionBankId,
        isCorrect: duelAnswersTable.isCorrect,
        answeredAt: duelAnswersTable.answeredAt,
      })
      .from(duelAnswersTable)
      .where(
        and(
          eq(duelAnswersTable.studentId, studentId),
          sql`${duelAnswersTable.questionBankId} IS NOT NULL`,
        ),
      ),
    db
      .select({
        questionSnapshot: duelsTable.questionSnapshot,
      })
      .from(duelParticipantsTable)
      .innerJoin(duelsTable, eq(duelParticipantsTable.duelId, duelsTable.id))
      .where(eq(duelParticipantsTable.studentId, studentId))
      .orderBy(desc(duelsTable.id))
      .limit(3),
  ]);

  const historyByBankId = new Map<number, QuestionHistoryEntry>();
  for (const pr of priorRows) {
    if (!pr.questionBankId) continue;
    const ms = pr.answeredAt ? new Date(pr.answeredAt).getTime() : 0;
    const prev = historyByBankId.get(pr.questionBankId);
    if (!prev) {
      historyByBankId.set(pr.questionBankId, {
        seenCount: 1,
        everCorrect: Boolean(pr.isCorrect),
        lastAnsweredAtMs: ms,
      });
    } else {
      prev.seenCount += 1;
      prev.everCorrect = prev.everCorrect || Boolean(pr.isCorrect);
      if (ms > prev.lastAnsweredAtMs) prev.lastAnsweredAtMs = ms;
    }
  }

  const recentPrompts = new Set<string>();
  for (const rd of recentDuels) {
    for (const q of rd.questionSnapshot || []) {
      const key = normalizeDuelPrompt(q?.prompt || "");
      if (key) recentPrompts.add(key);
    }
  }

  return { historyByBankId, recentPrompts };
}

async function selectDuelQuestions(
  student: ApprovedStudent,
  subject: string,
  unit: string,
  lesson: string,
  limit = DUEL_QUESTION_COUNT,
  questionFilter: DuelQuestionFilter = "all",
  unseenOnly = false,
): Promise<DuelQuestionSnapshotItem[]> {
  const track = getStudentTrack(student);
  const rows = await db
    .select()
    .from(questionBankTable)
    .where(and(eq(questionBankTable.unit, unit), eq(questionBankTable.lesson, lesson)));

  const eligible = rows.filter((row) => {
    if (!isRowForStudentTrack(row, student)) return false;
    if (normalizeSubjectForTrack(row.subject, track) !== subject) return false;
    const qType = resolveQuestionType(row.question);
    if (!qType) return false;
    if (questionFilter !== "all" && qType !== questionFilter) return false;
    return true;
  });

  if (eligible.length === 0) return [];

  const { historyByBankId, recentPrompts } = await loadStudentQuestionHistory(student.id);
  const picked = selectSmartDuelItems(
    eligible.map((row) => ({
      item: row,
      id: row.id,
      type: resolveQuestionType(row.question)!,
      prompt: row.question.prompt || "",
    })),
    historyByBankId,
    recentPrompts,
    limit,
    { unseenOnly, balanceTypes: true },
  );

  return picked.map((row, idx) => {
    const q = row.question;
    const qType = resolveQuestionType(q)!;
    const correctIndex =
      qType === "matching" ? undefined : resolveCorrectOptionIndex(q);
    return {
      questionBankId: row.id,
      questionIndex: idx,
      questionType: qType,
      prompt: q.prompt,
      imageUrl: q.imageUrl ?? null,
      translation: q.translation ?? row.translation ?? null,
      explanation: q.explanation ?? null,
      unit: row.unit ?? q.unit ?? null,
      lesson: row.lesson ?? q.lesson ?? null,
      options: qType === "matching" ? undefined : q.options,
      correctIndex,
      matchingPairs: qType === "matching" ? q.matchingPairs : undefined,
    };
  });
}

async function selectDuelQuestionsMultiScope(
  student: ApprovedStudent,
  subject: string,
  selectedUnits: string[],
  selectedLessons: Array<{ unit: string; lesson: string }>,
  limit = DUEL_QUESTION_COUNT,
  questionFilter: DuelQuestionFilter = "all",
): Promise<DuelQuestionSnapshotItem[]> {
  const track = getStudentTrack(student);
  const unitSet = new Set(selectedUnits.map((u) => u.trim()).filter(Boolean));
  const lessonKeySet = new Set(
    selectedLessons
      .map((l) => `${String(l.unit || "").trim()}|||${String(l.lesson || "").trim()}`)
      .filter((k) => !k.startsWith("|||") && !k.endsWith("|||")),
  );

  if (unitSet.size === 0 && lessonKeySet.size === 0) return [];

  const allRows = await db.select().from(questionBankTable);
  const eligible = allRows.filter((row) => {
    if (!isRowForStudentTrack(row, student)) return false;
    if (normalizeSubjectForTrack(row.subject, track) !== subject) return false;
    const qType = resolveQuestionType(row.question);
    if (!qType) return false;
    if (questionFilter !== "all" && qType !== questionFilter) return false;
    const rowUnit = String(row.unit || row.question?.unit || "").trim();
    const rowLesson = String(row.lesson || row.question?.lesson || "").trim();
    return unitSet.has(rowUnit) || lessonKeySet.has(`${rowUnit}|||${rowLesson}`);
  });

  if (eligible.length === 0) return [];

  const { historyByBankId, recentPrompts } = await loadStudentQuestionHistory(student.id);
  const picked = selectSmartDuelItems(
    eligible.map((row) => ({
      item: row,
      id: row.id,
      type: resolveQuestionType(row.question)!,
      prompt: row.question.prompt || "",
    })),
    historyByBankId,
    recentPrompts,
    limit,
    { balanceTypes: false },
  );

  return picked.map((row, idx) => {
    const q = row.question;
    const qType = resolveQuestionType(q)!;
    const correctIndex = qType === "matching" ? undefined : resolveCorrectOptionIndex(q);
    return {
      questionBankId: row.id,
      questionIndex: idx,
      questionType: qType,
      prompt: q.prompt,
      imageUrl: q.imageUrl ?? null,
      translation: q.translation ?? row.translation ?? null,
      explanation: q.explanation ?? null,
      unit: row.unit ?? q.unit ?? "مراجعة شاملة",
      lesson: row.lesson ?? q.lesson ?? "دروس مختارة",
      options: qType === "matching" ? undefined : q.options,
      correctIndex,
      matchingPairs: qType === "matching" ? q.matchingPairs : undefined,
    };
  });
}

function summarizeRoomScope(
  selectedUnits: string[],
  selectedLessons: Array<{ unit: string; lesson: string }>,
  fallbackUnit: string,
  fallbackLesson: string,
): { unitLabel: string; lessonLabel: string } {
  const cleanUnits = Array.from(new Set(selectedUnits.map((u) => u.trim()).filter(Boolean)));
  const cleanLessons = selectedLessons.filter((l) => l.unit?.trim() && l.lesson?.trim());

  if (cleanUnits.length === 0 && cleanLessons.length === 0) {
    return { unitLabel: fallbackUnit, lessonLabel: fallbackLesson };
  }
  if (cleanUnits.length === 1 && cleanLessons.length === 0) {
    return { unitLabel: cleanUnits[0], lessonLabel: `الوحدة كاملة: ${cleanUnits[0]}` };
  }
  if (cleanUnits.length > 1 && cleanLessons.length === 0) {
    return { unitLabel: `${cleanUnits.length} وحدات مختارة`, lessonLabel: cleanUnits.join(" + ") };
  }
  if (cleanUnits.length === 0 && cleanLessons.length === 1) {
    return { unitLabel: cleanLessons[0].unit, lessonLabel: cleanLessons[0].lesson };
  }
  const parts: string[] = [];
  if (cleanUnits.length > 0) parts.push(`${cleanUnits.length} ${cleanUnits.length === 1 ? "وحدة" : "وحدات"}`);
  if (cleanLessons.length > 0) parts.push(`${cleanLessons.length} ${cleanLessons.length === 1 ? "درس" : "دروس"}`);
  return {
    unitLabel: cleanUnits[0] || cleanLessons[0]?.unit || fallbackUnit || "محتوى مختار",
    lessonLabel: `مختار: ${parts.join(" و ")}`,
  };
}

async function isLessonUnlockedForStudent(
  student: ApprovedStudent,
  subject: string,
  unit: string,
  lesson: string,
): Promise<{ unlocked: boolean; lessonOrder: number }> {
  const catalog = await getStudentDuelCatalog(student, subject);
  const idx = catalog.orderedLessons.findIndex(
    (item) => item.unit === unit && item.lesson === lesson,
  );
  if (idx === -1) return { unlocked: false, lessonOrder: 0 };
  // All curriculum lessons are immediately playable so students can jump straight into what they're studying!
  return { unlocked: true, lessonOrder: idx + 1 };
}

async function finalizeDuelIfReady(duelId: number) {
  const [duel] = await db.select().from(duelsTable).where(eq(duelsTable.id, duelId)).limit(1);
  if (!duel || duel.status === "completed") return duel ?? null;

  const participants = await db
    .select()
    .from(duelParticipantsTable)
    .where(eq(duelParticipantsTable.duelId, duelId));

  if (participants.length === 0) return null;
  const allFinished = participants.every((p) => p.finishedAt !== null);
  if (!allFinished) return null;

  // Deferred challenge: challenger finished alone -> park in "awaiting_opponent" until a peer accepts!
  if (duel.mode === "deferred" && !duel.opponentId && participants.length === 1) {
    const now = new Date();
    const [parked] = await db
      .update(duelsTable)
      .set({
        status: "awaiting_opponent",
        expiresAt: new Date(now.getTime() + DEFERRED_CHALLENGE_TTL_MS),
        updatedAt: now,
      })
      .where(eq(duelsTable.id, duelId))
      .returning();
    return parked ?? duel;
  }

  let winnerId: number | null = null;
  let isDraw = false;

  if (duel.mode === "solo_trial" && participants.length === 1) {
    const p0 = participants[0];
    const minCorrect = Math.ceil(duel.totalQuestions * SOLO_TRIAL_PASS_RATIO);
    // Win strictly on accuracy (>= 70%) so a 10/10 student never gets a surprise "loss" from a hidden timer!
    winnerId = p0.correctCount >= minCorrect ? p0.studentId : null;
  } else if (duel.mode === "unit_blitz" && participants.length === 1) {
    const p0 = participants[0];
    const minCorrect = Math.ceil(duel.totalQuestions * 0.6);
    winnerId = p0.correctCount >= minCorrect ? p0.studentId : null;
  } else if ((duel.mode === "survival" || duel.mode === "sprint60") && participants.length === 1) {
    const p0 = participants[0];
    const minCorrect = Math.min(5, Math.max(2, Math.ceil(duel.totalQuestions * 0.4)));
    winnerId = p0.correctCount >= minCorrect ? p0.studentId : null;
  } else if (duel.mode === "millionaire" && participants.length === 1) {
    const p0 = participants[0];
    const minCorrect = Math.min(7, Math.ceil(duel.totalQuestions * 0.7));
    winnerId = p0.correctCount >= minCorrect ? p0.studentId : null;
  } else if (duel.mode === "daily_challenge" && participants.length === 1) {
    const p0 = participants[0];
    winnerId = p0.correctCount >= 3 ? p0.studentId : null;
  } else if (duel.mode === "definitions" && participants.length === 1) {
    const p0 = participants[0];
    winnerId = p0.correctCount >= Math.ceil(duel.totalQuestions * 0.6) ? p0.studentId : null;
  } else if (participants.length >= 2) {
    const [p1, p2] = participants;
    if (p1.correctCount > p2.correctCount) {
      winnerId = p1.studentId;
    } else if (p2.correctCount > p1.correctCount) {
      winnerId = p2.studentId;
    } else if (p1.totalTimeMs < p2.totalTimeMs) {
      winnerId = p1.studentId;
    } else if (p2.totalTimeMs < p1.totalTimeMs) {
      winnerId = p2.studentId;
    } else {
      isDraw = true;
    }
  }

  const now = new Date();
  const [updatedDuel] = await db
    .update(duelsTable)
    .set({
      status: "completed",
      finishedAt: now,
      winnerId,
      updatedAt: now,
    })
    .where(and(eq(duelsTable.id, duelId), ne(duelsTable.status, "completed")))
    .returning();

  if (!updatedDuel) return duel;

  const todayKey = getCairoDayKey(now);
  const yesterdayKey = getPreviousCairoDayKey(todayKey);
  const weekKey = getCairoWeekKey(now);

  const isHeadToHead = duel.mode === "live_1v1" || duel.mode === "deferred";
  const completedPairMatchesToday =
    isHeadToHead && duel.challengerId && duel.opponentId
      ? await getCompletedDailyMatchesBetween(duel.challengerId, duel.opponentId)
      : 0;
  const pairPointsCapped = isHeadToHead && completedPairMatchesToday > DAILY_POINTS_CAP_SAME_OPPONENT;

  const participantStudentRows = await db
    .select({ id: studentsTable.id, status: studentsTable.status })
    .from(studentsTable)
    .where(inArray(studentsTable.id, participants.map((p) => p.studentId)));
  const guestIdsInDuel = new Set(
    participantStudentRows.filter((s) => s.status === "guest_trial").map((s) => s.id),
  );

  for (const p of participants) {
    const won = !isDraw && winnerId === p.studentId;
    const lost = !isDraw && winnerId !== null && winnerId !== p.studentId;

    await db
      .update(duelParticipantsTable)
      .set({ isWinner: won, updatedAt: now })
      .where(eq(duelParticipantsTable.id, p.id));

    // Never pollute official duel_profiles, lesson_progress, or notifications for guest_trial accounts!
    if (guestIdsInDuel.has(p.studentId)) continue;

    const profile = await ensureDuelProfile(p.studentId, duel.subject, duel.track as "ar" | "en");
    const hasAnswered = p.currentIndex > 0;
    let nextStreak = profile.currentStreak;
    let nextLastActiveDate = profile.lastActiveDate;
    if (hasAnswered) {
      if (profile.lastActiveDate !== todayKey) {
        nextStreak = profile.lastActiveDate === yesterdayKey ? profile.currentStreak + 1 : 1;
      }
      nextLastActiveDate = todayKey;
    }
    const nextBestStreak = Math.max(profile.bestStreak, nextStreak);
    const baseWeekly = profile.weekKey === weekKey ? profile.weeklyPoints : 0;
    const pointsToCredit = pairPointsCapped ? 0 : p.score;

    await db
      .update(duelProfilesTable)
      .set({
        totalPoints: profile.totalPoints + pointsToCredit,
        weeklyPoints: baseWeekly + pointsToCredit,
        weekKey,
        currentStreak: nextStreak,
        bestStreak: nextBestStreak,
        lastActiveDate: nextLastActiveDate,
        wins: profile.wins + (isHeadToHead && won ? 1 : 0),
        losses: profile.losses + (isHeadToHead && lost ? 1 : 0),
        draws: profile.draws + (isHeadToHead && isDraw ? 1 : 0),
        updatedAt: now,
      })
      .where(eq(duelProfilesTable.id, profile.id));

    const isSyntheticMultiScope =
      duel.lesson.includes(" + ") ||
      duel.lesson.startsWith("مختار:") ||
      duel.unit.includes("وحدات مختارة") ||
      duel.unit.includes("دروس مختارة");

    // Update current lesson progress (ONLY for actual single-lesson modes, never for unit_blitz, daily_challenge, definitions, or multi-scope rooms!)
    if (
      duel.mode !== "unit_blitz" &&
      duel.mode !== "daily_challenge" &&
      duel.mode !== "definitions" &&
      !isSyntheticMultiScope
    ) {
      const [existingProg] = await db
        .select()
        .from(duelLessonProgressTable)
        .where(
          and(
            eq(duelLessonProgressTable.studentId, p.studentId),
            eq(duelLessonProgressTable.subject, duel.subject),
            eq(duelLessonProgressTable.track, duel.track),
            eq(duelLessonProgressTable.unit, duel.unit),
            eq(duelLessonProgressTable.lesson, duel.lesson),
          ),
        )
        .limit(1);

      const validTimeMs = p.totalTimeMs > 0 && hasAnswered ? p.totalTimeMs : null;

      if (existingProg) {
        await db
          .update(duelLessonProgressTable)
          .set({
            unlocked: true,
            duelsPlayed: existingProg.duelsPlayed + 1,
            winsCount: existingProg.winsCount + (won ? 1 : 0),
            level: existingProg.level + (won ? 1 : 0),
            bestScore: Math.max(existingProg.bestScore, p.score),
            bestTimeMs:
              validTimeMs === null
                ? existingProg.bestTimeMs
                : existingProg.bestTimeMs === null || existingProg.bestTimeMs <= 0
                  ? validTimeMs
                  : Math.min(existingProg.bestTimeMs, validTimeMs),
            updatedAt: now,
          })
          .where(eq(duelLessonProgressTable.id, existingProg.id));
      } else {
        await db
          .insert(duelLessonProgressTable)
          .values({
            studentId: p.studentId,
            subject: duel.subject,
            track: duel.track,
            unit: duel.unit,
            lesson: duel.lesson,
            level: won ? 2 : 1,
            unlocked: true,
            duelsPlayed: 1,
            winsCount: won ? 1 : 0,
            bestScore: p.score,
            bestTimeMs: validTimeMs,
            unlockedAt: now,
          })
          .onConflictDoNothing();
      }
    }

    // Winner unlocks the next lesson in sequence (only for single-lesson duels, never definitions)
    if (
      won &&
      duel.mode !== "unit_blitz" &&
      duel.mode !== "daily_challenge" &&
      duel.mode !== "definitions" &&
      !isSyntheticMultiScope
    ) {
      const [studentRow] = await db
        .select()
        .from(studentsTable)
        .where(eq(studentsTable.id, p.studentId))
        .limit(1);
      if (studentRow) {
        const catalog = await getStudentDuelCatalog(studentRow, duel.subject);
        const currentIdx = catalog.orderedLessons.findIndex(
          (item) => item.unit === duel.unit && item.lesson === duel.lesson,
        );
        const nextLesson = currentIdx >= 0 ? catalog.orderedLessons[currentIdx + 1] : null;
        if (nextLesson) {
          const [existingNext] = await db
            .select({ id: duelLessonProgressTable.id, unlocked: duelLessonProgressTable.unlocked })
            .from(duelLessonProgressTable)
            .where(
              and(
                eq(duelLessonProgressTable.studentId, p.studentId),
                eq(duelLessonProgressTable.subject, duel.subject),
                eq(duelLessonProgressTable.track, duel.track),
                eq(duelLessonProgressTable.unit, nextLesson.unit),
                eq(duelLessonProgressTable.lesson, nextLesson.lesson),
              ),
            )
            .limit(1);
          const wasAlreadyUnlocked = Boolean(existingNext?.unlocked);

          await db
            .insert(duelLessonProgressTable)
            .values({
              studentId: p.studentId,
              subject: duel.subject,
              track: duel.track,
              unit: nextLesson.unit,
              lesson: nextLesson.lesson,
              lessonOrder: nextLesson.globalOrder,
              level: 1,
              unlocked: true,
              unlockedAt: now,
            })
            .onConflictDoUpdate({
              target: [
                duelLessonProgressTable.studentId,
                duelLessonProgressTable.subject,
                duelLessonProgressTable.track,
                duelLessonProgressTable.unit,
                duelLessonProgressTable.lesson,
              ],
              set: { unlocked: true, unlockedAt: now, updatedAt: now },
            });
          if (!wasAlreadyUnlocked) {
            void sendDuelNotification(
              p.studentId,
              "تم فتح مستوى جديد! 🔓",
              `مبروك! بعد فوزك في ${duel.lesson}، تم فتح المستوى التالي: ${nextLesson.lesson}.`,
              "duel_unlock",
            );
          }
        }
      }
    }

    // Notify streak milestones (3, 7, 14, 30 days)
    if (
      profile.lastActiveDate !== todayKey &&
      [3, 7, 14, 30].includes(nextStreak)
    ) {
      void sendDuelNotification(
        p.studentId,
        `سلسلة ${nextStreak} أيام متواصلة! 🔥`,
        `أداء رائع! حافظت على تنافسك اليومي لمدة ${nextStreak} أيام متتالية.`,
        "duel_streak",
      );
    }

    // Notify original challenger when a deferred challenge is completed by an opponent
    if (duel.mode === "deferred" && p.studentId === duel.challengerId && duel.opponentId) {
      void sendDuelNotification(
        p.studentId,
        won ? "كسبت تحديك المؤجل! 🏆" : isDraw ? "تعادل في تحديك المؤجل 🤝" : "نتيجة تحديك المؤجل جاهزة",
        `انتهى خصمك من لعب تحديك المؤجل على درس ${duel.lesson}. افتح التنافس لمشاهدة النتيجة!`,
        "duel_deferred_result",
      );
    }
  }

  emitDuelEventToStudents([duel.challengerId, duel.opponentId], {
    type: "duel:finished",
    payload: {
      duelId: duel.id,
      winnerId,
      isDraw,
    },
  });

  return updatedDuel;
}

/**
 * Live simulator ONLY for clearly flagged seeded demo opponents (accessCode starting with "DUEL-DEMO-")
 * so local/manual testing of 1v1 live duels works smoothly without needing 2 browsers.
 */
function scheduleDemoOpponentPlay(duelId: number, demoStudentId: number) {
  const step = async () => {
    try {
      const [duel] = await db.select().from(duelsTable).where(eq(duelsTable.id, duelId)).limit(1);
      if (!duel || duel.status !== "active") return;

      const [participant] = await db
        .select()
        .from(duelParticipantsTable)
        .where(
          and(
            eq(duelParticipantsTable.duelId, duelId),
            eq(duelParticipantsTable.studentId, demoStudentId),
          ),
        )
        .limit(1);
      if (!participant || participant.finishedAt) return;

      const displayIndex = participant.currentIndex;
      const canonicalIdx = participant.orderMap.questionOrder[displayIndex];
      const q = duel.questionSnapshot[canonicalIdx];
      if (!q) return;

      const now = new Date();
      const startedAtMs = participant.questionStartedAt?.getTime() ?? now.getTime();
      const timeMs = Math.max(2500, Math.min(25_000, now.getTime() - startedAtMs));

      // Demo opponent answers ~65% correctly for balanced competitive feel
      const willBeCorrect = Math.random() < 0.65;
      let submitted: DuelSubmittedAnswer = {};

      if (q.questionType === "matching" && Array.isArray(q.matchingPairs)) {
        const rightOrder = participant.orderMap.matchingRightOrders[displayIndex] ?? [];
        const canonical = q.matchingPairs.map((_, i) => i);
        const wrongCanonical = [...canonical].reverse();
        const chosenCanonical = willBeCorrect ? canonical : wrongCanonical;
        submitted = {
          matchingCanonical: chosenCanonical,
          matchingSelection: chosenCanonical.map((c) => Math.max(0, rightOrder.indexOf(c))),
        };
      } else {
        const optOrder = participant.orderMap.optionOrders[displayIndex] ?? [];
        const correctCanonical = q.correctIndex ?? 0;
        const chosenCanonical = willBeCorrect
          ? correctCanonical
          : (correctCanonical + 1) % Math.max(2, q.options?.length ?? 2);
        submitted = {
          selectedCanonicalIndex: chosenCanonical,
          selectedDisplayIndex: Math.max(0, optOrder.indexOf(chosenCanonical)),
        };
      }

      const speedBonus = willBeCorrect ? computeSpeedBonus(timeMs) : 0;
      const pointsAwarded = willBeCorrect ? 10 + speedBonus : 0;

      await db
        .insert(duelAnswersTable)
        .values({
          duelId,
          studentId: demoStudentId,
          questionBankId: q.questionBankId,
          questionIndex: canonicalIdx,
          displayIndex,
          submittedAnswer: submitted,
          isCorrect: willBeCorrect,
          isFirstTimeCorrect: false,
          pointsAwarded,
          speedBonus,
          timeMs,
          answeredAt: now,
        })
        .onConflictDoNothing();

      const nextIndex = displayIndex + 1;
      const finished = nextIndex >= duel.totalQuestions;
      const nextCorrect = participant.correctCount + (willBeCorrect ? 1 : 0);
      const nextScore = participant.score + pointsAwarded;
      const nextTotalTime = participant.totalTimeMs + timeMs;

      await db
        .update(duelParticipantsTable)
        .set({
          currentIndex: nextIndex,
          correctCount: nextCorrect,
          score: nextScore,
          totalTimeMs: nextTotalTime,
          questionStartedAt: finished ? participant.questionStartedAt : now,
          finishedAt: finished ? now : null,
          updatedAt: now,
        })
        .where(eq(duelParticipantsTable.id, participant.id));

      emitDuelEventToStudents([duel.challengerId, duel.opponentId], {
        type: "duel:progress",
        payload: {
          duelId,
          studentId: demoStudentId,
          currentIndex: nextIndex,
          totalQuestions: duel.totalQuestions,
          correctCount: nextCorrect,
          score: nextScore,
          totalTimeMs: nextTotalTime,
          finished,
        },
      });

      if (finished) {
        await finalizeDuelIfReady(duelId);
      } else {
        const delayMs = 3200 + Math.floor(Math.random() * 2800);
        setTimeout(() => void step(), delayMs);
      }
    } catch {
      // Stop demo loop cleanly on any error
    }
  };

  setTimeout(() => void step(), 3500);
}

// ── 1. Overview: Profile + Level Progress Counter & Bar + Units/Lessons Map ──
router.get("/learning/duels/overview", requireStudent, requireDuelsAccess, async (req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    const requestedSubject = typeof req.query.subject === "string" ? req.query.subject.trim() : undefined;
    const catalog = await getStudentDuelCatalog(student, requestedSubject);
    const now = new Date();

    const [profile, progressRows, waitingRows, completedRuns] = await Promise.all([
      ensureDuelProfile(student.id, catalog.activeSubject, catalog.track),
      db
        .select()
        .from(duelLessonProgressTable)
        .where(
          and(
            eq(duelLessonProgressTable.studentId, student.id),
            eq(duelLessonProgressTable.subject, catalog.activeSubject),
            eq(duelLessonProgressTable.track, catalog.track),
          ),
        ),
      db
        .select({
          unit: duelQueueTable.unit,
          lesson: duelQueueTable.lesson,
          count: sql<number>`count(*)::int`,
        })
        .from(duelQueueTable)
        .where(
          and(
            eq(duelQueueTable.subject, catalog.activeSubject),
            eq(duelQueueTable.track, catalog.track),
            eq(duelQueueTable.status, "waiting"),
            gt(duelQueueTable.expiresAt, now),
            ne(duelQueueTable.studentId, student.id),
          ),
        )
        .groupBy(duelQueueTable.unit, duelQueueTable.lesson),
      db
        .select({
          unit: duelsTable.unit,
          lesson: duelsTable.lesson,
          mode: duelsTable.mode,
          totalQuestions: duelsTable.totalQuestions,
          correctCount: duelParticipantsTable.correctCount,
          currentIndex: duelParticipantsTable.currentIndex,
        })
        .from(duelParticipantsTable)
        .innerJoin(duelsTable, eq(duelParticipantsTable.duelId, duelsTable.id))
        .where(
          and(
            eq(duelParticipantsTable.studentId, student.id),
            eq(duelsTable.subject, catalog.activeSubject),
            eq(duelsTable.track, catalog.track),
            eq(duelsTable.status, "completed"),
          ),
        ),
    ]);

    const progressMap = new Map(progressRows.map((p) => [`${p.unit}|||${p.lesson}`, p]));
    const waitingMap = new Map(waitingRows.map((w) => [`${w.unit}|||${w.lesson}`, w.count]));

    const starsMap = new Map<string, number>();
    for (const run of completedRuns) {
      if (run.mode === "unit_blitz" || run.mode === "daily_challenge" || run.mode === "definitions" || run.mode === "group_battle") continue;
      const key = `${run.unit}|||${run.lesson}`;
      let earned = 0;
      if (run.mode === "survival" || run.mode === "sprint60") {
        const denom = Math.max(1, run.totalQuestions);
        const s3 = Math.min(12, Math.max(3, Math.ceil(denom * 0.85)));
        const s2 = Math.min(8, Math.max(2, Math.ceil(denom * 0.6)));
        const s1 = Math.min(5, Math.max(1, Math.ceil(denom * 0.35)));
        if (run.correctCount >= s3) earned = 3;
        else if (run.correctCount >= s2) earned = 2;
        else if (run.correctCount >= s1) earned = 1;
      } else {
        const denom = Math.max(1, run.totalQuestions);
        const pct = Math.round((run.correctCount / denom) * 100);
        if (pct >= 95) earned = 3;
        else if (pct >= 80) earned = 2;
        else if (pct >= 60) earned = 1;
      }
      if (earned > (starsMap.get(key) ?? 0)) {
        starsMap.set(key, earned);
      }
    }

    // Lesson champions (10s shared cache per subject+track)
    const champCacheKey = `${catalog.activeSubject}|||${catalog.track}`;
    const champCached = championMapCache.get(champCacheKey);
    let championMap: Map<string, { studentId: number; name: string; avatarUrl: string | null; bestScore: number }>;
    if (champCached && Date.now() - champCached.ts < 10_000) {
      championMap = champCached.map;
    } else {
      const championRows = await db
        .select({
          unit: duelLessonProgressTable.unit,
          lesson: duelLessonProgressTable.lesson,
          studentId: duelLessonProgressTable.studentId,
          bestScore: duelLessonProgressTable.bestScore,
          bestTimeMs: duelLessonProgressTable.bestTimeMs,
          name: studentsTable.name,
          avatarUrl: studentsTable.avatarUrl,
        })
        .from(duelLessonProgressTable)
        .innerJoin(studentsTable, eq(duelLessonProgressTable.studentId, studentsTable.id))
        .where(
          and(
            eq(duelLessonProgressTable.subject, catalog.activeSubject),
            eq(duelLessonProgressTable.track, catalog.track),
            gt(duelLessonProgressTable.bestScore, 0),
            eq(studentsTable.status, "approved"),
          ),
        )
        .orderBy(desc(duelLessonProgressTable.bestScore), asc(duelLessonProgressTable.bestTimeMs));

      championMap = new Map();
      for (const row of championRows) {
        const key = `${row.unit}|||${row.lesson}`;
        if (!championMap.has(key)) {
          championMap.set(key, {
            studentId: row.studentId,
            name: row.name,
            avatarUrl: row.avatarUrl,
            bestScore: row.bestScore,
          });
        }
      }
      championMapCache.set(champCacheKey, { ts: Date.now(), map: championMap });
    }

    // Student's unique answered/mastered questionBankIds across all games (single fast query)
    const studentAnswerRows = await db
      .select({
        questionBankId: duelAnswersTable.questionBankId,
        isCorrect: duelAnswersTable.isCorrect,
      })
      .from(duelAnswersTable)
      .where(
        and(
          eq(duelAnswersTable.studentId, student.id),
          sql`${duelAnswersTable.questionBankId} IS NOT NULL`,
        ),
      );
    const seenBankIds = new Set<number>();
    const solvedBankIds = new Set<number>();
    for (const ar of studentAnswerRows) {
      if (ar.questionBankId) {
        seenBankIds.add(ar.questionBankId);
        if (ar.isCorrect) solvedBankIds.add(ar.questionBankId);
      }
    }

    // Group lessons into units and compute progress counters
    const unitsMap = new Map<
      string,
      {
        unit: string;
        unitOrder: number;
        unlockedCount: number;
        completedCount: number;
        totalCount: number;
        progressPercent: number;
        starsEarned: number;
        maxStars: number;
        solvedQuestionsCount: number;
        totalQuestionsCount: number;
        remainingQuestionsCount: number;
        coveragePercent: number;
        lessons: Array<{
          unit: string;
          lesson: string;
          globalOrder: number;
          level: number;
          unlocked: boolean;
          completed: boolean;
          stars: number;
          winsCount: number;
          duelsPlayed: number;
          bestScore: number;
          bestTimeMs: number | null;
          questionCount: number;
          solvedQuestionsCount: number;
          remainingQuestionsCount: number;
          coveragePercent: number;
          mcqCount: number;
          trueFalseCount: number;
          matchingCount: number;
          waitingCount: number;
          champion: { studentId: number; name: string; avatarUrl: string | null; bestScore: number } | null;
        }>;
      }
    >();

    let totalUnlocked = 0;
    let totalCompleted = 0;
    let totalStarsEarned = 0;
    let totalCurriculumQuestions = 0;
    let solvedCurriculumQuestions = 0;

    catalog.orderedLessons.forEach((item) => {
      const key = `${item.unit}|||${item.lesson}`;
      const prog = progressMap.get(key);
      // Every lesson is unlocked immediately so students can play whatever they're studying now!
      const unlocked = true;
      const computedStars = Math.max(starsMap.get(key) ?? 0, (prog?.winsCount ?? 0) > 0 ? 1 : 0);
      const completed = computedStars >= 1;

      const lessonSolvedCount = item.questionBankIds.filter((id) => seenBankIds.has(id)).length;
      const lessonRemainingCount = Math.max(0, item.questionCount - lessonSolvedCount);
      const lessonCoveragePercent =
        item.questionCount > 0 ? Math.round((lessonSolvedCount / item.questionCount) * 100) : 0;

      totalCurriculumQuestions += item.questionCount;
      solvedCurriculumQuestions += lessonSolvedCount;

      if (unlocked) totalUnlocked += 1;
      if (completed) totalCompleted += 1;
      totalStarsEarned += computedStars;

      let unitBucket = unitsMap.get(item.unit);
      if (!unitBucket) {
        unitBucket = {
          unit: item.unit,
          unitOrder: item.unitOrder,
          unlockedCount: 0,
          completedCount: 0,
          totalCount: 0,
          progressPercent: 0,
          starsEarned: 0,
          maxStars: 0,
          solvedQuestionsCount: 0,
          totalQuestionsCount: 0,
          remainingQuestionsCount: 0,
          coveragePercent: 0,
          lessons: [],
        };
        unitsMap.set(item.unit, unitBucket);
      }

      unitBucket.totalCount += 1;
      unitBucket.maxStars += 3;
      unitBucket.starsEarned += computedStars;
      unitBucket.totalQuestionsCount += item.questionCount;
      unitBucket.solvedQuestionsCount += lessonSolvedCount;
      unitBucket.remainingQuestionsCount += lessonRemainingCount;
      if (unlocked) unitBucket.unlockedCount += 1;
      if (completed) unitBucket.completedCount += 1;

      unitBucket.lessons.push({
        unit: item.unit,
        lesson: item.lesson,
        globalOrder: item.globalOrder,
        level: prog?.level ?? 1,
        unlocked,
        completed,
        stars: computedStars,
        winsCount: prog?.winsCount ?? 0,
        duelsPlayed: prog?.duelsPlayed ?? 0,
        bestScore: prog?.bestScore ?? 0,
        bestTimeMs: prog?.bestTimeMs ?? null,
        questionCount: item.questionCount,
        solvedQuestionsCount: lessonSolvedCount,
        remainingQuestionsCount: lessonRemainingCount,
        coveragePercent: lessonCoveragePercent,
        mcqCount: item.mcqCount,
        trueFalseCount: item.trueFalseCount,
        matchingCount: item.matchingCount,
        waitingCount: waitingMap.get(key) ?? 0,
        champion: championMap.get(key) ?? null,
      });
    });

    const units = Array.from(unitsMap.values())
      .sort((a, b) => a.unitOrder - b.unitOrder)
      .map((u) => ({
        ...u,
        progressPercent: u.totalCount > 0 ? Math.round((u.completedCount / u.totalCount) * 100) : 0,
        coveragePercent:
          u.totalQuestionsCount > 0
            ? Math.round((u.solvedQuestionsCount / u.totalQuestionsCount) * 100)
            : 0,
      }));

    const remainingCurriculumQuestions = Math.max(0, totalCurriculumQuestions - solvedCurriculumQuestions);
    const curriculumCoveragePercent =
      totalCurriculumQuestions > 0
        ? Math.round((solvedCurriculumQuestions / totalCurriculumQuestions) * 100)
        : 0;

    const totalLevels = catalog.orderedLessons.length;
    const currentLevel = Math.min(totalLevels, Math.max(1, totalUnlocked));
    const levelProgressPercent =
      totalLevels > 0 ? Math.round((totalCompleted / totalLevels) * 100) : 0;

    // Pending incoming challenges, active duels, AND unfinished Group Battles (for BOTH host & guests!)
    const directActiveDuels = await db
      .select({
        id: duelsTable.id,
        mode: duelsTable.mode,
        status: duelsTable.status,
        unit: duelsTable.unit,
        lesson: duelsTable.lesson,
        challengerId: duelsTable.challengerId,
        opponentId: duelsTable.opponentId,
        createdAt: duelsTable.createdAt,
      })
      .from(duelsTable)
      .where(
        and(
          or(
            eq(duelsTable.status, "active"),
            and(eq(duelsTable.status, "pending"), eq(duelsTable.opponentId, student.id)),
          ),
          or(eq(duelsTable.challengerId, student.id), eq(duelsTable.opponentId, student.id)),
        ),
      )
      .orderBy(desc(duelsTable.createdAt))
      .limit(5);

    const groupActiveDuels = await db
      .select({
        id: duelsTable.id,
        mode: duelsTable.mode,
        status: duelsTable.status,
        unit: duelsTable.unit,
        lesson: duelsTable.lesson,
        challengerId: duelsTable.challengerId,
        opponentId: duelsTable.opponentId,
        createdAt: duelsTable.createdAt,
      })
      .from(duelParticipantsTable)
      .innerJoin(duelsTable, eq(duelParticipantsTable.duelId, duelsTable.id))
      .where(
        and(
          eq(duelParticipantsTable.studentId, student.id),
          eq(duelsTable.mode, "group_battle"),
          or(eq(duelsTable.status, "pending"), eq(duelsTable.status, "active")),
          sql`${duelParticipantsTable.finishedAt} IS NULL`,
          or(sql`${duelsTable.expiresAt} IS NULL`, gt(duelsTable.expiresAt, now)),
        ),
      )
      .orderBy(desc(duelsTable.createdAt))
      .limit(3);

    const activeDuelsMap = new Map<number, (typeof directActiveDuels)[number]>();
    for (const d of [...groupActiveDuels, ...directActiveDuels]) {
      if (!activeDuelsMap.has(d.id)) activeDuelsMap.set(d.id, d);
    }
    const activeDuels = Array.from(activeDuelsMap.values()).slice(0, 5);

    const [unresolvedMistakeRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(studentMistakesTable)
      .where(
        and(
          eq(studentMistakesTable.studentId, student.id),
          eq(studentMistakesTable.mastered, false),
        ),
      );
    const unresolvedMistakesCount = unresolvedMistakeRow?.count ?? 0;

    // Daily Challenge status for today (1 attempt per student per Cairo day)
    const todayKeyStr = getCairoDayKey();
    const [todayDaily] = await db
      .select({
        id: duelsTable.id,
        status: duelsTable.status,
        totalQuestions: duelsTable.totalQuestions,
        correctCount: duelParticipantsTable.correctCount,
      })
      .from(duelsTable)
      .innerJoin(duelParticipantsTable, eq(duelParticipantsTable.duelId, duelsTable.id))
      .where(
        and(
          eq(duelsTable.mode, "daily_challenge"),
          eq(duelsTable.challengerId, student.id),
          eq(duelsTable.subject, catalog.activeSubject),
          eq(duelsTable.track, catalog.track),
          eq(duelsTable.lesson, todayKeyStr),
        ),
      )
      .orderBy(desc(duelsTable.createdAt))
      .limit(1);

    res.json({
      track: catalog.track,
      subjects: catalog.subjects,
      activeSubject: catalog.activeSubject,
      todayKey: todayKeyStr,
      unresolvedMistakesCount,
      dailyChallenge: {
        todayKey: todayKeyStr,
        completed: todayDaily?.status === "completed",
        duelId: todayDaily?.id ?? null,
        correctCount: todayDaily?.correctCount ?? 0,
        totalQuestions: todayDaily?.totalQuestions ?? 5,
      },
      profile: {
        totalPoints: profile.totalPoints,
        weeklyPoints: profile.weeklyPoints,
        weekKey: profile.weekKey,
        currentStreak: profile.currentStreak,
        bestStreak: profile.bestStreak,
        streakProtectedToday: profile.lastActiveDate === getCairoDayKey(),
        wins: profile.wins,
        losses: profile.losses,
        draws: profile.draws,
      },
      levelProgress: {
        currentLevel,
        totalLevels,
        unlockedLevels: totalUnlocked,
        completedLevels: totalCompleted,
        progressPercent: levelProgressPercent,
        totalStarsEarned,
        maxStars: totalLevels * 3,
        totalCurriculumQuestions,
        solvedCurriculumQuestions,
        remainingCurriculumQuestions,
        curriculumCoveragePercent,
        ...computeXpProgress(profile.totalPoints),
      },
      units,
      activeDuels,
    });
  } catch (err) {
    next(err);
  }
});

// ── 2. Lobby: Waiting Opponents on Same Lesson ───────────────────────────────
router.get("/learning/duels/lobby", requireStudent, requireDuelsAccess, async (req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    const track = getStudentTrack(student);
    const subject = normalizeSubjectForTrack(String(req.query.subject || ""), track);
    const unit = String(req.query.unit || "").trim();
    const lesson = String(req.query.lesson || "").trim();

    if (!unit || !lesson) {
      res.status(400).json({ error: "يرجى اختيار الوحدة والدرس أولًا." });
      return;
    }

    const now = new Date();
    // Clean expired queue rows
    await db
      .update(duelQueueTable)
      .set({ status: "expired", updatedAt: now })
      .where(and(eq(duelQueueTable.status, "waiting"), sql`${duelQueueTable.expiresAt} <= ${now}`));

    const [myProg] = await db
      .select()
      .from(duelLessonProgressTable)
      .where(
        and(
          eq(duelLessonProgressTable.studentId, student.id),
          eq(duelLessonProgressTable.subject, subject),
          eq(duelLessonProgressTable.track, track),
          eq(duelLessonProgressTable.unit, unit),
          eq(duelLessonProgressTable.lesson, lesson),
        ),
      )
      .limit(1);
    const myLevel = myProg?.level ?? 1;

    const queueRows = await db
      .select({
        queueId: duelQueueTable.id,
        studentId: studentsTable.id,
        name: studentsTable.name,
        avatarUrl: studentsTable.avatarUrl,
        accessCode: studentsTable.accessCode,
        level: duelQueueTable.level,
        joinedAt: duelQueueTable.joinedAt,
        expiresAt: duelQueueTable.expiresAt,
      })
      .from(duelQueueTable)
      .innerJoin(studentsTable, eq(duelQueueTable.studentId, studentsTable.id))
      .where(
        and(
          eq(duelQueueTable.subject, subject),
          eq(duelQueueTable.track, track),
          eq(duelQueueTable.unit, unit),
          eq(duelQueueTable.lesson, lesson),
          eq(duelQueueTable.status, "waiting"),
          gt(duelQueueTable.expiresAt, now),
          ne(duelQueueTable.studentId, student.id),
        ),
      )
      .orderBy(asc(duelQueueTable.joinedAt))
      .limit(20);

    // Fetch profiles for waiting opponents
    const oppIds = queueRows.map((r) => r.studentId);
    const oppProfiles =
      oppIds.length > 0
        ? await db
            .select()
            .from(duelProfilesTable)
            .where(
              and(
                inArray(duelProfilesTable.studentId, oppIds),
                eq(duelProfilesTable.subject, subject),
                eq(duelProfilesTable.track, track),
              ),
            )
        : [];
    const profileByStudent = new Map(oppProfiles.map((p) => [p.studentId, p]));
    const busyByStudent = await getActiveChallengeStateForStudents(oppIds);

    const opponents = [];
    for (const row of queueRows) {
      const todayCount = await getDailyMatchesCountBetween(student.id, row.studentId);
      const prof = profileByStudent.get(row.studentId);
      const isDemo = String(row.accessCode || "").startsWith("DUEL-DEMO-");
      const busyInfo = isDemo ? undefined : busyByStudent.get(row.studentId);
      opponents.push({
        queueId: row.queueId,
        studentId: row.studentId,
        name: row.name,
        avatarUrl: row.avatarUrl,
        level: row.level,
        levelDiff: Math.abs(row.level - myLevel),
        totalPoints: prof?.totalPoints ?? 0,
        wins: prof?.wins ?? 0,
        todayMatchesCount: todayCount,
        canChallenge: !busyInfo,
        inActiveChallenge: Boolean(busyInfo),
        activeChallengeLabel: busyInfo?.modeLabel ?? null,
        spectatableDuelId: busyInfo?.mode === "live_1v1" ? busyInfo.duelId : null,
        isDemoOpponent: isDemo,
        joinedAt: row.joinedAt,
      });
    }

    // Sort by closest level first
    opponents.sort((a, b) => a.levelDiff - b.levelDiff);

    // Check if current student is already in queue
    const [myQueue] = await db
      .select()
      .from(duelQueueTable)
      .where(
        and(
          eq(duelQueueTable.studentId, student.id),
          eq(duelQueueTable.status, "waiting"),
          gt(duelQueueTable.expiresAt, now),
        ),
      )
      .limit(1);

    // Open deferred challenges on the same lesson ready to be accepted
    const deferredRows = await db
      .select({
        duelId: duelsTable.id,
        challengerId: studentsTable.id,
        challengerName: studentsTable.name,
        challengerAvatar: studentsTable.avatarUrl,
        totalQuestions: duelsTable.totalQuestions,
        createdAt: duelsTable.createdAt,
        expiresAt: duelsTable.expiresAt,
      })
      .from(duelsTable)
      .innerJoin(studentsTable, eq(duelsTable.challengerId, studentsTable.id))
      .where(
        and(
          eq(duelsTable.mode, "deferred"),
          eq(duelsTable.status, "awaiting_opponent"),
          eq(duelsTable.subject, subject),
          eq(duelsTable.track, track),
          eq(duelsTable.unit, unit),
          eq(duelsTable.lesson, lesson),
          ne(duelsTable.challengerId, student.id),
          gt(duelsTable.expiresAt, now),
        ),
      )
      .orderBy(desc(duelsTable.createdAt))
      .limit(10);

    const deferredChallenges = [];
    for (const d of deferredRows) {
      const todayCount = await getDailyMatchesCountBetween(student.id, d.challengerId);
      deferredChallenges.push({
        duelId: d.duelId,
        challengerId: d.challengerId,
        challengerName: d.challengerName,
        challengerAvatar: d.challengerAvatar,
        totalQuestions: d.totalQuestions,
        canAccept: true,
        createdAt: d.createdAt,
        expiresAt: d.expiresAt,
      });
    }

    res.json({
      subject,
      track,
      unit,
      lesson,
      myLevel,
      inQueue: Boolean(myQueue),
      myQueueExpiresAt: myQueue?.expiresAt ?? null,
      opponents,
      deferredChallenges,
    });
  } catch (err) {
    next(err);
  }
});

// ── 3. Join / Leave Waiting Queue ────────────────────────────────────────────
router.post("/learning/duels/queue/join", requireStudent, requireDuelsAccess, async (req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    const track = getStudentTrack(student);
    const subject = normalizeSubjectForTrack(String(req.body?.subject || ""), track);
    const unit = String(req.body?.unit || "").trim();
    const lesson = String(req.body?.lesson || "").trim();

    if (!unit || !lesson) {
      res.status(400).json({ error: "يرجى تحديد الوحدة والدرس." });
      return;
    }

    const lockCheck = await isLessonUnlockedForStudent(student, subject, unit, lesson);
    if (!lockCheck.unlocked) {
      res.status(403).json({
        error: "هذا المستوى مقفول حاليًا. اكسب مبارزة في الدرس السابق لفتحه أولًا!",
        code: "LESSON_LOCKED",
      });
      return;
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + QUEUE_TTL_MS);

    // Cancel any previous waiting entries for this student
    await db
      .update(duelQueueTable)
      .set({ status: "cancelled", updatedAt: now })
      .where(and(eq(duelQueueTable.studentId, student.id), eq(duelQueueTable.status, "waiting")));

    const [myProg] = await db
      .select()
      .from(duelLessonProgressTable)
      .where(
        and(
          eq(duelLessonProgressTable.studentId, student.id),
          eq(duelLessonProgressTable.subject, subject),
          eq(duelLessonProgressTable.track, track),
          eq(duelLessonProgressTable.unit, unit),
          eq(duelLessonProgressTable.lesson, lesson),
        ),
      )
      .limit(1);

    const [entry] = await db
      .insert(duelQueueTable)
      .values({
        studentId: student.id,
        subject,
        track,
        unit,
        lesson,
        level: myProg?.level ?? 1,
        status: "waiting",
        joinedAt: now,
        expiresAt,
      })
      .returning();

    res.json({ queueEntry: entry });
  } catch (err) {
    next(err);
  }
});

router.post("/learning/duels/queue/leave", requireStudent, requireDuelsAccess, async (req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    await db
      .update(duelQueueTable)
      .set({ status: "cancelled", updatedAt: new Date() })
      .where(and(eq(duelQueueTable.studentId, student.id), eq(duelQueueTable.status, "waiting")));

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// ── 4a. Private Live Room (4-digit code + Multi-Unit/Lesson Scope) ───────────
router.post("/learning/duels/room/create", requireStudent, requireDuelsAccess, async (req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    const track = getStudentTrack(student);
    const subject = normalizeSubjectForTrack(String(req.body?.subject || ""), track);
    const unit = String(req.body?.unit || "").trim();
    const lesson = String(req.body?.lesson || "").trim();
    const selectedUnits: string[] = Array.isArray(req.body?.selectedUnits)
      ? (req.body.selectedUnits as unknown[]).map((u) => String(u || "").trim()).filter(Boolean)
      : [];
    const selectedLessons: Array<{ unit: string; lesson: string }> = Array.isArray(req.body?.selectedLessons)
      ? (req.body.selectedLessons as Array<{ unit?: string; lesson?: string }>)
          .map((l) => ({ unit: String(l?.unit || "").trim(), lesson: String(l?.lesson || "").trim() }))
          .filter((l) => l.unit && l.lesson)
      : [];
    const questionCount = parseRequestedQuestionCount(req.body?.questionCount, DUEL_QUESTION_COUNT);
    const questionFilter = parseQuestionFilter(req.body?.questionFilter);
    const perQuestionSec = parsePerQuestionSec(req.body?.perQuestionSec, 25);

    const hasMultiScope = selectedUnits.length > 0 || selectedLessons.length > 0;
    if (!hasMultiScope && (!unit || !lesson)) {
      res.status(400).json({ error: "اختار وحدة أو درس على الأقل قبل إنشاء الغرفة." });
      return;
    }

    const questions = hasMultiScope
      ? await selectDuelQuestionsMultiScope(student, subject, selectedUnits, selectedLessons, questionCount, questionFilter)
      : await selectDuelQuestions(student, subject, unit, lesson, questionCount, questionFilter);
    if (questions.length < 3) {
      res.status(400).json({ error: "لا توجد أسئلة كافية في المحتوى المختار حاليًا." });
      return;
    }

    const { unitLabel, lessonLabel } = summarizeRoomScope(selectedUnits, selectedLessons, unit, lesson);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + PRIVATE_ROOM_TTL_MS);

    const [duel] = await db
      .insert(duelsTable)
      .values({
        mode: "live_1v1",
        subject,
        track,
        unit: unitLabel,
        lesson: lessonLabel,
        challengerId: student.id,
        opponentId: null,
        status: "pending",
        totalQuestions: questions.length,
        questionSnapshot: questions,
        startedAt: null,
        expiresAt,
      })
      .returning();

    const roomCode = allocateRoomCode(duel.id, expiresAt.getTime());
    const hostOrderMap = buildOrderMap(questions);
    hostOrderMap.roomMeta = { roomCode, scopeLabel: lessonLabel, perQuestionSec };

    await db.insert(duelParticipantsTable).values({
      duelId: duel.id,
      studentId: student.id,
      orderMap: hostOrderMap,
      questionStartedAt: null,
    });

    roomHostLastSeen.set(duel.id, Date.now());
    roomScopeMeta.set(duel.id, {
      selectedUnits,
      selectedLessons,
      questionFilter,
      questionCount: questions.length,
      scopeLabel: lessonLabel,
    });

    res.status(201).json({
      duelId: duel.id,
      roomCode,
      scopeLabel: lessonLabel,
      totalQuestions: questions.length,
      expiresAt: expiresAt.toISOString(),
    });
  } catch (err) {
    next(err);
  }
});

router.post("/learning/duels/room/join", requireStudent, requireDuelsAccess, async (req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    if (student.status === "guest_trial") {
      res.status(403).json({ error: "ادخل الغرفة من رابط الدعوة الخاص بالضيوف." });
      return;
    }
    const track = getStudentTrack(student);
    const rawCode = String(req.body?.roomCode || "").replace(/\D/g, "").trim();
    const rawRoomId = Number(req.body?.roomId);

    let duelId: number | null = null;
    if (rawCode.length === 4) {
      const entry = privateLiveRooms.get(rawCode);
      if (entry && entry.expiresAt > Date.now()) {
        duelId = entry.duelId;
      } else {
        // Restart-safe DB fallback: look up recent pending rooms persisted in host's orderMap.roomMeta
        const cutoff = new Date(Date.now() - 6 * 60 * 60 * 1000);
        const pendingRooms = await db
          .select({
            duelId: duelsTable.id,
            expiresAt: duelsTable.expiresAt,
            orderMap: duelParticipantsTable.orderMap,
          })
          .from(duelsTable)
          .innerJoin(
            duelParticipantsTable,
            and(
              eq(duelParticipantsTable.duelId, duelsTable.id),
              eq(duelParticipantsTable.studentId, duelsTable.challengerId),
            ),
          )
          .where(
            and(
              eq(duelsTable.status, "pending"),
              gte(duelsTable.createdAt, cutoff),
              or(sql`${duelsTable.expiresAt} IS NULL`, gt(duelsTable.expiresAt, new Date())),
            ),
          )
          .orderBy(desc(duelsTable.createdAt))
          .limit(50);

        const matched = pendingRooms.find((r) => r.orderMap?.roomMeta?.roomCode === rawCode);
        if (matched) {
          duelId = matched.duelId;
          privateLiveRooms.set(rawCode, {
            duelId: matched.duelId,
            expiresAt: matched.expiresAt?.getTime() ?? Date.now() + 30 * 60 * 1000,
          });
        }
      }
    }
    if (!duelId && Number.isInteger(rawRoomId) && rawRoomId > 0) {
      duelId = rawRoomId;
    }

    if (!duelId) {
      res.status(404).json({ error: "كود الغرفة غير صحيح أو انتهت مدته — اطلب من صاحبك يعمل غرفة جديدة." });
      return;
    }

    const [duel] = await db.select().from(duelsTable).where(eq(duelsTable.id, duelId)).limit(1);

    // Seamless auto-routing: if the 4-digit code belongs to a Group Battle Royale room, join it cleanly!
    if (duel && duel.mode === "group_battle") {
      if (duel.status === "cancelled" || duel.status === "expired") {
        res.status(410).json({ error: "غرفة البطولة الجماعية دي انتهت أو اتلغت." });
        return;
      }
      if (duel.expiresAt && duel.expiresAt.getTime() < Date.now() && duel.status === "pending") {
        res.status(410).json({ error: "انتهت مدة انتظار غرفة البطولة — اعمل غرفة جديدة." });
        return;
      }
      if (duel.track !== track) {
        res.status(403).json({ error: "لازم تكونوا في نفس المسار (عربي أو لغات) عشان تدخلوا البطولة سوا." });
        return;
      }

      const meta = await resolveGroupBattleMeta(duel);

      const existingParticipants = await db
        .select({ studentId: duelParticipantsTable.studentId })
        .from(duelParticipantsTable)
        .where(eq(duelParticipantsTable.duelId, duel.id));

      const alreadyIn = existingParticipants.some((p) => p.studentId === student.id);
      if (!alreadyIn) {
        if (duel.status !== "pending") {
          res.status(409).json({ error: "البطولة بدأت بالفعل — ادخل في الجولة الجاية!" });
          return;
        }
        if (existingParticipants.length >= meta.maxPlayers) {
          res.status(409).json({ error: `الغرفة وصلت للحد الأقصى (${meta.maxPlayers} طالب).` });
          return;
        }
        const orderMap = buildOrderMap(duel.questionSnapshot);
        orderMap.questionOrder = Array.from({ length: duel.questionSnapshot.length }, (_, i) => i);
        await db
          .insert(duelParticipantsTable)
          .values({
            duelId: duel.id,
            studentId: student.id,
            orderMap,
          })
          .onConflictDoNothing();

        const notifyIds = [...existingParticipants.map((p) => p.studentId), student.id];
        emitDuelEventToStudents(notifyIds, {
          type: "duel:lobby_update",
          payload: { isGroupBattle: true, duelId: duel.id, playerCount: existingParticipants.length + 1 },
        });
      }

      res.json({
        isGroupBattle: true,
        duelId: duel.id,
        roomCode: meta.roomCode,
        scopeLabel: meta.scopeLabel,
        totalQuestions: duel.totalQuestions,
        perQuestionSec: meta.perQuestionSec,
        isHost: duel.challengerId === student.id,
      });
      return;
    }

    if (!duel || duel.status !== "pending" || duel.opponentId !== null) {
      res.status(409).json({ error: "الغرفة دي بدأت بالفعل أو اتقفلت." });
      return;
    }
    if (duel.expiresAt && duel.expiresAt.getTime() < Date.now()) {
      res.status(410).json({ error: "انتهت مدة الغرفة — اطلب من صاحبك يعمل غرفة جديدة." });
      return;
    }
    if (duel.challengerId === student.id) {
      res.status(400).json({ error: "دي غرفتك أنت! ابعت الكود أو الرابط لصاحبك عشان يدخل." });
      return;
    }
    if (duel.track !== track) {
      res.status(403).json({ error: "لازم تكونوا في نفس المسار (عربي أو لغات) عشان تلعبوا مع بعض." });
      return;
    }

    // Strict Both-Players-Present check: host must be actively online (WS or polling room within last 30s)
    const hostLastSeen = roomHostLastSeen.get(duel.id) ?? 0;
    const hostIsPresent =
      isStudentOnlineInDuels(duel.challengerId) || Date.now() - hostLastSeen <= 30_000;
    if (!hostIsPresent) {
      res.status(409).json({
        error: "صاحبك لسه مش فاتح الغرفة دلوقتي — أول ما يكون موجود على الشاشة ادخل تاني وهتبدأ فورًا!",
        code: "HOST_NOT_PRESENT",
      });
      return;
    }

    const busyRoomMap = await getActiveChallengeStateForStudents([duel.challengerId, student.id], duel.id);
    if (busyRoomMap.has(duel.challengerId)) {
      const activeInfo = busyRoomMap.get(duel.challengerId)!;
      res.status(409).json({
        error: `صاحبك دخل ${activeInfo.modeLabel} دلوقتي — استناه يخلّص جولته الأول وجرّب تدخل تاني!`,
        code: "CHALLENGER_BUSY",
      });
      return;
    }
    if (busyRoomMap.has(student.id)) {
      const activeInfo = busyRoomMap.get(student.id)!;
      res.status(409).json({
        error: `إنت في ${activeInfo.modeLabel} دلوقتي — خلّص جولتك الأول!`,
        code: "SELF_BUSY",
      });
      return;
    }

    const now = new Date();
    const matchStartsAt = new Date(now.getTime() + LIVE_MATCH_COUNTDOWN_MS);
    const [updated] = await db
      .update(duelsTable)
      .set({
        opponentId: student.id,
        status: "active",
        startedAt: matchStartsAt,
        expiresAt: new Date(matchStartsAt.getTime() + 10 * 60 * 1000),
        updatedAt: now,
      })
      .where(and(eq(duelsTable.id, duel.id), eq(duelsTable.status, "pending"), sql`${duelsTable.opponentId} IS NULL`))
      .returning();

    if (!updated) {
      res.status(409).json({ error: "حد تاني دخل الغرفة قبلك بلحظة." });
      return;
    }

    // Consume room code
    if (rawCode.length === 4) privateLiveRooms.delete(rawCode);
    roomHostLastSeen.delete(duel.id);

    // Copy host's chosen perQuestionSec so both players share the exact same timer
    const [hostPartRow] = await db
      .select({ orderMap: duelParticipantsTable.orderMap })
      .from(duelParticipantsTable)
      .where(and(eq(duelParticipantsTable.duelId, duel.id), eq(duelParticipantsTable.studentId, duel.challengerId)))
      .limit(1);
    const roomPerQuestionSec = getParticipantPerQuestionSec(hostPartRow?.orderMap, 25);
    const oppOrderMap = buildOrderMap(duel.questionSnapshot);
    oppOrderMap.roomMeta = {
      ...(hostPartRow?.orderMap?.roomMeta ?? {}),
      perQuestionSec: roomPerQuestionSec,
    };

    // Insert joining student & start both players' question clock at exact synchronized matchStartsAt
    await db.insert(duelParticipantsTable).values({
      duelId: duel.id,
      studentId: student.id,
      orderMap: oppOrderMap,
      questionStartedAt: matchStartsAt,
    });

    await db
      .update(duelParticipantsTable)
      .set({ questionStartedAt: matchStartsAt, updatedAt: now })
      .where(
        and(
          eq(duelParticipantsTable.duelId, duel.id),
          eq(duelParticipantsTable.studentId, duel.challengerId),
        ),
      );

    emitDuelEventToStudents([duel.challengerId, student.id], {
      type: "duel:started",
      payload: { duelId: duel.id, startsAt: matchStartsAt.toISOString() },
    });

    void sendDuelNotification(
      duel.challengerId,
      "صاحبك دخل الغرفة!",
      `${student.name} دخل الغرفة الخاصة وبدأت المبارزة في ${duel.lesson}`,
      "duel_started",
    );

    res.json({
      duelId: duel.id,
      started: true,
    });
  } catch (err) {
    next(err);
  }
});

// ── 4c. Group Battle Royale / Kahoot Live (3 to 30+ Students Simultaneously) ─
async function buildGroupStandings(duelId: number, myStudentId: number, hostStudentId: number) {
  const rows = await db
    .select({
      participantId: duelParticipantsTable.id,
      studentId: duelParticipantsTable.studentId,
      name: studentsTable.name,
      avatarUrl: studentsTable.avatarUrl,
      score: duelParticipantsTable.score,
      correctCount: duelParticipantsTable.correctCount,
      currentIndex: duelParticipantsTable.currentIndex,
      totalTimeMs: duelParticipantsTable.totalTimeMs,
      finishedAt: duelParticipantsTable.finishedAt,
    })
    .from(duelParticipantsTable)
    .innerJoin(studentsTable, eq(duelParticipantsTable.studentId, studentsTable.id))
    .where(eq(duelParticipantsTable.duelId, duelId));

  const sorted = [...rows].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
    if (a.totalTimeMs !== b.totalTimeMs) return a.totalTimeMs - b.totalTimeMs;
    return a.studentId - b.studentId;
  });

  return sorted.map((r, idx) => ({
    rank: idx + 1,
    studentId: r.studentId,
    name: r.name,
    avatarUrl: r.avatarUrl,
    score: r.score,
    correctCount: r.correctCount,
    currentIndex: r.currentIndex,
    totalTimeMs: r.totalTimeMs,
    finished: r.finishedAt !== null,
    isMe: r.studentId === myStudentId,
    isHost: r.studentId === hostStudentId,
  }));
}

async function creditGroupParticipantPointsOnce(
  duel: typeof duelsTable.$inferSelect,
  participantId: number,
  studentId: number,
  score: number,
  hasAnswered: boolean,
  existingOrderMap: DuelParticipantOrderMap,
  now: Date,
) {
  if (existingOrderMap.pointsCredited) return;
  // Never create duel_profiles or leaderboard points for guest_trial accounts
  const [stRow] = await db
    .select({ status: studentsTable.status })
    .from(studentsTable)
    .where(eq(studentsTable.id, studentId))
    .limit(1);
  if (stRow?.status === "guest_trial") return;
  // Atomic DB claim so concurrent finish + finalizeGroupBattleIfReady can NEVER double-credit points!
  const claimed = await db
    .update(duelParticipantsTable)
    .set({
      orderMap: sql`jsonb_set(COALESCE(${duelParticipantsTable.orderMap}, '{}'::jsonb), '{pointsCredited}', 'true'::jsonb, true)`,
      updatedAt: now,
    })
    .where(
      and(
        eq(duelParticipantsTable.id, participantId),
        sql`COALESCE((${duelParticipantsTable.orderMap}->>'pointsCredited')::boolean, false) = false`,
      ),
    )
    .returning({ id: duelParticipantsTable.id });

  if (claimed.length === 0) return;

  const weekKey = getCairoWeekKey(now);
  const todayKey = getCairoDayKey(now);
  const yesterdayKey = getPreviousCairoDayKey(todayKey);

  const profile = await ensureDuelProfile(studentId, duel.subject, duel.track as "ar" | "en");
  let nextStreak = profile.currentStreak;
  let nextLastActiveDate = profile.lastActiveDate;
  if (hasAnswered) {
    if (profile.lastActiveDate !== todayKey) {
      nextStreak = profile.lastActiveDate === yesterdayKey ? profile.currentStreak + 1 : 1;
    }
    nextLastActiveDate = todayKey;
  }
  const baseWeekly = profile.weekKey === weekKey ? profile.weeklyPoints : 0;

  await db
    .update(duelProfilesTable)
    .set({
      totalPoints: sql`${duelProfilesTable.totalPoints} + ${score}`,
      weeklyPoints: baseWeekly + score,
      weekKey,
      currentStreak: nextStreak,
      bestStreak: Math.max(profile.bestStreak, nextStreak),
      lastActiveDate: nextLastActiveDate,
      updatedAt: now,
    })
    .where(eq(duelProfilesTable.id, profile.id));
}

function extractDuelScopeDetails(duel: typeof duelsTable.$inferSelect): {
  scopeDetails: Array<{ unit: string; lessons: string[] }>;
  questionTypesSummary: string;
} {
  const byUnit = new Map<string, Set<string>>();
  const types = new Set<string>();
  const snap = Array.isArray(duel.questionSnapshot) ? duel.questionSnapshot : [];

  for (const q of snap) {
    const u = String(q?.unit || "").trim();
    const l = String(q?.lesson || "").trim();
    if (u || l) {
      const unitKey = u || duel.unit || "المنهج";
      if (!byUnit.has(unitKey)) byUnit.set(unitKey, new Set());
      if (l) byUnit.get(unitKey)!.add(l);
    }
    if (q?.questionType === "mcq") types.add("اختياري");
    else if (q?.questionType === "true_false") types.add("صح وغلط");
    else if (q?.questionType === "matching") types.add("توصيل");
  }

  let scopeDetails: Array<{ unit: string; lessons: string[] }> = Array.from(byUnit.entries())
    .sort((a, b) => parseUnitSortOrder(a[0]) - parseUnitSortOrder(b[0]))
    .map(([unit, lessonSet]) => ({
      unit,
      lessons: Array.from(lessonSet).sort((a, b) => parseLessonSortOrder(a) - parseLessonSortOrder(b)),
    }));

  if (scopeDetails.length === 0) {
    scopeDetails = [{ unit: duel.unit || "المنهج", lessons: duel.lesson ? [duel.lesson] : [] }];
  }

  const orderedTypes = ["اختياري", "صح وغلط", "توصيل"].filter((t) => types.has(t));
  const questionTypesSummary = orderedTypes.length > 0 ? orderedTypes.join(" + ") : "أسئلة متنوعة";

  return { scopeDetails, questionTypesSummary };
}

async function resolveGroupBattleMeta(duel: typeof duelsTable.$inferSelect) {
  const cached = groupBattleMeta.get(duel.id);
  if (cached) return cached;
  const [hostRow] = await db
    .select({ orderMap: duelParticipantsTable.orderMap })
    .from(duelParticipantsTable)
    .where(
      and(
        eq(duelParticipantsTable.duelId, duel.id),
        eq(duelParticipantsTable.studentId, duel.challengerId),
      ),
    )
    .limit(1);
  const rm = hostRow?.orderMap?.roomMeta;
  const resolved = {
    roomCode: rm?.roomCode || String(1000 + (duel.id % 9000)),
    perQuestionSec: rm?.perQuestionSec || 20,
    maxPlayers: rm?.maxPlayers || 30,
    scopeLabel: rm?.scopeLabel || duel.lesson,
    rematchDuelId: rm?.rematchDuelId,
  };
  groupBattleMeta.set(duel.id, resolved);
  return resolved;
}

async function finalizeGroupBattleIfReady(duelId: number, force = false) {
  const [duel] = await db.select().from(duelsTable).where(eq(duelsTable.id, duelId)).limit(1);
  if (!duel || duel.mode !== "group_battle" || duel.status !== "active") return duel ?? null;

  const participants = await db
    .select()
    .from(duelParticipantsTable)
    .where(eq(duelParticipantsTable.duelId, duelId));

  const now = new Date();
  const expired = duel.expiresAt !== null && duel.expiresAt.getTime() <= now.getTime();
  const allFinished = participants.length > 0 && participants.every((p) => p.finishedAt !== null);
  const firstFinishedMs = participants
    .map((p) => (p.finishedAt ? new Date(p.finishedAt).getTime() : null))
    .filter((t): t is number => t !== null)
    .sort((a, b) => a - b)[0];
  // If at least 1 player finished and >2 minutes passed, finalize so stalled players never hold the room hostage
  const stalledGraceElapsed = typeof firstFinishedMs === "number" && now.getTime() - firstFinishedMs >= 120_000;

  if (!force && !expired && !allFinished && !stalledGraceElapsed) return duel;

  const sorted = [...participants].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
    return a.totalTimeMs - b.totalTimeMs;
  });
  const winnerId = sorted[0] && sorted[0].score > 0 ? sorted[0].studentId : null;

  const transitioned = await db
    .update(duelsTable)
    .set({
      status: "completed",
      winnerId,
      finishedAt: now,
      updatedAt: now,
    })
    .where(and(eq(duelsTable.id, duelId), eq(duelsTable.status, "active")))
    .returning({ id: duelsTable.id });

  if (transitioned.length === 0) return duel;

  for (const p of participants) {
    const won = winnerId !== null && p.studentId === winnerId;
    await db
      .update(duelParticipantsTable)
      .set({
        isWinner: won,
        finishedAt: p.finishedAt ?? now,
        updatedAt: now,
      })
      .where(eq(duelParticipantsTable.id, p.id));

    // Credit points/streak if not already credited when they finished their last question
    await creditGroupParticipantPointsOnce(duel, p.id, p.studentId, p.score, p.currentIndex > 0, p.orderMap, now);

    if (won) {
      const [winSt] = await db
        .select({ status: studentsTable.status })
        .from(studentsTable)
        .where(eq(studentsTable.id, p.studentId))
        .limit(1);
      if (winSt?.status !== "guest_trial") {
        const profile = await ensureDuelProfile(p.studentId, duel.subject, duel.track as "ar" | "en");
        await db
          .update(duelProfilesTable)
          .set({ wins: profile.wins + 1, updatedAt: now })
          .where(eq(duelProfilesTable.id, profile.id));
      }
    }
  }

  emitDuelEventToStudents(
    participants.map((p) => p.studentId),
    {
      type: "duel:finished",
      payload: { isGroupBattle: true, duelId, winnerId },
    },
  );

  return { ...duel, status: "completed", winnerId, finishedAt: now };
}

router.post("/learning/duels/group/create", requireStudent, requireDuelsAccess, async (req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    if (student.status === "guest_trial") {
      res.status(403).json({ error: "إنشاء الغرف متاح للمشتركين في المنصة فقط." });
      return;
    }
    const track = getStudentTrack(student);
    const subject = normalizeSubjectForTrack(String(req.body?.subject || ""), track);
    const unit = String(req.body?.unit || "").trim();
    const lesson = String(req.body?.lesson || "").trim();
    const selectedUnits: string[] = Array.isArray(req.body?.selectedUnits)
      ? req.body.selectedUnits.map((u: unknown) => String(u || "").trim()).filter(Boolean)
      : [];
    const selectedLessons: Array<{ unit: string; lesson: string }> = Array.isArray(req.body?.selectedLessons)
      ? req.body.selectedLessons
          .map((item: any) => ({
            unit: String(item?.unit || "").trim(),
            lesson: String(item?.lesson || "").trim(),
          }))
          .filter((item: { unit: string; lesson: string }) => item.unit && item.lesson)
      : [];

    const hasMultiScope = selectedUnits.length > 0 || selectedLessons.length > 0;
    if (!hasMultiScope && (!unit || !lesson)) {
      res.status(400).json({ error: "اختار وحدة أو درس واحد على الأقل عشان تعمل البطولة الجماعية." });
      return;
    }

    const questionCount = parseRequestedQuestionCount(req.body?.questionCount, DUEL_QUESTION_COUNT);
    const questionFilter = parseQuestionFilter(req.body?.questionFilter);
    const perQuestionSec = parsePerQuestionSec(req.body?.perQuestionSec, 20);
    const rawMax = Number(req.body?.maxPlayers);
    const maxPlayers = Number.isFinite(rawMax) ? Math.max(3, Math.min(40, Math.round(rawMax))) : 30;

    let questions: DuelQuestionSnapshotItem[] = [];
    let storedUnit = unit;
    let storedLesson = lesson;
    let scopeLabel = lesson;

    if (hasMultiScope) {
      questions = await selectDuelQuestionsMultiScope(
        student,
        subject,
        selectedUnits,
        selectedLessons,
        questionCount,
        questionFilter,
      );
      const summary = summarizeRoomScope(selectedUnits, selectedLessons, unit, lesson);
      storedUnit = summary.unitLabel;
      storedLesson = summary.lessonLabel;
      scopeLabel = summary.lessonLabel;
    } else {
      questions = await selectDuelQuestions(student, subject, unit, lesson, questionCount, questionFilter);
      scopeLabel = lesson;
    }

    if (questions.length < 3) {
      res.status(400).json({ error: "مفيش أسئلة كافية في النطاق اللي اخترته — جرّب تختار دروس أو وحدات أكتر." });
      return;
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + 30 * 60 * 1000);

    const [duel] = await db
      .insert(duelsTable)
      .values({
        subject,
        track,
        unit: storedUnit,
        lesson: storedLesson,
        mode: "group_battle",
        status: "pending",
        challengerId: student.id,
        opponentId: null,
        totalQuestions: questions.length,
        questionSnapshot: questions,
        expiresAt,
      })
      .returning();

    const roomCode = allocateRoomCode(duel.id, expiresAt.getTime());
    const hostOrderMap = buildOrderMap(questions);
    hostOrderMap.questionOrder = Array.from({ length: questions.length }, (_, i) => i);
    hostOrderMap.roomMeta = { roomCode, perQuestionSec, maxPlayers, scopeLabel };
    await db.insert(duelParticipantsTable).values({
      duelId: duel.id,
      studentId: student.id,
      orderMap: hostOrderMap,
    });

    groupBattleMeta.set(duel.id, { roomCode, perQuestionSec, maxPlayers, scopeLabel });
    roomScopeMeta.set(duel.id, {
      selectedUnits,
      selectedLessons,
      questionFilter,
      questionCount: questions.length,
      scopeLabel,
    });

    res.status(201).json({
      isGroupBattle: true,
      duelId: duel.id,
      roomCode,
      scopeLabel,
      totalQuestions: questions.length,
      perQuestionSec,
      maxPlayers,
      expiresAt: expiresAt.toISOString(),
    });
  } catch (err) {
    next(err);
  }
});

router.post("/learning/duels/group/:id/start", requireStudent, requireDuelsAccess, async (req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    const duelId = Number(req.params.id);
    if (!Number.isInteger(duelId) || duelId <= 0) {
      res.status(400).json({ error: "معرّف الغرفة غير صالح." });
      return;
    }

    const [duel] = await db.select().from(duelsTable).where(eq(duelsTable.id, duelId)).limit(1);
    if (!duel || duel.mode !== "group_battle") {
      res.status(404).json({ error: "غرفة البطولة غير موجودة." });
      return;
    }
    if (duel.challengerId !== student.id) {
      res.status(403).json({ error: "صاحب الغرفة بس هو اللي يقدر يبدأ البطولة." });
      return;
    }
    if (duel.status !== "pending") {
      res.json({ duelId: duel.id, status: duel.status, startsAt: duel.startedAt?.toISOString() ?? null });
      return;
    }

    const participants = await db
      .select({ studentId: duelParticipantsTable.studentId })
      .from(duelParticipantsTable)
      .where(eq(duelParticipantsTable.duelId, duel.id));

    if (participants.length < 2) {
      res.status(400).json({ error: "لازم يكون في الغرفة على الأقل طالبين قبل ما تبدأ البطولة!" });
      return;
    }

    const now = new Date();
    const matchStartsAt = new Date(now.getTime() + LIVE_MATCH_COUNTDOWN_MS);
    const meta = await resolveGroupBattleMeta(duel);
    const maxDurationMs = Math.max(10 * 60 * 1000, duel.totalQuestions * ((meta.perQuestionSec ?? 20) + 12) * 1000);
    const activeExpiresAt = new Date(matchStartsAt.getTime() + maxDurationMs);

    await db
      .update(duelsTable)
      .set({
        status: "active",
        startedAt: matchStartsAt,
        expiresAt: activeExpiresAt,
        updatedAt: now,
      })
      .where(eq(duelsTable.id, duel.id));

    await db
      .update(duelParticipantsTable)
      .set({ questionStartedAt: matchStartsAt, updatedAt: now })
      .where(eq(duelParticipantsTable.duelId, duel.id));

    emitDuelEventToStudents(
      participants.map((p) => p.studentId),
      {
        type: "duel:started",
        payload: { isGroupBattle: true, duelId: duel.id, startsAt: matchStartsAt.toISOString() },
      },
    );

    res.json({
      duelId: duel.id,
      status: "active",
      startsAt: matchStartsAt.toISOString(),
    });
  } catch (err) {
    next(err);
  }
});

router.post("/learning/duels/group/:id/cancel", requireStudent, requireDuelsAccess, async (req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    const duelId = Number(req.params.id);
    const [duel] = await db.select().from(duelsTable).where(eq(duelsTable.id, duelId)).limit(1);
    if (!duel || duel.mode !== "group_battle" || duel.challengerId !== student.id) {
      res.status(404).json({ error: "الغرفة غير موجودة." });
      return;
    }
    if (duel.status === "pending") {
      await db
        .update(duelsTable)
        .set({ status: "cancelled", updatedAt: new Date() })
        .where(eq(duelsTable.id, duel.id));
      const participants = await db
        .select({ studentId: duelParticipantsTable.studentId })
        .from(duelParticipantsTable)
        .where(eq(duelParticipantsTable.duelId, duel.id));
      const guestIds = participants.map((p) => p.studentId).filter((id) => id !== student.id);
      if (guestIds.length > 0) {
        emitDuelEventToStudents(guestIds, {
          type: "duel:declined",
          payload: { isGroupBattle: true, duelId: duel.id },
        });
      }
      const meta = groupBattleMeta.get(duel.id);
      if (meta?.roomCode) privateLiveRooms.delete(meta.roomCode);
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// 1-Click Rematch for Group Battle Royale: Host launches a fresh round with fresh questions and auto-enrolls all participants!
router.post("/learning/duels/group/:id/rematch", requireStudent, requireDuelsAccess, async (req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    const prevDuelId = Number(req.params.id);
    if (!Number.isInteger(prevDuelId) || prevDuelId <= 0) {
      res.status(400).json({ error: "معرّف البطولة غير صالح." });
      return;
    }

    const [prevDuel] = await db.select().from(duelsTable).where(eq(duelsTable.id, prevDuelId)).limit(1);
    if (!prevDuel || prevDuel.mode !== "group_battle") {
      res.status(404).json({ error: "غرفة البطولة غير موجودة." });
      return;
    }
    if (prevDuel.challengerId !== student.id) {
      res.status(403).json({ error: "صاحب الغرفة بس هو اللي يقدر يبدأ جولة تانية." });
      return;
    }

    const prevMeta = await resolveGroupBattleMeta(prevDuel);

    // If host already created a rematch for this round, return it idempotently
    if (prevMeta.rematchDuelId) {
      const existingMeta = groupBattleMeta.get(prevMeta.rematchDuelId);
      res.json({
        isGroupBattle: true,
        duelId: prevMeta.rematchDuelId,
        roomCode: existingMeta?.roomCode ?? prevMeta.roomCode,
        scopeLabel: existingMeta?.scopeLabel ?? prevMeta.scopeLabel,
      });
      return;
    }

    const scope = roomScopeMeta.get(prevDuel.id);
    const hasMultiScope = Boolean(scope && (scope.selectedUnits.length > 0 || scope.selectedLessons.length > 0));
    const qCount = scope?.questionCount ?? prevDuel.totalQuestions;
    const qFilter: DuelQuestionFilter = scope?.questionFilter ?? "all";

    const questions = hasMultiScope && scope
      ? await selectDuelQuestionsMultiScope(
          student,
          prevDuel.subject,
          scope.selectedUnits,
          scope.selectedLessons,
          qCount,
          qFilter,
        )
      : await selectDuelQuestions(student, prevDuel.subject, prevDuel.unit, prevDuel.lesson, qCount, qFilter);

    if (questions.length < 3) {
      res.status(400).json({ error: "مفيش أسئلة كافية لفتح جولة تانية في نفس النطاق." });
      return;
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + 30 * 60 * 1000);
    const [newDuel] = await db
      .insert(duelsTable)
      .values({
        subject: prevDuel.subject,
        track: prevDuel.track,
        unit: prevDuel.unit,
        lesson: prevDuel.lesson,
        mode: "group_battle",
        status: "pending",
        challengerId: student.id,
        opponentId: null,
        totalQuestions: questions.length,
        questionSnapshot: questions,
        expiresAt,
      })
      .returning();

    // Auto-enroll ALL participants from the previous round into the new round's lobby!
    const prevParticipants = await db
      .select({ studentId: duelParticipantsTable.studentId })
      .from(duelParticipantsTable)
      .where(eq(duelParticipantsTable.duelId, prevDuel.id));

    const roomCode = allocateRoomCode(newDuel.id, expiresAt.getTime());
    const rawStudentIds = Array.from(new Set([student.id, ...prevParticipants.map((p) => p.studentId)]));
    // Filter out any guest_trial participant who has already used their 3 free trials
    const prevStudentStatuses = await db
      .select({ id: studentsTable.id, status: studentsTable.status })
      .from(studentsTable)
      .where(inArray(studentsTable.id, rawStudentIds));
    const statusMap = new Map(prevStudentStatuses.map((s) => [s.id, s.status]));
    const uniqueStudentIds: number[] = [];
    for (const sId of rawStudentIds) {
      if (statusMap.get(sId) === "guest_trial") {
        const [{ cnt }] = await db
          .select({ cnt: sql<number>`count(*)::int` })
          .from(duelParticipantsTable)
          .where(eq(duelParticipantsTable.studentId, sId));
        if ((cnt ?? 0) >= GUEST_TRIAL_MAX_ROUNDS) continue;
      }
      uniqueStudentIds.push(sId);
    }
    for (const sId of uniqueStudentIds) {
      const orderMap = buildOrderMap(questions);
      orderMap.questionOrder = Array.from({ length: questions.length }, (_, i) => i);
      if (sId === student.id) {
        orderMap.roomMeta = {
          roomCode,
          perQuestionSec: prevMeta.perQuestionSec,
          maxPlayers: prevMeta.maxPlayers,
          scopeLabel: prevMeta.scopeLabel,
        };
      }
      await db
        .insert(duelParticipantsTable)
        .values({
          duelId: newDuel.id,
          studentId: sId,
          orderMap,
        })
        .onConflictDoNothing();
    }

    groupBattleMeta.set(newDuel.id, {
      roomCode,
      perQuestionSec: prevMeta.perQuestionSec,
      maxPlayers: prevMeta.maxPlayers,
      scopeLabel: prevMeta.scopeLabel,
    });
    groupBattleMeta.set(prevDuel.id, { ...prevMeta, rematchDuelId: newDuel.id });
    // Persist rematchDuelId onto prevDuel's host orderMap.roomMeta as well
    await db
      .update(duelParticipantsTable)
      .set({
        orderMap: sql`jsonb_set(COALESCE(${duelParticipantsTable.orderMap}, '{}'::jsonb), '{roomMeta,rematchDuelId}', to_jsonb(${newDuel.id}::int), true)`,
        updatedAt: now,
      })
      .where(
        and(
          eq(duelParticipantsTable.duelId, prevDuel.id),
          eq(duelParticipantsTable.studentId, prevDuel.challengerId),
        ),
      );
    if (scope) {
      roomScopeMeta.set(newDuel.id, { ...scope, questionCount: questions.length });
    }

    emitDuelEventToStudents(uniqueStudentIds, {
      type: "duel:lobby_update",
      payload: {
        isGroupBattle: true,
        duelId: prevDuel.id,
        rematchDuelId: newDuel.id,
        roomCode,
      },
    });

    res.status(201).json({
      isGroupBattle: true,
      duelId: newDuel.id,
      roomCode,
      scopeLabel: prevMeta.scopeLabel,
      totalQuestions: questions.length,
      perQuestionSec: prevMeta.perQuestionSec,
      playerCount: uniqueStudentIds.length,
    });
  } catch (err) {
    next(err);
  }
});

// 1-Click Rematch for 1v1 Rooms & Direct Challenges (works for both single-lesson & multi-scope rooms!)
router.post("/learning/duels/:id/rematch", requireStudent, requireDuelsAccess, async (req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    const prevDuelId = Number(req.params.id);
    if (!Number.isInteger(prevDuelId) || prevDuelId <= 0) {
      res.status(400).json({ error: "معرّف المبارزة غير صالح." });
      return;
    }

    const [prevDuel] = await db.select().from(duelsTable).where(eq(duelsTable.id, prevDuelId)).limit(1);
    if (!prevDuel || (prevDuel.mode !== "live_1v1" && prevDuel.mode !== "deferred")) {
      res.status(404).json({ error: "المبارزة غير موجودة." });
      return;
    }
    if (prevDuel.challengerId !== student.id && prevDuel.opponentId !== student.id) {
      res.status(403).json({ error: "أنت مش طرف في المبارزة دي." });
      return;
    }
    const opponentId = prevDuel.challengerId === student.id ? prevDuel.opponentId : prevDuel.challengerId;
    if (!opponentId) {
      res.status(400).json({ error: "مفيش منافس في المبارزة دي لفتح جولة تانية." });
      return;
    }

    // Enforce 3-trial limit if opponent is a guest_trial user!
    const [oppStudent] = await db
      .select({ id: studentsTable.id, name: studentsTable.name, status: studentsTable.status, deviceId: studentsTable.deviceId })
      .from(studentsTable)
      .where(eq(studentsTable.id, opponentId))
      .limit(1);
    if (oppStudent?.status === "guest_trial") {
      const used = await countGuestTrialsUsed(oppStudent.id, oppStudent.deviceId ? [oppStudent.deviceId] : []);
      if (used >= GUEST_TRIAL_MAX_ROUNDS) {
        res.status(403).json({
          error: "صاحبك الضيف خلّص الـ 3 تجارب المجانية! يقدر يشترك في المنصة عشان تكملوا تحدّي بدون حدود.",
        });
        return;
      }
    }

    // Do not interrupt opponent if they are already in another active challenge
    const oppBusyMap = await getActiveChallengeStateForStudents([opponentId], prevDuel.id);
    const oppBusy = oppBusyMap.get(opponentId);
    if (oppBusy) {
      res.status(409).json({
        error: `${oppStudent?.name || "صاحبك"} في ${oppBusy.modeLabel} دلوقتي — جرّب تبعتله لما يخلص جولته!`,
        code: "OPPONENT_IN_CHALLENGE",
        activeChallengeLabel: oppBusy.modeLabel,
      });
      return;
    }

    const scope = roomScopeMeta.get(prevDuel.id);
    const hasMultiScope = Boolean(scope && (scope.selectedUnits.length > 0 || scope.selectedLessons.length > 0));
    const qCount = scope?.questionCount ?? prevDuel.totalQuestions;
    const qFilter: DuelQuestionFilter = scope?.questionFilter ?? "all";

    const questions = hasMultiScope && scope
      ? await selectDuelQuestionsMultiScope(
          student,
          prevDuel.subject,
          scope.selectedUnits,
          scope.selectedLessons,
          qCount,
          qFilter,
        )
      : await selectDuelQuestions(student, prevDuel.subject, prevDuel.unit, prevDuel.lesson, qCount, qFilter);

    if (questions.length < 3) {
      res.status(400).json({ error: "مفيش أسئلة كافية لفتح جولة تانية في نفس النطاق." });
      return;
    }

    const now = new Date();
    const matchStartsAt = new Date(now.getTime() + LIVE_MATCH_COUNTDOWN_MS);
    const [newDuel] = await db
      .insert(duelsTable)
      .values({
        mode: "live_1v1",
        subject: prevDuel.subject,
        track: prevDuel.track,
        unit: prevDuel.unit,
        lesson: prevDuel.lesson,
        challengerId: student.id,
        opponentId,
        status: "active",
        totalQuestions: questions.length,
        questionSnapshot: questions,
        startedAt: matchStartsAt,
        expiresAt: new Date(matchStartsAt.getTime() + 10 * 60 * 1000),
      })
      .returning();

    await db.insert(duelParticipantsTable).values([
      {
        duelId: newDuel.id,
        studentId: student.id,
        orderMap: buildOrderMap(questions),
        questionStartedAt: matchStartsAt,
      },
      {
        duelId: newDuel.id,
        studentId: opponentId,
        orderMap: buildOrderMap(questions),
        questionStartedAt: matchStartsAt,
      },
    ]);

    if (scope) {
      roomScopeMeta.set(newDuel.id, { ...scope, questionCount: questions.length });
    }

    emitDuelEventToStudents([student.id, opponentId], {
      type: "duel:started",
      payload: { duelId: newDuel.id, isRematch: true },
    });

    res.status(201).json({
      duelId: newDuel.id,
      status: "active",
      startedAt: matchStartsAt.toISOString(),
    });
  } catch (err) {
    next(err);
  }
});

router.get("/learning/duels/group/:id/state", requireStudent, requireDuelsAccess, async (req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    const duelId = Number(req.params.id);
    if (!Number.isInteger(duelId) || duelId <= 0) {
      res.status(400).json({ error: "معرّف الغرفة غير صالح." });
      return;
    }

    let [duel] = await db.select().from(duelsTable).where(eq(duelsTable.id, duelId)).limit(1);
    if (!duel || duel.mode !== "group_battle") {
      res.status(404).json({ error: "غرفة البطولة غير موجودة." });
      return;
    }

    if (duel.status === "pending" && duel.expiresAt && duel.expiresAt.getTime() <= Date.now()) {
      await db
        .update(duelsTable)
        .set({ status: "expired", updatedAt: new Date() })
        .where(and(eq(duelsTable.id, duel.id), eq(duelsTable.status, "pending")));
      duel = { ...duel, status: "expired" };
    }

    if (duel.status === "active") {
      await finalizeGroupBattleIfReady(duel.id);
      const [refetched] = await db.select().from(duelsTable).where(eq(duelsTable.id, duelId)).limit(1);
      if (refetched) duel = refetched;
    }

    const [meParticipant] = await db
      .select()
      .from(duelParticipantsTable)
      .where(
        and(
          eq(duelParticipantsTable.duelId, duel.id),
          eq(duelParticipantsTable.studentId, student.id),
        ),
      )
      .limit(1);

    if (!meParticipant) {
      res.status(403).json({ error: "أنت مش مشارك في غرفة البطولة دي." });
      return;
    }

    const meta = await resolveGroupBattleMeta(duel);

    const standings = await buildGroupStandings(duel.id, student.id, duel.challengerId);
    const questions =
      duel.status === "pending"
        ? []
        : sanitizeQuestionsForParticipant(duel.questionSnapshot, meParticipant.orderMap);

    let myReview: Array<{
      displayIndex: number;
      prompt: string;
      isCorrect: boolean;
      yourAnswerText: string;
      correctAnswerText: string;
      explanation: string | null;
    }> = [];

    if (meParticipant.finishedAt !== null) {
      const myAnswers = await db
        .select()
        .from(duelAnswersTable)
        .where(
          and(
            eq(duelAnswersTable.duelId, duel.id),
            eq(duelAnswersTable.studentId, student.id),
          ),
        )
        .orderBy(asc(duelAnswersTable.displayIndex));

      myReview = myAnswers.map((ans) => {
        const q = duel.questionSnapshot[ans.questionIndex];
        let yourAnswerText = "انتهى الوقت بدون إجابة";
        let correctAnswerText = "—";
        if (q?.questionType === "matching" && q.matchingPairs) {
          correctAnswerText = q.matchingPairs.map((pair) => `${pair.left} ← ${pair.right}`).join(" | ");
          const canonical = ans.submittedAnswer?.matchingCanonical ?? ans.submittedAnswer?.matchingSelection;
          if (Array.isArray(canonical) && canonical.length === q.matchingPairs.length) {
            yourAnswerText = q.matchingPairs
              .map((pair, idx) => `${pair.left} ← ${q.matchingPairs?.[canonical[idx]]?.right ?? "؟"}`)
              .join(" | ");
          }
        } else {
          const yourIdx = ans.submittedAnswer?.selectedCanonicalIndex;
          if (typeof yourIdx === "number" && yourIdx >= 0 && q?.options?.[yourIdx]) {
            yourAnswerText = q.options[yourIdx];
          }
          if (q && typeof q.correctIndex === "number" && q.options?.[q.correctIndex]) {
            correctAnswerText = q.options[q.correctIndex];
          }
        }
        return {
          displayIndex: ans.displayIndex,
          prompt: q?.prompt ?? "",
          isCorrect: ans.isCorrect,
          yourAnswerText,
          correctAnswerText,
          explanation: q?.explanation ?? null,
        };
      });
    }

    let safeRematchDuelId: number | null = meta.rematchDuelId ?? null;
    if (safeRematchDuelId) {
      const [inRematch] = await db
        .select({ id: duelParticipantsTable.id })
        .from(duelParticipantsTable)
        .where(
          and(
            eq(duelParticipantsTable.duelId, safeRematchDuelId),
            eq(duelParticipantsTable.studentId, student.id),
          ),
        )
        .limit(1);
      if (!inRematch) safeRematchDuelId = null;
    }

    const { scopeDetails, questionTypesSummary } = extractDuelScopeDetails(duel);

    res.json({
      duelId: duel.id,
      status: duel.status,
      roomCode: meta.roomCode,
      scopeLabel: meta.scopeLabel,
      scopeDetails,
      questionTypesSummary,
      subject: duel.subject,
      track: duel.track,
      unit: duel.unit,
      lesson: duel.lesson,
      totalQuestions: duel.totalQuestions,
      perQuestionSec: meta.perQuestionSec,
      maxPlayers: meta.maxPlayers,
      startedAt: duel.startedAt?.toISOString() ?? null,
      serverNow: new Date().toISOString(),
      isHost: duel.challengerId === student.id,
      hostStudentId: duel.challengerId,
      winnerId: duel.winnerId,
      rematchDuelId: safeRematchDuelId,
      me: {
        studentId: student.id,
        currentIndex: meParticipant.currentIndex,
        score: meParticipant.score,
        correctCount: meParticipant.correctCount,
        totalTimeMs: meParticipant.totalTimeMs,
        finished: meParticipant.finishedAt !== null,
        questionStartedAt: meParticipant.questionStartedAt?.toISOString() ?? null,
      },
      standings,
      questions,
      myReview,
    });
  } catch (err) {
    next(err);
  }
});

router.post("/learning/duels/group/:id/answer", requireStudent, requireDuelsAccess, async (req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    const rate = checkAnswerRateLimit(student.id);
    if (!rate.allowed) {
      res.status(429).json({
        error: "سرعة إرسال الإجابات غير طبيعية، يرجى الانتظار لحظة.",
        retryAfterMs: rate.retryAfterMs,
      });
      return;
    }
    const duelId = Number(req.params.id);
    const displayIndex = Number(req.body?.displayIndex);
    const timedOut = Boolean(req.body?.timedOut);

    if (!Number.isInteger(duelId) || duelId <= 0 || !Number.isInteger(displayIndex) || displayIndex < 0) {
      res.status(400).json({ error: "بيانات الإجابة غير صالحة." });
      return;
    }

    const [duel] = await db.select().from(duelsTable).where(eq(duelsTable.id, duelId)).limit(1);
    if (!duel || duel.mode !== "group_battle" || duel.status !== "active") {
      res.status(400).json({ error: "البطولة غير نشطة حاليًا." });
      return;
    }

    if (duel.startedAt && duel.startedAt.getTime() - Date.now() > 800) {
      res.status(425).json({ error: "العد التنازلي شغّال — استعد!" });
      return;
    }

    const [participant] = await db
      .select()
      .from(duelParticipantsTable)
      .where(
        and(
          eq(duelParticipantsTable.duelId, duel.id),
          eq(duelParticipantsTable.studentId, student.id),
        ),
      )
      .limit(1);

    if (!participant || participant.finishedAt || displayIndex !== participant.currentIndex) {
      res.status(409).json({ error: "تم تسجيل هذا السؤال بالفعل." });
      return;
    }

    const canonicalIdx = participant.orderMap.questionOrder[displayIndex];
    const q = duel.questionSnapshot[canonicalIdx];
    if (!q) {
      res.status(400).json({ error: "السؤال غير موجود." });
      return;
    }

    const now = new Date();
    const meta = await resolveGroupBattleMeta(duel);
    const perQuestionMs = (meta.perQuestionSec ?? 20) * 1000;
    const startedMs = participant.questionStartedAt
      ? new Date(participant.questionStartedAt).getTime()
      : now.getTime();
    const timeMs = Math.max(200, Math.min(perQuestionMs, now.getTime() - startedMs));

    let isCorrect = false;
    const submittedAnswer: DuelSubmittedAnswer = {};

    if (!timedOut) {
      if (q.questionType === "matching" && q.matchingPairs) {
        const selection = Array.isArray(req.body?.matchingSelection)
          ? req.body.matchingSelection.map((n: unknown) => Number(n))
          : [];
        const rightOrder =
          participant.orderMap.matchingRightOrders[displayIndex] ??
          Array.from({ length: q.matchingPairs.length }, (_, i) => i);
        const canonicalChosen = selection.map((dispRightIdx: number) => rightOrder[dispRightIdx] ?? -1);
        submittedAnswer.matchingSelection = selection;
        submittedAnswer.matchingCanonical = canonicalChosen;
        isCorrect =
          selection.length === q.matchingPairs.length &&
          canonicalChosen.every((canonIdx: number, leftIdx: number) => canonIdx === leftIdx);
      } else {
        const selectedDisplayIndex = Number(req.body?.selectedOptionIndex);
        const optOrder =
          participant.orderMap.optionOrders[displayIndex] ??
          Array.from({ length: q.options?.length ?? 0 }, (_, i) => i);
        if (
          !Number.isInteger(selectedDisplayIndex) ||
          selectedDisplayIndex < 0 ||
          selectedDisplayIndex >= optOrder.length
        ) {
          res.status(400).json({ error: "اختار إجابة صحيحة." });
          return;
        }
        const canonicalOptionIndex = optOrder[selectedDisplayIndex];
        submittedAnswer.selectedDisplayIndex = selectedDisplayIndex;
        submittedAnswer.selectedCanonicalIndex = canonicalOptionIndex;
        isCorrect = canonicalOptionIndex === (q.correctIndex ?? 0);
      }
    }

    const safeQbId = typeof q.questionBankId === "number" && q.questionBankId > 0 ? q.questionBankId : null;
    const speedRatio = Math.max(0, 1 - timeMs / Math.max(1000, perQuestionMs));
    const speedBonus = isCorrect ? Math.round(speedRatio * 10) : 0;
    const pointsAwarded = isCorrect ? 15 + speedBonus : 0;

    const inserted = await db
      .insert(duelAnswersTable)
      .values({
        duelId: duel.id,
        studentId: student.id,
        questionBankId: safeQbId,
        questionIndex: canonicalIdx,
        displayIndex,
        submittedAnswer,
        isCorrect,
        isFirstTimeCorrect: isCorrect,
        pointsAwarded,
        speedBonus,
        timeMs,
        answeredAt: now,
      })
      .onConflictDoNothing()
      .returning({ id: duelAnswersTable.id });

    if (inserted.length === 0) {
      res.status(409).json({ error: "تم تسجيل الإجابة مسبقًا." });
      return;
    }

    if (!isCorrect && q.questionType !== "matching" && student.status !== "guest_trial") {
      try {
        await recordSubmissionMistakes({
          studentId: student.id,
          stage: student.grade,
          unit: q.unit ?? duel.unit,
          lesson: q.lesson ?? duel.lesson,
          sourceType: "duel",
          sourceId: duel.id,
          items: [
            {
              questionBankId: safeQbId ?? undefined,
              unit: q.unit ?? duel.unit,
              lesson: q.lesson ?? duel.lesson,
              question: {
                prompt: q.prompt,
                options: q.options ?? [],
                correctIndex: q.correctIndex ?? 0,
                explanation: q.explanation ?? undefined,
                questionType: q.questionType,
              },
              selectedOption: submittedAnswer.selectedCanonicalIndex ?? -1,
              isCorrect: false,
            },
          ],
        });
      } catch {
        // Non-fatal
      }
    }

    const nextIndex = displayIndex + 1;
    const nextCorrect = participant.correctCount + (isCorrect ? 1 : 0);
    const nextScore = participant.score + pointsAwarded;
    const nextTotalTime = participant.totalTimeMs + timeMs;
    const finished = nextIndex >= duel.totalQuestions;

    // Offset next questionStartedAt by 2.6s so the live standings interstitial never steals speed bonus!
    const nextQuestionStartedAt = finished ? participant.questionStartedAt : new Date(now.getTime() + 2600);

    await db
      .update(duelParticipantsTable)
      .set({
        currentIndex: nextIndex,
        correctCount: nextCorrect,
        score: nextScore,
        totalTimeMs: nextTotalTime,
        questionStartedAt: nextQuestionStartedAt,
        finishedAt: finished ? now : null,
        updatedAt: now,
      })
      .where(
        and(
          eq(duelParticipantsTable.id, participant.id),
          eq(duelParticipantsTable.currentIndex, displayIndex),
        ),
      );

    if (finished) {
      // Credit this student's points & streak immediately so a stalled/disconnected player NEVER blocks their points!
      await creditGroupParticipantPointsOnce(duel, participant.id, student.id, nextScore, true, participant.orderMap, now);
      await finalizeGroupBattleIfReady(duel.id);
    }

    const standings = await buildGroupStandings(duel.id, student.id, duel.challengerId);
    const allIds = standings.map((s) => s.studentId);
    emitDuelEventToStudents(allIds, {
      type: "duel:progress",
      payload: { isGroupBattle: true, duelId: duel.id, studentId: student.id, score: nextScore, currentIndex: nextIndex },
    });

    const correctDisplayIndex =
      q.questionType === "matching"
        ? null
        : (participant.orderMap.optionOrders[displayIndex] ?? []).indexOf(q.correctIndex ?? 0);

    res.json({
      isCorrect,
      timedOut,
      pointsAwarded,
      speedBonus,
      correctDisplayIndex,
      explanation: q.explanation ?? null,
      currentIndex: nextIndex,
      score: nextScore,
      correctCount: nextCorrect,
      finished,
      standings,
    });
  } catch (err) {
    next(err);
  }
});

// ── 4b. Online Classmates Now + Waiting Queue + Search by Name (with Busy/Available Status) ──
router.get("/learning/duels/friends", requireStudent, requireDuelsAccess, async (req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    const track = getStudentTrack(student);
    const subject = normalizeSubjectForTrack(String(req.query.subject || ""), track);
    const q = String(req.query.q || "").trim().toLowerCase();
    const onlineIds = getOnlineDuelStudentIds();
    onlineIds.delete(student.id);

    const now = new Date();
    const waitingQueueRows = await db
      .select({
        studentId: duelQueueTable.studentId,
        unit: duelQueueTable.unit,
        lesson: duelQueueTable.lesson,
      })
      .from(duelQueueTable)
      .where(
        and(
          eq(duelQueueTable.subject, subject),
          eq(duelQueueTable.track, track),
          eq(duelQueueTable.status, "waiting"),
          gt(duelQueueTable.expiresAt, now),
          ne(duelQueueTable.studentId, student.id),
        ),
      )
      .limit(30);

    const waitingLessonByStudent = new Map<number, { unit: string; lesson: string }>();
    for (const w of waitingQueueRows) {
      if (!waitingLessonByStudent.has(w.studentId)) {
        waitingLessonByStudent.set(w.studentId, { unit: w.unit, lesson: w.lesson });
      }
    }

    let candidates: Array<{
      id: number;
      name: string;
      avatarUrl: string | null;
      grade: string | null;
      academicTrack: string | null;
      languageTrack: string | null;
      schoolType: string | null;
      status: string;
      accessCode: string | null;
    }> = [];

    if (q.length < 2) {
      // Combine WS-online peers + waiting-queue peers in the same track
      const combinedIds = Array.from(
        new Set<number>([...Array.from(onlineIds), ...Array.from(waitingLessonByStudent.keys())]),
      ).slice(0, 40);

      if (combinedIds.length > 0) {
        candidates = await db
          .select({
            id: studentsTable.id,
            name: studentsTable.name,
            avatarUrl: studentsTable.avatarUrl,
            grade: studentsTable.grade,
            academicTrack: studentsTable.academicTrack,
            languageTrack: studentsTable.languageTrack,
            schoolType: studentsTable.schoolType,
            status: studentsTable.status,
            accessCode: studentsTable.accessCode,
          })
          .from(studentsTable)
          .where(and(eq(studentsTable.status, "approved"), inArray(studentsTable.id, combinedIds)));
      }
    } else {
      candidates = await db
        .select({
          id: studentsTable.id,
          name: studentsTable.name,
          avatarUrl: studentsTable.avatarUrl,
          grade: studentsTable.grade,
          academicTrack: studentsTable.academicTrack,
          languageTrack: studentsTable.languageTrack,
          schoolType: studentsTable.schoolType,
          status: studentsTable.status,
          accessCode: studentsTable.accessCode,
        })
        .from(studentsTable)
        .where(
          and(
            eq(studentsTable.status, "approved"),
            ne(studentsTable.id, student.id),
            sql`lower(${studentsTable.name}) LIKE ${`%${q}%`}`,
          ),
        )
        .limit(30);
    }

    const sameTrackRaw = candidates.filter((c) => getStudentTrack(c) === track);
    const sameTrackIds = sameTrackRaw.map((c) => c.id);

    const [profs, busyMap] = await Promise.all([
      sameTrackIds.length > 0
        ? db
            .select({
              studentId: duelProfilesTable.studentId,
              wins: duelProfilesTable.wins,
              totalPoints: duelProfilesTable.totalPoints,
            })
            .from(duelProfilesTable)
            .where(
              and(
                inArray(duelProfilesTable.studentId, sameTrackIds),
                eq(duelProfilesTable.subject, subject),
                eq(duelProfilesTable.track, track),
              ),
            )
        : Promise.resolve([]),
      sameTrackIds.length > 0
        ? getActiveChallengeStateForStudents(sameTrackIds)
        : Promise.resolve(new Map<number, { duelId: number; mode: string; modeLabel: string }>()),
    ]);

    const profileMap = new Map(profs.map((p) => [p.studentId, p]));

    const enriched = sameTrackRaw
      .map((c) => {
        const isDemo = String(c.accessCode || "").startsWith("DUEL-DEMO-");
        const isOnline = onlineIds.has(c.id) || waitingLessonByStudent.has(c.id) || isDemo;
        const busyInfo = isDemo ? undefined : busyMap.get(c.id);
        const prof = profileMap.get(c.id);
        const waitInfo = waitingLessonByStudent.get(c.id) || null;
        return {
          studentId: c.id,
          name: c.name,
          avatarUrl: c.avatarUrl,
          wins: prof?.wins ?? 0,
          totalPoints: prof?.totalPoints ?? 0,
          isOnline,
          inActiveChallenge: Boolean(busyInfo),
          activeChallengeLabel: busyInfo?.modeLabel ?? null,
          spectatableDuelId: busyInfo?.mode === "live_1v1" ? busyInfo.duelId : null,
          waitingUnit: waitInfo?.unit ?? null,
          waitingLesson: waitInfo?.lesson ?? null,
          isDemoOpponent: isDemo,
        };
      })
      // Available & real online students first, then busy online students, then offline search results
      .sort((a, b) => {
        const scoreA = (a.isOnline ? 4 : 0) + (a.isOnline && !a.inActiveChallenge ? 2 : 0) + (a.waitingLesson ? 1 : 0);
        const scoreB = (b.isOnline ? 4 : 0) + (b.isOnline && !b.inActiveChallenge ? 2 : 0) + (b.waitingLesson ? 1 : 0);
        return scoreB - scoreA || b.totalPoints - a.totalPoints;
      })
      .slice(0, 16);

    const onlineCount = enriched.filter((c) => c.isOnline).length;
    const availableCount = enriched.filter((c) => c.isOnline && !c.inActiveChallenge).length;

    res.json({
      onlineCount,
      availableCount,
      friends: enriched,
    });
  } catch (err) {
    next(err);
  }
});

// ── 4c. Schedule a Live 1v1 Match at an Agreed Time (6h Room + Notification) ─
router.post("/learning/duels/room/schedule", requireStudent, requireDuelsAccess, async (req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    const track = getStudentTrack(student);
    const subject = normalizeSubjectForTrack(String(req.body?.subject || ""), track);
    const unit = String(req.body?.unit || "").trim();
    const lesson = String(req.body?.lesson || "").trim();
    const scheduledTimeLabel = String(req.body?.scheduledTimeLabel || "").trim() || "بعد شوية";
    const friendStudentId = Number(req.body?.friendStudentId) || 0;
    const questionCount = parseRequestedQuestionCount(req.body?.questionCount, DUEL_QUESTION_COUNT);
    const questionFilter = parseQuestionFilter(req.body?.questionFilter);
    const perQuestionSec = parsePerQuestionSec(req.body?.perQuestionSec, 25);

    if (!unit || !lesson) {
      res.status(400).json({ error: "اختار الوحدة والدرس الأول." });
      return;
    }

    const questions = await selectDuelQuestions(student, subject, unit, lesson, questionCount, questionFilter);
    if (questions.length < 3) {
      res.status(400).json({ error: "لا توجد أسئلة كافية لهذا الدرس حاليًا." });
      return;
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + 6 * 60 * 60 * 1000); // stays valid for 6 hours

    const [duel] = await db
      .insert(duelsTable)
      .values({
        mode: "live_1v1",
        subject,
        track,
        unit,
        lesson,
        challengerId: student.id,
        opponentId: null,
        status: "pending",
        totalQuestions: questions.length,
        questionSnapshot: questions,
        startedAt: null,
        expiresAt,
      })
      .returning();

    const roomCode = allocateRoomCode(duel.id, expiresAt.getTime());
    const schedOrderMap = buildOrderMap(questions);
    schedOrderMap.roomMeta = { roomCode, scopeLabel: lesson };
    await db.insert(duelParticipantsTable).values({
      duelId: duel.id,
      studentId: student.id,
      orderMap: schedOrderMap,
      questionStartedAt: null,
    });

    roomHostLastSeen.set(duel.id, Date.now());
    roomScopeMeta.set(duel.id, {
      selectedUnits: [],
      selectedLessons: [],
      questionFilter,
      questionCount: questions.length,
      scopeLabel: lesson,
    });

    let notifiedFriendName: string | null = null;
    if (friendStudentId > 0 && friendStudentId !== student.id) {
      const [friend] = await db
        .select()
        .from(studentsTable)
        .where(eq(studentsTable.id, friendStudentId))
        .limit(1);
      if (friend && friend.status === "approved" && getStudentTrack(friend) === track) {
        notifiedFriendName = friend.name;
        await sendDuelNotification(
          friend.id,
          `دعوة ميعاد مبارزة من ${student.name}`,
          `${student.name} بيدعوك لمبارزة لايف على "${lesson}" (${scheduledTimeLabel}) — كود الغرفة: ${roomCode}. ادخل ساحة الألعاب واكتب الكود في الميعاد!`,
          "duel_schedule",
        );
      }
    }

    res.status(201).json({
      duelId: duel.id,
      roomCode,
      scheduledTimeLabel,
      notifiedFriendName,
      expiresAt: expiresAt.toISOString(),
    });
  } catch (err) {
    next(err);
  }
});

// ── 4d. Student Competition History ("تاريخ تنافساتك السابقة") ───────────────
router.get("/learning/duels/history", requireStudent, requireDuelsAccess, async (req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    const filter = String(req.query.filter || "all").trim(); // all | 1v1 | solo

    const myRows = await db
      .select({
        duelId: duelsTable.id,
        mode: duelsTable.mode,
        unit: duelsTable.unit,
        lesson: duelsTable.lesson,
        totalQuestions: duelsTable.totalQuestions,
        winnerId: duelsTable.winnerId,
        challengerId: duelsTable.challengerId,
        opponentId: duelsTable.opponentId,
        finishedAt: duelsTable.finishedAt,
        createdAt: duelsTable.createdAt,
        myCorrect: duelParticipantsTable.correctCount,
        myScore: duelParticipantsTable.score,
        myTimeMs: duelParticipantsTable.totalTimeMs,
        myIsWinner: duelParticipantsTable.isWinner,
      })
      .from(duelParticipantsTable)
      .innerJoin(duelsTable, eq(duelParticipantsTable.duelId, duelsTable.id))
      .where(
        and(
          eq(duelParticipantsTable.studentId, student.id),
          eq(duelsTable.status, "completed"),
        ),
      )
      .orderBy(desc(duelsTable.finishedAt), desc(duelsTable.createdAt))
      .limit(50);

    const duelIds = myRows.map((r) => r.duelId);
    const opponentMap = new Map<
      number,
      { studentId: number; name: string; avatarUrl: string | null; correctCount: number; score: number }
    >();

    const groupCountMap = new Map<number, number>();
    if (duelIds.length > 0) {
      const oppRows = await db
        .select({
          duelId: duelParticipantsTable.duelId,
          studentId: duelParticipantsTable.studentId,
          name: studentsTable.name,
          avatarUrl: studentsTable.avatarUrl,
          correctCount: duelParticipantsTable.correctCount,
          score: duelParticipantsTable.score,
        })
        .from(duelParticipantsTable)
        .innerJoin(studentsTable, eq(duelParticipantsTable.studentId, studentsTable.id))
        .where(
          and(
            inArray(duelParticipantsTable.duelId, duelIds),
            ne(duelParticipantsTable.studentId, student.id),
          ),
        );
      for (const o of oppRows) {
        groupCountMap.set(o.duelId, (groupCountMap.get(o.duelId) ?? 1) + 1);
        opponentMap.set(o.duelId, {
          studentId: o.studentId,
          name: o.name,
          avatarUrl: o.avatarUrl,
          correctCount: o.correctCount,
          score: o.score,
        });
      }
    }

    const mapped = myRows.map((r) => {
      const isGroupBattle = r.mode === "group_battle";
      const opp = isGroupBattle ? null : (opponentMap.get(r.duelId) ?? null);
      const isHeadToHead = !isGroupBattle && (Boolean(opp) || r.mode === "live_1v1" || r.mode === "deferred");
      let outcome: "win" | "loss" | "draw" | "completed" = "completed";
      if (isGroupBattle) {
        outcome = r.winnerId === student.id ? "win" : "completed";
      } else if (isHeadToHead && opp) {
        if (r.winnerId === null) outcome = "draw";
        else if (r.winnerId === student.id) outcome = "win";
        else outcome = "loss";
      } else {
        outcome = r.myIsWinner ? "win" : "completed";
      }
      const accuracyPercent =
        r.totalQuestions > 0 ? Math.min(100, Math.round((r.myCorrect / r.totalQuestions) * 100)) : 0;

      return {
        duelId: r.duelId,
        mode: r.mode,
        isHeadToHead,
        isGroupBattle,
        playerCount: isGroupBattle ? (groupCountMap.get(r.duelId) ?? 2) : undefined,
        unit: r.unit,
        lesson: r.lesson,
        totalQuestions: r.totalQuestions,
        myCorrect: r.myCorrect,
        myScore: r.myScore,
        myTimeMs: r.myTimeMs,
        accuracyPercent,
        outcome,
        opponent: opp,
        playedAt: (r.finishedAt ?? r.createdAt).toISOString(),
      };
    });

    const filteredItems = mapped.filter((it) => {
      if (filter === "1v1") return it.isHeadToHead;
      if (filter === "solo") return !it.isHeadToHead && !it.isGroupBattle;
      return true;
    });

    const h2h = mapped.filter((it) => it.isHeadToHead && it.opponent);
    const totalWins = h2h.filter((it) => it.outcome === "win").length;
    const totalLosses = h2h.filter((it) => it.outcome === "loss").length;
    const totalDraws = h2h.filter((it) => it.outcome === "draw").length;
    const avgAccuracy =
      mapped.length > 0
        ? Math.round(mapped.reduce((acc, it) => acc + it.accuracyPercent, 0) / mapped.length)
        : 0;

    res.json({
      summary: {
        totalPlayed: mapped.length,
        total1v1: h2h.length,
        totalWins,
        totalLosses,
        totalDraws,
        avgAccuracy,
      },
      items: filteredItems,
    });
  } catch (err) {
    next(err);
  }
});

// ── 4. Challenge a Waiting Opponent ──────────────────────────────────────────
router.post("/learning/duels/challenge", requireStudent, requireDuelsAccess, async (req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    const track = getStudentTrack(student);
    const subject = normalizeSubjectForTrack(String(req.body?.subject || ""), track);
    const unit = String(req.body?.unit || "").trim();
    const lesson = String(req.body?.lesson || "").trim();
    const opponentId = Number(req.body?.opponentId);

    if (!unit || !lesson || !Number.isInteger(opponentId) || opponentId <= 0) {
      res.status(400).json({ error: "بيانات التحدي غير مكتملة." });
      return;
    }

    if (opponentId === student.id) {
      res.status(400).json({ error: "لا يمكنك تحدي نفسك." });
      return;
    }

    const lockCheck = await isLessonUnlockedForStudent(student, subject, unit, lesson);
    if (!lockCheck.unlocked) {
      res.status(403).json({
        error: "هذا المستوى مقفول حاليًا. اكسب مبارزة في الدرس السابق لفتحه أولًا!",
        code: "LESSON_LOCKED",
      });
      return;
    }

    const meBusyMap = await getActiveChallengeStateForStudents([student.id]);
    const meBusy = meBusyMap.get(student.id);
    if (meBusy) {
      res.status(409).json({
        error: `إنت في ${meBusy.modeLabel} دلوقتي — خلّص جولتك الحالية الأول قبل ما تبعت تحدي جديد!`,
        code: "SELF_BUSY",
        activeChallengeLabel: meBusy.modeLabel,
      });
      return;
    }

    const [opponent] = await db
      .select()
      .from(studentsTable)
      .where(eq(studentsTable.id, opponentId))
      .limit(1);

    if (!opponent || opponent.status === "suspended") {
      res.status(404).json({ error: "المنافس غير متاح حاليًا." });
      return;
    }

    if (getStudentTrack(opponent) !== track) {
      res.status(403).json({ error: "المطابقة متاحة فقط بين طلاب نفس المسار (عربي / لغات)." });
      return;
    }

    const isDemoOpponent = String(opponent.accessCode || "").startsWith("DUEL-DEMO-");
    if (!isDemoOpponent) {
      const busyMap = await getActiveChallengeStateForStudents([opponent.id]);
      const busyInfo = busyMap.get(opponent.id);
      if (busyInfo) {
        res.status(409).json({
          error: `${opponent.name} في ${busyInfo.modeLabel} دلوقتي — جرّب تتحداه لما يخلص جولته!`,
          code: "OPPONENT_IN_CHALLENGE",
          activeChallengeLabel: busyInfo.modeLabel,
        });
        return;
      }
      if (!isStudentOnlineInDuels(opponent.id)) {
        res.status(409).json({
          error: "صاحبك مش أونلاين في ساحة الألعاب دلوقتي — حدّد معاه ميعاد أو ابعتله كود غرفة على واتساب!",
          code: "OPPONENT_OFFLINE",
        });
        return;
      }
    }

    // Unlimited friendly matches allowed; competitive points are smartly capped after 3 completed matches/day vs same opponent.
    const questionCount = parseRequestedQuestionCount(req.body?.questionCount, DUEL_QUESTION_COUNT);
    const questionFilter = parseQuestionFilter(req.body?.questionFilter);
    const perQuestionSec = parsePerQuestionSec(req.body?.perQuestionSec, 25);
    const questions = await selectDuelQuestions(student, subject, unit, lesson, questionCount, questionFilter);
    if (questions.length < 3) {
      res.status(400).json({
        error: "لا توجد أسئلة كافية في بنك الأسئلة لهذا الدرس لبدء مبارزة حاليًا.",
      });
      return;
    }

    const now = new Date();
    const initialStatus = isDemoOpponent ? "active" : "pending";

    const [duel] = await db
      .insert(duelsTable)
      .values({
        mode: "live_1v1",
        subject,
        track,
        unit,
        lesson,
        challengerId: student.id,
        opponentId: opponent.id,
        status: initialStatus,
        totalQuestions: questions.length,
        questionSnapshot: questions,
        startedAt: isDemoOpponent ? now : null,
        expiresAt: new Date(now.getTime() + 5 * 60 * 1000),
      })
      .returning();

    const challengerMap = buildOrderMap(questions);
    const opponentMap = buildOrderMap(questions);

    await db.insert(duelParticipantsTable).values([
      {
        duelId: duel.id,
        studentId: student.id,
        orderMap: challengerMap,
        questionStartedAt: isDemoOpponent ? now : null,
      },
      {
        duelId: duel.id,
        studentId: opponent.id,
        orderMap: opponentMap,
        questionStartedAt: isDemoOpponent ? now : null,
      },
    ]);

    // If real player, mark their queue entry matched; keep demo opponents reusable in lobby!
    if (!isDemoOpponent) {
      await db
        .update(duelQueueTable)
        .set({ status: "matched", matchedDuelId: duel.id, updatedAt: now })
        .where(
          and(
            inArray(duelQueueTable.studentId, [student.id, opponent.id]),
            eq(duelQueueTable.status, "waiting"),
          ),
        );

      emitDuelEventToStudents([opponent.id], {
        type: "duel:challenge",
        payload: {
          duelId: duel.id,
          challengerId: student.id,
          challengerName: student.name,
          unit,
          lesson,
          subject,
        },
      });
      void sendDuelNotification(
        opponent.id,
        `تحدي جديد من ${student.name} ⚔️`,
        `يتحداك في درس: ${lesson}. ادخل التنافس الآن لقبول المبارزة!`,
        "duel_challenge",
      );
    } else {
      await db
        .update(duelQueueTable)
        .set({ status: "matched", matchedDuelId: duel.id, updatedAt: now })
        .where(and(eq(duelQueueTable.studentId, student.id), eq(duelQueueTable.status, "waiting")));

      emitDuelEventToStudents([student.id], {
        type: "duel:started",
        payload: { duelId: duel.id },
      });
      scheduleDemoOpponentPlay(duel.id, opponent.id);
    }

    res.status(201).json({
      duelId: duel.id,
      status: duel.status,
      autoStarted: isDemoOpponent,
    });
  } catch (err) {
    next(err);
  }
});

// ── 5. Accept / Decline Incoming Challenge ───────────────────────────────────
router.post("/learning/duels/:id/accept", requireStudent, requireDuelsAccess, async (req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    const duelId = Number(req.params.id);
    const [duel] = await db.select().from(duelsTable).where(eq(duelsTable.id, duelId)).limit(1);

    if (!duel || duel.opponentId !== student.id) {
      res.status(404).json({ error: "التحدي غير موجود." });
      return;
    }
    if (duel.status !== "pending") {
      res.json({ duelId: duel.id, status: duel.status });
      return;
    }

    const now = new Date();
    if (duel.expiresAt && duel.expiresAt.getTime() < now.getTime()) {
      await db
        .update(duelsTable)
        .set({ status: "expired", updatedAt: now })
        .where(eq(duelsTable.id, duel.id));
      res.status(410).json({ error: "انتهت مدة هذا التحدي — اطلب من صاحبك يبعت تحدي جديد." });
      return;
    }

    // Serialize concurrent accepts on challenger & acceptor so 2 simultaneous accepts can NEVER hijack a match!
    const lockFirst = Math.min(duel.challengerId, student.id);
    const lockSecond = Math.max(duel.challengerId, student.id);
    const acceptOutcome = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(${7100000 + lockFirst})`);
      if (lockSecond !== lockFirst) {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(${7100000 + lockSecond})`);
      }

      const [freshDuel] = await tx
        .select({ status: duelsTable.status })
        .from(duelsTable)
        .where(eq(duelsTable.id, duel.id))
        .limit(1);
      if (!freshDuel || freshDuel.status !== "pending") {
        return { alreadyHandled: true as const, status: freshDuel?.status ?? duel.status };
      }

      const cutoff = new Date(Date.now() - ACTIVE_CHALLENGE_STALE_MS);
      const activeRows = await tx
        .select({
          studentId: duelParticipantsTable.studentId,
          mode: duelsTable.mode,
        })
        .from(duelParticipantsTable)
        .innerJoin(duelsTable, eq(duelParticipantsTable.duelId, duelsTable.id))
        .where(
          and(
            inArray(duelParticipantsTable.studentId, [duel.challengerId, student.id]),
            isNull(duelParticipantsTable.finishedAt),
            inArray(duelsTable.status, ["active", "in_progress", "countdown"]),
            gte(duelsTable.startedAt, cutoff),
            ne(duelsTable.id, duel.id),
          ),
        );

      const challengerActive = activeRows.find((r) => r.studentId === duel.challengerId);
      if (challengerActive) {
        return {
          busyCode: "CHALLENGER_BUSY" as const,
          modeLabel: getActiveChallengeModeLabel(challengerActive.mode),
        };
      }
      const selfActive = activeRows.find((r) => r.studentId === student.id);
      if (selfActive) {
        return {
          busyCode: "SELF_BUSY" as const,
          modeLabel: getActiveChallengeModeLabel(selfActive.mode),
        };
      }

      const startsAt = new Date(now.getTime() + LIVE_MATCH_COUNTDOWN_MS);
      const activeExpiresAt = new Date(startsAt.getTime() + 10 * 60 * 1000);
      await tx
        .update(duelsTable)
        .set({ status: "active", startedAt: startsAt, expiresAt: activeExpiresAt, updatedAt: now })
        .where(and(eq(duelsTable.id, duel.id), eq(duelsTable.status, "pending")));

      await tx
        .update(duelParticipantsTable)
        .set({ questionStartedAt: startsAt, updatedAt: now })
        .where(eq(duelParticipantsTable.duelId, duel.id));

      // Multi-invite support: cancel all OTHER pending live_1v1 invites from this challenger
      // so whichever classmate accepts first plays immediately and other invites close cleanly.
      const cancelledOtherInvites = await tx
        .update(duelsTable)
        .set({ status: "cancelled", finishedAt: now, updatedAt: now })
        .where(
          and(
            eq(duelsTable.challengerId, duel.challengerId),
            eq(duelsTable.mode, "live_1v1"),
            eq(duelsTable.status, "pending"),
            ne(duelsTable.id, duel.id),
          ),
        )
        .returning({ id: duelsTable.id, opponentId: duelsTable.opponentId });

      return { ok: true as const, matchStartsAt: startsAt, cancelledOtherInvites };
    });

    if ("alreadyHandled" in acceptOutcome) {
      if (acceptOutcome.status === "active") {
        res.json({ duelId: duel.id, status: acceptOutcome.status });
        return;
      }
      const msg =
        acceptOutcome.status === "declined" || acceptOutcome.status === "cancelled"
          ? "تم إلغاء هذا التحدي بالفعل — لم يعد متاحًا."
          : acceptOutcome.status === "expired"
            ? "انتهت مدة هذا التحدي."
            : "هذه المبارزة لم تعد نشطة.";
      res.status(409).json({
        error: msg,
        code: "DUEL_NOT_ACTIVE",
        status: acceptOutcome.status,
      });
      return;
    }
    if ("busyCode" in acceptOutcome) {
      if (acceptOutcome.busyCode === "CHALLENGER_BUSY") {
        res.status(409).json({
          error: `صاحبك دخل ${acceptOutcome.modeLabel} دلوقتي — استناه يخلّص جولته الأول وجرّب تقبل تاني!`,
          code: "CHALLENGER_BUSY",
          activeChallengeLabel: acceptOutcome.modeLabel,
        });
      } else {
        res.status(409).json({
          error: `إنت في ${acceptOutcome.modeLabel} دلوقتي — خلّص مبارزتك الحالية الأول قبل قبول تحدي جديد!`,
          code: "SELF_BUSY",
          activeChallengeLabel: acceptOutcome.modeLabel,
        });
      }
      return;
    }

    const { matchStartsAt, cancelledOtherInvites } = acceptOutcome;

    emitDuelEventToStudents([duel.challengerId, duel.opponentId], {
      type: "duel:started",
      payload: { duelId: duel.id, startsAt: matchStartsAt.toISOString() },
    });

    for (const inv of cancelledOtherInvites) {
      if (inv.opponentId) {
        emitDuelEventToStudents([inv.opponentId], {
          type: "duel:declined",
          payload: { duelId: inv.id, reason: "challenger_matched" },
        });
      }
    }

    res.json({ duelId: duel.id, status: "active", startsAt: matchStartsAt.toISOString() });
  } catch (err) {
    next(err);
  }
});

router.post("/learning/duels/:id/decline", requireStudent, requireDuelsAccess, async (req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    const duelId = Number(req.params.id);
    const [duel] = await db.select().from(duelsTable).where(eq(duelsTable.id, duelId)).limit(1);

    if (!duel || (duel.opponentId !== student.id && duel.challengerId !== student.id)) {
      res.status(404).json({ error: "التحدي غير موجود." });
      return;
    }

    if (duel.status === "pending") {
      await db
        .update(duelsTable)
        .set({ status: "cancelled", updatedAt: new Date() })
        .where(eq(duelsTable.id, duel.id));

      emitDuelEventToStudents([duel.challengerId, duel.opponentId], {
        type: "duel:declined",
        payload: { duelId: duel.id },
      });
    }

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

async function selectUnitBlitzQuestions(
  student: ApprovedStudent,
  subject: string,
  unit: string,
  limit = UNIT_BLITZ_MAX_QUESTIONS,
): Promise<DuelQuestionSnapshotItem[]> {
  const track = getStudentTrack(student);
  const rows = await db
    .select()
    .from(questionBankTable)
    .where(eq(questionBankTable.unit, unit));

  const eligible = rows.filter((row) => {
    if (!isRowForStudentTrack(row, student)) return false;
    if (normalizeSubjectForTrack(row.subject, track) !== subject) return false;
    return resolveQuestionType(row.question) !== null;
  });

  if (eligible.length === 0) return [];

  const diffRank = (d: string | null | undefined) => {
    const norm = String(d || "medium").toLowerCase();
    if (norm === "easy") return 1;
    if (norm === "hard") return 3;
    return 2;
  };

  const { historyByBankId, recentPrompts } = await loadStudentQuestionHistory(student.id);

  // Group by lesson to guarantee coverage across all lessons of the unit,
  // prioritizing unseen/missed/cooled questions within each lesson!
  const byLesson = new Map<string, typeof eligible>();
  for (const r of eligible) {
    const l = String(r.lesson || r.question?.lesson || "الدرس الأول").trim();
    const list = byLesson.get(l) ?? [];
    list.push(r);
    byLesson.set(l, list);
  }

  const sortedLessons = Array.from(byLesson.keys()).sort(
    (a, b) => parseLessonSortOrder(a) - parseLessonSortOrder(b),
  );

  const perLessonQuota = Math.max(2, Math.ceil(limit / Math.max(1, sortedLessons.length)));
  const orderedPerLesson = new Map<string, typeof eligible>();
  for (const l of sortedLessons) {
    const arr = byLesson.get(l)!;
    orderedPerLesson.set(
      l,
      selectSmartDuelItems(
        arr.map((row) => ({
          item: row,
          id: row.id,
          type: resolveQuestionType(row.question)!,
          prompt: row.question.prompt || "",
        })),
        historyByBankId,
        recentPrompts,
        Math.max(arr.length, perLessonQuota),
        { balanceTypes: false },
      ),
    );
  }

  const picked: typeof eligible = [];
  const pickedKeys = new Set<string>();
  let added = true;
  while (picked.length < limit && added) {
    added = false;
    for (const l of sortedLessons) {
      if (picked.length >= limit) break;
      const arr = orderedPerLesson.get(l)!;
      while (arr.length > 0) {
        const candidate = arr.shift()!;
        const k = normalizeDuelPrompt(candidate.question.prompt || "");
        if (!k || pickedKeys.has(k)) continue;
        pickedKeys.add(k);
        picked.push(candidate);
        added = true;
        break;
      }
    }
  }

  // Order progressively: easy -> medium -> hard, then ascending lesson order
  picked.sort((a, b) => {
    const dA = diffRank(a.difficulty || a.question?.difficulty);
    const dB = diffRank(b.difficulty || b.question?.difficulty);
    if (dA !== dB) return dA - dB;
    return parseLessonSortOrder(a.lesson || "") - parseLessonSortOrder(b.lesson || "");
  });

  return picked.map((row, idx) => {
    const q = row.question;
    const qType = resolveQuestionType(q)!;
    const correctIndex = qType === "matching" ? undefined : resolveCorrectOptionIndex(q);
    return {
      questionBankId: row.id,
      questionIndex: idx,
      questionType: qType,
      prompt: q.prompt,
      imageUrl: q.imageUrl ?? null,
      translation: q.translation ?? row.translation ?? null,
      explanation: q.explanation ?? null,
      unit: row.unit ?? q.unit ?? unit,
      lesson: row.lesson ?? q.lesson ?? null,
      options: qType === "matching" ? undefined : q.options,
      correctIndex,
      matchingPairs: qType === "matching" ? q.matchingPairs : undefined,
    };
  });
}

// ── 5a. Phase 2: Solo Time-Trial & Deferred Challenge Endpoints ──────────────
router.post("/learning/duels/solo-trial", requireStudent, requireDuelsAccess, async (req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    const track = getStudentTrack(student);
    const subject = normalizeSubjectForTrack(String(req.body?.subject || ""), track);
    const unit = String(req.body?.unit || "").trim();
    const lesson = String(req.body?.lesson || "").trim();

    if (!unit || !lesson) {
      res.status(400).json({ error: "يرجى تحديد الوحدة والدرس." });
      return;
    }

    const lockCheck = await isLessonUnlockedForStudent(student, subject, unit, lesson);
    if (!lockCheck.unlocked) {
      res.status(403).json({
        error: "هذا المستوى مقفول حاليًا. افتح المستوى السابق أولًا!",
        code: "LESSON_LOCKED",
      });
      return;
    }

    const unseenOnly = Boolean(req.body?.unseenOnly);
    const questionCount = unseenOnly
      ? Math.max(1, Math.min(25, Number(req.body?.questionCount) || DUEL_QUESTION_COUNT))
      : parseRequestedQuestionCount(req.body?.questionCount, DUEL_QUESTION_COUNT);
    const questionFilter = parseQuestionFilter(req.body?.questionFilter);
    const questions = await selectDuelQuestions(
      student,
      subject,
      unit,
      lesson,
      questionCount,
      questionFilter,
      unseenOnly,
    );
    if (unseenOnly && questions.length === 0) {
      res.status(400).json({ error: "عاش يا بطل! غطّيت كل أسئلة الدرس ده بالكامل!" });
      return;
    }
    if (!unseenOnly && questions.length < 3) {
      res.status(400).json({ error: "لا توجد أسئلة كافية في بنك الأسئلة لهذا الدرس." });
      return;
    }

    const now = new Date();
    const timeLimitMs = questions.length * SOLO_TRIAL_MS_PER_QUESTION;

    const [duel] = await db
      .insert(duelsTable)
      .values({
        mode: "solo_trial",
        subject,
        track,
        unit,
        lesson,
        challengerId: student.id,
        opponentId: null,
        status: "active",
        totalQuestions: questions.length,
        questionSnapshot: questions,
        startedAt: now,
        expiresAt: new Date(now.getTime() + timeLimitMs + 60_000),
      })
      .returning();

    await db.insert(duelParticipantsTable).values({
      duelId: duel.id,
      studentId: student.id,
      orderMap: buildOrderMap(questions),
      questionStartedAt: now,
    });

    await db
      .update(duelQueueTable)
      .set({ status: "cancelled", updatedAt: now })
      .where(and(eq(duelQueueTable.studentId, student.id), eq(duelQueueTable.status, "waiting")));

    res.status(201).json({
      duelId: duel.id,
      mode: "solo_trial",
      timeLimitMs,
    });
  } catch (err) {
    next(err);
  }
});

// ── 5a-2. 3-Hearts Survival Mode ("تحدّي الـ 3 قلوب") ────────────────────────
type SoloGameScope = "lesson" | "unit" | "all";

function parseSoloGameScope(raw: unknown): SoloGameScope {
  const s = String(raw || "").trim().toLowerCase();
  if (s === "all" || s === "curriculum" || s === "full") return "all";
  if (s === "unit") return "unit";
  return "lesson";
}

async function selectScopedSoloQuestions(
  student: ApprovedStudent,
  subject: string,
  scope: SoloGameScope,
  unit: string,
  lesson: string,
  limit: number,
  questionFilter: DuelQuestionFilter = "all",
): Promise<DuelQuestionSnapshotItem[]> {
  if (scope === "lesson") {
    return selectDuelQuestions(student, subject, unit, lesson, limit, questionFilter);
  }
  if (scope === "unit") {
    return selectDuelQuestionsMultiScope(student, subject, [unit], [], limit, questionFilter);
  }
  // scope === "all" (entire curriculum for student's track & subject)
  const track = getStudentTrack(student);
  const allRows = await db.select().from(questionBankTable);
  const eligible = allRows.filter((row) => {
    if (!isRowForStudentTrack(row, student)) return false;
    if (normalizeSubjectForTrack(row.subject, track) !== subject) return false;
    const qType = resolveQuestionType(row.question);
    if (!qType) return false;
    if (questionFilter !== "all" && qType !== questionFilter) return false;
    return true;
  });
  if (eligible.length === 0) return [];
  const { historyByBankId, recentPrompts } = await loadStudentQuestionHistory(student.id);
  const picked = selectSmartDuelItems(
    eligible.map((row) => ({
      item: row,
      id: row.id,
      type: resolveQuestionType(row.question)!,
      prompt: row.question.prompt || "",
    })),
    historyByBankId,
    recentPrompts,
    limit,
    { balanceTypes: questionFilter === "all" },
  );
  return picked.map((row, idx) => {
    const q = row.question;
    const qType = resolveQuestionType(q)!;
    const correctIndex = qType === "matching" ? undefined : resolveCorrectOptionIndex(q);
    return {
      questionBankId: row.id,
      questionIndex: idx,
      questionType: qType,
      prompt: q.prompt,
      imageUrl: q.imageUrl ?? null,
      translation: q.translation ?? row.translation ?? null,
      explanation: q.explanation ?? null,
      unit: row.unit ?? q.unit ?? "مراجعة شاملة",
      lesson: row.lesson ?? q.lesson ?? "دروس مختارة",
      options: qType === "matching" ? undefined : q.options,
      correctIndex,
      matchingPairs: qType === "matching" ? q.matchingPairs : undefined,
    };
  });
}

function getScopedLabels(track: "ar" | "en", scope: SoloGameScope, unit: string, lesson: string): { unit: string; lesson: string } {
  if (scope === "all") {
    return {
      unit: track === "en" ? "All Units" : "كل الوحدات",
      lesson: track === "en" ? "Full Curriculum" : "المنهج كامل",
    };
  }
  if (scope === "unit") {
    return {
      unit,
      lesson: track === "en" ? "Full Unit" : "الوحدة كاملة",
    };
  }
  return { unit, lesson };
}

router.post("/learning/duels/survival", requireStudent, requireDuelsAccess, async (req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    if (!checkSoloStartRateLimit(student.id)) {
      res.status(429).json({ error: "بدأت جولات كثيرة بسرعة — انتظر لحظة وجرّب تاني." });
      return;
    }
    const track = getStudentTrack(student);
    const subject = normalizeSubjectForTrack(String(req.body?.subject || ""), track);
    const scope = parseSoloGameScope(req.body?.scope);
    const unit = String(req.body?.unit || "").trim();
    const lesson = String(req.body?.lesson || "").trim();

    if ((scope === "lesson" && (!unit || !lesson)) || (scope === "unit" && !unit)) {
      res.status(400).json({ error: scope === "unit" ? "يرجى تحديد الوحدة." : "يرجى تحديد الوحدة والدرس." });
      return;
    }

    const questionFilter = parseQuestionFilter(req.body?.questionFilter);
    const questions = await selectScopedSoloQuestions(student, subject, scope, unit, lesson, 25, questionFilter);
    if (questions.length < 3) {
      res.status(400).json({ error: "لا توجد أسئلة كافية في بنك الأسئلة لهذا النطاق." });
      return;
    }

    const labels = getScopedLabels(track, scope, unit, lesson);
    const now = new Date();
    const [duel] = await db
      .insert(duelsTable)
      .values({
        mode: "survival",
        subject,
        track,
        unit: labels.unit,
        lesson: labels.lesson,
        challengerId: student.id,
        opponentId: null,
        status: "active",
        totalQuestions: questions.length,
        questionSnapshot: questions,
        startedAt: now,
        expiresAt: new Date(now.getTime() + 15 * 60 * 1000),
      })
      .returning();

    await db.insert(duelParticipantsTable).values({
      duelId: duel.id,
      studentId: student.id,
      orderMap: buildOrderMap(questions),
      questionStartedAt: now,
    });

    res.status(201).json({
      duelId: duel.id,
      mode: "survival",
      maxHearts: 3,
    });
  } catch (err) {
    next(err);
  }
});

const SPRINT60_BASE_MS = 60_000;
const SPRINT60_SPEED_BONUS_MS = 3_000;
const SPRINT60_FREEZE_MS = 8_000;

function resolveSprintTiming(
  startedAt: Date | null,
  orderMap: DuelParticipantOrderMap | null | undefined,
  nowMs: number,
): {
  deadlineMs: number;
  frozenUntilMs: number | null;
  freezesAvailable: number;
  activeRemainingMs: number;
  freezeRemainingMs: number;
} {
  const baseDeadline = (startedAt?.getTime() ?? nowMs) + SPRINT60_BASE_MS;
  const meta = orderMap?.sprintMeta;
  const deadlineMs =
    typeof meta?.deadlineMs === "number" && Number.isFinite(meta.deadlineMs)
      ? meta.deadlineMs
      : baseDeadline;
  const frozenUntilMs =
    typeof meta?.frozenUntilMs === "number" && Number.isFinite(meta.frozenUntilMs) && meta.frozenUntilMs > nowMs
      ? meta.frozenUntilMs
      : null;
  const freezesAvailable =
    typeof meta?.freezesAvailable === "number" && Number.isFinite(meta.freezesAvailable)
      ? Math.max(0, meta.freezesAvailable)
      : 0;
  const freezeRemainingMs = frozenUntilMs ? Math.max(0, frozenUntilMs - nowMs) : 0;
  // While frozen, active countdown stays locked at (deadlineMs - frozenUntilMs); afterwards it ticks to 0!
  const referenceMs = frozenUntilMs ?? nowMs;
  const activeRemainingMs = Math.max(0, deadlineMs - referenceMs);
  return {
    deadlineMs,
    frozenUntilMs,
    freezesAvailable,
    activeRemainingMs,
    freezeRemainingMs,
  };
}

// ── 5a-3. 60-Second Speed Sprint ("سباق الـ 60 ثانية") ───────────────────────
router.post("/learning/duels/sprint60", requireStudent, requireDuelsAccess, async (req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    if (!checkSoloStartRateLimit(student.id)) {
      res.status(429).json({ error: "بدأت جولات كثيرة بسرعة — انتظر لحظة وجرّب تاني." });
      return;
    }
    const track = getStudentTrack(student);
    const subject = normalizeSubjectForTrack(String(req.body?.subject || ""), track);
    const scope = parseSoloGameScope(req.body?.scope);
    const unit = String(req.body?.unit || "").trim();
    const lesson = String(req.body?.lesson || "").trim();

    if ((scope === "lesson" && (!unit || !lesson)) || (scope === "unit" && !unit)) {
      res.status(400).json({ error: scope === "unit" ? "يرجى تحديد الوحدة." : "يرجى تحديد الوحدة والدرس." });
      return;
    }

    const questionFilter = parseQuestionFilter(req.body?.questionFilter);
    const questions = await selectScopedSoloQuestions(student, subject, scope, unit, lesson, 30, questionFilter);
    if (questions.length < 3) {
      res.status(400).json({ error: "لا توجد أسئلة كافية في بنك الأسئلة لهذا النطاق." });
      return;
    }

    const labels = getScopedLabels(track, scope, unit, lesson);
    const now = new Date();
    const initialDeadlineMs = now.getTime() + SPRINT60_BASE_MS;
    const [duel] = await db
      .insert(duelsTable)
      .values({
        mode: "sprint60",
        subject,
        track,
        unit: labels.unit,
        lesson: labels.lesson,
        challengerId: student.id,
        opponentId: null,
        status: "active",
        totalQuestions: questions.length,
        questionSnapshot: questions,
        startedAt: now,
        expiresAt: new Date(now.getTime() + 10 * 60 * 1000),
      })
      .returning();

    const orderMap = buildOrderMap(questions);
    orderMap.sprintMeta = {
      deadlineMs: initialDeadlineMs,
      freezesAvailable: 0,
      frozenUntilMs: null,
    };

    await db.insert(duelParticipantsTable).values({
      duelId: duel.id,
      studentId: student.id,
      orderMap,
      questionStartedAt: now,
    });

    res.status(201).json({
      duelId: duel.id,
      mode: "sprint60",
      sprintLimitMs: SPRINT60_BASE_MS,
      sprintFreezeRemainingMs: 0,
      sprintFreezesAvailable: 0,
    });
  } catch (err) {
    next(err);
  }
});

// ── 5a-3b. Activate earned 8-second Time Freeze in Sprint 60s (server-authoritative!) ──
router.post("/learning/duels/:id/sprint-freeze", requireStudent, requireDuelsAccess, async (req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    const duelId = Number(req.params.id);
    if (!Number.isInteger(duelId) || duelId <= 0) {
      res.status(400).json({ error: "معرف الجولة غير صالح." });
      return;
    }

    const [duel] = await db.select().from(duelsTable).where(eq(duelsTable.id, duelId)).limit(1);
    if (!duel || duel.challengerId !== student.id || duel.mode !== "sprint60" || duel.status !== "active") {
      res.status(400).json({ error: "هذه الجولة لا تدعم تجميد الوقت حاليًا." });
      return;
    }

    const [participant] = await db
      .select()
      .from(duelParticipantsTable)
      .where(
        and(
          eq(duelParticipantsTable.duelId, duel.id),
          eq(duelParticipantsTable.studentId, student.id),
        ),
      )
      .limit(1);

    if (!participant || participant.finishedAt) {
      res.status(409).json({ error: "انتهت هذه الجولة بالفعل." });
      return;
    }

    const nowMs = Date.now();
    const timing = resolveSprintTiming(duel.startedAt, participant.orderMap, nowMs);
    if (timing.activeRemainingMs <= 0 || nowMs > timing.deadlineMs + 1500) {
      res.status(409).json({ error: "انتهى وقت سباق الـ 60 ثانية!" });
      return;
    }
    if (timing.freezesAvailable <= 0) {
      res.status(400).json({ error: "حل 5 إجابات صحيحة متتالية لفتح تجميد الوقت أولًا!" });
      return;
    }

    const nextFrozenUntilMs = Math.max(nowMs, timing.frozenUntilMs ?? nowMs) + SPRINT60_FREEZE_MS;
    const nextDeadlineMs = timing.deadlineMs + SPRINT60_FREEZE_MS;
    const nextFreezesAvailable = timing.freezesAvailable - 1;

    const updatedOrderMap: DuelParticipantOrderMap = {
      ...participant.orderMap,
      sprintMeta: {
        deadlineMs: nextDeadlineMs,
        freezesAvailable: nextFreezesAvailable,
        frozenUntilMs: nextFrozenUntilMs,
      },
    };

    const nowDate = new Date(nowMs);
    await db
      .update(duelParticipantsTable)
      .set({ orderMap: updatedOrderMap, updatedAt: nowDate })
      .where(eq(duelParticipantsTable.id, participant.id));

    if (!duel.expiresAt || duel.expiresAt.getTime() < nextDeadlineMs + 60_000) {
      await db
        .update(duelsTable)
        .set({ expiresAt: new Date(nextDeadlineMs + 120_000), updatedAt: nowDate })
        .where(eq(duelsTable.id, duel.id));
    }

    const postTiming = resolveSprintTiming(duel.startedAt, updatedOrderMap, nowMs);
    res.json({
      ok: true,
      sprintRemainingMs: postTiming.activeRemainingMs,
      sprintFreezeRemainingMs: postTiming.freezeRemainingMs,
      freezesAvailable: postTiming.freezesAvailable,
      serverNow: nowDate.toISOString(),
    });
  } catch (err) {
    next(err);
  }
});

// ── 5a-4. Finish Solo Game Early (e.g. when 60s Sprint timer hits 0) ─────────
router.post("/learning/duels/:id/finish-early", requireStudent, requireDuelsAccess, async (req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    const duelId = Number(req.params.id);
    if (!Number.isInteger(duelId) || duelId <= 0) {
      res.status(400).json({ error: "معرف الجولة غير صالح." });
      return;
    }

    const [duel] = await db.select().from(duelsTable).where(eq(duelsTable.id, duelId)).limit(1);
    if (!duel || duel.challengerId !== student.id) {
      res.status(404).json({ error: "الجولة غير موجودة." });
      return;
    }
    if (!["sprint60", "survival", "solo_trial", "unit_blitz", "millionaire", "definitions", "daily_challenge"].includes(duel.mode)) {
      res.status(400).json({ error: "لا يمكن إنهاء هذا النوع من الجولات مبكرًا." });
      return;
    }

    const now = new Date();
    await db
      .update(duelParticipantsTable)
      .set({ finishedAt: now, updatedAt: now })
      .where(
        and(
          eq(duelParticipantsTable.duelId, duel.id),
          eq(duelParticipantsTable.studentId, student.id),
          sql`${duelParticipantsTable.finishedAt} IS NULL`,
        ),
      );

    const finalized = await finalizeDuelIfReady(duel.id);
    res.json({
      finished: true,
      duelCompleted: finalized?.status === "completed",
    });
  } catch (err) {
    next(err);
  }
});

// ── 5a-5. Millionaire Ladder ("سُلّم المليون" — 10 MCQ + 3 Lifelines) ────────
router.post("/learning/duels/millionaire", requireStudent, requireDuelsAccess, async (req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    if (!checkSoloStartRateLimit(student.id)) {
      res.status(429).json({ error: "بدأت جولات كثيرة بسرعة — انتظر لحظة وجرّب تاني." });
      return;
    }
    const track = getStudentTrack(student);
    const subject = normalizeSubjectForTrack(String(req.body?.subject || ""), track);
    const scope = parseSoloGameScope(req.body?.scope);
    const unit = String(req.body?.unit || "").trim();
    const lesson = String(req.body?.lesson || "").trim();

    if ((scope === "lesson" && (!unit || !lesson)) || (scope === "unit" && !unit)) {
      res.status(400).json({ error: scope === "unit" ? "اختار الوحدة الأول." : "اختار الوحدة والدرس الأول." });
      return;
    }

    // Prefer MCQ questions (4 options) so 50:50 lifeline always works cleanly
    const primaryQs = await selectScopedSoloQuestions(student, subject, scope, unit, lesson, 25, "mcq");
    let mcqPool = primaryQs.filter((q) => q.questionType === "mcq" && (q.options?.length ?? 0) >= 3);
    if (scope === "lesson" && mcqPool.length < 10) {
      const unitQs = await selectUnitBlitzQuestions(student, subject, unit, 25);
      const seen = new Set(mcqPool.map((q) => q.questionBankId ?? q.prompt));
      for (const uq of unitQs) {
        if (uq.questionType === "mcq" && (uq.options?.length ?? 0) >= 3) {
          const key = uq.questionBankId ?? uq.prompt;
          if (!seen.has(key)) {
            seen.add(key);
            mcqPool.push(uq);
          }
        }
      }
    }
    const questions = mcqPool.slice(0, 10).map((q, idx) => ({ ...q, questionIndex: idx }));
    if (questions.length < 5) {
      res.status(400).json({ error: "عدد أسئلة الاختيار من متعدد مش كفاية للنطاق ده حاليًا." });
      return;
    }

    const labels = getScopedLabels(track, scope, unit, lesson);
    const now = new Date();
    const [duel] = await db
      .insert(duelsTable)
      .values({
        mode: "millionaire",
        subject,
        track,
        unit: labels.unit,
        lesson: labels.lesson,
        challengerId: student.id,
        opponentId: null,
        status: "active",
        totalQuestions: questions.length,
        questionSnapshot: questions,
        startedAt: now,
        expiresAt: new Date(now.getTime() + 20 * 60 * 1000),
      })
      .returning();

    await db.insert(duelParticipantsTable).values({
      duelId: duel.id,
      studentId: student.id,
      orderMap: buildOrderMap(questions),
      questionStartedAt: now,
    });

    res.status(201).json({
      duelId: duel.id,
      mode: "millionaire",
      totalQuestions: questions.length,
    });
  } catch (err) {
    next(err);
  }
});

// ── 5a-6. Millionaire Lifelines (50:50, Hint, Skip) ──────────────────────────
router.post("/learning/duels/:id/lifeline", requireStudent, requireDuelsAccess, async (req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    const duelId = Number(req.params.id);
    const type = String(req.body?.type || "");
    const displayIndex = Number(req.body?.displayIndex);

    if (!Number.isInteger(duelId) || duelId <= 0 || !["fifty_fifty", "hint", "skip"].includes(type)) {
      res.status(400).json({ error: "طلب وسيلة المساعدة غير صالح." });
      return;
    }

    const [duel] = await db.select().from(duelsTable).where(eq(duelsTable.id, duelId)).limit(1);
    if (!duel || duel.status !== "active" || duel.challengerId !== student.id) {
      res.status(404).json({ error: "الجولة غير نشطة." });
      return;
    }
    if (duel.mode !== "millionaire") {
      res.status(400).json({ error: "وسائل المساعدة متاحة في سُلّم المليون فقط." });
      return;
    }

    const [participant] = await db
      .select()
      .from(duelParticipantsTable)
      .where(
        and(
          eq(duelParticipantsTable.duelId, duel.id),
          eq(duelParticipantsTable.studentId, student.id),
        ),
      )
      .limit(1);

    if (!participant || participant.finishedAt || displayIndex !== participant.currentIndex) {
      res.status(409).json({ error: "لا يمكن استخدام وسيلة المساعدة على هذا السؤال." });
      return;
    }

    const usedLifelines = participant.orderMap.usedLifelines ?? {};
    const lifelineKey = type as "fifty_fifty" | "hint" | "skip";
    if (usedLifelines[lifelineKey]) {
      res.status(409).json({ error: "استخدمت وسيلة المساعدة دي بالفعل في الجولة دي." });
      return;
    }

    const canonicalIdx = participant.orderMap.questionOrder[displayIndex];
    const q = duel.questionSnapshot[canonicalIdx];
    if (!q) {
      res.status(400).json({ error: "السؤال غير موجود." });
      return;
    }

    if (type === "fifty_fifty") {
      const optOrder =
        participant.orderMap.optionOrders[displayIndex] ??
        Array.from({ length: q.options?.length ?? 0 }, (_, i) => i);
      const wrongDisplayIndices = optOrder
        .map((canonIdx, dispIdx) => ({ canonIdx, dispIdx }))
        .filter((item) => item.canonIdx !== (q.correctIndex ?? 0))
        .map((item) => item.dispIdx);
      const eliminateCount = Math.min(2, Math.max(1, wrongDisplayIndices.length - 1));
      const shuffledWrong = shuffleIndices(wrongDisplayIndices.length).map((i) => wrongDisplayIndices[i]);
      const claimed = await db.execute(sql`
        UPDATE duel_participants
        SET order_map = jsonb_set(
              jsonb_set(
                coalesce(order_map, '{}'::jsonb),
                '{usedLifelines}',
                coalesce(order_map->'usedLifelines', '{}'::jsonb),
                true
              ),
              ARRAY['usedLifelines', ${lifelineKey}],
              'true'::jsonb,
              true
            ),
            updated_at = now()
        WHERE id = ${participant.id}
          AND finished_at IS NULL
          AND current_index = ${displayIndex}
          AND coalesce((order_map->'usedLifelines'->>${lifelineKey})::boolean, false) = false
        RETURNING id
      `);
      if ((claimed.rows?.length ?? 0) === 0) {
        res.status(409).json({ error: "استخدمت وسيلة المساعدة دي بالفعل في الجولة دي." });
        return;
      }
      res.json({ type: "fifty_fifty", eliminatedIndices: shuffledWrong.slice(0, eliminateCount) });
      return;
    }

    if (type === "hint") {
      const correctText = q.options?.[q.correctIndex ?? 0] ?? "";
      let hintText = "";
      if (q.explanation && q.explanation.trim().length > 6) {
        // Provide first sentence of explanation with the exact answer masked if it appears
        const firstSentence = q.explanation.split(/[.!؟\n]/)[0]?.trim() || q.explanation.trim();
        hintText = correctText.length >= 4
          ? firstSentence.replace(new RegExp(correctText.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), "•••")
          : firstSentence;
      } else if (q.translation && q.translation.trim().length > 4) {
        hintText = q.translation.trim();
      } else {
        hintText =
          duel.track === "en"
            ? `Focus on the key concept from "${q.lesson || duel.lesson}".`
            : `ركّز في الفكرة الأساسية في درس "${q.lesson || duel.lesson}".`;
      }
      const claimed = await db.execute(sql`
        UPDATE duel_participants
        SET order_map = jsonb_set(
              jsonb_set(
                coalesce(order_map, '{}'::jsonb),
                '{usedLifelines}',
                coalesce(order_map->'usedLifelines', '{}'::jsonb),
                true
              ),
              ARRAY['usedLifelines', ${lifelineKey}],
              'true'::jsonb,
              true
            ),
            updated_at = now()
        WHERE id = ${participant.id}
          AND finished_at IS NULL
          AND current_index = ${displayIndex}
          AND coalesce((order_map->'usedLifelines'->>${lifelineKey})::boolean, false) = false
        RETURNING id
      `);
      if ((claimed.rows?.length ?? 0) === 0) {
        res.status(409).json({ error: "استخدمت وسيلة المساعدة دي بالفعل في الجولة دي." });
        return;
      }
      res.json({ type: "hint", hintText });
      return;
    }

    // type === "skip": advance to next question cleanly without penalty (atomically locked)
    const now = new Date();
    const nextIndex = displayIndex + 1;
    const finished = nextIndex >= duel.totalQuestions;
    const claimed = await db.execute(sql`
      UPDATE duel_participants
      SET current_index = ${nextIndex},
          order_map = jsonb_set(
            jsonb_set(
              coalesce(order_map, '{}'::jsonb),
              '{usedLifelines}',
              coalesce(order_map->'usedLifelines', '{}'::jsonb),
              true
            ),
            ARRAY['usedLifelines', ${lifelineKey}],
            'true'::jsonb,
            true
          ),
          question_started_at = ${finished ? participant.questionStartedAt : now},
          finished_at = ${finished ? now : null},
          updated_at = ${now}
      WHERE id = ${participant.id}
        AND finished_at IS NULL
        AND current_index = ${displayIndex}
        AND coalesce((order_map->'usedLifelines'->>${lifelineKey})::boolean, false) = false
      RETURNING id
    `);

    if ((claimed.rows?.length ?? 0) === 0) {
      res.status(409).json({ error: "تم استخدام التخطي أو الانتقال بالفعل للسؤال التالي." });
      return;
    }

    let duelCompleted = false;
    if (finished) {
      const finalized = await finalizeDuelIfReady(duel.id);
      duelCompleted = finalized?.status === "completed";
    }
    res.json({ type: "skip", currentIndex: nextIndex, finished, duelCompleted });
  } catch (err) {
    next(err);
  }
});

// ── 5a-7. Daily Challenge ("تحدّي النهارده" — Same 5 Qs for everyone today!) ─
router.post("/learning/duels/daily/start", requireStudent, requireDuelsAccess, async (req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    const track = getStudentTrack(student);
    const subject = normalizeSubjectForTrack(String(req.body?.subject || ""), track);
    const todayKeyStr = getCairoDayKey();

    // Check if student already started/completed today's challenge
    const [existing] = await db
      .select()
      .from(duelsTable)
      .where(
        and(
          eq(duelsTable.mode, "daily_challenge"),
          eq(duelsTable.challengerId, student.id),
          eq(duelsTable.subject, subject),
          eq(duelsTable.track, track),
          eq(duelsTable.lesson, todayKeyStr),
        ),
      )
      .orderBy(desc(duelsTable.createdAt))
      .limit(1);

    if (existing) {
      res.json({
        duelId: existing.id,
        mode: "daily_challenge",
        alreadyCompleted: existing.status === "completed",
      });
      return;
    }

    // Deterministic selection across the student's entire track so everyone gets the EXACT same 5 questions today!
    const allRows = await db.select().from(questionBankTable);
    const eligible = allRows.filter((row) => {
      if (!isRowForStudentTrack(row, student)) return false;
      if (normalizeSubjectForTrack(row.subject, track) !== subject) return false;
      const t = resolveQuestionType(row.question);
      return t === "mcq" || t === "true_false";
    });

    if (eligible.length < 5) {
      res.status(400).json({ error: "لا توجد أسئلة كافية لتحدّي النهارده حاليًا." });
      return;
    }

    const hashScore = (id: number) => {
      const s = `${todayKeyStr}|${track}|${subject}|${id}`;
      let h = 2166136261;
      for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      return h >>> 0;
    };

    const picked = [...eligible]
      .sort((a, b) => hashScore(a.id) - hashScore(b.id))
      .slice(0, 5);

    const questions: DuelQuestionSnapshotItem[] = picked.map((row, idx) => {
      const q = row.question;
      const qType = resolveQuestionType(q)!;
      return {
        questionBankId: row.id,
        questionIndex: idx,
        questionType: qType,
        prompt: q.prompt,
        imageUrl: q.imageUrl ?? null,
        translation: q.translation ?? null,
        explanation: q.explanation ?? null,
        unit: row.unit ?? q.unit ?? "تحدّي النهارده",
        lesson: row.lesson ?? q.lesson ?? todayKeyStr,
        options: q.options,
        correctIndex: resolveCorrectOptionIndex(q),
      };
    });

    const now = new Date();
    const [duel] = await db
      .insert(duelsTable)
      .values({
        mode: "daily_challenge",
        subject,
        track,
        unit: "تحدّي النهارده",
        lesson: todayKeyStr,
        challengerId: student.id,
        opponentId: null,
        status: "active",
        totalQuestions: questions.length,
        questionSnapshot: questions,
        startedAt: now,
        expiresAt: new Date(now.getTime() + 12 * 60 * 60 * 1000),
      })
      .returning();

    await db.insert(duelParticipantsTable).values({
      duelId: duel.id,
      studentId: student.id,
      orderMap: buildOrderMap(questions),
      questionStartedAt: now,
    });

    res.status(201).json({
      duelId: duel.id,
      mode: "daily_challenge",
      alreadyCompleted: false,
    });
  } catch (err) {
    next(err);
  }
});

// ── 5a-8. Official Definitions Game ("لعبة التعريفات") ───────────────────────
router.post("/learning/duels/definitions", requireStudent, requireDuelsAccess, async (req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    if (!checkSoloStartRateLimit(student.id)) {
      res.status(429).json({ error: "بدأت جولات كثيرة بسرعة — انتظر لحظة وجرّب تاني." });
      return;
    }
    const track = getStudentTrack(student);
    const subject = normalizeSubjectForTrack(String(req.body?.subject || ""), track);
    const unit = String(req.body?.unit || "").trim();
    const lesson = String(req.body?.lesson || "").trim();

    const materials = await db
      .select()
      .from(lessonKholasaMaterialsTable)
      .where(eq(lessonKholasaMaterialsTable.isPublished, true));

    type DefItem = { term: string; meaning: string; unit: string; lesson: string };
    const allTrackDefs: DefItem[] = [];
    const lessonDefs: DefItem[] = [];
    const unitDefs: DefItem[] = [];

    for (const mat of materials) {
      const matStageStr = [mat.stage, ...(Array.isArray(mat.stages) ? mat.stages : [])].join(" ");
      const isMatLang = /lang|لغات/i.test(matStageStr) || /Unit\s*\d/i.test(mat.unit || "");
      if ((track === "en" && !isMatLang) || (track === "ar" && isMatLang)) continue;

      const defs = mat.summaryData?.definitions;
      if (!Array.isArray(defs)) continue;
      for (const d of defs) {
        const rawDef = d as { term?: string; definition?: string; meaning?: string };
        const term = String(rawDef?.term || "").trim();
        const meaning = String(rawDef?.meaning || rawDef?.definition || "").trim();
        if (term.length < 2 || meaning.length < 8) continue;
        const item: DefItem = { term, meaning, unit: mat.unit, lesson: mat.lesson };
        allTrackDefs.push(item);
        if (unit && mat.unit === unit) {
          unitDefs.push(item);
          if (lesson && mat.lesson === lesson) {
            lessonDefs.push(item);
          }
        }
      }
    }

    // Deduplicate by term
    const dedup = (arr: DefItem[]) => {
      const seen = new Set<string>();
      return arr.filter((it) => {
        const k = it.term.toLowerCase();
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      });
    };

    const uniqueAll = dedup(allTrackDefs);
    if (uniqueAll.length < 4) {
      res.status(400).json({ error: "لا توجد تعريفات كافية في المنهج حاليًا." });
      return;
    }

    const questionCount = parseRequestedQuestionCount(req.body?.questionCount, DUEL_QUESTION_COUNT);
    const scope = parseSoloGameScope(req.body?.scope);
    const primaryPool =
      scope === "all"
        ? uniqueAll
        : scope === "unit"
          ? dedup(unitDefs)
          : dedup([...lessonDefs, ...unitDefs]);
    const sourcePool = primaryPool.length >= 4 ? primaryPool : uniqueAll;
    const { recentPrompts } = await loadStudentQuestionHistory(student.id);
    const makeDefPrompt = (t: DefItem) =>
      track === "en"
        ? `Which term matches this definition?\n"${t.meaning}"`
        : `إيه المصطلح اللي يناسب التعريف ده؟\n«${t.meaning}»`;
    const freshTargets = sourcePool.filter((t) => !recentPrompts.has(normalizeDuelPrompt(makeDefPrompt(t))));
    const recentTargets = sourcePool.filter((t) => recentPrompts.has(normalizeDuelPrompt(makeDefPrompt(t))));
    const orderedSource = [
      ...shuffleIndices(freshTargets.length).map((i) => freshTargets[i]),
      ...shuffleIndices(recentTargets.length).map((i) => recentTargets[i]),
    ];
    const shuffledTargets = orderedSource.slice(0, questionCount);

    const questions: DuelQuestionSnapshotItem[] = shuffledTargets.map((target, idx) => {
      const distractorPool = uniqueAll.filter((d) => d.term.toLowerCase() !== target.term.toLowerCase());
      const distractors = shuffleIndices(distractorPool.length)
        .slice(0, 3)
        .map((i) => distractorPool[i].term);
      const options = [target.term, ...distractors];
      return {
        questionBankId: null,
        questionIndex: idx,
        questionType: "mcq",
        prompt:
          track === "en"
            ? `Which term matches this definition?\n"${target.meaning}"`
            : `إيه المصطلح اللي يناسب التعريف ده؟\n«${target.meaning}»`,
        imageUrl: null,
        translation: null,
        explanation:
          track === "en"
            ? `${target.term}: ${target.meaning}`
            : `${target.term}: ${target.meaning}`,
        unit: target.unit,
        lesson: target.lesson,
        options,
        correctIndex: 0,
      };
    });

    const now = new Date();
    const [duel] = await db
      .insert(duelsTable)
      .values({
        mode: "definitions",
        subject,
        track,
        unit: unit || shuffledTargets[0].unit,
        lesson: lesson || "لعبة التعريفات",
        challengerId: student.id,
        opponentId: null,
        status: "active",
        totalQuestions: questions.length,
        questionSnapshot: questions,
        startedAt: now,
        expiresAt: new Date(now.getTime() + 15 * 60 * 1000),
      })
      .returning();

    await db.insert(duelParticipantsTable).values({
      duelId: duel.id,
      studentId: student.id,
      orderMap: buildOrderMap(questions),
      questionStartedAt: now,
    });

    res.status(201).json({
      duelId: duel.id,
      mode: "definitions",
      totalQuestions: questions.length,
    });
  } catch (err) {
    next(err);
  }
});

const localGameItemsCache = new Map<
  string,
  { ts: number; items: Array<{ unit: string; lesson: string; term: string; meaning: string }> }
>();

router.get("/learning/duels/local-game-items", requireStudent, requireDuelsAccess, async (_req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    const track = getStudentTrack(student);
    const cached = localGameItemsCache.get(track);
    if (cached && Date.now() - cached.ts < 60_000) {
      res.json({ track, items: cached.items });
      return;
    }

    const materials = await db
      .select()
      .from(lessonKholasaMaterialsTable)
      .where(eq(lessonKholasaMaterialsTable.isPublished, true));

    const items: Array<{ unit: string; lesson: string; term: string; meaning: string }> = [];
    const seen = new Set<string>();
    for (const mat of materials) {
      const matStageStr = [mat.stage, ...(Array.isArray(mat.stages) ? mat.stages : [])].join(" ");
      const isMatLang = /lang|لغات/i.test(matStageStr) || /Unit\s*\d/i.test(mat.unit || "");
      if ((track === "en" && !isMatLang) || (track === "ar" && isMatLang)) continue;

      const defs = mat.summaryData?.definitions;
      if (!Array.isArray(defs)) continue;
      for (const d of defs) {
        const rawDef = d as { term?: string; definition?: string; meaning?: string };
        const term = String(rawDef?.term || "").trim();
        const meaning = String(rawDef?.meaning || rawDef?.definition || "").trim();
        if (term.length < 2 || meaning.length < 8) continue;
        const key = `${mat.unit}|||${term.toLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key);
        items.push({ unit: mat.unit, lesson: mat.lesson, term, meaning });
      }
    }

    localGameItemsCache.set(track, { ts: Date.now(), items });
    res.json({ track, items });
  } catch (err) {
    next(err);
  }
});

router.post("/learning/duels/deferred", requireStudent, requireDuelsAccess, async (req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    const track = getStudentTrack(student);
    const subject = normalizeSubjectForTrack(String(req.body?.subject || ""), track);
    const unit = String(req.body?.unit || "").trim();
    const lesson = String(req.body?.lesson || "").trim();

    if (!unit || !lesson) {
      res.status(400).json({ error: "يرجى تحديد الوحدة والدرس." });
      return;
    }

    const lockCheck = await isLessonUnlockedForStudent(student, subject, unit, lesson);
    if (!lockCheck.unlocked) {
      res.status(403).json({
        error: "هذا المستوى مقفول حاليًا. افتح المستوى السابق أولًا!",
        code: "LESSON_LOCKED",
      });
      return;
    }

    const unseenOnly = Boolean(req.body?.unseenOnly);
    const questionCount = unseenOnly
      ? Math.max(1, Math.min(25, Number(req.body?.questionCount) || DUEL_QUESTION_COUNT))
      : parseRequestedQuestionCount(req.body?.questionCount, DUEL_QUESTION_COUNT);
    const questionFilter = parseQuestionFilter(req.body?.questionFilter);
    const questions = await selectDuelQuestions(
      student,
      subject,
      unit,
      lesson,
      questionCount,
      questionFilter,
      unseenOnly,
    );
    if (unseenOnly && questions.length === 0) {
      res.status(400).json({ error: "عاش يا بطل! غطّيت كل أسئلة الدرس ده بالكامل!" });
      return;
    }
    if (!unseenOnly && questions.length < 3) {
      res.status(400).json({ error: "لا توجد أسئلة كافية في بنك الأسئلة لهذا الدرس." });
      return;
    }

    const now = new Date();
    const [duel] = await db
      .insert(duelsTable)
      .values({
        mode: "deferred",
        subject,
        track,
        unit,
        lesson,
        challengerId: student.id,
        opponentId: null,
        status: "active",
        totalQuestions: questions.length,
        questionSnapshot: questions,
        startedAt: now,
        expiresAt: new Date(now.getTime() + DEFERRED_CHALLENGE_TTL_MS),
      })
      .returning();

    await db.insert(duelParticipantsTable).values({
      duelId: duel.id,
      studentId: student.id,
      orderMap: buildOrderMap(questions),
      questionStartedAt: now,
    });

    await db
      .update(duelQueueTable)
      .set({ status: "cancelled", updatedAt: now })
      .where(and(eq(duelQueueTable.studentId, student.id), eq(duelQueueTable.status, "waiting")));

    res.status(201).json({
      duelId: duel.id,
      mode: "deferred",
    });
  } catch (err) {
    next(err);
  }
});

router.post("/learning/duels/:id/join-deferred", requireStudent, requireDuelsAccess, async (req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    const duelId = Number(req.params.id);
    const track = getStudentTrack(student);

    const [duel] = await db.select().from(duelsTable).where(eq(duelsTable.id, duelId)).limit(1);
    if (!duel || duel.mode !== "deferred" || duel.status !== "awaiting_opponent") {
      res.status(404).json({ error: "هذا التحدي المؤجل لم يعد متاحًا." });
      return;
    }

    if (duel.expiresAt && duel.expiresAt.getTime() < Date.now()) {
      await db
        .update(duelsTable)
        .set({ status: "expired", updatedAt: new Date() })
        .where(eq(duelsTable.id, duel.id));
      res.status(410).json({ error: "انتهت صلاحية هذا التحدي المؤجل." });
      return;
    }

    if (duel.challengerId === student.id) {
      res.status(400).json({ error: "لا يمكنك قبول تحديك المؤجل بنفسك." });
      return;
    }

    if (duel.track !== track) {
      res.status(403).json({ error: "المطابقة متاحة فقط بين طلاب نفس المسار." });
      return;
    }

    const lockCheck = await isLessonUnlockedForStudent(student, duel.subject, duel.unit, duel.lesson);
    if (!lockCheck.unlocked) {
      res.status(403).json({
        error: "هذا المستوى مقفول حاليًا. افتح المستوى السابق أولًا!",
        code: "LESSON_LOCKED",
      });
      return;
    }

    // Unlimited friendly matches allowed; competitive points are smartly capped after 3 completed matches/day vs same opponent.
    const now = new Date();
    const [claimed] = await db
      .update(duelsTable)
      .set({
        opponentId: student.id,
        status: "active",
        updatedAt: now,
      })
      .where(and(eq(duelsTable.id, duel.id), eq(duelsTable.status, "awaiting_opponent")))
      .returning();

    if (!claimed) {
      res.status(409).json({ error: "سبقك طالب آخر لقبول هذا التحدي المؤجل." });
      return;
    }

    await db.insert(duelParticipantsTable).values({
      duelId: duel.id,
      studentId: student.id,
      orderMap: buildOrderMap(duel.questionSnapshot),
      questionStartedAt: now,
    });

    res.json({ duelId: duel.id, status: "active" });
  } catch (err) {
    next(err);
  }
});

// ── 5a-bis. Phase 3: Unit Blitz ("لمّ الوحدة") ───────────────────────────────
router.post("/learning/duels/unit-blitz/start", requireStudent, requireDuelsAccess, async (req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    const track = getStudentTrack(student);
    const subject = normalizeSubjectForTrack(String(req.body?.subject || ""), track);
    const unit = String(req.body?.unit || "").trim();

    if (!unit) {
      res.status(400).json({ error: "يرجى اختيار الوحدة أولًا." });
      return;
    }

    const questions = await selectUnitBlitzQuestions(student, subject, unit, UNIT_BLITZ_MAX_QUESTIONS);
    if (questions.length < 3) {
      res.status(400).json({ error: "لا توجد أسئلة كافية في هذه الوحدة لبدء جولة لمّ الوحدة." });
      return;
    }

    const now = new Date();
    // Preserve escalating order (easy -> medium -> hard) while still shuffling options per question!
    const escalatingMap = buildOrderMap(questions);
    escalatingMap.questionOrder = Array.from({ length: questions.length }, (_, i) => i);
    // Re-key optionOrders & matchingRightOrders to match escalating questionOrder
    const optionOrders: Record<number, number[]> = {};
    const matchingRightOrders: Record<number, number[]> = {};
    questions.forEach((q, idx) => {
      if (q.questionType === "matching" && Array.isArray(q.matchingPairs)) {
        matchingRightOrders[idx] = shuffleIndices(q.matchingPairs.length);
      } else if (Array.isArray(q.options)) {
        optionOrders[idx] =
          q.questionType === "mcq"
            ? shuffleIndices(q.options.length)
            : Array.from({ length: q.options.length }, (_, i) => i);
      }
    });
    escalatingMap.optionOrders = optionOrders;
    escalatingMap.matchingRightOrders = matchingRightOrders;

    const [duel] = await db
      .insert(duelsTable)
      .values({
        mode: "unit_blitz",
        subject,
        track,
        unit,
        lesson: `لمّ الوحدة: ${unit}`,
        challengerId: student.id,
        opponentId: null,
        status: "active",
        totalQuestions: questions.length,
        questionSnapshot: questions,
        startedAt: now,
        expiresAt: new Date(now.getTime() + 15 * 60 * 1000),
      })
      .returning();

    await db.insert(duelParticipantsTable).values({
      duelId: duel.id,
      studentId: student.id,
      orderMap: escalatingMap,
      questionStartedAt: now,
    });

    res.status(201).json({
      duelId: duel.id,
      mode: "unit_blitz",
      totalQuestions: questions.length,
    });
  } catch (err) {
    next(err);
  }
});

// ── 5b. Individual Leaderboard (Weekly & All-Time, Per Subject & Track) ──────
router.get("/learning/duels/leaderboard", requireStudent, requireDuelsAccess, async (req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    const track = getStudentTrack(student);
    const subject = normalizeSubjectForTrack(String(req.query.subject || ""), track);
    const period =
      req.query.period === "all_time"
        ? "all_time"
        : req.query.period === "last_week"
          ? "last_week"
          : "weekly";
    const weekKey = getCairoWeekKey();

    await ensureDuelProfile(student.id, subject, track);

    if (period === "last_week") {
      const lastWeekRows = await db.execute<{
        student_id: number;
        name: string;
        avatar_url: string | null;
        last_week_pts: number;
        answered_cnt: number;
        correct_cnt: number;
        total_points: number;
        wins: number;
        losses: number;
        current_streak: number;
      }>(sql`
        SELECT
          st.id AS student_id,
          st.name,
          st.avatar_url,
          COALESCE(sum(da.points_awarded), 0)::int AS last_week_pts,
          count(da.id)::int AS answered_cnt,
          sum(CASE WHEN da.is_correct THEN 1 ELSE 0 END)::int AS correct_cnt,
          COALESCE(dp.total_points, 0)::int AS total_points,
          COALESCE(dp.wins, 0)::int AS wins,
          COALESCE(dp.losses, 0)::int AS losses,
          COALESCE(dp.current_streak, 0)::int AS current_streak
        FROM duel_answers da
        INNER JOIN duels d ON d.id = da.duel_id
        INNER JOIN students st ON st.id = da.student_id
        LEFT JOIN duel_profiles dp
          ON dp.student_id = st.id AND dp.subject = ${subject} AND dp.track = ${track}
        WHERE d.subject = ${subject}
          AND d.track = ${track}
          AND st.status = 'approved'
          AND da.answered_at >= (date_trunc('week', NOW() AT TIME ZONE 'Africa/Cairo') - INTERVAL '7 days') AT TIME ZONE 'Africa/Cairo'
          AND da.answered_at <  date_trunc('week', NOW() AT TIME ZONE 'Africa/Cairo') AT TIME ZONE 'Africa/Cairo'
        GROUP BY st.id, st.name, st.avatar_url, dp.total_points, dp.wins, dp.losses, dp.current_streak
        HAVING COALESCE(sum(da.points_awarded), 0) > 0
        ORDER BY last_week_pts DESC, correct_cnt DESC, st.id ASC
      `);

      const rankedLastWeek = (lastWeekRows.rows || []).map((r, idx) => {
        const answeredCount = Number(r.answered_cnt || 0);
        const correctCount = Number(r.correct_cnt || 0);
        const pts = Number(r.last_week_pts || 0);
        const tot = Number(r.total_points || 0);
        return {
          studentId: Number(r.student_id),
          name: r.name,
          avatarUrl: r.avatar_url,
          points: pts,
          totalPoints: tot,
          weeklyPoints: pts,
          answeredCount,
          correctCount,
          accuracyPercent: answeredCount > 0 ? Math.round((correctCount / answeredCount) * 100) : 0,
          wins: Number(r.wins || 0),
          losses: Number(r.losses || 0),
          currentStreak: Number(r.current_streak || 0),
          xpLevel: computeXpProgress(tot).xpLevel,
          rank: idx + 1,
        };
      });

      const myRankLw = rankedLastWeek.find((r) => r.studentId === student.id) ?? null;
      const aheadLw = myRankLw && myRankLw.rank > 1 ? rankedLastWeek[myRankLw.rank - 2] : null;
      const ptsToNextLw = aheadLw && myRankLw ? Math.max(1, aheadLw.points - myRankLw.points + 1) : 0;

      res.json({
        subject,
        track,
        period,
        weekKey,
        totalParticipants: rankedLastWeek.length,
        top10: rankedLastWeek.slice(0, 100),
        myRank: myRankLw,
        nextRankNumber: aheadLw?.rank ?? null,
        pointsToNextRank: ptsToNextLw,
        weeklyAwards: { fastest: null, mistakeCloser: null, starCollector: null },
      });
      return;
    }

    const lbKey = `${subject}|||${track}|||${period}|||${weekKey}`;
    const lbCached = leaderboardSharedCache.get(lbKey);
    if (lbCached && Date.now() - lbCached.ts < 10_000) {
      const { ranked, top10, weeklyAwards } = lbCached.data;
      const myRank = ranked.find((r: any) => r.studentId === student.id) ?? null;
      const personAhead = myRank && myRank.rank > 1 ? ranked[myRank.rank - 2] : null;
      const pointsToNextRank =
        personAhead && myRank ? Math.max(1, personAhead.points - myRank.points + 1) : 0;
      res.json({
        subject,
        track,
        period,
        weekKey,
        totalParticipants: ranked.length,
        top10,
        myRank,
        nextRankNumber: personAhead?.rank ?? null,
        pointsToNextRank,
        weeklyAwards,
      });
      return;
    }

    const rows = await db
      .select({
        studentId: duelProfilesTable.studentId,
        name: studentsTable.name,
        avatarUrl: studentsTable.avatarUrl,
        totalPoints: duelProfilesTable.totalPoints,
        weeklyPoints: duelProfilesTable.weeklyPoints,
        weekKey: duelProfilesTable.weekKey,
        wins: duelProfilesTable.wins,
        losses: duelProfilesTable.losses,
        currentStreak: duelProfilesTable.currentStreak,
      })
      .from(duelProfilesTable)
      .innerJoin(studentsTable, eq(duelProfilesTable.studentId, studentsTable.id))
      .where(
        and(
          eq(duelProfilesTable.subject, subject),
          eq(duelProfilesTable.track, track),
          eq(studentsTable.status, "approved"),
        ),
      );

    const ranked = rows
      .map((r) => ({
        studentId: r.studentId,
        name: r.name,
        avatarUrl: r.avatarUrl,
        points: period === "weekly" ? (r.weekKey === weekKey ? r.weeklyPoints : 0) : r.totalPoints,
        totalPoints: r.totalPoints,
        weeklyPoints: r.weekKey === weekKey ? r.weeklyPoints : 0,
        wins: r.wins,
        losses: r.losses,
        currentStreak: r.currentStreak,
        xpLevel: computeXpProgress(r.totalPoints).xpLevel,
      }))
      .sort((a, b) => {
        if (b.points !== a.points) return b.points - a.points;
        if (b.wins !== a.wins) return b.wins - a.wins;
        return a.studentId - b.studentId;
      })
      .map((item, idx) => ({ ...item, rank: idx + 1 }));

    const top10 = ranked.slice(0, 50);
    const myRank = ranked.find((r) => r.studentId === student.id) ?? null;
    const personAhead = myRank && myRank.rank > 1 ? ranked[myRank.rank - 2] : null;
    const pointsToNextRank =
      personAhead && myRank ? Math.max(1, personAhead.points - myRank.points + 1) : 0;

    // Friendly Weekly Highlights (Fastest, Mistake Closer, Star Collector)
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const trackStudentIds = ranked.map((r) => r.studentId);
    const nameMap = new Map(ranked.map((r) => [r.studentId, { name: r.name, avatarUrl: r.avatarUrl }]));

    let fastestAward: { studentId: number; name: string; avatarUrl: string | null; valueLabel: string } | null = null;
    let mistakeAward: { studentId: number; name: string; avatarUrl: string | null; valueLabel: string } | null = null;
    let starAward: { studentId: number; name: string; avatarUrl: string | null; valueLabel: string } | null = null;

    if (trackStudentIds.length > 0) {
      const speedRows = await db
        .select({
          studentId: duelAnswersTable.studentId,
          avgMs: sql<number>`avg(${duelAnswersTable.timeMs})::int`,
          cnt: sql<number>`count(*)::int`,
        })
        .from(duelAnswersTable)
        .innerJoin(duelsTable, eq(duelAnswersTable.duelId, duelsTable.id))
        .where(
          and(
            inArray(duelAnswersTable.studentId, trackStudentIds),
            eq(duelsTable.subject, subject),
            eq(duelAnswersTable.isCorrect, true),
            gte(duelAnswersTable.answeredAt, sevenDaysAgo),
          ),
        )
        .groupBy(duelAnswersTable.studentId);

      const bestSpeed = speedRows
        .filter((s) => s.cnt >= 5)
        .sort((a, b) => a.avgMs - b.avgMs)[0];
      if (bestSpeed && nameMap.has(bestSpeed.studentId)) {
        const info = nameMap.get(bestSpeed.studentId)!;
        fastestAward = {
          studentId: bestSpeed.studentId,
          name: info.name,
          avatarUrl: info.avatarUrl,
          valueLabel: `${(bestSpeed.avgMs / 1000).toFixed(1)} ث/سؤال`,
        };
      }

      const closedRows = await db
        .select({
          studentId: studentMistakesTable.studentId,
          cnt: sql<number>`count(*)::int`,
        })
        .from(studentMistakesTable)
        .where(
          and(
            inArray(studentMistakesTable.studentId, trackStudentIds),
            eq(studentMistakesTable.mastered, true),
            gte(studentMistakesTable.masteredAt, sevenDaysAgo),
          ),
        )
        .groupBy(studentMistakesTable.studentId)
        .orderBy(desc(sql`count(*)`))
        .limit(1);

      if (closedRows[0] && closedRows[0].cnt > 0 && nameMap.has(closedRows[0].studentId)) {
        const info = nameMap.get(closedRows[0].studentId)!;
        mistakeAward = {
          studentId: closedRows[0].studentId,
          name: info.name,
          avatarUrl: info.avatarUrl,
          valueLabel: `قفّل ${closedRows[0].cnt} غلطات`,
        };
      }

      const starRows = await db
        .select({
          studentId: duelLessonProgressTable.studentId,
          lessonsCleared: sql<number>`count(*) filter (where ${duelLessonProgressTable.winsCount} > 0)::int`,
        })
        .from(duelLessonProgressTable)
        .where(
          and(
            inArray(duelLessonProgressTable.studentId, trackStudentIds),
            eq(duelLessonProgressTable.subject, subject),
            eq(duelLessonProgressTable.track, track),
          ),
        )
        .groupBy(duelLessonProgressTable.studentId)
        .orderBy(desc(sql`count(*) filter (where ${duelLessonProgressTable.winsCount} > 0)`))
        .limit(1);

      if (starRows[0] && starRows[0].lessonsCleared > 0 && nameMap.has(starRows[0].studentId)) {
        const info = nameMap.get(starRows[0].studentId)!;
        starAward = {
          studentId: starRows[0].studentId,
          name: info.name,
          avatarUrl: info.avatarUrl,
          valueLabel: `${starRows[0].lessonsCleared} دروس`,
        };
      }
    }

    const weeklyAwardsObj = {
      fastest: fastestAward,
      mistakeCloser: mistakeAward,
      starCollector: starAward,
    };
    leaderboardSharedCache.set(lbKey, {
      ts: Date.now(),
      data: { ranked, top10, weeklyAwards: weeklyAwardsObj },
    });

    res.json({
      subject,
      track,
      period,
      weekKey,
      totalParticipants: ranked.length,
      top10,
      myRank,
      nextRankNumber: personAhead?.rank ?? null,
      pointsToNextRank,
      weeklyAwards: weeklyAwardsObj,
    });
  } catch (err) {
    next(err);
  }
});

// ── Student Personal Level Analytics Report («تقرير مستواك») ────────────────
const GENERIC_CONCEPT_TAGS = new Set([
  "kholasa",
  "mcq",
  "true_false",
  "matching",
  "definitions",
  "unit 1",
  "unit 2",
  "unit 3",
  "unit 4",
  "textbook bank",
  "official ministry assessment",
  "official assessments",
  "weekly assessment",
  "classwork",
  "homework",
  "تقييمات الوزارة الرسمية",
  "عام",
]);

function extractCleanConceptLabel(
  conceptCol: string | null | undefined,
  questionJson: unknown,
  tags: unknown,
  fallbackLesson: string,
): string {
  const c1 = String(conceptCol || "").trim();
  if (c1 && c1.length >= 2) return c1;
  if (questionJson && typeof questionJson === "object") {
    const c2 = String((questionJson as Record<string, unknown>).concept || "").trim();
    if (c2 && c2.length >= 2) return c2;
  }
  if (Array.isArray(tags)) {
    for (const rawTag of tags) {
      const t = String(rawTag || "").trim();
      const tl = t.toLowerCase();
      if (!t || t.length < 3 || t.length > 75) continue;
      if (GENERIC_CONCEPT_TAGS.has(tl)) continue;
      if (tl.startsWith("weekly assessment")) continue;
      if (tl.startsWith("lesson ") || tl.startsWith("الوحدة ") || tl.startsWith("البكالوريا") || tl.startsWith("الدرس ")) continue;
      return t;
    }
  }
  const cleanLesson = fallbackLesson.replace(/^Lesson\s+\d+-\d+\s*:\s*/i, "").replace(/^الدرس\s+[^:]+\s*:\s*/i, "").trim();
  return cleanLesson || fallbackLesson || "مفاهيم عامة";
}

function getMasteryLevelLabel(pct: number, total: number): string {
  if (total === 0) return "ابدأ أول جولة";
  if (pct >= 85) return "مستوى ممتاز";
  if (pct >= 70) return "مستوى قوي";
  if (pct >= 55) return "في الطريق الصح";
  return "محتاج مراجعة";
}

router.get("/learning/duels/my-report", requireStudent, requireDuelsAccess, async (req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    const track = getStudentTrack(student);
    const subject = normalizeSubjectForTrack(String(req.query.subject || ""), track);

    const [answerRows, participantRows, mistakeRow] = await Promise.all([
      db
        .select({
          isCorrect: duelAnswersTable.isCorrect,
          timeMs: duelAnswersTable.timeMs,
          duelUnit: duelsTable.unit,
          duelLesson: duelsTable.lesson,
          qbUnit: questionBankTable.unit,
          qbLesson: questionBankTable.lesson,
          qbConcept: questionBankTable.concept,
          qbTags: questionBankTable.tags,
          qbQuestion: questionBankTable.question,
        })
        .from(duelAnswersTable)
        .innerJoin(duelsTable, eq(duelAnswersTable.duelId, duelsTable.id))
        .leftJoin(questionBankTable, eq(duelAnswersTable.questionBankId, questionBankTable.id))
        .where(
          and(
            eq(duelAnswersTable.studentId, student.id),
            eq(duelsTable.track, track),
          ),
        ),
      db
        .select({
          duelId: duelParticipantsTable.duelId,
          isWinner: duelParticipantsTable.isWinner,
          finishedAt: duelParticipantsTable.finishedAt,
        })
        .from(duelParticipantsTable)
        .innerJoin(duelsTable, eq(duelParticipantsTable.duelId, duelsTable.id))
        .where(
          and(
            eq(duelParticipantsTable.studentId, student.id),
            eq(duelsTable.track, track),
          ),
        ),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(studentMistakesTable)
        .where(
          and(
            eq(studentMistakesTable.studentId, student.id),
            eq(studentMistakesTable.mastered, false),
          ),
        )
        .then((r) => r[0]),
    ]);

    let totalAnswered = 0;
    let correctCount = 0;
    let totalTimeMs = 0;
    let timedCount = 0;

    type StatBucket = {
      unit: string;
      lesson: string;
      totalAnswered: number;
      correctCount: number;
      concepts: Map<string, { totalAnswered: number; correctCount: number }>;
    };
    const lessonMap = new Map<string, StatBucket>();
    const globalConceptMap = new Map<
      string,
      { concept: string; unit: string; lesson: string; totalAnswered: number; correctCount: number }
    >();

    for (const row of answerRows) {
      totalAnswered += 1;
      if (row.isCorrect) correctCount += 1;
      if (row.timeMs > 0 && row.timeMs < 180_000) {
        totalTimeMs += row.timeMs;
        timedCount += 1;
      }

      const unit = String(row.qbUnit || row.duelUnit || "").trim();
      const lesson = String(row.qbLesson || row.duelLesson || "").trim();
      if (!lesson || lesson.startsWith("مختار:")) continue;

      const lessonKey = `${unit}|||${lesson}`;
      let bucket = lessonMap.get(lessonKey);
      if (!bucket) {
        bucket = { unit, lesson, totalAnswered: 0, correctCount: 0, concepts: new Map() };
        lessonMap.set(lessonKey, bucket);
      }
      bucket.totalAnswered += 1;
      if (row.isCorrect) bucket.correctCount += 1;

      const concept = extractCleanConceptLabel(row.qbConcept, row.qbQuestion, row.qbTags, lesson);
      const cEntry = bucket.concepts.get(concept) || { totalAnswered: 0, correctCount: 0 };
      cEntry.totalAnswered += 1;
      if (row.isCorrect) cEntry.correctCount += 1;
      bucket.concepts.set(concept, cEntry);

      const gKey = `${lessonKey}|||${concept.toLowerCase()}`;
      const gEntry = globalConceptMap.get(gKey) || {
        concept,
        unit,
        lesson,
        totalAnswered: 0,
        correctCount: 0,
      };
      gEntry.totalAnswered += 1;
      if (row.isCorrect) gEntry.correctCount += 1;
      globalConceptMap.set(gKey, gEntry);
    }

    const wrongCount = Math.max(0, totalAnswered - correctCount);
    const masteryPct = totalAnswered > 0 ? Math.round((correctCount / totalAnswered) * 100) : 0;
    const avgTimeSec = timedCount > 0 ? Number((totalTimeMs / timedCount / 1000).toFixed(1)) : 0;
    const totalRounds = participantRows.filter((p) => Boolean(p.finishedAt)).length;
    const winsCount = participantRows.filter((p) => p.isWinner).length;
    const unresolvedMistakes = mistakeRow?.count ?? 0;

    const lessons = Array.from(lessonMap.values())
      .map((b) => {
        const lPct = b.totalAnswered > 0 ? Math.round((b.correctCount / b.totalAnswered) * 100) : 0;
        const concepts = Array.from(b.concepts.entries())
          .map(([concept, cs]) => ({
            concept,
            totalAnswered: cs.totalAnswered,
            correctCount: cs.correctCount,
            wrongCount: cs.totalAnswered - cs.correctCount,
            masteryPct: cs.totalAnswered > 0 ? Math.round((cs.correctCount / cs.totalAnswered) * 100) : 0,
          }))
          .sort((a, b2) => b2.masteryPct - a.masteryPct || b2.totalAnswered - a.totalAnswered);

        return {
          unit: b.unit,
          lesson: b.lesson,
          totalAnswered: b.totalAnswered,
          correctCount: b.correctCount,
          wrongCount: b.totalAnswered - b.correctCount,
          masteryPct: lPct,
          concepts,
        };
      })
      .sort((a, b) => b.totalAnswered - a.totalAnswered || b.masteryPct - a.masteryPct);

    const allConcepts = Array.from(globalConceptMap.values())
      .map((c) => ({
        concept: c.concept,
        unit: c.unit,
        lesson: c.lesson,
        totalAnswered: c.totalAnswered,
        correctCount: c.correctCount,
        wrongCount: c.totalAnswered - c.correctCount,
        masteryPct: c.totalAnswered > 0 ? Math.round((c.correctCount / c.totalAnswered) * 100) : 0,
      }))
      .sort((a, b) => b.masteryPct - a.masteryPct || b.totalAnswered - a.totalAnswered);

    const weakConcepts = [...allConcepts]
      .filter((c) => c.masteryPct < 80)
      .sort((a, b) => a.masteryPct - b.masteryPct || b.wrongCount - a.wrongCount)
      .slice(0, 3);

    const weakestLesson =
      lessons.length > 0
        ? [...lessons].sort((a, b) => a.masteryPct - b.masteryPct || b.wrongCount - a.wrongCount)[0]
        : null;

    let recommendationText = "العب أول جولة في أي درس عشان نطلّعلك تحليل كامل لمستواك ونقط القوة والمراجعة!";
    if (totalAnswered > 0) {
      if (weakConcepts.length >= 2) {
        recommendationText = `محتاج تراجع «${weakConcepts[0].concept}» و«${weakConcepts[1].concept}»، وبعدها تدخل تحدي مخصص للنقط دي عشان ترفع إتقانك فوق 85%.`;
      } else if (weakConcepts.length === 1) {
        recommendationText = `مستواك حلو جداً! محتاج بس تراجع «${weakConcepts[0].concept}»، وبعدها تدخل تحدي سريع تقفّل بيه النقطة دي.`;
      } else {
        recommendationText = "عاش يا بطل! مستواك ممتاز في كل المفاهيم اللي حلّيتها لحد دلوقتي — جرّب تدخل دروس جديدة أو تتحدى زمايلك لايف!";
      }
    }

    res.json({
      subject,
      track,
      summary: {
        totalAnswered,
        correctCount,
        wrongCount,
        masteryPct,
        avgTimeSec,
        totalRounds,
        winsCount,
        unresolvedMistakes,
        levelLabel: getMasteryLevelLabel(masteryPct, totalAnswered),
      },
      lessons,
      allConcepts,
      nextStep: {
        recommendationText,
        weakestLesson: weakestLesson
          ? { unit: weakestLesson.unit, lesson: weakestLesson.lesson, masteryPct: weakestLesson.masteryPct }
          : null,
        weakConcepts: weakConcepts.map((c) => ({
          concept: c.concept,
          masteryPct: c.masteryPct,
          lesson: c.lesson,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
});

// ── 5b. Live 1v1 Spectator Mode (Strictly live_1v1 ONLY — NEVER group_battle!) ──
const duelSpectatorHeartbeats = new Map<number, Map<string, number>>();
const SPECTATOR_TTL_MS = 12_000;

function touchDuelSpectator(duelId: number, viewerKey: string): number {
  const now = Date.now();
  if (duelSpectatorHeartbeats.size > 500) duelSpectatorHeartbeats.clear();
  let viewers = duelSpectatorHeartbeats.get(duelId);
  if (!viewers) {
    viewers = new Map();
    duelSpectatorHeartbeats.set(duelId, viewers);
  }
  viewers.set(viewerKey, now);
  for (const [k, ts] of viewers.entries()) {
    if (now - ts > SPECTATOR_TTL_MS) viewers.delete(k);
  }
  return viewers.size;
}

function countDuelSpectators(duelId: number): number {
  const viewers = duelSpectatorHeartbeats.get(duelId);
  if (!viewers) return 0;
  const now = Date.now();
  for (const [k, ts] of viewers.entries()) {
    if (now - ts > SPECTATOR_TTL_MS) viewers.delete(k);
  }
  return viewers.size;
}

async function buildLive1v1SpectatePayload(
  duel: typeof duelsTable.$inferSelect,
  viewerKey: string,
  isAdminView: boolean,
) {
  const spectatorCount = touchDuelSpectator(duel.id, viewerKey);
  const [parts, ansRows] = await Promise.all([
    db
      .select({
        studentId: duelParticipantsTable.studentId,
        name: studentsTable.name,
        currentIndex: duelParticipantsTable.currentIndex,
        score: duelParticipantsTable.score,
        correctCount: duelParticipantsTable.correctCount,
        finishedAt: duelParticipantsTable.finishedAt,
        orderMap: duelParticipantsTable.orderMap,
      })
      .from(duelParticipantsTable)
      .innerJoin(studentsTable, eq(duelParticipantsTable.studentId, studentsTable.id))
      .where(eq(duelParticipantsTable.duelId, duel.id)),
    db
      .select({
        studentId: duelAnswersTable.studentId,
        questionIndex: duelAnswersTable.questionIndex,
        displayIndex: duelAnswersTable.displayIndex,
        isCorrect: duelAnswersTable.isCorrect,
      })
      .from(duelAnswersTable)
      .where(eq(duelAnswersTable.duelId, duel.id))
      .orderBy(asc(duelAnswersTable.displayIndex)),
  ]);

  const snapshot = duel.questionSnapshot || [];
  const totalQ = duel.totalQuestions || snapshot.length || 10;

  const buildPlayer = (pid: number | null) => {
    if (!pid) return null;
    const p = parts.find((x) => x.studentId === pid);
    if (!p) return null;
    const pAns = ansRows.filter((a) => a.studentId === pid);
    const byDisplay = new Map(pAns.map((a) => [a.displayIndex, a]));
    const dots: Array<"correct" | "wrong" | "pending"> = Array.from({ length: totalQ }, (_, i) => {
      const a = byDisplay.get(i);
      if (!a) return "pending";
      return a.isCorrect ? "correct" : "wrong";
    });
    return {
      id: p.studentId,
      name: p.name,
      started: true,
      finished: Boolean(p.finishedAt) || p.currentIndex >= totalQ,
      currentIndex: Math.min(totalQ, p.currentIndex),
      score: p.score,
      correctCount: p.correctCount,
      dots,
    };
  };

  const p1 = buildPlayer(duel.challengerId);
  const p2 = buildPlayer(duel.opponentId);

  // Pick a featured question currently in play (canonical index from challenger's order)
  const p1Part = parts.find((x) => x.studentId === duel.challengerId);
  const p1Order = p1Part?.orderMap?.questionOrder ?? snapshot.map((_, i) => i);
  const leadDispIdx = Math.min(
    Math.max(0, totalQ - 1),
    Math.max(p1?.currentIndex ?? 0, p2?.currentIndex ?? 0),
  );
  const canonicalIdx = p1Order[leadDispIdx] ?? 0;
  const featQ = snapshot[canonicalIdx] ?? snapshot[0];

  const p1AnsweredFeat = ansRows.some(
    (a) => a.studentId === duel.challengerId && a.questionIndex === canonicalIdx,
  );
  const p2AnsweredFeat = ansRows.some(
    (a) => a.studentId === duel.opponentId && a.questionIndex === canonicalIdx,
  );
  // Reveal correctIndex to student spectators ONLY after both players answered it or duel completed!
  const canRevealAnswer =
    isAdminView || duel.status === "completed" || (p1AnsweredFeat && p2AnsweredFeat);

  return {
    source: "duel_1v1" as const,
    matchId: duel.id,
    title: `${p1?.name ?? "لاعب 1"} ضد ${p2?.name ?? "لاعب 2"}`,
    subtitle: [duel.unit, duel.lesson].filter(Boolean).join(" · "),
    status: duel.status,
    winnerId: duel.winnerId,
    totalQuestions: totalQ,
    perQuestionSec: p1Part?.orderMap?.roomMeta?.perQuestionSec ?? 25,
    spectatorCount,
    isAdminView,
    player1: p1,
    player2: p2,
    featuredQuestion:
      featQ && featQ.questionType !== "matching"
        ? {
            questionNumber: leadDispIdx + 1,
            prompt: featQ.prompt,
            lesson: featQ.lesson || duel.lesson || "",
            options: featQ.options || [],
            correctIndex: canRevealAnswer ? (featQ.correctIndex ?? null) : null,
          }
        : null,
  };
}

// GET /api/learning/duels/live-matches (Active + recent 24h 1v1 challenges ONLY — never group_battle!)
router.get("/learning/duels/live-matches", requireStudent, requireDuelsAccess, async (_req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    const track = getStudentTrack(student);
    const liveCutoff = new Date(Date.now() - 20 * 60 * 1000);
    const recentCutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const [activeDuels, recentDuels] = await Promise.all([
      db
        .select({
          id: duelsTable.id,
          unit: duelsTable.unit,
          lesson: duelsTable.lesson,
          totalQuestions: duelsTable.totalQuestions,
          challengerId: duelsTable.challengerId,
          opponentId: duelsTable.opponentId,
          winnerId: duelsTable.winnerId,
          startedAt: duelsTable.startedAt,
          finishedAt: duelsTable.finishedAt,
        })
        .from(duelsTable)
        .where(
          and(
            eq(duelsTable.mode, "live_1v1"),
            eq(duelsTable.status, "active"),
            eq(duelsTable.track, track),
            sql`${duelsTable.opponentId} IS NOT NULL`,
            sql`${duelsTable.startedAt} >= ${liveCutoff}`,
            ne(duelsTable.challengerId, student.id),
            ne(duelsTable.opponentId, student.id),
          ),
        )
        .orderBy(desc(duelsTable.startedAt))
        .limit(10),
      db
        .select({
          id: duelsTable.id,
          unit: duelsTable.unit,
          lesson: duelsTable.lesson,
          totalQuestions: duelsTable.totalQuestions,
          challengerId: duelsTable.challengerId,
          opponentId: duelsTable.opponentId,
          winnerId: duelsTable.winnerId,
          startedAt: duelsTable.startedAt,
          finishedAt: duelsTable.finishedAt,
        })
        .from(duelsTable)
        .where(
          and(
            eq(duelsTable.mode, "live_1v1"),
            eq(duelsTable.status, "completed"),
            eq(duelsTable.track, track),
            sql`${duelsTable.opponentId} IS NOT NULL`,
            sql`${duelsTable.finishedAt} >= ${recentCutoff}`,
          ),
        )
        .orderBy(desc(duelsTable.finishedAt))
        .limit(6),
    ]);

    const allIds = Array.from(new Set([...activeDuels.map((d) => d.id), ...recentDuels.map((d) => d.id)]));
    if (allIds.length === 0) {
      res.json({ matches: [], recentMatches: [] });
      return;
    }

    const parts = await db
      .select({
        duelId: duelParticipantsTable.duelId,
        studentId: duelParticipantsTable.studentId,
        name: studentsTable.name,
        currentIndex: duelParticipantsTable.currentIndex,
        score: duelParticipantsTable.score,
      })
      .from(duelParticipantsTable)
      .innerJoin(studentsTable, eq(duelParticipantsTable.studentId, studentsTable.id))
      .where(inArray(duelParticipantsTable.duelId, allIds));

    const formatRow = (d: (typeof activeDuels)[number]) => {
      const p1 = parts.find((p) => p.duelId === d.id && p.studentId === d.challengerId);
      const p2 = parts.find((p) => p.duelId === d.id && p.studentId === d.opponentId);
      if (!p1 || !p2) return null;
      return {
        duelId: d.id,
        unit: d.unit,
        lesson: d.lesson,
        totalQuestions: d.totalQuestions,
        winnerId: d.winnerId,
        startedAt: d.startedAt,
        finishedAt: d.finishedAt,
        spectatorCount: countDuelSpectators(d.id),
        player1: { id: p1.studentId, name: p1.name, currentIndex: p1.currentIndex, score: p1.score },
        player2: { id: p2.studentId, name: p2.name, currentIndex: p2.currentIndex, score: p2.score },
      };
    };

    res.json({
      matches: activeDuels.map(formatRow).filter((x): x is NonNullable<typeof x> => x !== null),
      recentMatches: recentDuels.map(formatRow).filter((x): x is NonNullable<typeof x> => x !== null),
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/learning/duels/:id/spectate (Student read-only 1v1 spectator — blocks group_battle!)
router.get("/learning/duels/:id/spectate", requireStudent, requireDuelsAccess, async (req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    const track = getStudentTrack(student);
    const duelId = Number(req.params.id);
    if (!Number.isInteger(duelId) || duelId <= 0) {
      res.status(400).json({ error: "معرّف التحدي غير صالح." });
      return;
    }

    const [duel] = await db.select().from(duelsTable).where(eq(duelsTable.id, duelId)).limit(1);
    if (!duel || duel.track !== track) {
      res.status(404).json({ error: "التحدي غير موجود." });
      return;
    }
    if (duel.mode !== "live_1v1" || !duel.opponentId) {
      res.status(403).json({
        error: "المشاهدة متاحة للتحديات الفردية (1 ضد 1) فقط، وليست متاحة للمباريات الجماعية.",
      });
      return;
    }
    if (
      duel.status === "active" &&
      (duel.challengerId === student.id || duel.opponentId === student.id)
    ) {
      res.status(403).json({ error: "لا يمكنك دخول وضع المتفرج أثناء لعبك لمباراتك الخاصة." });
      return;
    }

    const payload = await buildLive1v1SpectatePayload(duel, `student:${student.id}`, false);
    res.json(payload);
  } catch (err) {
    next(err);
  }
});

// GET /api/admin/duels/:id/spectate (Admin live 1v1 spectator with full visibility)
router.get("/admin/duels/:id/spectate", requireAdmin, async (req, res, next) => {
  try {
    const duelId = Number(req.params.id);
    if (!Number.isInteger(duelId) || duelId <= 0) {
      res.status(400).json({ error: "معرّف التحدي غير صالح." });
      return;
    }
    const [duel] = await db.select().from(duelsTable).where(eq(duelsTable.id, duelId)).limit(1);
    if (!duel || duel.mode !== "live_1v1" || !duel.opponentId) {
      res.status(404).json({ error: "هذا التحدي الفردي غير متاح للمشاهدة." });
      return;
    }
    const payload = await buildLive1v1SpectatePayload(duel, "admin:0", true);
    res.json(payload);
  } catch (err) {
    next(err);
  }
});

// ── 6. Get Active Duel State (Strictly Sanitized — No Answers Leaked!) ───────
router.get("/learning/duels/:id", requireStudent, requireDuelsAccess, async (req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    const duelId = Number(req.params.id);
    if (!Number.isInteger(duelId) || duelId <= 0) {
      res.status(400).json({ error: "معرف المبارزة غير صالح." });
      return;
    }

    let [duel] = await db.select().from(duelsTable).where(eq(duelsTable.id, duelId)).limit(1);
    if (!duel || (duel.challengerId !== student.id && duel.opponentId !== student.id)) {
      res.status(404).json({ error: "المبارزة غير موجودة." });
      return;
    }

    // Record host heartbeat when polling their pending private room
    if (duel.status === "pending" && duel.challengerId === student.id) {
      roomHostLastSeen.set(duel.id, Date.now());
    }

    // Auto-finalize expired active duels so a disconnected opponent never traps a player forever!
    if (
      duel.status === "active" &&
      duel.expiresAt &&
      duel.expiresAt.getTime() < Date.now()
    ) {
      await db
        .update(duelParticipantsTable)
        .set({ finishedAt: new Date(), updatedAt: new Date() })
        .where(
          and(
            eq(duelParticipantsTable.duelId, duel.id),
            sql`${duelParticipantsTable.finishedAt} IS NULL`,
          ),
        );
      const finalized = await finalizeDuelIfReady(duel.id);
      if (finalized) {
        duel = finalized;
        emitDuelEventToStudents([duel.challengerId, duel.opponentId], {
          type: "duel:finished",
          payload: { duelId: duel.id, winnerId: duel.winnerId },
        });
      }
    }

    const participants = await db
      .select({
        participant: duelParticipantsTable,
        studentName: studentsTable.name,
        studentAvatar: studentsTable.avatarUrl,
      })
      .from(duelParticipantsTable)
      .innerJoin(studentsTable, eq(duelParticipantsTable.studentId, studentsTable.id))
      .where(eq(duelParticipantsTable.duelId, duel.id));

    const meRow = participants.find((p) => p.participant.studentId === student.id);
    const oppRow = participants.find((p) => p.participant.studentId !== student.id);

    if (!meRow) {
      res.status(403).json({ error: "أنت لست مشاركًا في هذه المبارزة." });
      return;
    }

    // Ensure questionStartedAt is stamped once duel is active
    if (duel.status === "active" && !meRow.participant.questionStartedAt) {
      await db
        .update(duelParticipantsTable)
        .set({ questionStartedAt: new Date() })
        .where(eq(duelParticipantsTable.id, meRow.participant.id));
    }

    const sanitizedQuestions = sanitizeQuestionsForParticipant(
      duel.questionSnapshot,
      meRow.participant.orderMap,
    );

    let computedHeartsLeft: number | null = null;
    if (duel.mode === "survival") {
      const survHistory = await db
        .select({ isCorrect: duelAnswersTable.isCorrect })
        .from(duelAnswersTable)
        .where(
          and(
            eq(duelAnswersTable.duelId, duel.id),
            eq(duelAnswersTable.studentId, student.id),
          ),
        )
        .orderBy(asc(duelAnswersTable.displayIndex));
      let hearts = 3;
      let streak = 0;
      for (const h of survHistory) {
        if (h.isCorrect) {
          streak += 1;
          if (streak % 5 === 0 && hearts > 0 && hearts < 3) hearts += 1;
        } else {
          streak = 0;
          hearts = Math.max(0, hearts - 1);
        }
      }
      computedHeartsLeft = hearts;
    }

    let computedSprintRemainingMs: number | null = null;
    let computedSprintFreezeRemainingMs: number | null = null;
    let computedSprintFreezesAvailable = 0;
    if (duel.mode === "sprint60") {
      const nowMs = Date.now();
      const timing = resolveSprintTiming(duel.startedAt, meRow.participant.orderMap, nowMs);
      computedSprintRemainingMs = timing.activeRemainingMs;
      computedSprintFreezeRemainingMs = timing.freezeRemainingMs;
      computedSprintFreezesAvailable = timing.freezesAvailable;
      // Only force-finish once the true server-tracked sprint deadline (including earned bonuses & freezes) has elapsed
      if (nowMs > timing.deadlineMs + 1500 && !meRow.participant.finishedAt) {
        const nowFinish = new Date(nowMs);
        await db
          .update(duelParticipantsTable)
          .set({ finishedAt: nowFinish, updatedAt: nowFinish })
          .where(eq(duelParticipantsTable.id, meRow.participant.id));
        meRow.participant.finishedAt = nowFinish;
        await finalizeDuelIfReady(duel.id);
      }
    }

    res.json({
      id: duel.id,
      mode: duel.mode,
      status: duel.status,
      subject: duel.subject,
      track: duel.track,
      unit: duel.unit,
      lesson: duel.lesson,
      totalQuestions: duel.totalQuestions,
      soloTimeLimitMs: duel.mode === "solo_trial" ? duel.totalQuestions * SOLO_TRIAL_MS_PER_QUESTION : null,
      liveQuestionTimeSec:
        duel.mode === "live_1v1"
          ? getParticipantPerQuestionSec(meRow.participant.orderMap, Math.round(LIVE_1V1_PER_QUESTION_MS / 1000))
          : null,
      graceEndsAt:
        duel.mode === "live_1v1" &&
        duel.status === "active" &&
        oppRow?.participant.finishedAt &&
        !meRow.participant.finishedAt &&
        duel.expiresAt
          ? duel.expiresAt.toISOString()
          : null,
      sprintLimitMs: computedSprintRemainingMs,
      sprintFreezeRemainingMs: computedSprintFreezeRemainingMs,
      sprintFreezesAvailable: duel.mode === "sprint60" ? computedSprintFreezesAvailable : undefined,
      heartsLeft: computedHeartsLeft,
      usedLifelines: meRow.participant.orderMap?.usedLifelines ?? {},
      startedAt: duel.startedAt,
      serverNow: new Date().toISOString(),
      finishedAt: duel.finishedAt,
      winnerId: duel.winnerId,
      me: {
        studentId: student.id,
        name: meRow.studentName,
        avatarUrl: meRow.studentAvatar,
        currentIndex: meRow.participant.currentIndex,
        correctCount: meRow.participant.correctCount,
        score: meRow.participant.score,
        totalTimeMs: meRow.participant.totalTimeMs,
        finished: meRow.participant.finishedAt !== null,
      },
      opponent: oppRow
        ? {
            studentId: oppRow.participant.studentId,
            name: oppRow.studentName,
            avatarUrl: oppRow.studentAvatar,
            currentIndex: oppRow.participant.currentIndex,
            correctCount: oppRow.participant.correctCount,
            score: oppRow.participant.score,
            totalTimeMs: oppRow.participant.totalTimeMs,
            finished: oppRow.participant.finishedAt !== null,
          }
        : null,
      questions: sanitizedQuestions,
    });
  } catch (err) {
    next(err);
  }
});

// ── 7. Submit Single Answer (Server-Authoritative Timing & Scoring) ──────────
router.post("/learning/duels/:id/answer", requireStudent, requireDuelsAccess, async (req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    const duelId = Number(req.params.id);

    const rate = checkAnswerRateLimit(student.id);
    if (!rate.allowed) {
      res.status(429).json({
        error: "سرعة إرسال الإجابات غير طبيعية، يرجى الانتظار لحظة.",
        retryAfterMs: rate.retryAfterMs,
      });
      return;
    }

    const [duel] = await db.select().from(duelsTable).where(eq(duelsTable.id, duelId)).limit(1);
    if (!duel || duel.status !== "active") {
      res.status(400).json({ error: "هذه المبارزة غير نشطة حاليًا.", code: "DUEL_NOT_ACTIVE" });
      return;
    }
    if (duel.mode === "live_1v1" && duel.expiresAt && duel.expiresAt.getTime() < Date.now()) {
      await db
        .update(duelParticipantsTable)
        .set({ finishedAt: new Date(), updatedAt: new Date() })
        .where(
          and(
            eq(duelParticipantsTable.duelId, duel.id),
            sql`${duelParticipantsTable.finishedAt} IS NULL`,
          ),
        );
      const finalized = await finalizeDuelIfReady(duel.id);
      emitDuelEventToStudents([duel.challengerId, duel.opponentId], {
        type: "duel:finished",
        payload: { duelId: duel.id, winnerId: finalized?.winnerId ?? null },
      });
      res.status(409).json({
        error: "انتهت مهلة الحسم — شوف النتيجة النهائية دلوقتي!",
        code: "DUEL_GRACE_EXPIRED",
      });
      return;
    }
    if (duel.mode === "live_1v1" && duel.startedAt && Date.now() < duel.startedAt.getTime() - 400) {
      res.status(425).json({ error: "استعد — المبارزة بتبدأ خلال لحظة!" });
      return;
    }

    const [participant] = await db
      .select()
      .from(duelParticipantsTable)
      .where(
        and(
          eq(duelParticipantsTable.duelId, duel.id),
          eq(duelParticipantsTable.studentId, student.id),
        ),
      )
      .limit(1);

    if (!participant) {
      res.status(403).json({ error: "أنت لست مشاركًا في هذه المبارزة." });
      return;
    }
    if (participant.finishedAt) {
      res.status(409).json({ error: "لقد أنهيت هذه المبارزة بالفعل." });
      return;
    }

    const displayIndex = Number(req.body?.displayIndex);
    if (!Number.isInteger(displayIndex) || displayIndex !== participant.currentIndex) {
      res.status(409).json({
        error: "ترتيب السؤال غير متطابق أو تمت الإجابة عليه مسبقًا.",
        expectedIndex: participant.currentIndex,
      });
      return;
    }

    const canonicalIdx = participant.orderMap.questionOrder[displayIndex];
    const q = duel.questionSnapshot[canonicalIdx];
    if (!q) {
      res.status(400).json({ error: "السؤال غير موجود." });
      return;
    }

    // Server-side timing ONLY (never trust client duration)
    const now = new Date();
    const startMs = participant.questionStartedAt?.getTime() ?? duel.startedAt?.getTime() ?? now.getTime();
    const timeMs = Math.max(400, Math.min(120_000, now.getTime() - startMs));

    let isCorrect = false;
    const submittedAnswer: DuelSubmittedAnswer = {};

    if (q.questionType === "matching" && Array.isArray(q.matchingPairs)) {
      const selection: number[] = Array.isArray(req.body?.matchingSelection)
        ? (req.body.matchingSelection as unknown[]).map((v: unknown) => Number(v))
        : [];
      if (selection.length !== q.matchingPairs.length) {
        res.status(400).json({ error: "يرجى توصيل جميع العناصر قبل التسليم." });
        return;
      }
      const rightOrder =
        participant.orderMap.matchingRightOrders[displayIndex] ??
        Array.from({ length: q.matchingPairs.length }, (_, i) => i);
      const canonicalChosen = selection.map((dispRightIdx: number) => rightOrder[dispRightIdx] ?? -1);
      submittedAnswer.matchingSelection = selection;
      submittedAnswer.matchingCanonical = canonicalChosen;
      isCorrect = canonicalChosen.every((canonIdx: number, leftIdx: number) => canonIdx === leftIdx);
    } else {
      const selectedDisplayIndex = Number(req.body?.selectedOptionIndex);
      const optOrder =
        participant.orderMap.optionOrders[displayIndex] ??
        Array.from({ length: q.options?.length ?? 0 }, (_, i) => i);
      if (
        !Number.isInteger(selectedDisplayIndex) ||
        selectedDisplayIndex < 0 ||
        selectedDisplayIndex >= optOrder.length
      ) {
        res.status(400).json({ error: "يرجى اختيار إجابة صالحة." });
        return;
      }
      const canonicalOptionIndex = optOrder[selectedDisplayIndex];
      submittedAnswer.selectedDisplayIndex = selectedDisplayIndex;
      submittedAnswer.selectedCanonicalIndex = canonicalOptionIndex;
      isCorrect = canonicalOptionIndex === (q.correctIndex ?? 0);
    }

    const safeQbId =
      typeof q.questionBankId === "number" && q.questionBankId > 0 ? q.questionBankId : null;

    // Check if first time correct on this question_bank_id for this student
    let isFirstTimeCorrect = false;
    if (isCorrect && safeQbId) {
      const [prevCorrect] = await db
        .select({ id: duelAnswersTable.id })
        .from(duelAnswersTable)
        .where(
          and(
            eq(duelAnswersTable.studentId, student.id),
            eq(duelAnswersTable.questionBankId, safeQbId),
            eq(duelAnswersTable.isCorrect, true),
          ),
        )
        .limit(1);
      isFirstTimeCorrect = !prevCorrect;
    }

    // Enforce real server-tracked deadline for Sprint 60s (respects earned +3s bonuses and 8s freezes!)
    if (duel.mode === "sprint60") {
      const sprintCheck = resolveSprintTiming(duel.startedAt, participant.orderMap, now.getTime());
      if (now.getTime() > sprintCheck.deadlineMs + 1500) {
        await db
          .update(duelParticipantsTable)
          .set({ finishedAt: now, updatedAt: now })
          .where(eq(duelParticipantsTable.id, participant.id));
        await finalizeDuelIfReady(duel.id);
        res.status(409).json({ error: "انتهى وقت سباق الـ 60 ثانية!" });
        return;
      }
    }

    // Only needed for `definitions` mode (which has no question_bank_id) to mark
    // repeated definitions in UI; question-bank modes already have `isFirstTimeCorrect`.
    let priorCorrectToday = 0;
    if (isCorrect && !safeQbId && duel.mode === "definitions") {
      const dayStart = getCairoDayStartDate(now);
      const normPrompt = normalizeDuelPrompt(q.prompt);
      if (normPrompt) {
        const defCnt = await db.execute<{ cnt: number }>(sql`
          SELECT count(*)::int AS cnt
          FROM duel_answers da
          JOIN duels d ON d.id = da.duel_id
          WHERE da.student_id = ${student.id}
            AND da.is_correct = true
            AND da.answered_at >= ${dayStart}
            AND d.mode = 'definitions'
            AND lower(trim(regexp_replace(coalesce(d.question_snapshot->da.question_index->>'prompt', ''), '\\s+', ' ', 'g'))) = ${normPrompt}
        `);
        priorCorrectToday = Number(defCnt.rows?.[0]?.cnt ?? 0);
      }
    }

    const { basePoints, speedBonus, pointsAwarded, repeatXpCapped } = computeAnswerPoints({
      mode: duel.mode,
      isCorrect,
      isFirstTimeCorrect,
      priorCorrectToday,
      timeMs,
    });
    const answeredBefore = Boolean(
      safeQbId ? !isFirstTimeCorrect : priorCorrectToday > 0,
    );

    // Atomic insert (DB unique constraint guarantees 1 answer per question per duel)
    const insertedAnswer = await db
      .insert(duelAnswersTable)
      .values({
        duelId: duel.id,
        studentId: student.id,
        questionBankId: safeQbId,
        questionIndex: canonicalIdx,
        displayIndex,
        submittedAnswer,
        isCorrect,
        isFirstTimeCorrect,
        pointsAwarded,
        speedBonus,
        timeMs,
        answeredAt: now,
      })
      .onConflictDoNothing()
      .returning({ id: duelAnswersTable.id });

    if (insertedAnswer.length === 0) {
      res.status(409).json({ error: "تم تسجيل إجابة هذا السؤال مسبقًا." });
      return;
    }

    // If wrong, feed into student_mistakes ("ركن غلطاتي") automatically
    if (!isCorrect && q.questionType !== "matching" && student.status !== "guest_trial") {
      const mistakeItem: MistakeRecordingItem = {
        questionBankId: safeQbId ?? undefined,
        unit: q.unit ?? duel.unit,
        lesson: q.lesson ?? duel.lesson,
        question: {
          prompt: q.prompt,
          options: q.options ?? [],
          correctIndex: q.correctIndex ?? 0,
          explanation: q.explanation ?? undefined,
          questionType: q.questionType,
        },
        selectedOption: submittedAnswer.selectedCanonicalIndex ?? -1,
        isCorrect: false,
      };
      void recordSubmissionMistakes({
        studentId: student.id,
        stage: student.grade,
        unit: q.unit ?? duel.unit,
        lesson: q.lesson ?? duel.lesson,
        sourceType: "duel",
        sourceId: duel.id,
        items: [mistakeItem],
      }).catch(() => {});
    }

    // Recompute survival hearts accurately from answer history (every 5 consecutive correct recovers +1 heart up to 3)
    let heartsLeft: number | null = null;
    let heartRecovered = false;
    let freezeEarned = false;

    if (duel.mode === "survival" || duel.mode === "sprint60") {
      const history = await db
        .select({ isCorrect: duelAnswersTable.isCorrect })
        .from(duelAnswersTable)
        .where(
          and(
            eq(duelAnswersTable.duelId, duel.id),
            eq(duelAnswersTable.studentId, student.id),
          ),
        )
        .orderBy(asc(duelAnswersTable.displayIndex));

      if (duel.mode === "survival") {
        const survival = evaluateSurvivalState(history);
        heartsLeft = survival.heartsLeft;
        heartRecovered = survival.heartRecovered;
      }
      if (duel.mode === "sprint60") {
        freezeEarned = evaluateSprintFreezeEarned(history, isCorrect);
      }
    }

    const nextIndex = displayIndex + 1;
    const nextCorrect = participant.correctCount + (isCorrect ? 1 : 0);
    const finished =
      nextIndex >= duel.totalQuestions ||
      (duel.mode === "survival" && heartsLeft === 0);
    const nextScore = participant.score + pointsAwarded;
    const nextTotalTime = participant.totalTimeMs + timeMs;

    let updatedOrderMapForSprint: DuelParticipantOrderMap | undefined;
    let sprintRemainingMsResp: number | undefined;
    let sprintFreezeRemainingMsResp: number | undefined;
    let sprintFreezesAvailableResp: number | undefined;
    let sprintSpeedBonusSecResp: number | undefined;

    if (duel.mode === "sprint60") {
      // Refresh latest participant.orderMap so concurrent /sprint-freeze updates are never clobbered
      const [freshP] = await db
        .select({ orderMap: duelParticipantsTable.orderMap })
        .from(duelParticipantsTable)
        .where(eq(duelParticipantsTable.id, participant.id))
        .limit(1);
      const baseMap = freshP?.orderMap ?? participant.orderMap;
      const curTiming = resolveSprintTiming(duel.startedAt, baseMap, now.getTime());
      const speedBonusMs = isCorrect && timeMs <= 8000 ? SPRINT60_SPEED_BONUS_MS : 0;
      if (speedBonusMs > 0) {
        sprintSpeedBonusSecResp = Math.round(speedBonusMs / 1000);
      }
      const nextDeadlineMs = Math.max(curTiming.deadlineMs, now.getTime()) + speedBonusMs;
      const nextFreezesAvailable = curTiming.freezesAvailable + (freezeEarned ? 1 : 0);
      updatedOrderMapForSprint = {
        ...baseMap,
        sprintMeta: {
          deadlineMs: nextDeadlineMs,
          freezesAvailable: nextFreezesAvailable,
          frozenUntilMs: curTiming.frozenUntilMs,
        },
      };
      const postTiming = resolveSprintTiming(duel.startedAt, updatedOrderMapForSprint, now.getTime());
      sprintRemainingMsResp = postTiming.activeRemainingMs;
      sprintFreezeRemainingMsResp = postTiming.freezeRemainingMs;
      sprintFreezesAvailableResp = postTiming.freezesAvailable;
    }

    await db
      .update(duelParticipantsTable)
      .set({
        currentIndex: nextIndex,
        correctCount: nextCorrect,
        score: nextScore,
        totalTimeMs: nextTotalTime,
        ...(updatedOrderMapForSprint ? { orderMap: updatedOrderMapForSprint } : {}),
        questionStartedAt: finished ? participant.questionStartedAt : now,
        finishedAt: finished ? now : null,
        updatedAt: now,
      })
      .where(
        and(
          eq(duelParticipantsTable.id, participant.id),
          eq(duelParticipantsTable.currentIndex, displayIndex),
        ),
      );

    emitDuelEventToStudents([duel.challengerId, duel.opponentId], {
      type: "duel:progress",
      payload: {
        duelId: duel.id,
        studentId: student.id,
        currentIndex: nextIndex,
        totalQuestions: duel.totalQuestions,
        correctCount: nextCorrect,
        score: nextScore,
        totalTimeMs: nextTotalTime,
        finished,
      },
    });

    let duelCompleted = false;
    let graceEndsAt: string | null = null;
    if (finished) {
      const finalized = await finalizeDuelIfReady(duel.id);
      duelCompleted = finalized?.status === "completed";

      // Anti-stall decisive countdown: once first player finishes live_1v1, clamp deadline fairly!
      if (!duelCompleted && duel.mode === "live_1v1") {
        graceEndsAt = await startLive1v1GraceCountdown(duel, student, now);
      }
    }

    res.json({
      isCorrect,
      isFirstTimeCorrect,
      basePoints,
      speedBonus,
      pointsAwarded,
      repeatXpCapped,
      answeredBefore,
      timeMs,
      currentIndex: nextIndex,
      totalQuestions: duel.totalQuestions,
      score: nextScore,
      correctCount: nextCorrect,
      heartsLeft,
      heartRecovered,
      freezeEarned,
      sprintRemainingMs: sprintRemainingMsResp,
      sprintFreezeRemainingMs: sprintFreezeRemainingMsResp,
      sprintFreezesAvailable: sprintFreezesAvailableResp,
      sprintSpeedBonusSec: sprintSpeedBonusSecResp,
      finished,
      duelCompleted,
      graceEndsAt,
    });
  } catch (err) {
    next(err);
  }
});

async function startLive1v1GraceCountdown(
  duel: typeof duelsTable.$inferSelect,
  finisher: ApprovedStudent,
  now: Date,
): Promise<string | null> {
  if (duel.mode !== "live_1v1") return null;
  const [other] = await db
    .select({
      currentIndex: duelParticipantsTable.currentIndex,
      finishedAt: duelParticipantsTable.finishedAt,
    })
    .from(duelParticipantsTable)
    .where(
      and(
        eq(duelParticipantsTable.duelId, duel.id),
        ne(duelParticipantsTable.studentId, finisher.id),
      ),
    )
    .limit(1);
  if (!other || other.finishedAt) return null;

  const remainingQuestions = Math.max(1, duel.totalQuestions - (other.currentIndex ?? 0));
  const graceMs = Math.max(LIVE_1V1_GRACE_MS, Math.min(90_000, remainingQuestions * 12_000));
  const graceDeadline = new Date(now.getTime() + graceMs);
  const clamped =
    duel.expiresAt && duel.expiresAt.getTime() < graceDeadline.getTime()
      ? duel.expiresAt
      : graceDeadline;
  await db
    .update(duelsTable)
    .set({ expiresAt: clamped, updatedAt: now })
    .where(and(eq(duelsTable.id, duel.id), eq(duelsTable.status, "active")));

  const actualGraceMs = Math.max(0, clamped.getTime() - now.getTime());
  const graceEndsAt = clamped.toISOString();
  emitDuelEventToStudents([duel.challengerId, duel.opponentId], {
    type: "duel:grace_countdown",
    payload: {
      duelId: duel.id,
      finishedByStudentId: finisher.id,
      finishedByName: finisher.name,
      graceEndsAt,
      serverNow: now.toISOString(),
      graceMs: actualGraceMs,
      graceSeconds: Math.max(1, Math.round(actualGraceMs / 1000)),
    },
  });
  return graceEndsAt;
}

// ── 7b. Live 1v1 Per-Question Timeout (Prevents mid-question AFK stall after 25s) ──
router.post("/learning/duels/:id/timeout-question", requireStudent, requireDuelsAccess, async (req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    const duelId = Number(req.params.id);
    const displayIndex = Number(req.body?.displayIndex);

    const [duel] = await db.select().from(duelsTable).where(eq(duelsTable.id, duelId)).limit(1);
    if (!duel || duel.status !== "active" || duel.mode !== "live_1v1") {
      res.status(400).json({ error: "هذه المبارزة غير نشطة أو لا تدعم تخطي الوقت.", code: "DUEL_NOT_ACTIVE" });
      return;
    }

    const [participant] = await db
      .select()
      .from(duelParticipantsTable)
      .where(and(eq(duelParticipantsTable.duelId, duel.id), eq(duelParticipantsTable.studentId, student.id)))
      .limit(1);

    if (!participant || participant.finishedAt) {
      res.status(409).json({ error: "لقد أنهيت هذه المبارزة بالفعل." });
      return;
    }
    if (!Number.isInteger(displayIndex) || displayIndex !== participant.currentIndex) {
      res.status(409).json({ error: "تم تحديث السؤال بالفعل.", expectedIndex: participant.currentIndex });
      return;
    }

    const now = new Date();
    const startMs = participant.questionStartedAt?.getTime() ?? duel.startedAt?.getTime() ?? now.getTime();
    const elapsedMs = now.getTime() - startMs;
    const perQuestionMs = getParticipantPerQuestionSec(participant.orderMap, Math.round(LIVE_1V1_PER_QUESTION_MS / 1000)) * 1000;
    if (elapsedMs < perQuestionMs - 2000) {
      res.status(425).json({ error: "الوقت لم ينتهِ بعد." });
      return;
    }

    const canonicalIdx = participant.orderMap.questionOrder[displayIndex];
    const q = duel.questionSnapshot[canonicalIdx];
    const safeQbId = q && typeof q.questionBankId === "number" && q.questionBankId > 0 ? q.questionBankId : null;

    const inserted = await db
      .insert(duelAnswersTable)
      .values({
        duelId: duel.id,
        studentId: student.id,
        questionBankId: safeQbId,
        questionIndex: canonicalIdx ?? displayIndex,
        displayIndex,
        submittedAnswer: { selectedDisplayIndex: -1, selectedCanonicalIndex: -1 },
        isCorrect: false,
        isFirstTimeCorrect: false,
        pointsAwarded: 0,
        speedBonus: 0,
        timeMs: LIVE_1V1_PER_QUESTION_MS,
        answeredAt: now,
      })
      .onConflictDoNothing()
      .returning({ id: duelAnswersTable.id });

    if (inserted.length === 0) {
      res.status(409).json({ error: "تم تسجيل هذا السؤال مسبقًا." });
      return;
    }

    const nextIndex = displayIndex + 1;
    const finished = nextIndex >= duel.totalQuestions;
    const nextTotalTime = participant.totalTimeMs + LIVE_1V1_PER_QUESTION_MS;

    await db
      .update(duelParticipantsTable)
      .set({
        currentIndex: nextIndex,
        totalTimeMs: nextTotalTime,
        questionStartedAt: finished ? participant.questionStartedAt : now,
        finishedAt: finished ? now : null,
        updatedAt: now,
      })
      .where(and(eq(duelParticipantsTable.id, participant.id), eq(duelParticipantsTable.currentIndex, displayIndex)));

    emitDuelEventToStudents([duel.challengerId, duel.opponentId], {
      type: "duel:progress",
      payload: {
        duelId: duel.id,
        studentId: student.id,
        currentIndex: nextIndex,
        totalQuestions: duel.totalQuestions,
        correctCount: participant.correctCount,
        score: participant.score,
        totalTimeMs: nextTotalTime,
        finished,
      },
    });

    let duelCompleted = false;
    let graceEndsAt: string | null = null;
    if (finished) {
      const finalized = await finalizeDuelIfReady(duel.id);
      duelCompleted = finalized?.status === "completed";
      if (!duelCompleted && duel.mode === "live_1v1") {
        graceEndsAt = await startLive1v1GraceCountdown(duel, student, now);
      }
    }

    res.json({
      timedOut: true,
      currentIndex: nextIndex,
      totalQuestions: duel.totalQuestions,
      score: participant.score,
      correctCount: participant.correctCount,
      finished,
      duelCompleted,
      graceEndsAt,
    });
  } catch (err) {
    next(err);
  }
});

// ── 8. Final Result & Mistake Review ─────────────────────────────────────────
router.get("/learning/duels/:id/result", requireStudent, requireDuelsAccess, async (req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    const duelId = Number(req.params.id);

    let [duel] = await db.select().from(duelsTable).where(eq(duelsTable.id, duelId)).limit(1);
    if (!duel || (duel.challengerId !== student.id && duel.opponentId !== student.id)) {
      res.status(404).json({ error: "المبارزة غير موجودة." });
      return;
    }

    // Record host heartbeat when polling their pending private room
    if (duel.status === "pending" && duel.challengerId === student.id) {
      roomHostLastSeen.set(duel.id, Date.now());
    }

    // Auto-finalize expired active duels so a disconnected opponent never traps a player forever!
    if (
      duel.status === "active" &&
      duel.expiresAt &&
      duel.expiresAt.getTime() < Date.now()
    ) {
      await db
        .update(duelParticipantsTable)
        .set({ finishedAt: new Date(), updatedAt: new Date() })
        .where(
          and(
            eq(duelParticipantsTable.duelId, duel.id),
            sql`${duelParticipantsTable.finishedAt} IS NULL`,
          ),
        );
      const finalized = await finalizeDuelIfReady(duel.id);
      if (finalized) {
        duel = finalized;
        emitDuelEventToStudents([duel.challengerId, duel.opponentId], {
          type: "duel:finished",
          payload: { duelId: duel.id, winnerId: duel.winnerId },
        });
      }
    }

    const participants = await db
      .select({
        participant: duelParticipantsTable,
        studentName: studentsTable.name,
        studentAvatar: studentsTable.avatarUrl,
      })
      .from(duelParticipantsTable)
      .innerJoin(studentsTable, eq(duelParticipantsTable.studentId, studentsTable.id))
      .where(eq(duelParticipantsTable.duelId, duel.id));

    const meRow = participants.find((p) => p.participant.studentId === student.id);
    const oppRow = participants.find((p) => p.participant.studentId !== student.id);

    if (!meRow || !meRow.participant.finishedAt) {
      res.status(403).json({ error: "النتيجة والمراجعة تظهر فقط بعد إنهاء المبارزة." });
      return;
    }

    const myAnswers = await db
      .select()
      .from(duelAnswersTable)
      .where(
        and(
          eq(duelAnswersTable.duelId, duel.id),
          eq(duelAnswersTable.studentId, student.id),
        ),
      )
      .orderBy(asc(duelAnswersTable.displayIndex));

    const review = myAnswers.map((ans) => {
      const q = duel.questionSnapshot[ans.questionIndex];
      let yourAnswerText = "";
      let correctAnswerText = "";

      if (q?.questionType === "matching" && Array.isArray(q.matchingPairs)) {
        const chosenCanon = ans.submittedAnswer.matchingCanonical ?? [];
        yourAnswerText = q.matchingPairs
          .map((pair, i) => `${pair.left} ← ${q.matchingPairs![chosenCanon[i]]?.right ?? "—"}`)
          .join(" | ");
        correctAnswerText = q.matchingPairs
          .map((pair) => `${pair.left} ← ${pair.right}`)
          .join(" | ");
      } else {
        const chosenIdx = ans.submittedAnswer.selectedCanonicalIndex ?? -1;
        const correctIdx = q?.correctIndex ?? 0;
        yourAnswerText = q?.options?.[chosenIdx] ?? "—";
        correctAnswerText = q?.options?.[correctIdx] ?? "—";
      }

      return {
        displayIndex: ans.displayIndex,
        questionType: q?.questionType ?? "mcq",
        prompt: q?.prompt ?? "",
        yourAnswerText,
        correctAnswerText,
        explanation: q?.explanation ?? null,
        isCorrect: ans.isCorrect,
        isFirstTimeCorrect: ans.isFirstTimeCorrect,
        pointsAwarded: ans.pointsAwarded,
        speedBonus: ans.speedBonus,
        timeMs: ans.timeMs,
      };
    });

    const isHeadToHeadResult = duel.mode === "live_1v1" || duel.mode === "deferred";
    const isDraw = duel.status === "completed" && duel.winnerId === null && isHeadToHeadResult;
    const outcome =
      duel.status === "awaiting_opponent"
        ? "deferred_waiting"
        : duel.status !== "completed"
          ? "waiting_opponent"
          : isDraw
            ? "draw"
            : duel.winnerId === student.id
              ? "win"
              : "loss";

    const correctAnswerTimes = myAnswers.filter((a) => a.isCorrect && a.timeMs > 0).map((a) => a.timeMs);
    const allAnswerTimes = myAnswers.filter((a) => a.timeMs > 0).map((a) => a.timeMs);
    const fastestAnswerMs =
      correctAnswerTimes.length > 0
        ? Math.min(...correctAnswerTimes)
        : allAnswerTimes.length > 0
          ? Math.min(...allAnswerTimes)
          : 0;
    const accuracyDenominator =
      duel.mode === "sprint60" || duel.mode === "survival"
        ? myAnswers.length
        : duel.totalQuestions;
    const accuracyPercent =
      accuracyDenominator > 0
        ? Math.min(100, Math.round((meRow.participant.correctCount / accuracyDenominator) * 100))
        : 0;

    let unitBlitzEvaluation: {
      tierLabel: string;
      tierGrade: "excellent" | "very_good" | "good" | "needs_review";
      lessonBreakdown: Array<{ lesson: string; correct: number; total: number; accuracy: number }>;
    } | null = null;

    if (duel.mode === "unit_blitz") {
      const tierGrade =
        accuracyPercent >= 90
          ? "excellent"
          : accuracyPercent >= 75
            ? "very_good"
            : accuracyPercent >= 55
              ? "good"
              : "needs_review";
      const tierLabel =
        tierGrade === "excellent"
          ? "ممتاز — لمّيت الوحدة بامتياز!"
          : tierGrade === "very_good"
            ? "جيد جدًا — جاهز للامتحان!"
            : tierGrade === "good"
              ? "جيد — راجع نقاط الضعف بسرعة"
              : "محتاج مراجعة سريعة على الوحدة";

      const byLesson = new Map<string, { correct: number; total: number }>();
      for (const ans of myAnswers) {
        const q = duel.questionSnapshot[ans.questionIndex];
        const lName = String(q?.lesson || "درس عام").trim();
        const curr = byLesson.get(lName) ?? { correct: 0, total: 0 };
        curr.total += 1;
        if (ans.isCorrect) curr.correct += 1;
        byLesson.set(lName, curr);
      }

      const lessonBreakdown = Array.from(byLesson.entries())
        .map(([lesson, stats]) => ({
          lesson,
          correct: stats.correct,
          total: stats.total,
          accuracy: stats.total > 0 ? Math.round((stats.correct / stats.total) * 100) : 0,
        }))
        .sort((a, b) => parseLessonSortOrder(a.lesson) - parseLessonSortOrder(b.lesson));

      unitBlitzEvaluation = { tierLabel, tierGrade, lessonBreakdown };
    }

    // Compute lesson coverage so students can immediately continue with UNSEEN questions & earn more points!
    let lessonCoverage: {
      totalQuestions: number;
      solvedQuestions: number;
      remainingQuestions: number;
      coveragePercent: number;
      nextBatchCount: number;
      estimatedBonusPoints: number;
    } | null = null;

    const isSingleRealLesson =
      duel.mode !== "unit_blitz" &&
      duel.mode !== "daily_challenge" &&
      duel.mode !== "definitions" &&
      !duel.lesson.includes(" + ") &&
      !duel.lesson.startsWith("مختار:") &&
      !duel.unit.includes("وحدات مختارة") &&
      !duel.unit.includes("دروس مختارة");

    if (isSingleRealLesson) {
      const trackForCoverage = getStudentTrack(student);
      const lessonRows = await db
        .select()
        .from(questionBankTable)
        .where(and(eq(questionBankTable.unit, duel.unit), eq(questionBankTable.lesson, duel.lesson)));

      const eligibleIds = new Set<number>();
      for (const row of lessonRows) {
        if (!isRowForStudentTrack(row, student)) continue;
        if (normalizeSubjectForTrack(row.subject, trackForCoverage) !== duel.subject) continue;
        if (!resolveQuestionType(row.question)) continue;
        eligibleIds.add(row.id);
      }

      if (eligibleIds.size > 0) {
        const duelSeenRows = await db
          .select({ questionBankId: duelAnswersTable.questionBankId })
          .from(duelAnswersTable)
          .where(
            and(
              eq(duelAnswersTable.studentId, student.id),
              sql`${duelAnswersTable.questionBankId} IS NOT NULL`,
            ),
          );

        const solvedInLesson = new Set<number>();
        for (const r of duelSeenRows) {
          if (r.questionBankId && eligibleIds.has(r.questionBankId)) solvedInLesson.add(r.questionBankId);
        }

        const totalQuestions = eligibleIds.size;
        const solvedQuestions = solvedInLesson.size;
        const remainingQuestions = Math.max(0, totalQuestions - solvedQuestions);
        const coveragePercent = Math.min(100, Math.round((solvedQuestions / totalQuestions) * 100));
        const nextBatchCount = Math.min(10, remainingQuestions);
        lessonCoverage = {
          totalQuestions,
          solvedQuestions,
          remainingQuestions,
          coveragePercent,
          nextBatchCount,
          estimatedBonusPoints: nextBatchCount * 15,
        };
      }
    }

    const pairPointsCapped =
      (duel.mode === "live_1v1" || duel.mode === "deferred") &&
      duel.challengerId &&
      duel.opponentId
        ? (await getCompletedDailyMatchesBetween(duel.challengerId, duel.opponentId)) > DAILY_POINTS_CAP_SAME_OPPONENT
        : false;

    res.json({
      id: duel.id,
      mode: duel.mode,
      status: duel.status,
      subject: duel.subject,
      track: duel.track,
      unit: duel.unit,
      lesson: duel.lesson,
      totalQuestions: duel.totalQuestions,
      outcome,
      pairPointsCapped,
      unlockedNextLesson:
        outcome === "win" &&
        duel.mode !== "unit_blitz" &&
        duel.mode !== "daily_challenge" &&
        duel.mode !== "definitions" &&
        !duel.lesson.includes(" + ") &&
        !duel.lesson.startsWith("مختار:"),
      accuracyPercent,
      fastestAnswerMs,
      unitBlitzEvaluation,
      lessonCoverage,
      me: {
        studentId: student.id,
        name: meRow.studentName,
        avatarUrl: meRow.studentAvatar,
        correctCount: meRow.participant.correctCount,
        score: meRow.participant.score,
        totalTimeMs: meRow.participant.totalTimeMs,
      },
      opponentGraceEndsAt:
        outcome === "waiting_opponent" && duel.mode === "live_1v1" && duel.expiresAt
          ? duel.expiresAt.toISOString()
          : null,
      serverNow: new Date().toISOString(),
      opponent: oppRow
        ? {
            studentId: oppRow.participant.studentId,
            name: oppRow.studentName,
            avatarUrl: oppRow.studentAvatar,
            currentIndex: oppRow.participant.currentIndex,
            correctCount: oppRow.participant.correctCount,
            score: oppRow.participant.score,
            totalTimeMs: oppRow.participant.totalTimeMs,
            finished: oppRow.participant.finishedAt !== null,
          }
        : null,
      review,
      mistakesCount: review.filter((r) => !r.isCorrect).length,
    });
  } catch (err) {
    next(err);
  }
});

// ── 10. Phase 4: Teacher / Admin Duels Analytics Dashboard ───────────────────
const adminAnalyticsCache = new Map<string, { ts: number; data: unknown }>();
const ADMIN_ANALYTICS_CACHE_TTL_MS = 60_000;

router.get("/admin/duels/analytics", requireAdmin, async (req, res, next) => {
  try {
    const trackFilter = String(req.query.track || "all").trim();
    const subjectFilter = String(req.query.subject || "").trim();
    const cacheKey = `${trackFilter}::${subjectFilter}`;
    const forceRefresh = req.query.refresh === "1" || req.query.refresh === "true";

    if (!forceRefresh) {
      const cached = adminAnalyticsCache.get(cacheKey);
      if (cached && Date.now() - cached.ts < ADMIN_ANALYTICS_CACHE_TTL_MS) {
        res.json(cached.data);
        return;
      }
    }

    const answerConds = [eq(studentsTable.status, "approved")];
    if (trackFilter !== "all") answerConds.push(eq(duelsTable.track, trackFilter));
    if (subjectFilter) answerConds.push(eq(duelsTable.subject, subjectFilter));

    const [profiles, progressRows, allDuels, answerSummaryRows, missedAggRows] = await Promise.all([
      db
        .select({
          studentId: duelProfilesTable.studentId,
          studentName: studentsTable.name,
          studentPhone: studentsTable.phone,
          subject: duelProfilesTable.subject,
          track: duelProfilesTable.track,
          totalPoints: duelProfilesTable.totalPoints,
          weeklyPoints: duelProfilesTable.weeklyPoints,
          currentStreak: duelProfilesTable.currentStreak,
          wins: duelProfilesTable.wins,
          losses: duelProfilesTable.losses,
        })
        .from(duelProfilesTable)
        .innerJoin(studentsTable, eq(duelProfilesTable.studentId, studentsTable.id))
        .where(eq(studentsTable.status, "approved")),
      db
        .select({
          studentId: duelLessonProgressTable.studentId,
          studentName: studentsTable.name,
          studentPhone: studentsTable.phone,
          subject: duelLessonProgressTable.subject,
          track: duelLessonProgressTable.track,
          unit: duelLessonProgressTable.unit,
          lesson: duelLessonProgressTable.lesson,
          level: duelLessonProgressTable.level,
          unlocked: duelLessonProgressTable.unlocked,
          winsCount: duelLessonProgressTable.winsCount,
          duelsPlayed: duelLessonProgressTable.duelsPlayed,
          bestScore: duelLessonProgressTable.bestScore,
          unlockedAt: duelLessonProgressTable.unlockedAt,
        })
        .from(duelLessonProgressTable)
        .innerJoin(studentsTable, eq(duelLessonProgressTable.studentId, studentsTable.id))
        .where(eq(studentsTable.status, "approved")),
      // CRITICAL PERF FIX: Never select question_snapshot JSONB blob here!
      db
        .select({
          id: duelsTable.id,
          mode: duelsTable.mode,
          status: duelsTable.status,
          track: duelsTable.track,
          subject: duelsTable.subject,
          unit: duelsTable.unit,
          lesson: duelsTable.lesson,
          totalQuestions: duelsTable.totalQuestions,
          challengerId: duelsTable.challengerId,
          opponentId: duelsTable.opponentId,
          winnerId: duelsTable.winnerId,
          createdAt: duelsTable.createdAt,
          finishedAt: duelsTable.finishedAt,
        })
        .from(duelsTable),
      // Aggregate total/correct answers directly in PostgreSQL instead of pulling every row into Node RAM
      db
        .select({
          totalAnswers: sql<number>`count(*)::int`,
          correctAnswers: sql<number>`coalesce(sum(case when ${duelAnswersTable.isCorrect} then 1 else 0 end), 0)::int`,
        })
        .from(duelAnswersTable)
        .innerJoin(studentsTable, eq(duelAnswersTable.studentId, studentsTable.id))
        .innerJoin(duelsTable, eq(duelAnswersTable.duelId, duelsTable.id))
        .where(and(...answerConds)),
      // Aggregate top 15 missed questionBankIds in PostgreSQL, then join question_bank for ONLY those 15 rows
      db
        .select({
          questionBankId: duelAnswersTable.questionBankId,
          totalAttempts: sql<number>`count(*)::int`,
          wrongCount: sql<number>`coalesce(sum(case when not ${duelAnswersTable.isCorrect} then 1 else 0 end), 0)::int`,
        })
        .from(duelAnswersTable)
        .innerJoin(studentsTable, eq(duelAnswersTable.studentId, studentsTable.id))
        .innerJoin(duelsTable, eq(duelAnswersTable.duelId, duelsTable.id))
        .where(and(...answerConds, sql`${duelAnswersTable.questionBankId} IS NOT NULL`))
        .groupBy(duelAnswersTable.questionBankId)
        .having(sql`sum(case when not ${duelAnswersTable.isCorrect} then 1 else 0 end) > 0`)
        .orderBy(
          sql`sum(case when not ${duelAnswersTable.isCorrect} then 1 else 0 end) desc`,
          sql`sum(case when not ${duelAnswersTable.isCorrect} then 1 else 0 end)::float / greatest(count(*), 1) desc`,
        )
        .limit(15),
    ]);

    const matchFilters = (row: { track?: string | null; subject?: string | null }) => {
      if (trackFilter !== "all" && row.track !== trackFilter) return false;
      if (subjectFilter && row.subject !== subjectFilter) return false;
      return true;
    };

    const filteredProfiles = profiles.filter(matchFilters);
    const filteredProgress = progressRows.filter(matchFilters);
    const filteredDuels = allDuels.filter(matchFilters);

    const subjects = Array.from(
      new Set([
        ...profiles.map((p) => p.subject),
        ...allDuels.map((d) => d.subject),
      ].filter(Boolean)),
    );

    // 1. Summary KPIs
    const totalAnswers = answerSummaryRows[0]?.totalAnswers ?? 0;
    const correctAnswers = answerSummaryRows[0]?.correctAnswers ?? 0;
    const avgAccuracyPercent =
      totalAnswers > 0 ? Math.round((correctAnswers / totalAnswers) * 100) : 0;

    // 2. Who unlocked each level (Lesson progression matrix)
    const lessonMap = new Map<
      string,
      {
        subject: string;
        track: string;
        unit: string;
        lesson: string;
        unlockedCount: number;
        completedCount: number;
        totalDuelsPlayed: number;
        scoreSum: number;
        scoreCount: number;
        unlockedStudents: Array<{ studentId: number; name: string; winsCount: number; bestScore: number }>;
      }
    >();

    for (const row of filteredProgress) {
      const key = `${row.subject}|||${row.track}|||${row.unit}|||${row.lesson}`;
      let bucket = lessonMap.get(key);
      if (!bucket) {
        bucket = {
          subject: row.subject,
          track: row.track,
          unit: row.unit,
          lesson: row.lesson,
          unlockedCount: 0,
          completedCount: 0,
          totalDuelsPlayed: 0,
          scoreSum: 0,
          scoreCount: 0,
          unlockedStudents: [],
        };
        lessonMap.set(key, bucket);
      }
      if (row.unlocked) {
        bucket.unlockedCount += 1;
        bucket.unlockedStudents.push({
          studentId: row.studentId,
          name: row.studentName,
          winsCount: row.winsCount,
          bestScore: row.bestScore,
        });
      }
      if (row.winsCount > 0) bucket.completedCount += 1;
      bucket.totalDuelsPlayed += row.duelsPlayed;
      if (row.bestScore > 0) {
        bucket.scoreSum += row.bestScore;
        bucket.scoreCount += 1;
      }
    }

    const lessonUnlocks = Array.from(lessonMap.values())
      .map((b) => ({
        subject: b.subject,
        track: b.track,
        unit: b.unit,
        lesson: b.lesson,
        unlockedCount: b.unlockedCount,
        completedCount: b.completedCount,
        totalDuelsPlayed: b.totalDuelsPlayed,
        avgBestScore: b.scoreCount > 0 ? Math.round(b.scoreSum / b.scoreCount) : 0,
        unlockedStudents: b.unlockedStudents
          .sort((a, b2) => b2.winsCount - a.winsCount || b2.bestScore - a.bestScore)
          .slice(0, 8),
      }))
      .sort((a, b) => {
        const uDiff = parseUnitSortOrder(a.unit) - parseUnitSortOrder(b.unit);
        if (uDiff !== 0) return uDiff;
        return parseLessonSortOrder(a.lesson) - parseLessonSortOrder(b.lesson);
      });

    // 3. Students who genuinely need help on a lesson (0 wins AND either >=2 attempts or low score <60, excluding high-scoring close 1v1 losses)
    const stuckStudents = filteredProgress
      .filter(
        (r) =>
          r.winsCount === 0 &&
          r.bestScore < 140 &&
          (r.duelsPlayed >= 2 || (r.duelsPlayed >= 1 && r.bestScore < 60)),
      )
      .sort((a, b) => b.duelsPlayed - a.duelsPlayed || a.bestScore - b.bestScore)
      .slice(0, 30)
      .map((r) => ({
        studentId: r.studentId,
        name: r.studentName,
        phone: r.studentPhone,
        subject: r.subject,
        track: r.track,
        unit: r.unit,
        lesson: r.lesson,
        attempts: r.duelsPlayed,
        bestScore: r.bestScore,
        severity: (r.duelsPlayed >= 3 || r.bestScore === 0 ? "high" : "medium") as "high" | "medium",
      }));

    // 4. Most-missed questions across duels (fetch question JSONB for ONLY the top 15 IDs)
    const missedIds = missedAggRows
      .map((r) => r.questionBankId)
      .filter((id): id is number => typeof id === "number" && id > 0);
    const missedQbRows =
      missedIds.length > 0
        ? await db
            .select({
              id: questionBankTable.id,
              unit: questionBankTable.unit,
              lesson: questionBankTable.lesson,
              question: questionBankTable.question,
            })
            .from(questionBankTable)
            .where(inArray(questionBankTable.id, missedIds))
        : [];
    const qbById = new Map(missedQbRows.map((q) => [q.id, q]));

    const mostMissedQuestions = missedAggRows
      .filter((r): r is { questionBankId: number; totalAttempts: number; wrongCount: number } =>
        typeof r.questionBankId === "number",
      )
      .map((r) => {
        const qb = qbById.get(r.questionBankId);
        return {
          questionBankId: r.questionBankId,
          prompt: qb?.question?.prompt ?? "سؤال من بنك الأسئلة",
          questionType: qb?.question?.questionType ?? "mcq",
          unit: qb?.unit ?? qb?.question?.unit ?? "—",
          lesson: qb?.lesson ?? qb?.question?.lesson ?? "—",
          wrongCount: r.wrongCount,
          totalAttempts: r.totalAttempts,
          missRatePercent: Math.round((r.wrongCount / Math.max(1, r.totalAttempts)) * 100),
        };
      });

    const duelsPublicEnabled = await getDuelsPublicEnabled();

    // 5. Live Playing Now (active/pending rounds updated in the last 15 minutes) + Last 24h Unit/Lesson Activity
    const fifteenMinAgo = new Date(Date.now() - 15 * 60 * 1000);
    const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000);
    const twoMinAgoMs = Date.now() - 2 * 60 * 1000;

    const liveRows = await db
      .select({
        duelId: duelsTable.id,
        mode: duelsTable.mode,
        status: duelsTable.status,
        track: duelsTable.track,
        subject: duelsTable.subject,
        unit: duelsTable.unit,
        lesson: duelsTable.lesson,
        totalQuestions: duelsTable.totalQuestions,
        studentId: duelParticipantsTable.studentId,
        studentName: studentsTable.name,
        currentIndex: duelParticipantsTable.currentIndex,
        correctCount: duelParticipantsTable.correctCount,
        score: duelParticipantsTable.score,
        finishedAt: duelParticipantsTable.finishedAt,
        updatedAt: duelParticipantsTable.updatedAt,
      })
      .from(duelParticipantsTable)
      .innerJoin(duelsTable, eq(duelParticipantsTable.duelId, duelsTable.id))
      .innerJoin(studentsTable, eq(duelParticipantsTable.studentId, studentsTable.id))
      .where(
        and(
          inArray(duelsTable.status, ["active", "pending"]),
          gte(duelParticipantsTable.updatedAt, fiveMinAgo),
          sql`${duelParticipantsTable.finishedAt} IS NULL`,
        ),
      )
      .orderBy(desc(duelParticipantsTable.updatedAt))
      .limit(50);

    const filteredLive = liveRows.filter((r) => {
      if (trackFilter !== "all" && r.track !== trackFilter) return false;
      if (subjectFilter && r.subject !== subjectFilter) return false;
      // Hide abandoned 0-answer sessions older than 2 minutes if the student is no longer connected via WebSocket
      const onlineWs = isStudentOnlineInDuels(r.studentId);
      if (!onlineWs && r.currentIndex === 0 && r.updatedAt.getTime() < twoMinAgoMs) {
        return false;
      }
      return true;
    });

    const recent24hRows = await db
      .select({
        track: duelsTable.track,
        subject: duelsTable.subject,
        unit: duelsTable.unit,
        lesson: duelsTable.lesson,
        studentId: duelParticipantsTable.studentId,
      })
      .from(duelParticipantsTable)
      .innerJoin(duelsTable, eq(duelParticipantsTable.duelId, duelsTable.id))
      .where(gte(duelsTable.createdAt, twentyFourHoursAgo));

    const unitLessonActivityMap = new Map<
      string,
      {
        track: string;
        unit: string;
        lesson: string;
        activeNowCount: number;
        todayPlaysCount: number;
        studentSet: Set<number>;
      }
    >();

    for (const r of recent24hRows) {
      if (trackFilter !== "all" && r.track !== trackFilter) continue;
      if (subjectFilter && r.subject !== subjectFilter) continue;
      const key = `${r.track}|||${r.unit}|||${r.lesson}`;
      let b = unitLessonActivityMap.get(key);
      if (!b) {
        b = {
          track: r.track,
          unit: r.unit,
          lesson: r.lesson,
          activeNowCount: 0,
          todayPlaysCount: 0,
          studentSet: new Set<number>(),
        };
        unitLessonActivityMap.set(key, b);
      }
      b.todayPlaysCount += 1;
      b.studentSet.add(r.studentId);
    }

    for (const lr of filteredLive) {
      const key = `${lr.track}|||${lr.unit}|||${lr.lesson}`;
      let b = unitLessonActivityMap.get(key);
      if (!b) {
        b = {
          track: lr.track,
          unit: lr.unit,
          lesson: lr.lesson,
          activeNowCount: 0,
          todayPlaysCount: 0,
          studentSet: new Set<number>(),
        };
        unitLessonActivityMap.set(key, b);
      }
      b.activeNowCount += 1;
      b.studentSet.add(lr.studentId);
    }

    const liveUnitActivity = Array.from(unitLessonActivityMap.values())
      .map((b) => ({
        track: b.track,
        unit: b.unit,
        lesson: b.lesson,
        activeNowCount: b.activeNowCount,
        todayPlaysCount: b.todayPlaysCount,
        uniqueStudentsCount: b.studentSet.size,
      }))
      .sort((a, b) => b.activeNowCount - a.activeNowCount || b.todayPlaysCount - a.todayPlaysCount)
      .slice(0, 20);

    const uniqueLiveStudentsCount = new Set(filteredLive.map((r) => r.studentId)).size;

    // 6. Top 50 Leaderboard for BOTH Arabic and Languages (for Admin 360° visibility)
    const completedCountByStudent = new Map<number, number>();
    for (const d of allDuels) {
      if (d.status !== "completed") continue;
      completedCountByStudent.set(d.challengerId, (completedCountByStudent.get(d.challengerId) ?? 0) + 1);
      if (d.opponentId) {
        completedCountByStudent.set(d.opponentId, (completedCountByStudent.get(d.opponentId) ?? 0) + 1);
      }
    }

    const buildTrackLeaders = (targetTrack: "ar" | "en") =>
      profiles
        .filter((p) => p.track === targetTrack && (!subjectFilter || p.subject === subjectFilter) && p.totalPoints > 0)
        .sort((a, b) => b.totalPoints - a.totalPoints || b.weeklyPoints - a.weeklyPoints || b.wins - a.wins)
        .slice(0, 50)
        .map((p, idx) => ({
          rank: idx + 1,
          studentId: p.studentId,
          name: p.studentName,
          phone: p.studentPhone,
          weeklyPoints: p.weeklyPoints,
          totalPoints: p.totalPoints,
          wins: p.wins,
          currentStreak: p.currentStreak,
          completedGames: completedCountByStudent.get(p.studentId) ?? 0,
        }));

    const topArabic = buildTrackLeaders("ar");
    const topLanguages = buildTrackLeaders("en");

    // 7. Recent 1v1 / Head-to-Head Challenges Feed ("مين اتحدى مين وعلى إيه؟")
    const h2hDuels = filteredDuels
      .filter((d) => d.mode === "live_1v1" || d.mode === "deferred")
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, 50);

    const h2hDuelIds = h2hDuels.map((d) => d.id);
    const h2hStudentIds = Array.from(
      new Set(
        h2hDuels.flatMap((d) => (d.opponentId ? [d.challengerId, d.opponentId] : [d.challengerId])),
      ),
    );

    const [h2hStudentRows, h2hParticipantRows] = await Promise.all([
      h2hStudentIds.length > 0
        ? db
            .select({ id: studentsTable.id, name: studentsTable.name })
            .from(studentsTable)
            .where(inArray(studentsTable.id, h2hStudentIds))
        : Promise.resolve([]),
      h2hDuelIds.length > 0
        ? db
            .select({
              duelId: duelParticipantsTable.duelId,
              studentId: duelParticipantsTable.studentId,
              score: duelParticipantsTable.score,
              correctCount: duelParticipantsTable.correctCount,
            })
            .from(duelParticipantsTable)
            .where(inArray(duelParticipantsTable.duelId, h2hDuelIds))
        : Promise.resolve([]),
    ]);

    const h2hNameMap = new Map(h2hStudentRows.map((s) => [s.id, s.name]));
    const h2hPartMap = new Map<string, { score: number; correctCount: number }>();
    for (const p of h2hParticipantRows) {
      h2hPartMap.set(`${p.duelId}:${p.studentId}`, {
        score: p.score,
        correctCount: p.correctCount,
      });
    }

    const recentChallenges = h2hDuels.map((d) => {
      const cStats = h2hPartMap.get(`${d.id}:${d.challengerId}`);
      const oStats = d.opponentId ? h2hPartMap.get(`${d.id}:${d.opponentId}`) : undefined;
      return {
        duelId: d.id,
        mode: d.mode,
        status: d.status,
        track: d.track,
        unit: d.unit,
        lesson: d.lesson,
        totalQuestions: d.totalQuestions,
        challengerId: d.challengerId,
        challengerName: h2hNameMap.get(d.challengerId) ?? `طالب #${d.challengerId}`,
        challengerScore: cStats?.score ?? 0,
        challengerCorrect: cStats?.correctCount ?? 0,
        opponentId: d.opponentId,
        opponentName: d.opponentId ? h2hNameMap.get(d.opponentId) ?? `طالب #${d.opponentId}` : null,
        opponentScore: oStats?.score ?? 0,
        opponentCorrect: oStats?.correctCount ?? 0,
        winnerId: d.winnerId,
        createdAt: d.createdAt,
        finishedAt: d.finishedAt,
      };
    });

    const responsePayload = {
      subjects,
      duelsPublicEnabled,
      summary: {
        totalCompetitors: filteredProfiles.length,
        totalDuels: filteredDuels.length,
        completedDuels: filteredDuels.filter((d) => d.status === "completed").length,
        totalAnswers,
        avgAccuracyPercent,
        stuckCount: stuckStudents.length,
        livePlayingCount: uniqueLiveStudentsCount,
      },
      topArabic,
      topLanguages,
      recentChallenges,
      guestLeads: await (async () => {
        const guestRows = await db
          .select({
            id: studentsTable.id,
            name: studentsTable.name,
            phone: studentsTable.phone,
            languageTrack: studentsTable.languageTrack,
            grade: studentsTable.grade,
            otherGradeDetail: studentsTable.otherGradeDetail,
            createdAt: studentsTable.createdAt,
            lastActiveAt: studentsTable.lastActiveAt,
          })
          .from(studentsTable)
          .where(eq(studentsTable.status, "guest_trial"))
          .orderBy(desc(studentsTable.createdAt))
          .limit(100);

        if (guestRows.length === 0) return [];
        const gIds = guestRows.map((g) => g.id);
        const gStats = await db
          .select({
            studentId: duelParticipantsTable.studentId,
            trialsUsed: sql<number>`count(*)::int`,
            bestScore: sql<number>`coalesce(max(${duelParticipantsTable.score}), 0)::int`,
            totalCorrect: sql<number>`coalesce(sum(${duelParticipantsTable.correctCount}), 0)::int`,
            lastPlayedAt: sql<Date | null>`max(${duelParticipantsTable.createdAt})`,
          })
          .from(duelParticipantsTable)
          .where(inArray(duelParticipantsTable.studentId, gIds))
          .groupBy(duelParticipantsTable.studentId);

        const statByGuest = new Map(gStats.map((s) => [s.studentId, s]));
        return guestRows.map((g) => {
          const st = statByGuest.get(g.id);
          let referredByName: string | null = null;
          if (g.otherGradeDetail) {
            try {
              const parsed = JSON.parse(g.otherGradeDetail);
              referredByName = typeof parsed?.referredByName === "string" ? parsed.referredByName : null;
            } catch {
              referredByName = g.otherGradeDetail;
            }
          }
          const track =
            g.languageTrack === "en" || String(g.grade || "").includes("لغات") ? "en" : "ar";
          return {
            studentId: g.id,
            name: g.name,
            phone: g.phone,
            track,
            referredByName,
            trialsUsed: st?.trialsUsed ?? 0,
            maxTrials: GUEST_TRIAL_MAX_ROUNDS,
            bestScore: st?.bestScore ?? 0,
            totalCorrect: st?.totalCorrect ?? 0,
            lastPlayedAt: st?.lastPlayedAt ?? g.lastActiveAt ?? g.createdAt,
            createdAt: g.createdAt,
          };
        });
      })(),
      liveSessions: filteredLive.map((r) => ({
        duelId: r.duelId,
        studentId: r.studentId,
        studentName: r.studentName,
        track: r.track,
        mode: r.mode,
        status: r.status,
        unit: r.unit,
        lesson: r.lesson,
        currentIndex: r.currentIndex,
        totalQuestions: r.totalQuestions,
        correctCount: r.correctCount,
        score: r.score,
        updatedAt: r.updatedAt,
      })),
      liveUnitActivity,
      lessonUnlocks,
      stuckStudents,
      mostMissedQuestions,
    };

    adminAnalyticsCache.set(cacheKey, { ts: Date.now(), data: responsePayload });
    res.json(responsePayload);
  } catch (err) {
    next(err);
  }
});

// ── 11. Admin Toggle: Enable / Disable Public Duels Access ───────────────────
router.post("/admin/duels/toggle-public", requireAdmin, async (req, res, next) => {
  try {
    const enabled = Boolean(req.body?.enabled);
    await db
      .insert(siteSettingsTable)
      .values({
        key: DUELS_PUBLIC_SETTING_KEY,
        value: enabled ? "true" : "false",
        type: "text",
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: siteSettingsTable.key,
        set: { value: enabled ? "true" : "false", updatedAt: new Date() },
      });
    cachedDuelsPublic = { value: enabled, fetchedAt: Date.now() };
    res.json({ duelsPublicEnabled: enabled });
  } catch (err) {
    next(err);
  }
});

// ── 12. Guest Trial Challenge Invites (Non-Subscribers: Up to 3 Free Trials) ─
const GUEST_TRIAL_MAX_ROUNDS = 3;
const guestIpDailyAccounts = new Map<string, { dayKey: string; count: number }>();
const guestIpDailyJoins = new Map<string, { dayKey: string; count: number }>();
const guestEndpointRate = new Map<string, { resetAt: number; count: number }>();

function checkGuestRateLimit(key: string, maxReq: number, windowMs = 15 * 60 * 1000): boolean {
  const now = Date.now();
  const entry = guestEndpointRate.get(key);
  if (!entry || entry.resetAt <= now) {
    guestEndpointRate.set(key, { resetAt: now + windowMs, count: 1 });
    return true;
  }
  if (entry.count >= maxReq) return false;
  entry.count += 1;
  return true;
}

function readCookieValue(req: Request, name: string): string {
  const raw = String(req.headers.cookie || "");
  for (const part of raw.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === name) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        return part.slice(idx + 1).trim();
      }
    }
  }
  return "";
}

function normalizeEgyptianPhone(raw: string): string {
  const digits = String(raw || "").replace(/\D/g, "");
  if (digits.startsWith("20") && digits.length === 12) return `0${digits.slice(2)}`;
  if (digits.startsWith("0020") && digits.length === 14) return `0${digits.slice(4)}`;
  return digits;
}

async function findRoomDuelByCode(rawCode: string) {
  const clean = String(rawCode || "").replace(/\D/g, "").trim();
  if (clean.length !== 4) return null;

  let duelId: number | null = null;
  const entry = privateLiveRooms.get(clean);
  if (entry && entry.expiresAt > Date.now()) {
    duelId = entry.duelId;
  } else {
    const cutoff = new Date(Date.now() - 6 * 60 * 60 * 1000);
    const pendingRooms = await db
      .select({
        duelId: duelsTable.id,
        expiresAt: duelsTable.expiresAt,
        orderMap: duelParticipantsTable.orderMap,
      })
      .from(duelsTable)
      .innerJoin(
        duelParticipantsTable,
        and(
          eq(duelParticipantsTable.duelId, duelsTable.id),
          eq(duelParticipantsTable.studentId, duelsTable.challengerId),
        ),
      )
      .where(
        and(
          or(eq(duelsTable.status, "pending"), eq(duelsTable.status, "active")),
          gte(duelsTable.createdAt, cutoff),
          or(sql`${duelsTable.expiresAt} IS NULL`, gt(duelsTable.expiresAt, new Date())),
        ),
      )
      .orderBy(desc(duelsTable.createdAt))
      .limit(50);

    const matched = pendingRooms.find((r) => r.orderMap?.roomMeta?.roomCode === clean);
    if (matched) {
      duelId = matched.duelId;
      privateLiveRooms.set(clean, {
        duelId: matched.duelId,
        expiresAt: matched.expiresAt?.getTime() ?? Date.now() + 30 * 60 * 1000,
      });
    }
  }

  if (!duelId) return null;
  const [duel] = await db.select().from(duelsTable).where(eq(duelsTable.id, duelId)).limit(1);
  return duel ?? null;
}

async function getPlatformWhatsappNumber(): Promise<string> {
  try {
    const [row] = await db
      .select({ value: siteSettingsTable.value })
      .from(siteSettingsTable)
      .where(
        or(
          eq(siteSettingsTable.key, "contact_whatsapp"),
          eq(siteSettingsTable.key, "whatsapp_number"),
          eq(siteSettingsTable.key, "phone"),
        ),
      )
      .limit(1);
    const digits = String(row?.value || "").replace(/\D/g, "");
    if (digits.length >= 10) return digits.startsWith("0") ? `2${digits}` : digits;
  } catch {
    // fallback
  }
  return "201066711545";
}

async function countGuestTrialsUsed(
  studentId: number | null,
  deviceIds: string[],
  excludeDuelId?: number,
): Promise<number> {
  const candidateIds = new Set<number>();
  if (studentId) candidateIds.add(studentId);

  const cleanDevs = Array.from(new Set(deviceIds.map((d) => d.trim()).filter((d) => d.length >= 8)));
  if (cleanDevs.length > 0) {
    const devConditions = cleanDevs.map(
      (d) => or(eq(studentsTable.deviceId, d), sql`${studentsTable.boundDevices} @> ${JSON.stringify([d])}::jsonb`),
    );
    const devGuests = await db
      .select({ id: studentsTable.id })
      .from(studentsTable)
      .where(and(eq(studentsTable.status, "guest_trial"), or(...devConditions)));
    for (const g of devGuests) {
      candidateIds.add(g.id);
    }
  }

  if (candidateIds.size === 0) return 0;
  const idsArr = Array.from(candidateIds);
  const rows = await db
    .select({ duelId: duelParticipantsTable.duelId })
    .from(duelParticipantsTable)
    .where(inArray(duelParticipantsTable.studentId, idsArr));

  const distinctDuels = new Set<number>();
  for (const r of rows) {
    if (excludeDuelId && r.duelId === excludeDuelId) continue;
    distinctDuels.add(r.duelId);
  }
  return distinctDuels.size;
}

// Public room preview for Guest Invite Page (/play/:code)
router.get("/learning/duels/guest/room/:code", async (req, res, next) => {
  try {
    const clientIp = String(req.ip || "unknown");
    if (!checkGuestRateLimit(`preview:${clientIp}`, 30, 15 * 60 * 1000)) {
      res.status(429).json({ error: "محاولات كتير جداً — استنى شوية وجرّب تاني." });
      return;
    }
    const code = String(req.params.code || "").replace(/\D/g, "").trim();
    const whatsappNumber = await getPlatformWhatsappNumber();
    if (code.length !== 4) {
      res.status(400).json({ error: "كود الغرفة لازم يكون 4 أرقام.", whatsappNumber });
      return;
    }

    const duel = await findRoomDuelByCode(code);
    if (!duel || duel.status === "cancelled" || duel.status === "expired") {
      res.status(404).json({
        error: "كود الغرفة غير صحيح أو انتهت مدته — اطلب من صاحبك يبعتلك كود جديد!",
        whatsappNumber,
      });
      return;
    }
    if (duel.status === "pending" && duel.expiresAt && duel.expiresAt.getTime() < Date.now()) {
      res.status(410).json({
        error: "انتهت مدة انتظار الغرفة — اطلب من صاحبك يعمل غرفة جديدة.",
        whatsappNumber,
      });
      return;
    }

    const [inviter] = await db
      .select({ name: studentsTable.name })
      .from(studentsTable)
      .where(eq(studentsTable.id, duel.challengerId))
      .limit(1);

    const participants = await db
      .select({ studentId: duelParticipantsTable.studentId })
      .from(duelParticipantsTable)
      .where(eq(duelParticipantsTable.duelId, duel.id));

    const isGroupBattle = duel.mode === "group_battle";
    const meta = isGroupBattle ? await resolveGroupBattleMeta(duel) : null;
    const { scopeDetails, questionTypesSummary } = extractDuelScopeDetails(duel);

    res.json({
      ok: true,
      duelId: duel.id,
      roomCode: code,
      isGroupBattle,
      status: duel.status,
      inviterName: inviter?.name ?? "صاحبك",
      scopeLabel: meta?.scopeLabel || duel.lesson,
      scopeDetails,
      questionTypesSummary,
      track: duel.track,
      totalQuestions: duel.totalQuestions,
      perQuestionSec: meta?.perQuestionSec ?? 20,
      playerCount: participants.length,
      maxTrials: GUEST_TRIAL_MAX_ROUNDS,
      whatsappNumber,
    });
  } catch (err) {
    next(err);
  }
});

// Public Guest Trial join (validates Name + Phone + 3-layer anti-abuse, creates sandboxed session, joins room)
router.post("/learning/duels/guest/join", async (req, res, next) => {
  try {
    const clientIp = String(req.ip || "unknown");
    if (!checkGuestRateLimit(`join:${clientIp}`, 20, 15 * 60 * 1000)) {
      res.status(429).json({ error: "محاولات كتير جداً — استنى شوية وجرّب تاني." });
      return;
    }

    const rawCode = String(req.body?.roomCode || "").replace(/\D/g, "").trim();
    const rawName = String(req.body?.name || "").trim().replace(/\s+/g, " ");
    const phone = normalizeEgyptianPhone(String(req.body?.phone || ""));
    const clientDeviceId = String(req.body?.deviceId || req.headers["x-device-id"] || "").trim().slice(0, 80);
    let serverGuestDevId = readCookieValue(req, "guest_dev_id").trim().slice(0, 80);
    if (!serverGuestDevId || serverGuestDevId.length < 12) {
      serverGuestDevId = `srvg_${randomBytes(12).toString("hex")}`;
    }
    const allDeviceIds = Array.from(new Set([serverGuestDevId, clientDeviceId].filter((d) => d.length >= 8)));
    const whatsappNumber = await getPlatformWhatsappNumber();

    if (rawCode.length !== 4) {
      res.status(400).json({ error: "اكتب كود الغرفة المكون من 4 أرقام." });
      return;
    }
    if (rawName.length < 2 || rawName.length > 60) {
      res.status(400).json({ error: "اكتب اسمك الحقيقي (حرفين على الأقل)." });
      return;
    }
    if (!/^01[0125]\d{8}$/.test(phone)) {
      res.status(400).json({ error: "اكتب رقم موبايل مصري صحيح (11 رقم يبدأ بـ 01)." });
      return;
    }

    const duel = await findRoomDuelByCode(rawCode);
    if (!duel || duel.status === "cancelled" || duel.status === "expired") {
      res.status(404).json({ error: "كود الغرفة غير صحيح أو انتهت مدته." });
      return;
    }
    if (duel.status === "pending" && duel.expiresAt && duel.expiresAt.getTime() < Date.now()) {
      res.status(410).json({ error: "انتهت مدة الغرفة — اطلب من صاحبك يعمل غرفة جديدة." });
      return;
    }

    // Check existing student with this phone
    const [existingByPhone] = await db
      .select()
      .from(studentsTable)
      .where(eq(studentsTable.phone, phone))
      .limit(1);

    if (existingByPhone && existingByPhone.status !== "guest_trial") {
      if (existingByPhone.status === "suspended") {
        res.status(403).json({
          code: "ACCOUNT_SUSPENDED",
          error: "الحساب ده موقوف حالياً — تواصل مع إدارة المنصة لتفعيله.",
          whatsappNumber,
        });
        return;
      }
      res.status(409).json({
        code: "ALREADY_SUBSCRIBED",
        error: "الرقم ده مشترك بالفعل في المنصة! سجّل دخولك بكودك وادخل الغرفة مباشرة.",
        roomCode: rawCode,
      });
      return;
    }

    // 3-Layer Anti-Abuse Check: Phone + Server HttpOnly Device Cookie + Client Device + Strict IP Daily Caps
    const trialsUsed = await countGuestTrialsUsed(existingByPhone?.id ?? null, allDeviceIds, duel.id);
    if (trialsUsed >= GUEST_TRIAL_MAX_ROUNDS) {
      res.status(403).json({
        code: "GUEST_TRIAL_EXHAUSTED",
        trialsUsed: GUEST_TRIAL_MAX_ROUNDS,
        maxTrials: GUEST_TRIAL_MAX_ROUNDS,
        whatsappNumber,
        error: "خلصت الـ 3 تجارب المجانية! اشترك في المنصة عشان تكمل تحدي صحابك وتفتح كل الدروس والألعاب.",
      });
      return;
    }

    const todayKey = getCairoDayKey();
    const ipAcctEntry = guestIpDailyAccounts.get(clientIp);
    const ipJoinEntry = guestIpDailyJoins.get(clientIp);
    if (
      (!existingByPhone && ipAcctEntry && ipAcctEntry.dayKey === todayKey && ipAcctEntry.count >= 4) ||
      (ipJoinEntry && ipJoinEntry.dayKey === todayKey && ipJoinEntry.count >= 12)
    ) {
      res.status(429).json({
        code: "GUEST_TRIAL_EXHAUSTED",
        trialsUsed: GUEST_TRIAL_MAX_ROUNDS,
        maxTrials: GUEST_TRIAL_MAX_ROUNDS,
        whatsappNumber,
        error: "تم الوصول للحد اليومي للتجارب المجانية من هذا الاتصال — اشترك في المنصة للاستمتاع الكامل!",
      });
      return;
    }

    // Prevent hijacking another guest's phone from an unrecognized device when an active match is underway
    if (existingByPhone) {
      const knownBound = Array.isArray(existingByPhone.boundDevices) ? existingByPhone.boundDevices : [];
      const isRecognizedDevice =
        allDeviceIds.some((d) => d === existingByPhone.deviceId || knownBound.includes(d));
      if (!isRecognizedDevice && duel.status === "active") {
        res.status(403).json({
          error: "الرقم ده مرتبط بجهاز تاني — ادخل من نفس جهازك أو استخدم رقم موبايلك الشخصي.",
        });
        return;
      }
    }

    const [inviter] = await db
      .select({ name: studentsTable.name })
      .from(studentsTable)
      .where(eq(studentsTable.id, duel.challengerId))
      .limit(1);

    const now = new Date();
    const gradeLabel = duel.track === "en" ? "الصف الأول الثانوي (لغات)" : "الصف الأول الثانوي (عام)";
    let guestStudent = existingByPhone ?? null;

    if (!guestStudent) {
      const guestCode = `GUEST-${randomBytes(4).toString("hex").toUpperCase()}`;
      const [created] = await db
        .insert(studentsTable)
        .values({
          name: rawName,
          phone,
          status: "guest_trial",
          paymentStatus: "unpaid",
          accessCode: guestCode,
          grade: gradeLabel,
          languageTrack: duel.track,
          otherGradeDetail: JSON.stringify({
            referredByStudentId: duel.challengerId,
            referredByName: inviter?.name ?? "طالب بالمنصة",
          }),
          deviceId: serverGuestDevId,
          boundDevices: allDeviceIds,
          lastLoginAt: now,
          lastActiveAt: now,
        })
        .returning();
      guestStudent = created;
      guestIpDailyAccounts.set(clientIp, {
        dayKey: todayKey,
        count: ipAcctEntry && ipAcctEntry.dayKey === todayKey ? ipAcctEntry.count + 1 : 1,
      });
    } else {
      const bound = Array.isArray(guestStudent.boundDevices) ? [...guestStudent.boundDevices] : [];
      for (const d of allDeviceIds) {
        if (!bound.includes(d)) bound.push(d);
      }
      const [updated] = await db
        .update(studentsTable)
        .set({
          // Preserve original guest name so nobody can overwrite someone else's display name
          name: guestStudent.name || rawName,
          grade: gradeLabel,
          languageTrack: duel.track,
          deviceId: guestStudent.deviceId || serverGuestDevId,
          boundDevices: bound.slice(0, 6),
          lastLoginAt: now,
          lastActiveAt: now,
          updatedAt: now,
        })
        .where(eq(studentsTable.id, guestStudent.id))
        .returning();
      guestStudent = updated ?? guestStudent;
    }

    guestIpDailyJoins.set(clientIp, {
      dayKey: todayKey,
      count: ipJoinEntry && ipJoinEntry.dayKey === todayKey ? ipJoinEntry.count + 1 : 1,
    });

    // Persist 1-year HttpOnly guest_dev_id cookie so clearing localStorage NEVER resets the 3-trial cap!
    res.cookie("guest_dev_id", serverGuestDevId, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 365 * 24 * 60 * 60 * 1000,
    });

    // Issue sandboxed 24h session token + HttpOnly cookie
    const rawToken = randomBytes(32).toString("hex");
    const tokenHash = createHash("sha256").update(rawToken).digest("hex");
    const sessionExpiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    await db.insert(studentSessionsTable).values({
      studentId: guestStudent.id,
      tokenHash,
      expiresAt: sessionExpiresAt,
    });
    res.cookie("student_session", rawToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 24 * 60 * 60 * 1000,
    });

    // Enroll guest into the room (Group Battle OR 1v1!)
    if (duel.mode === "group_battle") {
      const meta = await resolveGroupBattleMeta(duel);
      const existingParticipants = await db
        .select({ studentId: duelParticipantsTable.studentId })
        .from(duelParticipantsTable)
        .where(eq(duelParticipantsTable.duelId, duel.id));

      const alreadyIn = existingParticipants.some((p) => p.studentId === guestStudent!.id);
      if (!alreadyIn) {
        if (duel.status !== "pending") {
          res.status(409).json({ error: "البطولة بدأت بالفعل — اطلب من صاحبك يفتح جولة جديدة!" });
          return;
        }
        if (existingParticipants.length >= meta.maxPlayers) {
          res.status(409).json({ error: `الغرفة وصلت للحد الأقصى (${meta.maxPlayers} طالب).` });
          return;
        }
        const orderMap = buildOrderMap(duel.questionSnapshot);
        orderMap.questionOrder = Array.from({ length: duel.questionSnapshot.length }, (_, i) => i);
        await db
          .insert(duelParticipantsTable)
          .values({
            duelId: duel.id,
            studentId: guestStudent.id,
            orderMap,
          })
          .onConflictDoNothing();

        const notifyIds = [...existingParticipants.map((p) => p.studentId), guestStudent.id];
        emitDuelEventToStudents(notifyIds, {
          type: "duel:lobby_update",
          payload: { isGroupBattle: true, duelId: duel.id, playerCount: existingParticipants.length + 1 },
        });
      }

      const nextTrialsUsed = trialsUsed + 1;
      res.json({
        ok: true,
        token: rawToken,
        studentId: guestStudent.id,
        name: guestStudent.name,
        isGroupBattle: true,
        duelId: duel.id,
        roomCode: meta.roomCode,
        scopeLabel: meta.scopeLabel,
        track: duel.track,
        trialsUsed: Math.min(GUEST_TRIAL_MAX_ROUNDS, nextTrialsUsed),
        maxTrials: GUEST_TRIAL_MAX_ROUNDS,
        remainingTrials: Math.max(0, GUEST_TRIAL_MAX_ROUNDS - nextTrialsUsed),
        whatsappNumber,
      });
      return;
    }

    // Live 1v1 room join for Guest (supports seamless resume if already joined this active 1v1!)
    const alreadyInThis1v1 = duel.opponentId === guestStudent.id;
    if (!alreadyInThis1v1 && (duel.status !== "pending" || duel.opponentId !== null)) {
      res.status(409).json({ error: "غرفة الـ 1 ضد 1 دي بدأت بالفعل أو اتقفلت." });
      return;
    }

    if (!alreadyInThis1v1 && duel.opponentId === null) {
      // Ensure host is actively online so guest never wastes a free trial against an offline host
      const hostLastSeen = roomHostLastSeen.get(duel.id) ?? 0;
      const hostIsPresent =
        isStudentOnlineInDuels(duel.challengerId) || Date.now() - hostLastSeen <= 30_000;
      if (!hostIsPresent) {
        res.status(409).json({
          code: "HOST_NOT_PRESENT",
          error: "صاحبك لسه مش فاتح الغرفة دلوقتي — أول ما يكون موجود على الشاشة ادخل تاني وهتبدأ فورًا!",
        });
        return;
      }

      const matchStartsAt = new Date(now.getTime() + LIVE_MATCH_COUNTDOWN_MS);
      const [updatedDuel] = await db
        .update(duelsTable)
        .set({
          opponentId: guestStudent.id,
          status: "active",
          startedAt: matchStartsAt,
          expiresAt: new Date(matchStartsAt.getTime() + 10 * 60 * 1000),
          updatedAt: now,
        })
        .where(and(eq(duelsTable.id, duel.id), eq(duelsTable.status, "pending"), sql`${duelsTable.opponentId} IS NULL`))
        .returning();

      if (!updatedDuel) {
        res.status(409).json({ error: "حد تاني دخل الغرفة قبلك بلحظة." });
        return;
      }

      privateLiveRooms.delete(rawCode);
      roomHostLastSeen.delete(duel.id);

      await db
        .insert(duelParticipantsTable)
        .values({
          duelId: duel.id,
          studentId: guestStudent.id,
          orderMap: buildOrderMap(duel.questionSnapshot),
          questionStartedAt: matchStartsAt,
        })
        .onConflictDoNothing();

      await db
        .update(duelParticipantsTable)
        .set({ questionStartedAt: matchStartsAt, updatedAt: now })
        .where(and(eq(duelParticipantsTable.duelId, duel.id), eq(duelParticipantsTable.studentId, duel.challengerId)));

      emitDuelEventToStudents([duel.challengerId, guestStudent.id], {
        type: "duel:started",
        payload: { duelId: duel.id, startsAt: matchStartsAt.toISOString() },
      });
    }

    const nextTrialsUsed = trialsUsed + 1;
    res.json({
      ok: true,
      token: rawToken,
      studentId: guestStudent.id,
      name: guestStudent.name,
      isGroupBattle: false,
      duelId: duel.id,
      roomCode: rawCode,
      scopeLabel: duel.lesson,
      track: duel.track,
      trialsUsed: Math.min(GUEST_TRIAL_MAX_ROUNDS, nextTrialsUsed),
      maxTrials: GUEST_TRIAL_MAX_ROUNDS,
      remainingTrials: Math.max(0, GUEST_TRIAL_MAX_ROUNDS - nextTrialsUsed),
      whatsappNumber,
    });
  } catch (err) {
    next(err);
  }
});

// Guest status endpoint (so the Guest page always knows exact remaining trials)
router.get("/learning/duels/guest/me", requireStudent, async (req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    const isGuestTrial = student.status === "guest_trial";
    const deviceIds = [
      readCookieValue(req, "guest_dev_id"),
      String(req.headers["x-device-id"] || ""),
      String(student.deviceId || ""),
    ].filter(Boolean);
    const trialsUsed = isGuestTrial ? await countGuestTrialsUsed(student.id, deviceIds) : 0;
    const whatsappNumber = await getPlatformWhatsappNumber();
    res.json({
      isGuestTrial,
      studentId: student.id,
      name: student.name,
      phone: student.phone,
      trialsUsed,
      maxTrials: GUEST_TRIAL_MAX_ROUNDS,
      remainingTrials: Math.max(0, GUEST_TRIAL_MAX_ROUNDS - trialsUsed),
      whatsappNumber,
    });
  } catch (err) {
    next(err);
  }
});


// Periodic cleanup for in-memory rate limits, room indexes, and guest counters
const duelCleanupTimer = setInterval(() => {
  const now = Date.now();
  const todayKey = getCairoDayKey();
  for (const [k, v] of privateLiveRooms.entries()) {
    if (v.expiresAt <= now) {
      privateLiveRooms.delete(k);
      roomHostLastSeen.delete(v.duelId);
    }
  }
  for (const [duelId, lastSeen] of roomHostLastSeen.entries()) {
    if (now - lastSeen > PRIVATE_ROOM_TTL_MS * 2) roomHostLastSeen.delete(duelId);
  }
  for (const [studentId, state] of answerRateState.entries()) {
    if (now - state.lastAt > 5 * 60_000) answerRateState.delete(studentId);
  }
  for (const [studentId, state] of soloStartRateState.entries()) {
    if (now - state.windowStart > 5 * 60_000) soloStartRateState.delete(studentId);
  }
  for (const [key, entry] of guestEndpointRate.entries()) {
    if (entry.resetAt <= now) guestEndpointRate.delete(key);
  }
  for (const [ip, entry] of guestIpDailyAccounts.entries()) {
    if (entry.dayKey !== todayKey) guestIpDailyAccounts.delete(ip);
  }
  for (const [ip, entry] of guestIpDailyJoins.entries()) {
    if (entry.dayKey !== todayKey) guestIpDailyJoins.delete(ip);
  }
  if (roomScopeMeta.size > 2000) {
    for (const key of Array.from(roomScopeMeta.keys()).slice(0, roomScopeMeta.size - 1000)) {
      roomScopeMeta.delete(key);
    }
  }
  if (groupBattleMeta.size > 2000) {
    for (const key of Array.from(groupBattleMeta.keys()).slice(0, groupBattleMeta.size - 1000)) {
      groupBattleMeta.delete(key);
    }
  }
  // Automatically expire abandoned pending rooms (>30m) and stale active duels (>2h)
  void db
    .execute(sql`
      UPDATE duels
      SET status = 'expired', finished_at = COALESCE(finished_at, NOW()), updated_at = NOW()
      WHERE (status = 'pending' AND created_at < NOW() - INTERVAL '30 minutes')
         OR (status = 'active' AND created_at < NOW() - INTERVAL '2 hours')
    `)
    .catch(() => {});
}, 10 * 60_000);
duelCleanupTimer.unref?.();

export default router;
