import { Router, type IRouter } from "express";
import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import {
  db,
  duelAnswersTable,
  duelsTable,
  essayExamsTable,
  essayExamSubmissionsTable,
  essayQuestionBankTable,
  lessonKholasaMaterialsTable,
  questionBankTable,
  quizAttemptsTable,
  quizzesTable,
  siteSettingsTable,
  studentLoginLogsTable,
  studentsTable,
  videoProgressTable,
} from "@workspace/db";

type StudentRecord = typeof studentsTable.$inferSelect;
import { requireAdmin } from "../../middleware/auth";
import { canStudentAccessContent, requireStudent } from "../../middleware/student-auth";
import { assertActivePaidStudent, getCairoDayKey } from "../../lib/kholasa-helpers";

const router: IRouter = Router();

const TRACKING_START_SETTING_KEY = "progress_tracking_start_at";
let schemaReadyPromise: Promise<void> | null = null;

export function ensureProgressCountersSchema(): Promise<void> {
  if (schemaReadyPromise) return schemaReadyPromise;
  schemaReadyPromise = (async () => {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS student_lesson_solved_questions (
        id SERIAL PRIMARY KEY,
        student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
        material_id INTEGER NOT NULL REFERENCES lesson_kholasa_materials(id) ON DELETE CASCADE,
        question_type VARCHAR(20) NOT NULL,
        question_id INTEGER NOT NULL,
        selected_option INTEGER,
        correct_option INTEGER,
        is_correct BOOLEAN NOT NULL DEFAULT true,
        prompt_snapshot TEXT,
        unit TEXT,
        lesson TEXT,
        solved_at TIMESTAMP NOT NULL DEFAULT NOW(),
        UNIQUE (student_id, material_id, question_type, question_id)
      );
    `);
    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS idx_slsq_student_solved_at
      ON student_lesson_solved_questions (student_id, solved_at DESC);
    `);
    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS idx_slsq_student_material
      ON student_lesson_solved_questions (student_id, material_id, question_type);
    `);
  })().catch((err) => {
    schemaReadyPromise = null;
    throw err;
  });
  return schemaReadyPromise;
}

export async function getProgressTrackingStartAt(): Promise<Date> {
  const [row] = await db
    .select()
    .from(siteSettingsTable)
    .where(eq(siteSettingsTable.key, TRACKING_START_SETTING_KEY))
    .limit(1);

  if (row?.value) {
    const parsed = new Date(row.value);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }

  const now = new Date();
  await db
    .insert(siteSettingsTable)
    .values({
      key: TRACKING_START_SETTING_KEY,
      value: now.toISOString(),
      type: "text",
      updatedAt: now,
    })
    .onConflictDoNothing();

  return now;
}

export async function setProgressTrackingStartAt(isoDate?: string): Promise<Date> {
  const target = isoDate ? new Date(isoDate) : new Date();
  const safeDate = Number.isNaN(target.getTime()) ? new Date() : target;
  await db
    .insert(siteSettingsTable)
    .values({
      key: TRACKING_START_SETTING_KEY,
      value: safeDate.toISOString(),
      type: "text",
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: siteSettingsTable.key,
      set: {
        value: safeDate.toISOString(),
        updatedAt: new Date(),
      },
    });
  return safeDate;
}

export async function recordLessonSolvedQuestion(params: {
  studentId: number;
  materialId: number;
  questionType: "mcq" | "true_false" | "essay";
  questionId: number;
  selectedOption: number | null;
  correctOption: number | null;
  isCorrect: boolean;
  promptSnapshot: string;
  unit: string;
  lesson: string;
}): Promise<void> {
  await ensureProgressCountersSchema();
  await db.execute(sql`
    INSERT INTO student_lesson_solved_questions
      (student_id, material_id, question_type, question_id, selected_option, correct_option, is_correct, prompt_snapshot, unit, lesson, solved_at)
    VALUES
      (${params.studentId}, ${params.materialId}, ${params.questionType}, ${params.questionId}, ${params.selectedOption}, ${params.correctOption}, ${params.isCorrect}, ${params.promptSnapshot}, ${params.unit}, ${params.lesson}, NOW())
    ON CONFLICT (student_id, material_id, question_type, question_id)
    DO UPDATE SET
      selected_option = EXCLUDED.selected_option,
      correct_option = EXCLUDED.correct_option,
      is_correct = EXCLUDED.is_correct,
      prompt_snapshot = EXCLUDED.prompt_snapshot,
      solved_at = NOW();
  `);
}

function isHomeworkQuiz(q: { title?: string | null; category?: string | null; scope?: string | null }): boolean {
  const t = String(q.title || "").toLowerCase();
  const c = String(q.category || "").toLowerCase();
  return t.includes("واجب") || t.includes("homework") || c.includes("واجب") || c.includes("homework");
}

function cairoDayOffset(daysAgo: number): string {
  const d = new Date(Date.now() - daysAgo * 86400000);
  return getCairoDayKey(d);
}

export interface StudentProgressCountersPayload {
  trackingStartAt: string;
  elapsedDays: number;
  isDayOne: boolean;
  overallScore: number;
  tier: "ready" | "strong" | "progressing" | "needs_attention" | "new_cycle";
  tierLabel: string;
  weights: { exams: number; homework: number; activity: number };
  homework: {
    completedCount: number;
    availableCount: number;
    completionPct: number;
    avgScore: number | null;
    nextPending: { id: number; title: string } | null;
  };
  activity: {
    activeDays: number;
    elapsedDays: number;
    consistencyPct: number;
    currentStreak: number;
    lastLoginAt: string | null;
    daysSinceLastLogin: number | null;
    heatmap14Days: Array<{ date: string; level: 0 | 1 | 2 }>;
  };
  exams: {
    completedCount: number;
    availableCount: number;
    pendingCount: number;
    latestPendingTitle: string | null;
    avgScore: number | null;
    bestScore: number | null;
    bestExamTitle: string | null;
    trendDelta: number | null;
    weakestLesson: string | null;
  };
  lessonPractice: {
    solvedCount: number;
    correctCount: number;
    accuracyPct: number | null;
    lastLesson: {
      materialId: number;
      unit: string;
      lesson: string;
      solvedCount: number;
    } | null;
  };
}

export async function computeStudentProgressCounters(
  student: StudentRecord,
  startAtOverride?: Date,
): Promise<StudentProgressCountersPayload> {
  await ensureProgressCountersSchema();
  const startAt = startAtOverride || (await getProgressTrackingStartAt());
  const now = new Date();
  const startDayKey = getCairoDayKey(startAt);
  const todayKey = getCairoDayKey(now);
  const elapsedMs = Math.max(0, now.getTime() - startAt.getTime());
  const elapsedDays = Math.max(1, Math.floor(elapsedMs / 86400000) + 1);

  const [allQuizzes, quizAttempts, allEssayExams, essaySubs, loginLogs, videoProgRows, solvedRowsRaw] =
    await Promise.all([
      db
        .select({
          id: quizzesTable.id,
          title: quizzesTable.title,
          category: quizzesTable.category,
          scope: quizzesTable.scope,
          stage: quizzesTable.stage,
          stages: quizzesTable.stages,
          courseId: quizzesTable.courseId,
          unit: quizzesTable.unit,
          lesson: quizzesTable.lesson,
          createdAt: quizzesTable.createdAt,
          availableUntil: quizzesTable.availableUntil,
        })
        .from(quizzesTable)
        .where(eq(quizzesTable.isPublished, true))
        .orderBy(desc(quizzesTable.createdAt)),
      db
        .select({
          id: quizAttemptsTable.id,
          quizId: quizAttemptsTable.quizId,
          score: quizAttemptsTable.score,
          createdAt: quizAttemptsTable.createdAt,
        })
        .from(quizAttemptsTable)
        .where(and(eq(quizAttemptsTable.studentId, student.id), gte(quizAttemptsTable.createdAt, startAt)))
        .orderBy(desc(quizAttemptsTable.createdAt)),
      db
        .select({
          id: essayExamsTable.id,
          title: essayExamsTable.title,
          category: essayExamsTable.category,
          stage: essayExamsTable.stage,
          stages: essayExamsTable.stages,
          courseId: essayExamsTable.courseId,
          createdAt: essayExamsTable.createdAt,
        })
        .from(essayExamsTable)
        .where(eq(essayExamsTable.isPublished, true)),
      db
        .select({
          id: essayExamSubmissionsTable.id,
          examId: essayExamSubmissionsTable.examId,
          adminScore: essayExamSubmissionsTable.adminScore,
          submittedAt: essayExamSubmissionsTable.submittedAt,
          createdAt: essayExamSubmissionsTable.createdAt,
        })
        .from(essayExamSubmissionsTable)
        .where(
          and(
            eq(essayExamSubmissionsTable.studentId, student.id),
            gte(essayExamSubmissionsTable.createdAt, startAt),
          ),
        )
        .orderBy(desc(essayExamSubmissionsTable.createdAt)),
      db
        .select({
          createdAt: studentLoginLogsTable.createdAt,
        })
        .from(studentLoginLogsTable)
        .where(
          and(
            eq(studentLoginLogsTable.studentId, student.id),
            eq(studentLoginLogsTable.status, "success"),
            gte(studentLoginLogsTable.createdAt, startAt),
          ),
        )
        .orderBy(desc(studentLoginLogsTable.createdAt)),
      db
        .select({
          updatedAt: videoProgressTable.updatedAt,
        })
        .from(videoProgressTable)
        .where(and(eq(videoProgressTable.studentId, student.id), gte(videoProgressTable.updatedAt, startAt))),
      db.execute(sql`
        SELECT material_id, question_type, is_correct, unit, lesson, solved_at
        FROM student_lesson_solved_questions
        WHERE student_id = ${student.id} AND solved_at >= ${startAt}
        ORDER BY solved_at DESC
      `),
    ]);

  const solvedRows = (solvedRowsRaw.rows || []) as Array<{
    material_id: number;
    question_type: string;
    is_correct: boolean;
    unit: string | null;
    lesson: string | null;
    solved_at: string | Date;
  }>;

  // Filter accessible published quizzes for this student
  const accessibleQuizzes = allQuizzes.filter((q) =>
    canStudentAccessContent(student, q.category, q.stage, q.stages, q.courseId),
  );
  const quizById = new Map(accessibleQuizzes.map((q) => [q.id, q]));

  // Homework quizzes published since startAt (or currently still open)
  const hwQuizzesSinceStart = accessibleQuizzes.filter((q) => {
    if (!isHomeworkQuiz(q)) return false;
    const createdAfter = new Date(q.createdAt).getTime() >= startAt.getTime();
    const stillOpen = !q.availableUntil || new Date(q.availableUntil).getTime() >= now.getTime();
    return createdAfter || stillOpen;
  });
  // Only count homework published since startAt as denominator unless student solved an earlier open one
  const hwPublishedSinceStart = accessibleQuizzes.filter(
    (q) => isHomeworkQuiz(q) && new Date(q.createdAt).getTime() >= startAt.getTime(),
  );

  const examQuizzesPublishedSinceStart = accessibleQuizzes.filter(
    (q) => !isHomeworkQuiz(q) && new Date(q.createdAt).getTime() >= startAt.getTime(),
  );
  const accessibleEssayExamsSinceStart = allEssayExams.filter(
    (e) =>
      canStudentAccessContent(student, e.category, e.stage, e.stages, e.courseId) &&
      new Date(e.createdAt).getTime() >= startAt.getTime(),
  );
  const essayExamById = new Map(allEssayExams.map((e) => [e.id, e]));

  // Split attempts since startAt into homework vs exams
  const hwAttempts: Array<{ quizId: number; pct: number; at: Date }> = [];
  const examAttempts: Array<{ quizId?: number; title: string; lesson: string | null; pct: number; at: Date }> = [];
  const attemptedExamQuizIds = new Set<number>();
  const attemptedEssayExamIds = new Set<number>();

  for (const att of quizAttempts) {
    const q = quizById.get(att.quizId);
    const pct = Math.max(0, Math.min(100, Math.round(Number(att.score) || 0)));
    if (q && isHomeworkQuiz(q)) {
      hwAttempts.push({ quizId: att.quizId, pct, at: new Date(att.createdAt) });
    } else {
      attemptedExamQuizIds.add(att.quizId);
      examAttempts.push({
        quizId: att.quizId,
        title: q?.title || `اختبار #${att.quizId}`,
        lesson: q?.lesson || q?.unit || null,
        pct,
        at: new Date(att.createdAt),
      });
    }
  }

  for (const sub of essaySubs) {
    attemptedEssayExamIds.add(sub.examId);
    const ex = essayExamById.get(sub.examId);
    const subDate = sub.submittedAt ? new Date(sub.submittedAt) : new Date(sub.createdAt);
    examAttempts.push({
      title: ex?.title || `اختبار مقالي #${sub.examId}`,
      lesson: null,
      pct: typeof sub.adminScore === "number" ? Math.max(0, Math.min(100, Math.round(sub.adminScore))) : 100,
      at: subDate,
    });
  }
  examAttempts.sort((a, b) => b.at.getTime() - a.at.getTime());

  // 1) Homework metrics
  const solvedHwIds = new Set(hwAttempts.map((a) => a.quizId));
  const hwAvailableCount = Math.max(hwPublishedSinceStart.length, solvedHwIds.size);
  const hwCompletedCount = solvedHwIds.size;
  const hwCompletionPct =
    hwAvailableCount > 0 ? Math.min(100, Math.round((hwCompletedCount / hwAvailableCount) * 100)) : 0;
  const hwAvgScore =
    hwAttempts.length > 0
      ? Math.round(hwAttempts.reduce((sum, a) => sum + a.pct, 0) / hwAttempts.length)
      : null;

  const nextPendingHw =
    hwPublishedSinceStart.find((q) => !solvedHwIds.has(q.id)) ||
    hwQuizzesSinceStart.find((q) => !solvedHwIds.has(q.id)) ||
    null;

  // 2) Activity & Login Consistency metrics (strictly >= startAt, 1/day Cairo time)
  const loginDaySet = new Set<string>();
  const activeStudyDaySet = new Set<string>();

  for (const l of loginLogs) {
    loginDaySet.add(getCairoDayKey(new Date(l.createdAt)));
  }
  if (student.lastLoginAt && new Date(student.lastLoginAt).getTime() >= startAt.getTime()) {
    loginDaySet.add(getCairoDayKey(new Date(student.lastLoginAt)));
  }
  if (student.lastActiveAt && new Date(student.lastActiveAt).getTime() >= startAt.getTime()) {
    loginDaySet.add(getCairoDayKey(new Date(student.lastActiveAt)));
  }
  for (const a of quizAttempts) {
    const dk = getCairoDayKey(new Date(a.createdAt));
    loginDaySet.add(dk);
    activeStudyDaySet.add(dk);
  }
  for (const s of essaySubs) {
    const dk = getCairoDayKey(new Date(s.submittedAt || s.createdAt));
    loginDaySet.add(dk);
    activeStudyDaySet.add(dk);
  }
  for (const v of videoProgRows) {
    const dk = getCairoDayKey(new Date(v.updatedAt));
    loginDaySet.add(dk);
    activeStudyDaySet.add(dk);
  }
  for (const sr of solvedRows) {
    const dk = getCairoDayKey(new Date(sr.solved_at));
    loginDaySet.add(dk);
    activeStudyDaySet.add(dk);
  }

  const activeDays = loginDaySet.size;
  const consistencyPct = Math.min(100, Math.round((activeDays / elapsedDays) * 100));

  // Consecutive streak ending today or yesterday
  let currentStreak = 0;
  let offset = loginDaySet.has(todayKey) ? 0 : 1;
  while (offset < 365) {
    const dk = cairoDayOffset(offset);
    if (dk < startDayKey) break;
    if (loginDaySet.has(dk)) {
      currentStreak++;
      offset++;
    } else {
      break;
    }
  }

  // 14-day heatmap (oldest -> newest)
  const heatmap14Days: Array<{ date: string; level: 0 | 1 | 2 }> = [];
  for (let i = 13; i >= 0; i--) {
    const dk = cairoDayOffset(i);
    if (dk < startDayKey) {
      heatmap14Days.push({ date: dk, level: 0 });
    } else if (activeStudyDaySet.has(dk)) {
      heatmap14Days.push({ date: dk, level: 2 });
    } else if (loginDaySet.has(dk)) {
      heatmap14Days.push({ date: dk, level: 1 });
    } else {
      heatmap14Days.push({ date: dk, level: 0 });
    }
  }

  const candidateLastDates = [
    loginLogs[0]?.createdAt ? new Date(loginLogs[0].createdAt) : null,
    student.lastActiveAt ? new Date(student.lastActiveAt) : null,
    student.lastLoginAt ? new Date(student.lastLoginAt) : null,
  ].filter((d): d is Date => d !== null && !Number.isNaN(d.getTime()));
  const lastLoginDate =
    candidateLastDates.length > 0
      ? candidateLastDates.sort((a, b) => b.getTime() - a.getTime())[0]
      : null;
  const daysSinceLastLogin = lastLoginDate
    ? Math.max(0, Math.floor((now.getTime() - lastLoginDate.getTime()) / 86400000))
    : null;

  // 3) Exams metrics (since startAt) + Detect newly published untaken open exams for glowing beacon
  const pendingOpenExams = examQuizzesPublishedSinceStart.filter((q) => {
    const stillOpen = !q.availableUntil || new Date(q.availableUntil).getTime() >= now.getTime();
    return stillOpen && !attemptedExamQuizIds.has(q.id);
  });
  const pendingOpenEssayExams = accessibleEssayExamsSinceStart.filter(
    (e) => !attemptedEssayExamIds.has(e.id),
  );
  const examsPendingCount = pendingOpenExams.length + pendingOpenEssayExams.length;
  const latestPendingTitle =
    pendingOpenExams[0]?.title || pendingOpenEssayExams[0]?.title || null;

  const examsCompletedCount = examAttempts.length;
  const examsAvailableCount = Math.max(
    examQuizzesPublishedSinceStart.length + accessibleEssayExamsSinceStart.length,
    examsCompletedCount,
  );
  const examsAvgScore =
    examsCompletedCount > 0
      ? Math.round(examAttempts.reduce((s, a) => s + a.pct, 0) / examsCompletedCount)
      : null;

  let bestScore: number | null = null;
  let bestExamTitle: string | null = null;
  for (const a of examAttempts) {
    if (bestScore === null || a.pct > bestScore) {
      bestScore = a.pct;
      bestExamTitle = a.title;
    }
  }

  let trendDelta: number | null = null;
  if (examAttempts.length >= 4) {
    const recent = examAttempts.slice(0, 3);
    const prev = examAttempts.slice(3, 6);
    const recentAvg = recent.reduce((s, a) => s + a.pct, 0) / recent.length;
    const prevAvg = prev.reduce((s, a) => s + a.pct, 0) / prev.length;
    trendDelta = Math.round(recentAvg - prevAvg);
  }

  let weakestLesson: string | null = null;
  const lessonScoreMap = new Map<string, { sum: number; cnt: number }>();
  for (const a of examAttempts) {
    if (!a.lesson) continue;
    const cur = lessonScoreMap.get(a.lesson) || { sum: 0, cnt: 0 };
    cur.sum += a.pct;
    cur.cnt += 1;
    lessonScoreMap.set(a.lesson, cur);
  }
  let lowestAvg = 101;
  for (const [ls, stat] of lessonScoreMap.entries()) {
    const avg = stat.sum / stat.cnt;
    if (avg < lowestAvg) {
      lowestAvg = avg;
      weakestLesson = ls;
    }
  }

  // 4) Lesson practice solved summary (since startAt)
  const solvedCount = solvedRows.length;
  const correctCount = solvedRows.filter((r) => r.is_correct).length;
  const accuracyPct = solvedCount > 0 ? Math.round((correctCount / solvedCount) * 100) : null;
  let lastLesson: StudentProgressCountersPayload["lessonPractice"]["lastLesson"] = null;
  if (solvedRows.length > 0) {
    const latest = solvedRows[0];
    const sameMatCount = solvedRows.filter((r) => r.material_id === latest.material_id).length;
    lastLesson = {
      materialId: latest.material_id,
      unit: latest.unit || "",
      lesson: latest.lesson || "",
      solvedCount: sameMatCount,
    };
  }

  // 5) Overall Capability Index (dynamic weighting so Day 1 doesn't unfairly show 0%)
  const hwScoreComponent =
    hwAvailableCount > 0
      ? Math.round(hwCompletionPct * 0.6 + (hwAvgScore ?? 0) * 0.4)
      : null;
  const examsScoreComponent =
    examsCompletedCount > 0
      ? examsAvgScore ?? 0
      : examsAvailableCount > 0
        ? 0
        : null;
  const activityScoreComponent = consistencyPct;

  let weightedSum = 0;
  let weightTotal = 0;
  if (examsScoreComponent !== null) {
    weightedSum += examsScoreComponent * 45;
    weightTotal += 45;
  }
  if (hwScoreComponent !== null) {
    weightedSum += hwScoreComponent * 35;
    weightTotal += 35;
  }
  weightedSum += activityScoreComponent * 20;
  weightTotal += 20;

  const isDayOne = elapsedDays <= 1 && examsCompletedCount === 0 && hwAvailableCount === 0;
  const overallScore = weightTotal > 0 ? Math.round(weightedSum / weightTotal) : 0;

  let tier: StudentProgressCountersPayload["tier"] = "progressing";
  let tierLabel = "مستوى مجتهد";
  if (isDayOne) {
    tier = "new_cycle";
    tierLabel = "بداية الدورة الجديدة";
  } else if (overallScore >= 85) {
    tier = "ready";
    tierLabel = "جاهز للامتحان";
  } else if (overallScore >= 65) {
    tier = "strong";
    tierLabel = "أداء متفوق";
  } else if (overallScore >= 40) {
    tier = "progressing";
    tierLabel = "مستوى مجتهد";
  } else {
    tier = "needs_attention";
    tierLabel = "يحتاج متابعة";
  }

  return {
    trackingStartAt: startAt.toISOString(),
    elapsedDays,
    isDayOne,
    overallScore,
    tier,
    tierLabel,
    weights: { exams: 45, homework: 35, activity: 20 },
    homework: {
      completedCount: hwCompletedCount,
      availableCount: hwAvailableCount,
      completionPct: hwCompletionPct,
      avgScore: hwAvgScore,
      nextPending: nextPendingHw ? { id: nextPendingHw.id, title: nextPendingHw.title } : null,
    },
    activity: {
      activeDays,
      elapsedDays,
      consistencyPct,
      currentStreak,
      lastLoginAt: lastLoginDate ? lastLoginDate.toISOString() : null,
      daysSinceLastLogin,
      heatmap14Days,
    },
    exams: {
      completedCount: examsCompletedCount,
      availableCount: examsAvailableCount,
      pendingCount: examsPendingCount,
      latestPendingTitle,
      avgScore: examsAvgScore,
      bestScore,
      bestExamTitle,
      trendDelta,
      weakestLesson,
    },
    lessonPractice: {
      solvedCount,
      correctCount,
      accuracyPct,
      lastLesson,
    },
  };
}

