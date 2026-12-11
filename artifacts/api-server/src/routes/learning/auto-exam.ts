import { Router, type IRouter } from "express";
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { requireAdmin } from "../../middleware/auth";
import {
  getAutoExamFullConfig,
  saveAutoExamFullConfig,
  generateDraftExamForSchedule,
  sendExamToTelegram,
  sendExamToWhatsApp,
  approveAndPublishQuiz,
  isValidApprovalToken,
  type AutoExamSchedule,
  type AutoExamFullConfig,
  type AutoExamChannelsConfig,
} from "../../services/auto-exam";

const router: IRouter = Router();

// ── Auto-Exam Multi-Schedule Generator & Notification Endpoints ──

// GET /api/admin/learning/auto-exam/config - Get full configuration (channels + all schedules)
router.get(["/admin/learning/auto-exam/config", "/admin/learning/auto-exam/settings"], requireAdmin, async (_req, res, next) => {
  try {
    const config = await getAutoExamFullConfig();
    res.json({ success: true, ...config });
  } catch (error) {
    next(error);
  }
});

// PUT /api/admin/learning/auto-exam/channels - Update notification channels (Telegram & WhatsApp)
router.put("/admin/learning/auto-exam/channels", requireAdmin, async (req, res, next) => {
  try {
    const config = await getAutoExamFullConfig();
    const updatedChannels: AutoExamChannelsConfig = {
      telegram: {
        ...config.channels.telegram,
        ...(req.body.telegram || {}),
      },
      whatsapp: {
        ...config.channels.whatsapp,
        ...(req.body.whatsapp || {}),
      },
    };

    const newConfig: AutoExamFullConfig = {
      ...config,
      channels: updatedChannels,
    };

    await saveAutoExamFullConfig(newConfig);
    res.json({ success: true, channels: updatedChannels });
  } catch (error) {
    next(error);
  }
});

// POST /api/admin/learning/auto-exam/schedules - Create a new schedule
router.post("/admin/learning/auto-exam/schedules", requireAdmin, async (req, res, next) => {
  try {
    const config = await getAutoExamFullConfig();
    const title = String(req.body.title || "").trim();
    if (!title) {
      res.status(400).json({ error: "اسم الجدول مطلوب" });
      return;
    }

    const newSchedule: AutoExamSchedule = {
      id: "sched_" + Date.now() + "_" + Math.random().toString(36).substring(2, 6),
      title,
      enabled: req.body.enabled !== false,
      timeOfDay: req.body.timeOfDay || "08:00",
      stage: req.body.stage || "all",
      unit: req.body.unit || "all",
      lesson: req.body.lesson || "all",
      courseId: req.body.courseId ? Number(req.body.courseId) : null,
      questionsCount: Math.max(1, Number(req.body.questionsCount) || 10),
      durationMinutes: req.body.durationMinutes !== undefined ? Math.max(0, Number(req.body.durationMinutes) || 0) : 0,
      openHours: req.body.openHours !== undefined ? (req.body.openHours ? Math.max(1, Math.min(720, Number(req.body.openHours))) : null) : 24,
      passingScore: Math.max(10, Math.min(100, Number(req.body.passingScore) || 60)),
      difficultyDistribution: {
        easy: Number(req.body.difficultyDistribution?.easy) || 3,
        medium: Number(req.body.difficultyDistribution?.medium) || 5,
        hard: Number(req.body.difficultyDistribution?.hard) || 2,
      },
    };

    const newConfig: AutoExamFullConfig = {
      ...config,
      schedules: [...config.schedules, newSchedule],
    };

    await saveAutoExamFullConfig(newConfig);
    res.json({ success: true, schedule: newSchedule, schedules: newConfig.schedules });
  } catch (error) {
    next(error);
  }
});

