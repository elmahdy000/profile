import { and, eq } from "drizzle-orm";
import { db, pool, pushSubscriptionsTable, studentsTable } from "@workspace/db";
import { logger } from "../lib/logger";
import { calculateStreak, getCairoDayKey } from "../lib/kholasa-helpers";
import { ensurePushSubscriptionsTable, sendPushToStudent } from "./push-notifications";
import { isEduReminderWindow, pickEduReminder } from "./edu-reminder-rules";

const DAY_MS = 24 * 60 * 60 * 1000;
const LOOKBACK_DAYS = 8;
const RUN_THROTTLE_MS = 15 * 60 * 1000;
const SEND_BATCH_SIZE = 20;

let logTableReady: Promise<void> | undefined;
let lastRunAt = 0;
let tickRunning = false;

function getCairoHour(date: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Africa/Cairo",
    hour: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const hourStr = parts.find((p) => p.type === "hour")?.value;
  const hour = Number(hourStr);
  return hour === 24 ? 0 : hour;
}

async function ensureEduPushLogTable(): Promise<void> {
  logTableReady ??= pool
    .query(`
      CREATE TABLE IF NOT EXISTS edu_push_log (
        id SERIAL PRIMARY KEY,
        student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
        day_key TEXT NOT NULL,
        kind TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (student_id, day_key)
      );
      CREATE INDEX IF NOT EXISTS edu_push_log_day_idx ON edu_push_log(day_key);
    `)
    .then(() => undefined)
    .catch((err) => {
      logTableReady = undefined;
      throw err;
    });
  await logTableReady;
}

type DayRow = { student_id: number; day_key: string; cnt: number };