// ── 1. Student: Get Own Progress Counters (also records today's active presence) ──
router.get("/learning/student/progress-counters", requireStudent, async (_req, res, next) => {
  try {
    const student = assertActivePaidStudent(res);
    if (!student) return;

    // Record today's presence if student is already logged in via persistent cookie
    const now = new Date();
    const todayKey = getCairoDayKey(now);
    const lastActiveKey = student.lastActiveAt ? getCairoDayKey(new Date(student.lastActiveAt)) : "";
    if (lastActiveKey !== todayKey) {
      await db
        .update(studentsTable)
        .set({ lastActiveAt: now })
        .where(eq(studentsTable.id, student.id))
        .catch(() => {});
      // Also ensure 1 login log entry exists for today so Admin Radar & streaks see it immediately
      const todayStartUtc = new Date(Date.now() - 24 * 3600 * 1000);
      const recentLogs = await db
        .select({ createdAt: studentLoginLogsTable.createdAt })
        .from(studentLoginLogsTable)
        .where(
          and(
            eq(studentLoginLogsTable.studentId, student.id),
            eq(studentLoginLogsTable.status, "success"),
            gte(studentLoginLogsTable.createdAt, todayStartUtc),
          ),
        );
      const hasTodayLog = recentLogs.some((l) => getCairoDayKey(new Date(l.createdAt)) === todayKey);
      if (!hasTodayLog) {
        await db
          .insert(studentLoginLogsTable)
          .values({
            studentId: student.id,
            status: "success",
            createdAt: now,
          })
          .catch(() => {});
      }
      student.lastActiveAt = now;
    }

    const data = await computeStudentProgressCounters(student);
    res.json(data);
  } catch (error) {
    next(error);
  }
});