// PUT /api/admin/learning/auto-exam/schedules/:id - Update an existing schedule
router.put("/admin/learning/auto-exam/schedules/:id", requireAdmin, async (req, res, next) => {
  try {
    const { id } = req.params;
    const config = await getAutoExamFullConfig();
    const scheduleIdx = config.schedules.findIndex((s) => s.id === id);

    if (scheduleIdx === -1) {
      res.status(404).json({ error: "الجدول غير موجود" });
      return;
    }

    const existing = config.schedules[scheduleIdx];
    const updatedSchedule: AutoExamSchedule = {
      ...existing,
      ...(req.body || {}),
      id: existing.id, // prevent ID change
      difficultyDistribution: {
        ...existing.difficultyDistribution,
        ...(req.body.difficultyDistribution || {}),
      },
    };

    const updatedSchedules = [...config.schedules];
    updatedSchedules[scheduleIdx] = updatedSchedule;

    const newConfig: AutoExamFullConfig = {
      ...config,
      schedules: updatedSchedules,
    };

    await saveAutoExamFullConfig(newConfig);
    res.json({ success: true, schedule: updatedSchedule, schedules: updatedSchedules });
  } catch (error) {
    next(error);
  }
});

// DELETE /api/admin/learning/auto-exam/schedules/:id - Delete a schedule
router.delete("/admin/learning/auto-exam/schedules/:id", requireAdmin, async (req, res, next) => {
  try {
    const { id } = req.params;
    const config = await getAutoExamFullConfig();
    const updatedSchedules = config.schedules.filter((s) => s.id !== id);

    const newConfig: AutoExamFullConfig = {
      ...config,
      schedules: updatedSchedules,
    };

    await saveAutoExamFullConfig(newConfig);
    res.json({ success: true, schedules: updatedSchedules });
  } catch (error) {
    next(error);
  }
});

// POST /api/admin/learning/auto-exam/schedules/:id/trigger - Trigger immediate test generation for a specific schedule
router.post(
  ["/admin/learning/auto-exam/schedules/:id/trigger", "/admin/learning/auto-exam/trigger"],
  requireAdmin,
  async (req, res, next) => {
    try {
      const { id } = req.params;
      const config = await getAutoExamFullConfig();

      let targetSchedule: AutoExamSchedule | undefined;
      if (id) {
        targetSchedule = config.schedules.find((s) => s.id === id);
      }
      if (!targetSchedule) {
        // Fallback to first schedule or create temporary one from payload
        targetSchedule = config.schedules[0] || {
          id: "sched_manual",
          title: "اختبار تجريبي فوري",
          enabled: true,
          timeOfDay: "08:00",
          stage: req.body.stage || "all",
          unit: req.body.unit || "all",
          lesson: req.body.lesson || "all",
          courseId: req.body.courseId || null,
          questionsCount: req.body.questionsCount || 10,
          durationMinutes: req.body.durationMinutes !== undefined ? Math.max(0, Number(req.body.durationMinutes) || 0) : 0,
          passingScore: req.body.passingScore || 60,
          difficultyDistribution: req.body.difficultyDistribution || { easy: 3, medium: 5, hard: 2 },
        };
      }

      // Allow runtime overrides if passed in body
      const effectiveSchedule: AutoExamSchedule = {
        ...targetSchedule,
        ...(req.body || {}),
        difficultyDistribution: {
          ...targetSchedule.difficultyDistribution,
          ...(req.body.difficultyDistribution || {}),
        },
      };

      const result = await generateDraftExamForSchedule(effectiveSchedule, config.channels);
      let telegramResult = null;
      let whatsappResult = null;

      if (
        config.channels.telegram.enabled &&
        config.channels.telegram.botToken &&
        config.channels.telegram.chatId
      ) {
        telegramResult = await sendExamToTelegram(
          config.channels.telegram.botToken,
          config.channels.telegram.chatId,
          result.quiz,
          result.approvalToken,
          result.messageText,
        );
      }

      if (config.channels.whatsapp.enabled && config.channels.whatsapp.webhookUrl) {
        whatsappResult = await sendExamToWhatsApp(
          config.channels.whatsapp.webhookUrl,
          config.channels.whatsapp.phoneNumber,
          result.messageText,
        );
      }

      res.json({
        success: true,
        quiz: result.quiz,
        scheduleTitle: effectiveSchedule.title,
        courseTitle: result.courseTitle,
        stageName: result.stageName,
        unitName: result.unitName,
        lessonName: result.lessonName,
        approvalToken: result.approvalToken,
        approvalUrl: `https://drelmahdy.com/api/admin/learning/quizzes/${result.quiz.id}/quick-approve?token=${result.approvalToken}`,
        telegramResult,
        whatsappResult,
      });
    } catch (error: any) {
      res.status(400).json({ error: error.message || "فشل توليد الاختبار التجريبي" });
    }
  },
);

