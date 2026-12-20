import { Router, type IRouter } from "express";
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { requireAdmin } from "../../middleware/auth";
import { requireStudent, type ApprovedStudent } from "../../middleware/student-auth";

export const ACTIVE_DR_MESSAGE_KEY = "dr_mahdy_sincere_study_2026_12";

const VALID_CHOICES = new Set([
  "أنا قدّها بإذن الله وهبدأ صح",
  "هتعب أكتر وأفهم بجد بإذن الله",
  "توكلت على الله ومفيش استسهال تاني",
]);

let ensurePromise: Promise<void> | null = null;

export function ensureDrMessageTable(): Promise<void> {
  if (!ensurePromise) {
    ensurePromise = db
      .execute(sql`
        CREATE TABLE IF NOT EXISTS student_dr_message_acks (
          id SERIAL PRIMARY KEY,
          student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
          message_key VARCHAR(80) NOT NULL,
          choice TEXT,
          reply_text TEXT,
          seen_at TIMESTAMP NOT NULL DEFAULT NOW(),
          responded_at TIMESTAMP,
          updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
          UNIQUE (student_id, message_key)
        );
      `)
      .then(() => undefined)
      .catch((err) => {
        ensurePromise = null;
        throw err;
      });
  }
  return ensurePromise;
}

const router: IRouter = Router();

// Student: check status & automatically record `seen_at`
router.get("/learning/dr-message/status", requireStudent, async (_req, res, next) => {
  try {
    await ensureDrMessageTable();
    const student = res.locals.student as ApprovedStudent;

    const result = await db.execute<{
      choice: string | null;
      reply_text: string | null;
      seen_at: string;
      responded_at: string | null;
    }>(sql`
      INSERT INTO student_dr_message_acks (student_id, message_key, seen_at, updated_at)
      VALUES (${student.id}, ${ACTIVE_DR_MESSAGE_KEY}, NOW(), NOW())
      ON CONFLICT (student_id, message_key)
      DO UPDATE SET updated_at = NOW()
      RETURNING choice, reply_text, seen_at::text, responded_at::text;
    `);

    const row = result.rows?.[0];
    const responded = Boolean(row?.responded_at);
    res.json({
      messageKey: ACTIVE_DR_MESSAGE_KEY,
      pending: !responded,
      responded,
      choice: row?.choice ?? null,
      replyText: row?.reply_text ?? null,
      seenAt: row?.seen_at ?? null,
      respondedAt: row?.responded_at ?? null,
    });
  } catch (err) {
    next(err);
  }
});

// Student: submit mandatory choice + reply word to Dr. Mahdy
router.post("/learning/dr-message/respond", requireStudent, async (req, res, next) => {
  try {
    await ensureDrMessageTable();
    const student = res.locals.student as ApprovedStudent;
    const choice = String(req.body?.choice || "").trim();
    const replyText = String(req.body?.replyText || "").trim();

    if (!choice || !VALID_CHOICES.has(choice)) {
      res.status(400).json({ error: "من فضلك اختار تأكيد إنك قدّها بإذن الله أولاً." });
      return;
    }
    if (replyText.length < 3) {
      res.status(400).json({ error: "من فضلك اكتب كلمة لدكتور المهدي (3 حروف على الأقل)." });
      return;
    }
    if (replyText.length > 600) {
      res.status(400).json({ error: "الرسالة طويلة جداً (الحد الأقصى 600 حرف)." });
      return;
    }

    await db.execute(sql`
      INSERT INTO student_dr_message_acks (student_id, message_key, choice, reply_text, seen_at, responded_at, updated_at)
      VALUES (${student.id}, ${ACTIVE_DR_MESSAGE_KEY}, ${choice}, ${replyText}, NOW(), NOW(), NOW())
      ON CONFLICT (student_id, message_key)
      DO UPDATE SET
        choice = EXCLUDED.choice,
        reply_text = EXCLUDED.reply_text,
        responded_at = COALESCE(student_dr_message_acks.responded_at, NOW()),
        updated_at = NOW();
    `);

    res.json({ ok: true, messageKey: ACTIVE_DR_MESSAGE_KEY, choice, replyText });
  } catch (err) {
    next(err);
  }
});

// Admin: view full stats & every student's response
router.get("/admin/dr-message/stats", requireAdmin, async (_req, res, next) => {
  try {
    await ensureDrMessageTable();
    const summaryRes = await db.execute<{
      total_seen: number;
      total_responded: number;
    }>(sql`
      SELECT
        count(*)::int AS total_seen,
        count(*) FILTER (WHERE responded_at IS NOT NULL)::int AS total_responded
      FROM student_dr_message_acks
      WHERE message_key = ${ACTIVE_DR_MESSAGE_KEY};
    `);

    const choicesRes = await db.execute<{ choice: string; cnt: number }>(sql`
      SELECT choice, count(*)::int AS cnt
      FROM student_dr_message_acks
      WHERE message_key = ${ACTIVE_DR_MESSAGE_KEY} AND responded_at IS NOT NULL AND choice IS NOT NULL
      GROUP BY choice
      ORDER BY cnt DESC;
    `);

    const listRes = await db.execute<{
      student_id: number;
      student_name: string;
      grade: string | null;
      choice: string | null;
      reply_text: string | null;
      seen_at: string;
      responded_at: string | null;
    }>(sql`
      SELECT
        a.student_id,
        s.name AS student_name,
        s.grade,
        a.choice,
        a.reply_text,
        a.seen_at::text,
        a.responded_at::text
      FROM student_dr_message_acks a
      INNER JOIN students s ON s.id = a.student_id
      WHERE a.message_key = ${ACTIVE_DR_MESSAGE_KEY}
      ORDER BY (a.responded_at IS NOT NULL) DESC, COALESCE(a.responded_at, a.seen_at) DESC
      LIMIT 500;
    `);

    const s = summaryRes.rows?.[0];
    res.json({
      messageKey: ACTIVE_DR_MESSAGE_KEY,
      totalSeen: Number(s?.total_seen || 0),
      totalResponded: Number(s?.total_responded || 0),
      choiceCounts: (choicesRes.rows || []).map((r) => ({ choice: r.choice, count: Number(r.cnt || 0) })),
      responses: (listRes.rows || []).map((r) => ({
        studentId: Number(r.student_id),
        studentName: r.student_name,
        grade: r.grade,
        choice: r.choice,
        replyText: r.reply_text,
        seenAt: r.seen_at,
        respondedAt: r.responded_at,
      })),
    });
  } catch (err) {
    next(err);
  }
});

export default router;