// ── 2. Student: Mark an Essay Question Inside Lesson as Solved / Reviewed ─────
router.post("/learning/kholasa/materials/:id/mark-essay-solved", requireStudent, async (req, res, next) => {
  try {
    const student = assertActivePaidStudent(res);
    if (!student) return;
    const materialId = Number(req.params.id);
    const essayId = Number(req.body?.essayId);
    if (!Number.isInteger(materialId) || materialId <= 0 || !Number.isInteger(essayId) || essayId <= 0) {
      res.status(400).json({ error: "معرف الدرس أو السؤال غير صالح" });
      return;
    }

    const [[material], [essayRow]] = await Promise.all([
      db
        .select()
        .from(lessonKholasaMaterialsTable)
        .where(eq(lessonKholasaMaterialsTable.id, materialId))
        .limit(1),
      db
        .select()
        .from(essayQuestionBankTable)
        .where(eq(essayQuestionBankTable.id, essayId))
        .limit(1),
    ]);

    if (!material || !essayRow) {
      res.status(404).json({ error: "السؤال أو الدرس غير موجود" });
      return;
    }

    await recordLessonSolvedQuestion({
      studentId: student.id,
      materialId,
      questionType: "essay",
      questionId: essayRow.id,
      selectedOption: null,
      correctOption: null,
      isCorrect: true,
      promptSnapshot: essayRow.prompt,
      unit: material.unit,
      lesson: material.lesson,
    });

    res.json({ ok: true, essayId: essayRow.id });
  } catch (error) {
    next(error);
  }
});