// GET /api/admin/learning/quizzes/:id/quick-approve - One-click approval link from Telegram / WhatsApp
router.get(["/admin/learning/quizzes/:id/quick-approve", "/learning/quizzes/:id/quick-approve"], async (req, res, next) => {
  try {
    const quizId = Number(req.params.id);
    const token = String(req.query.token || "");

    if (!Number.isInteger(quizId) || quizId <= 0 || !token) {
      res.status(400).send(`
        <!DOCTYPE html>
        <html lang="ar" dir="rtl">
        <head><meta charset="UTF-8"><title>خطأ في الطلب</title><style>body{font-family:sans-serif;background:#0b1329;color:#fff;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;} .card{background:#111e38;padding:32px;border-radius:24px;text-align:center;max-width:400px;border:1px solid #334155;}</style></head>
        <body><div class="card"><h1 style="color:#ef4444;">❌ رابط غير صالح</h1><p style="color:#94a3b8;">الرابط أو رمز التحقق غير سليم.</p></div></body>
        </html>
      `);
      return;
    }

    const valid = isValidApprovalToken(quizId, token);
    if (!valid) {
      res.status(403).send(`
        <!DOCTYPE html>
        <html lang="ar" dir="rtl">
        <head><meta charset="UTF-8"><title>انتهت صلاحية الرابط</title><style>body{font-family:sans-serif;background:#0b1329;color:#fff;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;} .card{background:#111e38;padding:32px;border-radius:24px;text-align:center;max-width:420px;border:1px solid #334155;}</style></head>
        <body><div class="card"><h1 style="color:#f59e0b;">⏳ انتهت صلاحية الرابط</h1><p style="color:#94a3b8;">عذراً، هذا الرابط منتهي الصلاحية أو تم استخدامه سابقاً (صلاحية الروابط 72 ساعة). يمكنك الاعتماد من لوحة التحكم مباشرة.</p><a href="/admin" style="display:inline-block;background:#2563eb;color:#fff;padding:10px 20px;border-radius:12px;text-decoration:none;font-weight:bold;margin-top:16px;">الذهاب للوحة التحكم</a></div></body>
        </html>
      `);
      return;
    }

    const result = await approveAndPublishQuiz(quizId);
    const quiz = result.quiz;
    const qCount = Array.isArray(quiz.questions) ? quiz.questions.length : 0;

    const escHtml = (value: unknown) =>
      String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");

    res.send(`
      <!DOCTYPE html>
      <html lang="ar" dir="rtl">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>تم اعتماد ونشر الاختبار بنجاح</title>
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #0b1329; color: #f8fafc; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 20px; }
          .card { background: #111e38; border: 1px solid #1e293b; border-radius: 24px; padding: 32px; max-width: 460px; text-align: center; box-shadow: 0 25px 50px -12px rgba(0,0,0,0.5); }
          .badge { width: 72px; height: 72px; background: rgba(16, 185, 129, 0.15); border: 2px solid #10b981; border-radius: 50%; display: grid; place-items: center; margin: 0 auto 20px; color: #10b981; font-size: 36px; }
          h1 { font-size: 20px; font-weight: 900; margin-bottom: 8px; color: #fff; }
          p { font-size: 14px; color: #94a3b8; line-height: 1.6; margin-bottom: 24px; }
          .info { background: rgba(255,255,255,0.04); border-radius: 16px; padding: 16px; margin-bottom: 24px; text-align: right; font-size: 13px; }
          .info div { margin-bottom: 8px; display: flex; justify-content: space-between; }
          .btn { display: inline-block; width: 100%; background: #2563eb; color: #fff; font-weight: 800; font-size: 15px; padding: 14px 0; border-radius: 16px; text-decoration: none; transition: background 0.2s; box-sizing: border-box; }
          .btn:hover { background: #1d4ed8; }
        </style>
      </head>
      <body>
        <div class="card">
          <div class="badge">✓</div>
          <h1>تم اعتماد ونشر الاختبار بنجاح!</h1>
          <p>${result.alreadyPublished ? "هذا الاختبار كان معتمداً ومنشوراً بالفعل سابقاً." : "تم تفعيل الاختبار ونشره الآن لجميع الطلاب المؤهلين في الكورس، وتم إرسال إشعارات المنصة إليهم بنجاح."}</p>
          <div class="info">
            <div><span style="color:#94a3b8;">عنوان الاختبار:</span> <strong style="color:#fff;">${escHtml(quiz.title)}</strong></div>
            <div><span style="color:#94a3b8;">عدد الأسئلة:</span> <strong style="color:#10b981;">${qCount} سؤال</strong></div>
            <div><span style="color:#94a3b8;">الطلاب المستهدفين:</span> <strong style="color:#38bdf8;">${result.notifiedCount} طالب</strong></div>
          </div>
          <a href="/platform?tab=exams" class="btn">الانتقال للمنصة ومعاينة الاختبار ↗</a>
        </div>
      </body>
      </html>
    `);
  } catch (error) {
    next(error);
  }
});