function addActivity(target: Map<number, Map<string, number>>, rows: DayRow[]): void {
  for (const row of rows) {
    if (!row?.day_key) continue;
    const studentId = Number(row.student_id);
    if (!Number.isInteger(studentId)) continue;
    const days = target.get(studentId) ?? new Map<string, number>();
    days.set(row.day_key, (days.get(row.day_key) ?? 0) + Number(row.cnt ?? 0));
    target.set(studentId, days);
  }
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/**
 * Sends Edu's evening reminder (streak protection / gentle nudge) once per student per day.
 * Safe to call every minute: it only works in the 18:00–20:59 Cairo window, throttles itself,
 * and relies on a unique (student_id, day_key) row to prevent duplicates across restarts.
 */
export async function runEduReminderSchedulerTick(now: Date = new Date()): Promise<void> {
  if (tickRunning) return;
  try {
    if (!isEduReminderWindow(getCairoHour(now))) return;
    if (now.getTime() - lastRunAt < RUN_THROTTLE_MS) return;
    tickRunning = true;

    await Promise.all([ensurePushSubscriptionsTable(), ensureEduPushLogTable()]);

    const targets = await db
      .selectDistinct({ id: studentsTable.id, name: studentsTable.name })
      .from(studentsTable)
      .innerJoin(
        pushSubscriptionsTable,
        eq(pushSubscriptionsTable.studentId, studentsTable.id),
      )
      .where(
        and(
          eq(studentsTable.status, "approved"),
          eq(studentsTable.paymentStatus, "paid"),
        ),
      );

    if (!targets.length) return;

    const ids = targets.map((s) => s.id).filter((id) => Number.isInteger(id));
    if (!ids.length) return;

    const since = new Date(now.getTime() - LOOKBACK_DAYS * DAY_MS);
    const params: [number[], Date] = [ids, since];
    const dayExpr = (column: string) =>
      `to_char(${column} AT TIME ZONE 'Africa/Cairo', 'YYYY-MM-DD')`;

    const [duels, kholasa, quizzes, quick, essays, selfAssess, diagnostics] =
      await Promise.all([
        pool.query<DayRow>(
          `SELECT student_id, ${dayExpr("answered_at")} AS day_key, count(*)::int AS cnt
           FROM duel_answers
           WHERE student_id = ANY($1::int[]) AND answered_at >= $2
           GROUP BY 1, 2`,
          params,
        ),
        pool.query<DayRow>(
          `SELECT student_id, ${dayExpr("solved_at")} AS day_key, count(*)::int AS cnt
           FROM student_lesson_solved_questions
           WHERE student_id = ANY($1::int[]) AND solved_at >= $2
           GROUP BY 1, 2`,
          params,
        ),
        pool.query<DayRow>(
          `SELECT student_id, ${dayExpr("created_at")} AS day_key,
                  coalesce(sum(greatest(coalesce(jsonb_array_length(answers), 1), 1)), 0)::int AS cnt
           FROM quiz_attempts
           WHERE student_id = ANY($1::int[]) AND created_at >= $2
           GROUP BY 1, 2`,
          params,
        ),
        pool.query<DayRow>(
          `SELECT student_id, ${dayExpr("answered_at")} AS day_key, count(*)::int AS cnt
           FROM edu_quick_answers
           WHERE student_id = ANY($1::int[]) AND answered_at >= $2
           GROUP BY 1, 2`,
          params,
        ),
        pool.query<DayRow>(
          `SELECT student_id, ${dayExpr("created_at")} AS day_key, count(*)::int AS cnt
           FROM student_essay_practice_attempts
           WHERE student_id = ANY($1::int[]) AND created_at >= $2
           GROUP BY 1, 2`,
          params,
        ),
        pool.query<DayRow>(
          `SELECT student_id, ${dayExpr("created_at")} AS day_key,
                  coalesce(sum(coalesce(jsonb_array_length(answers), 0)), 0)::int AS cnt
           FROM self_assessment_sessions
           WHERE student_id = ANY($1::int[]) AND created_at >= $2
           GROUP BY 1, 2`,
          params,
        ),
        pool.query<DayRow>(
          `SELECT student_id, ${dayExpr("updated_at")} AS day_key,
                  coalesce(sum((SELECT count(*) FROM jsonb_object_keys(d.answers))), 0)::int AS cnt
           FROM diagnostic_assessments d
           WHERE student_id = ANY($1::int[]) AND updated_at >= $2
           GROUP BY 1, 2`,
          params,
        ),
      ]);

    const activity = new Map<number, Map<string, number>>();
    for (const result of [duels, kholasa, quizzes, quick, essays, selfAssess, diagnostics]) {
      addActivity(activity, result.rows);
    }

    const todayKey = getCairoDayKey(now);
    const todayMs = Date.parse(`${todayKey}T00:00:00Z`);
    const candidates: Array<{
      studentId: number;
      kind: "streak" | "nudge";
      title: string;
      body: string;
    }> = [];

    for (const student of targets) {
      const days = activity.get(student.id);
      const solvedToday = days?.get(todayKey) ?? 0;
      const streakDays = days ? calculateStreak(days.keys(), todayKey) : 0;
      const lastDayKey = days ? [...days.keys()].sort().at(-1) ?? null : null;
      const daysSinceLastActive = lastDayKey
        ? Math.round((todayMs - Date.parse(`${lastDayKey}T00:00:00Z`)) / DAY_MS)
        : null;

      const reminder = pickEduReminder({
        name: student.name,
        solvedToday,
        streakDays,
        daysSinceLastActive,
      });
      if (reminder) {
        candidates.push({
          studentId: student.id,
          kind: reminder.kind,
          title: reminder.title,
          body: reminder.body,
        });
      }
    }

    if (!candidates.length) return;

    let sent = 0;
    for (const batch of chunk(candidates, SEND_BATCH_SIZE)) {
      await Promise.allSettled(
        batch.map(async (candidate) => {
          try {
            const claimed = await pool.query<{ id: number }>(
              `INSERT INTO edu_push_log (student_id, day_key, kind)
               VALUES ($1, $2, $3)
               ON CONFLICT (student_id, day_key) DO NOTHING
               RETURNING id`,
              [candidate.studentId, todayKey, candidate.kind],
            );
            if (!claimed.rowCount) return;

            const result = await sendPushToStudent(candidate.studentId, {
              title: candidate.title,
              body: candidate.body,
              url: "/platform/edu",
              tag: "edu-reminder",
            });
            sent += result.sent;
          } catch (err) {
            logger.error(
              { err, studentId: candidate.studentId },
              "[EduReminder] failed to send reminder",
            );
          }
        }),
      );
    }

    logger.info(
      { candidates: candidates.length, sent, todayKey },
      "[EduReminder] evening reminders processed",
    );
    lastRunAt = now.getTime();
  } catch (err) {
    logger.error({ err }, "[EduReminder] scheduler tick failed");
  } finally {
    tickRunning = false;
  }
}