// ── 3. Student: «ما تم حله» Solved Questions Archive (Unified: Kholasa + Games + Quizzes) ──
router.get("/learning/kholasa/solved-questions", requireStudent, async (req, res, next) => {
  try {
    const student = assertActivePaidStudent(res);
    if (!student) return;
    await ensureProgressCountersSchema();

    const filter = String(req.query.filter || "all").trim(); // all | correct | wrong | essay
    const materialIdFilter = Number(req.query.materialId) || 0;

    // 1) Kholasa lesson solved questions
    const raw = await db.execute(sql`
      SELECT id, material_id, question_type, question_id, selected_option, correct_option, is_correct, prompt_snapshot, unit, lesson, solved_at
      FROM student_lesson_solved_questions
      WHERE student_id = ${student.id}
      ORDER BY solved_at DESC
      LIMIT 400
    `);

    const rows = (raw.rows || []) as Array<{
      id: number;
      material_id: number;
      question_type: "mcq" | "true_false" | "essay";
      question_id: number;
      selected_option: number | null;
      correct_option: number | null;
      is_correct: boolean;
      prompt_snapshot: string | null;
      unit: string | null;
      lesson: string | null;
      solved_at: string | Date;
    }>;

    // 2) Games Arena solved questions (duel_answers + duels)
    let duelRows: Array<{
      answerId: number;
      questionBankId: number | null;
      questionIndex: number;
      submittedAnswer: { selectedCanonicalIndex?: number } | null;
      isCorrect: boolean;
      answeredAt: Date;
      unit: string;
      lesson: string;
      questionSnapshot: Array<{
        questionType?: string;
        prompt?: string;
        options?: string[];
        correctIndex?: number;
        explanation?: string | null;
        unit?: string | null;
        lesson?: string | null;
      }>;
    }> = [];
    try {
      duelRows = (await db
        .select({
          answerId: duelAnswersTable.id,
          questionBankId: duelAnswersTable.questionBankId,
          questionIndex: duelAnswersTable.questionIndex,
          submittedAnswer: duelAnswersTable.submittedAnswer,
          isCorrect: duelAnswersTable.isCorrect,
          answeredAt: duelAnswersTable.answeredAt,
          unit: duelsTable.unit,
          lesson: duelsTable.lesson,
          questionSnapshot: duelsTable.questionSnapshot,
        })
        .from(duelAnswersTable)
        .innerJoin(duelsTable, eq(duelAnswersTable.duelId, duelsTable.id))
        .where(eq(duelAnswersTable.studentId, student.id))
        .orderBy(desc(duelAnswersTable.answeredAt))
        .limit(300)) as typeof duelRows;
    } catch {
      duelRows = [];
    }

    // 3) Quizzes & Homework attempts
    const quizAttemptRows = await db
      .select({
        attemptId: quizAttemptsTable.id,
        answers: quizAttemptsTable.answers,
        submittedAt: quizAttemptsTable.createdAt,
        quizTitle: quizzesTable.title,
        quizQuestions: quizzesTable.questions,
      })
      .from(quizAttemptsTable)
      .innerJoin(quizzesTable, eq(quizAttemptsTable.quizId, quizzesTable.id))
      .where(eq(quizAttemptsTable.studentId, student.id))
      .orderBy(desc(quizAttemptsTable.createdAt))
      .limit(40);

    // Fetch live question details for Kholasa rows
    const qbIds = Array.from(
      new Set(rows.filter((r) => r.question_type !== "essay").map((r) => r.question_id)),
    );
    const essayIds = Array.from(
      new Set(rows.filter((r) => r.question_type === "essay").map((r) => r.question_id)),
    );

    const [qbDetails, essayDetails] = await Promise.all([
      qbIds.length > 0
        ? db
            .select({
              id: questionBankTable.id,
              question: questionBankTable.question,
              translation: questionBankTable.translation,
            })
            .from(questionBankTable)
            .where(inArray(questionBankTable.id, qbIds))
        : Promise.resolve([]),
      essayIds.length > 0
        ? db
            .select({
              id: essayQuestionBankTable.id,
              prompt: essayQuestionBankTable.prompt,
              modelAnswer: essayQuestionBankTable.modelAnswer,
              explanation: essayQuestionBankTable.explanation,
            })
            .from(essayQuestionBankTable)
            .where(inArray(essayQuestionBankTable.id, essayIds))
        : Promise.resolve([]),
    ]);

    const qbMap = new Map(qbDetails.map((q) => [q.id, q]));
    const essayMap = new Map(essayDetails.map((e) => [e.id, e]));

    type UnifiedSolvedItem = {
      dedupKey: string;
      id: number;
      materialId: number;
      unit: string;
      lesson: string;
      questionId: number;
      questionType: "mcq" | "true_false" | "essay";
      prompt: string;
      options: string[];
      selectedOption: number | null;
      correctOption: number | null;
      isCorrect: boolean;
      modelAnswer: string | null;
      explanation: string | null;
      solvedAt: string;
      solvedTs: number;
    };

    const allUnified: UnifiedSolvedItem[] = [];

    for (const r of rows) {
      const ts = new Date(r.solved_at).getTime();
      if (r.question_type === "essay") {
        const e = essayMap.get(r.question_id);
        const prompt = e?.prompt || r.prompt_snapshot || "";
        allUnified.push({
          dedupKey: `essay:${r.question_id}`,
          id: r.id,
          materialId: r.material_id,
          unit: r.unit || "",
          lesson: r.lesson || "",
          questionId: r.question_id,
          questionType: "essay",
          prompt,
          options: [],
          selectedOption: null,
          correctOption: null,
          isCorrect: true,
          modelAnswer: e?.modelAnswer || null,
          explanation: e?.explanation || null,
          solvedAt: new Date(r.solved_at).toISOString(),
          solvedTs: ts,
        });
      } else {
        const q = qbMap.get(r.question_id);
        const qObj = q?.question;
        const prompt = qObj?.prompt || r.prompt_snapshot || "";
        allUnified.push({
          dedupKey: r.question_id > 0 ? `qb:${r.question_id}` : `p:${prompt.slice(0, 80)}`,
          id: r.id,
          materialId: r.material_id,
          unit: r.unit || "",
          lesson: r.lesson || "",
          questionId: r.question_id,
          questionType: r.question_type,
          prompt,
          options: Array.isArray(qObj?.options) ? qObj.options : [],
          selectedOption: r.selected_option,
          correctOption: r.correct_option,
          isCorrect: r.is_correct,
          modelAnswer: null,
          explanation: qObj?.explanation || null,
          solvedAt: new Date(r.solved_at).toISOString(),
          solvedTs: ts,
        });
      }
    }

    for (const d of duelRows) {
      const snap = Array.isArray(d.questionSnapshot) ? d.questionSnapshot[d.questionIndex] : undefined;
      if (!snap || snap.questionType === "matching" || !snap.prompt) continue;
      const qType: "mcq" | "true_false" = snap.questionType === "true_false" ? "true_false" : "mcq";
      const selectedOption =
        typeof d.submittedAnswer?.selectedCanonicalIndex === "number"
          ? d.submittedAnswer.selectedCanonicalIndex
          : null;
      const ts = new Date(d.answeredAt).getTime();
      allUnified.push({
        dedupKey: d.questionBankId ? `qb:${d.questionBankId}` : `p:${snap.prompt.slice(0, 80)}`,
        id: 1_000_000 + d.answerId,
        materialId: 0,
        unit: snap.unit || d.unit || "ساحة الألعاب",
        lesson: snap.lesson || d.lesson || "جولة تنافس",
        questionId: d.questionBankId || d.answerId,
        questionType: qType,
        prompt: snap.prompt,
        options: Array.isArray(snap.options) ? snap.options : [],
        selectedOption,
        correctOption: typeof snap.correctIndex === "number" ? snap.correctIndex : null,
        isCorrect: d.isCorrect,
        modelAnswer: null,
        explanation: snap.explanation || null,
        solvedAt: new Date(d.answeredAt).toISOString(),
        solvedTs: ts,
      });
    }

    for (const qa of quizAttemptRows) {
      const questions = Array.isArray(qa.quizQuestions) ? qa.quizQuestions : [];
      const answers = Array.isArray(qa.answers) ? qa.answers : [];
      const ts = new Date(qa.submittedAt).getTime();
      questions.forEach((q, idx) => {
        if (!q?.prompt || !Array.isArray(q.options) || q.options.length < 2) return;
        const chosen = typeof answers[idx] === "number" ? answers[idx] : null;
        if (chosen === null || chosen < 0) return;
        const correctIdx = typeof q.correctIndex === "number" ? q.correctIndex : 0;
        const isCorrect = chosen === correctIdx;
        const qType: "mcq" | "true_false" = q.options.length === 2 ? "true_false" : "mcq";
        allUnified.push({
          dedupKey: `p:${q.prompt.slice(0, 80)}`,
          id: 2_000_000 + qa.attemptId * 100 + idx,
          materialId: 0,
          unit: q.unit || qa.quizTitle || "الاختبارات والواجبات",
          lesson: q.lesson || qa.quizTitle || "اختبار",
          questionId: qa.attemptId * 100 + idx,
          questionType: qType,
          prompt: q.prompt,
          options: q.options,
          selectedOption: chosen,
          correctOption: correctIdx,
          isCorrect,
          modelAnswer: null,
          explanation: q.explanation || null,
          solvedAt: new Date(qa.submittedAt).toISOString(),
          solvedTs: ts,
        });
      });
    }

    // Sort newest first & deduplicate keeping most recent attempt per question
    allUnified.sort((a, b) => b.solvedTs - a.solvedTs);
    const seenKeys = new Set<string>();
    const deduped: UnifiedSolvedItem[] = [];
    for (const item of allUnified) {
      if (seenKeys.has(item.dedupKey)) continue;
      seenKeys.add(item.dedupKey);
      deduped.push(item);
      if (deduped.length >= 400) break;
    }

    const totalSolved = deduped.length;
    const totalCorrect = deduped.filter((r) => r.isCorrect).length;
    const totalWrong = deduped.filter((r) => !r.isCorrect).length;

    const filtered = deduped.filter((r) => {
      if (materialIdFilter > 0 && r.materialId !== materialIdFilter) return false;
      if (filter === "correct") return r.isCorrect;
      if (filter === "wrong") return !r.isCorrect;
      if (filter === "essay") return r.questionType === "essay";
      return true;
    });

    // Group by (unit + lesson) preserving most recently active lesson first
    const groupMap = new Map<
      string,
      {
        materialId: number;
        unit: string;
        lesson: string;
        solvedCount: number;
        correctCount: number;
        lastSolvedAt: string;
        items: Array<{
          id: number;
          questionId: number;
          questionType: "mcq" | "true_false" | "essay";
          prompt: string;
          options: string[];
          selectedOption: number | null;
          correctOption: number | null;
          isCorrect: boolean;
          modelAnswer: string | null;
          explanation: string | null;
          solvedAt: string;
        }>;
      }
    >();

    for (const r of filtered) {
      const gKey = r.materialId > 0 ? `mat:${r.materialId}` : `ul:${r.unit}|||${r.lesson}`;
      let grp = groupMap.get(gKey);
      if (!grp) {
        grp = {
          materialId: r.materialId,
          unit: r.unit,
          lesson: r.lesson,
          solvedCount: 0,
          correctCount: 0,
          lastSolvedAt: r.solvedAt,
          items: [],
        };
        groupMap.set(gKey, grp);
      }
      grp.solvedCount += 1;
      if (r.isCorrect) grp.correctCount += 1;
      grp.items.push({
        id: r.id,
        questionId: r.questionId,
        questionType: r.questionType,
        prompt: r.prompt,
        options: r.options,
        selectedOption: r.selectedOption,
        correctOption: r.correctOption,
        isCorrect: r.isCorrect,
        modelAnswer: r.modelAnswer,
        explanation: r.explanation,
        solvedAt: r.solvedAt,
      });
    }

    res.json({
      summary: {
        totalSolved,
        totalCorrect,
        totalWrong,
        accuracyPct: totalSolved > 0 ? Math.round((totalCorrect / totalSolved) * 100) : 0,
        lessonsTouched: new Set(deduped.map((r) => `${r.unit}|||${r.lesson}`)).size,
      },
      groups: Array.from(groupMap.values()),
    });
  } catch (error) {
    next(error);
  }
});