router.get(["/learning/honor-board", "/honor-board"], async (req, res, next) => {
  try {
    const track = typeof req.query.track === "string" ? req.query.track.trim().toLowerCase() : "all";
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
    const quizIdParam = typeof req.query.quiz_id === "string" ? parseInt(req.query.quiz_id, 10) : NaN;
    const targetQuizId = Number.isInteger(quizIdParam) && quizIdParam > 0 ? quizIdParam : null;
    const limit = Math.min(2000, Math.max(1, parseInt(req.query.limit as string) || 1000));

    let trackFilter = "";
    let quizTrackFilter = "";
    if (track === "general" || track === "arabic" || track === "عام" || track === "عربي") {
      trackFilter = "WHERE track_group = 'general'";
      quizTrackFilter = "AND NOT (COALESCE(q.stage, '') ILIKE '%لغات%' OR COALESCE(q.stage, '') ILIKE '%languages%' OR q.title ILIKE '%لغات%' OR q.title ILIKE '%languages%')";
    } else if (track === "languages" || track === "language" || track === "لغات") {
      trackFilter = "WHERE track_group = 'languages'";
      quizTrackFilter = "AND (COALESCE(q.stage, '') ILIKE '%لغات%' OR COALESCE(q.stage, '') ILIKE '%languages%' OR q.title ILIKE '%لغات%' OR q.title ILIKE '%languages%')";
    }

    let searchFilter = "";
    if (search) {
      const cleanSearch = search.replace(/['\\%_]/g, "");
      if (cleanSearch) {
        searchFilter = trackFilter ? `AND (student_name ILIKE '%${cleanSearch}%')` : `WHERE (student_name ILIKE '%${cleanSearch}%')`;
      }
    }

    // Honor Board Cycles:
    // - Previous archived board: 2026-11-24 00:00 Cairo -> 2026-12-10 23:59:59 Cairo
    // - New auto-rotating 3-exam cycles starting TODAY: 2026-12-11 00:00 Africa/Cairo (= 2026-12-10T22:00:00.000Z)
    const LEGACY_START_ISO = "2026-11-23T22:00:00.000Z";
    const NEW_CYCLE_EPOCH_ISO = "2026-12-10T22:00:00.000Z";
    const EXAMS_PER_CYCLE = 3;
    const cycleParam = typeof req.query.cycle === "string" ? req.query.cycle.trim().toLowerCase() : "current";

    // Fetch all eligible published exams for this track since LEGACY_START_ISO
    const allTrackExamsRaw = await db.execute(sql.raw(`
      SELECT id, title, stage, created_at
      FROM quizzes q
      WHERE q.is_published = true
        AND COALESCE(q.scope, '') != 'homework'
        AND COALESCE(q.category, '') != 'واجب'
        AND q.created_at >= '${LEGACY_START_ISO}'
        ${quizTrackFilter}
      ORDER BY q.created_at ASC, q.id ASC;
    `));
    const allTrackExams = (Array.isArray(allTrackExamsRaw) ? allTrackExamsRaw : (allTrackExamsRaw as any)?.rows || []) as Array<{
      id: number;
      title: string;
      stage: string | null;
      created_at: string;
    }>;

    const epochMs = new Date(NEW_CYCLE_EPOCH_ISO).getTime();
    const legacyExams = allTrackExams.filter((e) => new Date(e.created_at).getTime() < epochMs);
    const newCycleExams = allTrackExams.filter((e) => new Date(e.created_at).getTime() >= epochMs);

    type CycleMeta = {
      id: string;
      label: string;
      isCurrent: boolean;
      examCount: number;
      maxExams: number;
      startDate: string;
      endDate: string | null;
      quizIds: number[];
    };

    const cycles: CycleMeta[] = [];

    // Chunk new exams since 2026-12-11 into automatic 3-exam cycles
    const totalNewCycles = Math.max(1, Math.ceil(newCycleExams.length / EXAMS_PER_CYCLE));
    for (let c = 0; c < totalNewCycles; c++) {
      const slice = newCycleExams.slice(c * EXAMS_PER_CYCLE, (c + 1) * EXAMS_PER_CYCLE);
      const cycleNum = c + 1;
      const isCurrent = c === totalNewCycles - 1;
      cycles.push({
        id: `cycle_${cycleNum}`,
        label: isCurrent
          ? `لوحة الشرف الحالية — الدورة #${cycleNum}`
          : `الدورة #${cycleNum} (مكتملة — ${slice.length} امتحانات)`,
        isCurrent,
        examCount: slice.length,
        maxExams: EXAMS_PER_CYCLE,
        startDate: slice[0]?.created_at || NEW_CYCLE_EPOCH_ISO,
        endDate: slice.length > 0 ? slice[slice.length - 1].created_at : null,
        quizIds: slice.map((e) => Number(e.id)),
      });
    }

    // Reverse new cycles so newest is first, then append legacy Honor Board at the end
    cycles.reverse();
    if (legacyExams.length > 0) {
      cycles.push({
        id: "archive_legacy",
        label: "لوحة الشرف السابقة (24 نوفمبر – 10 ديسمبر)",
        isCurrent: false,
        examCount: legacyExams.length,
        maxExams: legacyExams.length,
        startDate: LEGACY_START_ISO,
        endDate: NEW_CYCLE_EPOCH_ISO,
        quizIds: legacyExams.map((e) => Number(e.id)),
      });
    }

    const activeCycle =
      cycleParam === "current"
        ? cycles.find((c) => c.isCurrent) || cycles[0]
        : cycles.find((c) => c.id === cycleParam) || cycles.find((c) => c.isCurrent) || cycles[0];

    const cycleQuizIds = activeCycle?.quizIds || [];
    const cycleExamsForResponse = allTrackExams
      .filter((e) => cycleQuizIds.includes(Number(e.id)))
      .slice()
      .reverse();

    const publicCycles = cycles.map(({ quizIds: _qids, ...rest }) => rest);
    const activeCyclePublic = activeCycle
      ? {
          id: activeCycle.id,
          label: activeCycle.label,
          isCurrent: activeCycle.isCurrent,
          examCount: activeCycle.examCount,
          maxExams: activeCycle.maxExams,
          startDate: activeCycle.startDate,
          endDate: activeCycle.endDate,
        }
      : null;

    // If the active new cycle has 0 published exams yet for this track, return empty cleanly
    if (cycleQuizIds.length === 0) {
      res.json({
        success: true,
        startDateIso: NEW_CYCLE_EPOCH_ISO,
        activeCycle: activeCyclePublic,
        cycles: publicCycles,
        exams: [],
        stats: {
          totalStudents: 0,
          generalStudents: 0,
          languagesStudents: 0,
          totalAttempts: 0,
          overallAvgScore: 0,
        },
        students: [],
      });
      return;
    }

    const cycleQuizIdListSql = cycleQuizIds.join(",");
    const parsedMinQuizzes = typeof req.query.min_quizzes === "string" ? parseInt(req.query.min_quizzes, 10) : NaN;
    const minQuizzes = targetQuizId
      ? 1
      : Number.isInteger(parsedMinQuizzes) && parsedMinQuizzes >= 1
        ? parsedMinQuizzes
        : 1;
    const specificQuizSql =
      targetQuizId && cycleQuizIds.includes(targetQuizId)
        ? `AND q.id = ${targetQuizId}`
        : `AND q.id IN (${cycleQuizIdListSql})`;

    const query = `
      WITH best_attempts AS (
          SELECT 
              qa.student_id,
              qa.quiz_id,
              q.title as quiz_title,
              q.stage as quiz_stage,
              MAX(qa.score) as best_score,
              (ARRAY_AGG(qa.score ORDER BY qa.created_at ASC, qa.id ASC))[1] as first_attempt_score,
              (ARRAY_AGG(
                  CASE WHEN qa.time_spent_seconds >= 5 THEN qa.time_spent_seconds ELSE NULL END
                  ORDER BY qa.created_at ASC, qa.id ASC
              ))[1] as first_attempt_time_seconds,
              (ARRAY_AGG(
                  CASE WHEN qa.time_spent_seconds >= 5 THEN qa.time_spent_seconds ELSE NULL END
                  ORDER BY qa.score DESC, CASE WHEN qa.time_spent_seconds >= 5 THEN qa.time_spent_seconds ELSE 999999 END ASC, qa.created_at ASC
              ))[1] as best_time_seconds,
              BOOL_OR(qa.passed) as ever_passed,
              MIN(qa.created_at) as first_attempt_at,
              MAX(qa.created_at) as latest_attempt_at,
              COUNT(qa.id)::int as attempts_count
          FROM quiz_attempts qa
          JOIN quizzes q ON qa.quiz_id = q.id
          WHERE q.is_published = true
            AND COALESCE(q.scope, '') != 'homework'
            AND COALESCE(q.category, '') != 'واجب'
            ${specificQuizSql}
            ${quizTrackFilter}
          GROUP BY qa.student_id, qa.quiz_id, q.title, q.stage
      ),
      student_stats AS (
          SELECT
              ba.student_id,
              COUNT(ba.quiz_id)::int as quizzes_taken,
              ROUND(SUM(ba.best_score)::numeric, 1) as total_points,
              ROUND(SUM(ba.first_attempt_score)::numeric, 1) as first_try_total_points,
              ROUND(AVG(ba.best_score)::numeric, 1) as avg_score,
              ROUND(AVG(ba.first_attempt_score)::numeric, 1) as first_try_avg,
              ROUND(AVG(ba.best_score)::numeric, 1) as best_avg_score,
              ROUND(AVG(COALESCE(ba.best_time_seconds, ba.first_attempt_time_seconds))::numeric, 0)::int as avg_time_seconds,
              SUM(ba.attempts_count)::int as total_attempts_used,
              COUNT(*) FILTER (WHERE ba.attempts_count = 1 OR ba.first_attempt_score >= ba.best_score)::int as first_try_mastered_count,
              MIN(ba.first_attempt_at) as earliest_submit_at,
              MAX(ba.latest_attempt_at) as last_quiz_date,
              json_agg(
                  json_build_object(
                      'quiz_id', ba.quiz_id,
                      'quiz_title', ba.quiz_title,
                      'quiz_stage', ba.quiz_stage,
                      'score', ba.best_score,
                      'best_score', ba.best_score,
                      'first_attempt_score', ba.first_attempt_score,
                      'time_seconds', COALESCE(ba.best_time_seconds, ba.first_attempt_time_seconds),
                      'attempts_count', ba.attempts_count,
                      'passed', ba.ever_passed,
                      'date', ba.latest_attempt_at,
                      'grade_label', CASE 
                          WHEN ba.best_score >= 95 THEN 'امتياز مرتفع'
                          WHEN ba.best_score >= 85 THEN 'ممتاز'
                          WHEN ba.best_score >= 75 THEN 'جيد جداً'
                          WHEN ba.best_score >= 65 THEN 'جيد'
                          ELSE 'مقبول'
                      END
                  ) ORDER BY ba.latest_attempt_at DESC
              ) as quizzes_details
          FROM best_attempts ba
          GROUP BY ba.student_id
          HAVING COUNT(ba.quiz_id) >= ${minQuizzes}
      ),
      classified_students AS (
          SELECT 
              s.id as student_id,
              s.name as student_name,
              s.grade,
              s.learning_mode,
              s.center_name,
              s.avatar_url,
              CASE 
                  WHEN s.grade ILIKE '%لغات%' OR s.grade ILIKE '%languages%' OR COALESCE(s.school_type, '') ILIKE '%languages%' OR COALESCE(s.language_track, '') ILIKE '%لغات%' THEN 'languages'
                  ELSE 'general'
              END as track_group,
              ss.quizzes_taken,
              ss.total_points,
              ss.first_try_total_points,
              ss.avg_score,
              ss.first_try_avg,
              ss.best_avg_score,
              ss.avg_time_seconds,
              ss.total_attempts_used,
              ss.first_try_mastered_count,
              ss.earliest_submit_at,
              ss.last_quiz_date,
              CASE 
                  WHEN ss.avg_score >= 95 THEN 'امتياز مع مرتبة الشرف'
                  WHEN ss.avg_score >= 85 THEN 'ممتاز'
                  WHEN ss.avg_score >= 75 THEN 'جيد جداً'
                  WHEN ss.avg_score >= 65 THEN 'جيد'
                  ELSE 'مقبول'
              END as overall_grade,
              DENSE_RANK() OVER(
                PARTITION BY CASE WHEN s.grade ILIKE '%لغات%' OR s.grade ILIKE '%languages%' OR COALESCE(s.school_type, '') ILIKE '%languages%' OR COALESCE(s.language_track, '') ILIKE '%لغات%' THEN 'languages' ELSE 'general' END
                ORDER BY ss.total_points DESC
              )::int as track_rank,
              ROW_NUMBER() OVER(
                PARTITION BY
                  CASE WHEN s.grade ILIKE '%لغات%' OR s.grade ILIKE '%languages%' OR COALESCE(s.school_type, '') ILIKE '%languages%' OR COALESCE(s.language_track, '') ILIKE '%لغات%' THEN 'languages' ELSE 'general' END,
                  ss.total_points
                ORDER BY
                  ss.first_try_mastered_count DESC,
                  ss.first_try_total_points DESC,
                  ss.quizzes_taken DESC,
                  COALESCE(ss.avg_time_seconds, 999999) ASC,
                  ss.earliest_submit_at ASC,
                  s.id ASC
              )::int as track_tie_order,
              COUNT(*) OVER(
                PARTITION BY
                  CASE WHEN s.grade ILIKE '%لغات%' OR s.grade ILIKE '%languages%' OR COALESCE(s.school_type, '') ILIKE '%languages%' OR COALESCE(s.language_track, '') ILIKE '%لغات%' THEN 'languages' ELSE 'general' END,
                  ss.total_points
              )::int as track_tie_count,
              DENSE_RANK() OVER(
                ORDER BY ss.total_points DESC
              )::int as overall_rank,
              ROW_NUMBER() OVER(
                PARTITION BY ss.total_points
                ORDER BY
                  ss.first_try_mastered_count DESC,
                  ss.first_try_total_points DESC,
                  ss.quizzes_taken DESC,
                  COALESCE(ss.avg_time_seconds, 999999) ASC,
                  ss.earliest_submit_at ASC,
                  s.id ASC
              )::int as overall_tie_order,
              ss.quizzes_details
          FROM student_stats ss
          JOIN students s ON ss.student_id = s.id
          WHERE COALESCE(s.status, '') != 'pending'
      )
      SELECT *
      FROM classified_students
      ${trackFilter}
      ${searchFilter}
      ORDER BY track_rank ASC, track_tie_order ASC, overall_rank ASC
      LIMIT ${limit};
    `;

    const [result, statsResult] = await Promise.all([
      db.execute(sql.raw(query)),
      db.execute(sql.raw(`
        SELECT 
          COUNT(DISTINCT qa.student_id) as total_active_students,
          COUNT(DISTINCT CASE WHEN (s.grade ILIKE '%لغات%' OR s.grade ILIKE '%languages%' OR COALESCE(s.school_type, '') ILIKE '%languages%' OR COALESCE(s.language_track, '') ILIKE '%لغات%') THEN qa.student_id END) as languages_students,
          COUNT(DISTINCT CASE WHEN NOT (s.grade ILIKE '%لغات%' OR s.grade ILIKE '%languages%' OR COALESCE(s.school_type, '') ILIKE '%languages%' OR COALESCE(s.language_track, '') ILIKE '%لغات%') THEN qa.student_id END) as general_students,
          COUNT(qa.id) as total_attempts,
          ROUND(AVG(qa.score)::numeric, 1) as overall_avg_score
        FROM quiz_attempts qa
        JOIN quizzes q ON qa.quiz_id = q.id
        JOIN students s ON qa.student_id = s.id
        WHERE q.is_published = true
          AND COALESCE(q.scope, '') != 'homework'
          AND COALESCE(q.category, '') != 'واجب'
          ${specificQuizSql}
          AND COALESCE(s.status, '') != 'pending';
      `)),
    ]);

    const students = Array.isArray(result) ? result : (result as any)?.rows || [];
    const statsRow = Array.isArray(statsResult) ? statsResult[0] : (statsResult as any)?.rows?.[0] || {};

    res.json({
      success: true,
      startDateIso: activeCyclePublic?.startDate || NEW_CYCLE_EPOCH_ISO,
      activeCycle: activeCyclePublic,
      cycles: publicCycles,
      exams: cycleExamsForResponse,
      stats: {
        totalStudents: Number(statsRow?.total_active_students || 0),
        generalStudents: Number(statsRow?.general_students || 0),
        languagesStudents: Number(statsRow?.languages_students || 0),
        totalAttempts: Number(statsRow?.total_attempts || 0),
        overallAvgScore: Number(statsRow?.overall_avg_score || 0),
      },
      students,
    });
  } catch (error) {
    next(error);
  }
});


export default router;