// ── 4. Admin: Student Readiness Radar (All Active Paid Students) ──────────────
router.get("/admin/learning/progress-radar", requireAdmin, async (_req, res, next) => {
  try {
    await ensureProgressCountersSchema();
    const startAt = await getProgressTrackingStartAt();

    const students = await db
      .select()
      .from(studentsTable)
      .where(and(eq(studentsTable.status, "approved"), eq(studentsTable.paymentStatus, "paid")))
      .orderBy(desc(studentsTable.lastLoginAt));

    const results = await Promise.all(
      students.map(async (st) => {
        const counters = await computeStudentProgressCounters(st, startAt);
        const status: "committed" | "fluctuating" | "at_risk" =
          counters.isDayOne || counters.overallScore >= 70
            ? "committed"
            : counters.overallScore >= 40
              ? "fluctuating"
              : "at_risk";
        return {
          studentId: st.id,
          name: st.name,
          phone: st.phone,
          stage: st.grade || st.educationGrade || st.academicTrack || "",
          status,
          ...counters,
        };
      }),
    );

    results.sort((a, b) => b.overallScore - a.overallScore);

    res.json({
      trackingStartAt: startAt.toISOString(),
      totals: {
        all: results.length,
        committed: results.filter((r) => r.status === "committed").length,
        fluctuating: results.filter((r) => r.status === "fluctuating").length,
        atRisk: results.filter((r) => r.status === "at_risk").length,
      },
      students: results,
    });
  } catch (error) {
    next(error);
  }
});

// ── 5. Admin: Reset / Update Progress Tracking Start Date ─────────────────────
router.post("/admin/learning/progress-radar/reset-start-date", requireAdmin, async (req, res, next) => {
  try {
    const startDateStr = typeof req.body?.startAt === "string" ? req.body.startAt.trim() : undefined;
    const updated = await setProgressTrackingStartAt(startDateStr);
    res.json({ ok: true, trackingStartAt: updated.toISOString() });
  } catch (error) {
    next(error);
  }
});

export default router;
