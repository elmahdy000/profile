import { Router, type IRouter } from "express";
import { and, desc, eq, gt, gte, inArray, isNull, ne, or, sql } from "drizzle-orm";
import {
  db,
  studentsTable,
  studentSessionsTable,
  studentNotificationsTable,
  codeRecoveryRequestsTable,
  studentLoginLogsTable,
  coursesTable,
  videosTable,
  videoProgressTable,
  quizzesTable,
  quizAttemptsTable,
  paymentReceiptsTable,
} from "@workspace/db";
import {
  getAdminIdentity,
  getAdminRole,
  isAdminRequest,
  requireAdmin,
  requireSuperAdmin,
} from "../../middleware/auth";
import {
  requireStudent,
  getApprovedStudent,
  canStudentAccessContent,
} from "../../middleware/student-auth";
import {
  resolveAcademicStageSelection,
  getAcademicStageDimensions,
} from "../../lib/academic-stages";
import {
  VAPID_PUBLIC_KEY,
  savePushSubscription,
  removePushSubscription,
  sendPushToStudent,
  sendPushToStudents,
  sendPushToAllStudents,
} from "../../services/push-notifications";
import { logAudit } from "../../lib/audit";
import {
  processAndSaveStudentAvatar,
  runAvatarUploadMiddleware,
} from "../../lib/avatar-upload";
import {
  processSubscriptionExpirations,
  ensureAutomaticCourseAssignments,
  notifyActivatedStudentsOfPublishedExams,
  normalizeStringList,
  MANUAL_EMPTY_ENROLLMENT,
  generateAccessCode,
} from "./shared";

const router: IRouter = Router();

let lastSubscriptionExpirationCheckAt = 0;

router.get("/admin/learning/counts", requireAdmin, async (_req, res, next) => {
  try {
    const [[stRow], [qzRow], [rcRow], [pendStRow], [pendRecRow]] = await Promise.all([
      db.select({ cnt: sql<number>`count(*)::int` }).from(studentsTable),
      db.select({ cnt: sql<number>`count(*)::int` }).from(quizzesTable),
      db
        .select({ cnt: sql<number>`count(*)::int` })
        .from(paymentReceiptsTable)
        .where(eq(paymentReceiptsTable.status, "pending")),
      db
        .select({ cnt: sql<number>`count(*)::int` })
        .from(studentsTable)
        .where(eq(studentsTable.status, "pending")),
      db
        .select({ cnt: sql<number>`count(*)::int` })
        .from(codeRecoveryRequestsTable)
        .where(eq(codeRecoveryRequestsTable.status, "pending")),
    ]);
    res.json({
      students: Number(stRow?.cnt) || 0,
      quizzes: Number(qzRow?.cnt) || 0,
      pendingReceipts: Number(rcRow?.cnt) || 0,
      pendingStudents: Number(pendStRow?.cnt) || 0,
      pendingRecovery: Number(pendRecRow?.cnt) || 0,
    });
  } catch (error) {
    next(error);
  }
});

router.get(["/admin/students", "/admin/learning/students"], requireAdmin, async (_req, res, next) => {
  try {
    const now = Date.now();
    if (now - lastSubscriptionExpirationCheckAt > 60_000) {
      lastSubscriptionExpirationCheckAt = now;
      await processSubscriptionExpirations();
    }
    const students = await db
      .select()
      .from(studentsTable)
      .orderBy(desc(studentsTable.createdAt));
    res.json(students);
  } catch (error) {
    next(error);
  }
});

router.post("/admin/students/bulk-status", requireAdmin, async (req, res, next) => {
  try {
    const { studentIds, target, status } = req.body;
    if (!status || !["approved", "pending", "suspended"].includes(status)) {
      return res.status(400).json({ error: "حالة غير صالحة" });
    }

    const role = getAdminRole(req);

    if (target === "all" || studentIds === "all") {
      if (role !== "superadmin") {
        return res.status(403).json({
          error: "عفواً: تغيير حالة كافة الطلاب بالكامل مخصص للمدير الرئيسي (Superadmin) فقط.",
        });
      }

      const previouslyInactive = status === "approved"
        ? await db
            .select({ id: studentsTable.id })
            .from(studentsTable)
            .where(ne(studentsTable.status, "approved"))
        : [];
      const previouslyInactiveIds = previouslyInactive.map((row) => row.id);

      await db
        .update(studentsTable)
        .set({ status })
        .where(ne(studentsTable.status, status));

      await logAudit(
        req,
        "BULK_STATUS_ALL",
        "students",
        null,
        `تحديث حالة كافة الطلاب في المنصة إلى [${status}]`
      );

      if (status === "approved" && previouslyInactiveIds.length > 0) {
        try {
          const newlyApproved = await db
            .select()
            .from(studentsTable)
            .where(inArray(studentsTable.id, previouslyInactiveIds));
          const updatedStudents: Array<typeof studentsTable.$inferSelect> = [];
          for (const s of newlyApproved) {
            const assigned = await ensureAutomaticCourseAssignments(s);
            updatedStudents.push(assigned);
          }
          await notifyActivatedStudentsOfPublishedExams(updatedStudents);
        } catch { }
      }
      return res.json({ success: true, message: `تم تحديث حالة كافة الطلاب إلى ${status}` });
    }

    if (Array.isArray(studentIds) && studentIds.length > 0) {
      const previouslyInactive = status === "approved"
        ? await db
            .select({ id: studentsTable.id })
            .from(studentsTable)
            .where(and(inArray(studentsTable.id, studentIds), ne(studentsTable.status, "approved")))
        : [];
      const previouslyInactiveIds = previouslyInactive.map((row) => row.id);

      await db
        .update(studentsTable)
        .set({ status })
        .where(inArray(studentsTable.id, studentIds));

      await logAudit(
        req,
        "BULK_STATUS_SELECTED",
        "students",
        null,
        `تحديث حالة عدد (${studentIds.length}) طالب إلى [${status}]`
      );

      if (status === "approved" && previouslyInactiveIds.length > 0) {
        try {
          const newlyApproved = await db
            .select()
            .from(studentsTable)
            .where(inArray(studentsTable.id, previouslyInactiveIds));
          const updatedStudents: Array<typeof studentsTable.$inferSelect> = [];
          for (const s of newlyApproved) {
            const assigned = await ensureAutomaticCourseAssignments(s);
            updatedStudents.push(assigned);
          }
          await notifyActivatedStudentsOfPublishedExams(updatedStudents);
        } catch { }
      }
      return res.json({ success: true, count: studentIds.length, message: `تم تحديث حالة ${studentIds.length} طالب` });
    }

    return res.status(400).json({ error: "لم يتم تحديد طلاب" });
  } catch (error) {
    return next(error);
  }
});

router.get("/admin/learning/daily-activity", requireAdmin, async (_req, res, next) => {
  try {
    const students = await db.select().from(studentsTable).where(eq(studentsTable.status, "approved"));
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const yesterdayDate = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const yesterdayStr = yesterdayDate.toISOString().slice(0, 10);

    const dailyMap: Record<string, number> = {};
    for (let i = 0; i < 30; i++) {
      const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
      const dateKey = d.toISOString().slice(0, 10);
      dailyMap[dateKey] = 0;
    }

    const todayActiveStudents: Array<{
      id: number;
      name: string;
      phone: string;
      grade: string;
      accessCode: string | null;
      lastActiveAt: string | null;
    }> = [];

    for (const student of students) {
      const activeDate = student.lastActiveAt || student.lastLoginAt || student.updatedAt;
      if (!activeDate) continue;
      const activeIso = new Date(activeDate).toISOString();
      const activeDay = activeIso.slice(0, 10);

      if (activeDay in dailyMap) {
        dailyMap[activeDay] += 1;
      }

      if (activeDay === todayStr) {
        todayActiveStudents.push({
          id: student.id,
          name: student.name,
          phone: student.phone || "",
          grade: student.grade || "",
          accessCode: student.accessCode || null,
          lastActiveAt: activeIso,
        });
      }
    }

    todayActiveStudents.sort((a, b) => new Date(b.lastActiveAt || 0).getTime() - new Date(a.lastActiveAt || 0).getTime());

    const dailyHistory = Object.entries(dailyMap).map(([date, count]) => ({ date, count }));

    res.json({
      summary: {
        todayActiveCount: dailyMap[todayStr] || 0,
        yesterdayActiveCount: dailyMap[yesterdayStr] || 0,
        totalApprovedStudents: students.length,
      },
      dailyHistory,
      todayActiveStudents,
    });
  } catch (error) {
    next(error);
  }
});

router.get("/admin/students/stream", requireAdmin, async (req, res, next) => {
  try {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders();
    res.write("retry: 10000\n\n");

    const sendUpdate = async () => {
      try {
        const students = await db
          .select()
          .from(studentsTable)
          .orderBy(desc(studentsTable.createdAt));
        res.write(`data: ${JSON.stringify(students)}\n\n`);
      } catch {
        res.write(": keep-alive\n\n");
      }
    };

    await sendUpdate();
    const interval = setInterval(sendUpdate, 10000);
    req.on("close", () => clearInterval(interval));
  } catch (error) {
    next(error);
  }
});

// GET /api/admin/students/analytics (Power BI grade student activity, progress, attendance & quiz report — O(N+M))
router.get("/admin/students/analytics", requireAdmin, async (_req, res, next) => {
  try {
    const [students, progressRecords, videos, attempts, quizzesRows, attendanceRows] = await Promise.all([
      db.select().from(studentsTable).orderBy(desc(studentsTable.createdAt)),
      db.select().from(videoProgressTable),
      db.select({ id: videosTable.id, title: videosTable.title, category: videosTable.category, stage: videosTable.stage, durationText: videosTable.durationText }).from(videosTable),
      db
        .select({
          id: quizAttemptsTable.id,
          studentId: quizAttemptsTable.studentId,
          quizId: quizAttemptsTable.quizId,
          score: quizAttemptsTable.score,
          passed: quizAttemptsTable.passed,
          timeSpentSeconds: quizAttemptsTable.timeSpentSeconds,
          createdAt: quizAttemptsTable.createdAt,
        })
        .from(quizAttemptsTable),
      db.select({ id: quizzesTable.id, title: quizzesTable.title, scope: quizzesTable.scope, passingScore: quizzesTable.passingScore }).from(quizzesTable),
      db.execute(sql`
        SELECT student_id, COUNT(*)::int AS cnt
        FROM student_attendance
        WHERE status IN ('present', 'late')
        GROUP BY student_id
      `).catch(() => []),
    ]);

    // Safe fetch of daily platform check-ins (table may not exist yet before first check-in)
    let checkinSummaryRows: Array<{ student_id: number; total_checkins: number; checked_in_today: boolean; last_checkin_at: string | null }> = [];
    try {
      const todayCairo = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Africa/Cairo",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date());
      const rawCheckins = await db.execute(sql`
        SELECT
          student_id,
          COUNT(*)::int AS total_checkins,
          BOOL_OR(date = ${todayCairo}) AS checked_in_today,
          MAX(checked_in_at) AS last_checkin_at
        FROM student_daily_checkins
        GROUP BY student_id
      `);
      checkinSummaryRows = Array.isArray(rawCheckins) ? (rawCheckins as any) : ((rawCheckins as any)?.rows || []);
    } catch {
      checkinSummaryRows = [];
    }

    const attList: Array<{ student_id: number; cnt: number }> = Array.isArray(attendanceRows)
      ? (attendanceRows as any)
      : ((attendanceRows as any)?.rows || []);

    // O(1) lookup maps
    const videoMap = new Map(videos.map((v) => [v.id, v]));
    const quizMetaMap = new Map(quizzesRows.map((q) => [q.id, q]));
    const centerAttMap = new Map(attList.map((r) => [Number(r.student_id), Number(r.cnt) || 0]));
    const checkinMap = new Map(checkinSummaryRows.map((r) => [Number(r.student_id), r]));

    const progressByStudent = new Map<number, typeof progressRecords>();
    for (const p of progressRecords) {
      let arr = progressByStudent.get(p.studentId);
      if (!arr) {
        arr = [];
        progressByStudent.set(p.studentId, arr);
      }
      arr.push(p);
    }

    const attemptsByStudent = new Map<number, typeof attempts>();
    for (const a of attempts) {
      let arr = attemptsByStudent.get(a.studentId);
      if (!arr) {
        arr = [];
        attemptsByStudent.set(a.studentId, arr);
      }
      arr.push(a);
    }

    const nowMs = Date.now();
    const clampPct = (val: number | null | undefined) => {
      const n = Number(val);
      if (!Number.isFinite(n)) return 0;
      return Math.max(0, Math.min(100, Math.round(n)));
    };

    const report = students.map((st) => {
      const stProgress = progressByStudent.get(st.id) || [];
      const stAttempts = attemptsByStudent.get(st.id) || [];
      const checkinInfo = checkinMap.get(st.id);
      const centerAttendanceCount = centerAttMap.get(st.id) || 0;

      const watchDetails = stProgress
        .map((p) => {
          const vid = videoMap.get(p.videoId);
          return {
            videoId: p.videoId,
            videoTitle: vid?.title || `فيديو #${p.videoId}`,
            category: vid?.category || "عام",
            stage: vid?.stage || "عام",
            progress: clampPct(p.progress),
            currentTimeSeconds: p.currentTimeSeconds,
            durationSeconds: p.durationSeconds,
            completed: Boolean(p.completed),
            updatedAt: p.updatedAt,
          };
        })
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());

      // Accurate unique quiz metrics (best score per unique quiz, separated by exam vs homework)
      const bestByQuiz = new Map<number, { score: number; passed: boolean; isHomework: boolean }>();
      for (const a of stAttempts) {
        const meta = quizMetaMap.get(a.quizId);
        const isHomework = meta?.scope === "homework";
        const safeScore = clampPct(a.score);
        const prev = bestByQuiz.get(a.quizId);
        if (!prev || safeScore > prev.score) {
          bestByQuiz.set(a.quizId, {
            score: safeScore,
            passed: Boolean(a.passed || prev?.passed),
            isHomework,
          });
        } else if (a.passed && !prev.passed) {
          bestByQuiz.set(a.quizId, { ...prev, passed: true });
        }
      }

      const uniqueQuizzesCount = bestByQuiz.size;
      let scoreSum = 0;
      let passedUniqueQuizzesCount = 0;
      let uniqueExamsCount = 0;
      let uniqueHomeworksCount = 0;
      bestByQuiz.forEach((v) => {
        scoreSum += v.score;
        if (v.passed) passedUniqueQuizzesCount++;
        if (v.isHomework) uniqueHomeworksCount++;
        else uniqueExamsCount++;
      });

      const avgScore = uniqueQuizzesCount > 0 ? Math.round(scoreSum / uniqueQuizzesCount) : null;
      const passRate = uniqueQuizzesCount > 0 ? Math.round((passedUniqueQuizzesCount / uniqueQuizzesCount) * 100) : null;

      const avgWatchProgress =
        watchDetails.length > 0
          ? Math.round(watchDetails.reduce((acc, w) => acc + w.progress, 0) / watchDetails.length)
          : 0;

      // True latest activity across login, watch, quiz, and daily check-in
      const activityTimestamps = [
        st.lastActiveAt ? new Date(st.lastActiveAt).getTime() : 0,
        st.lastLoginAt ? new Date(st.lastLoginAt).getTime() : 0,
        watchDetails[0]?.updatedAt ? new Date(watchDetails[0].updatedAt).getTime() : 0,
        stAttempts.length > 0 ? Math.max(...stAttempts.map((a) => new Date(a.createdAt).getTime())) : 0,
        checkinInfo?.last_checkin_at ? new Date(checkinInfo.last_checkin_at).getTime() : 0,
      ].filter((t) => Number.isFinite(t) && t > 0);

      const neverLoggedIn = activityTimestamps.length === 0;
      const referenceMs = neverLoggedIn ? new Date(st.createdAt).getTime() : Math.max(...activityTimestamps);
      const daysInactive = Math.max(0, Math.floor((nowMs - referenceMs) / (1000 * 60 * 60 * 24)));

      const completedVideosCount = watchDetails.filter((w) => w.completed).length;
      const dailyCheckinsCount = Number(checkinInfo?.total_checkins) || 0;
      const checkedInToday = Boolean(checkinInfo?.checked_in_today);

      // Balanced Composite Engagement Score (0..100) — never awards points to never-logged-in accounts
      const recencyPts = neverLoggedIn
        ? 0
        : (daysInactive === 0 ? 20 : daysInactive <= 2 ? 14 : daysInactive <= 6 ? 7 : 0) +
        (checkedInToday ? 5 : Math.min(5, dailyCheckinsCount));
      const quizPts =
        uniqueQuizzesCount > 0
          ? Math.min(40, Math.round(((avgScore || 0) / 100) * 28 + Math.min(12, uniqueQuizzesCount * 3)))
          : 0;
      const watchPts = Math.min(25, completedVideosCount * 5 + Math.round(avgWatchProgress * 0.1));
      const attendancePts = Math.min(10, (centerAttendanceCount + dailyCheckinsCount) * 2);
      const engagementScore = Math.min(100, recencyPts + quizPts + watchPts + attendancePts);

      // Compute human-readable lastAction across latest quiz, video, daily check-in, or login
      const actionCandidates: Array<{ ms: number; label: string }> = [];
      if (watchDetails[0]?.updatedAt) {
        const ms = new Date(watchDetails[0].updatedAt).getTime();
        if (Number.isFinite(ms)) {
          actionCandidates.push({
            ms,
            label: `فيديو: ${watchDetails[0].videoTitle} (${watchDetails[0].progress}%)`,
          });
        }
      }
      if (stAttempts.length > 0) {
        const latestQuiz = [...stAttempts].sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
        )[0];
        const ms = new Date(latestQuiz.createdAt).getTime();
        if (Number.isFinite(ms)) {
          const meta = quizMetaMap.get(latestQuiz.quizId);
          actionCandidates.push({
            ms,
            label: `${meta?.scope === "homework" ? "واجب" : "اختبار"}: ${meta?.title || `#${latestQuiz.quizId}`} (${clampPct(latestQuiz.score)}%)`,
          });
        }
      }
      if (checkinInfo?.last_checkin_at) {
        const ms = new Date(checkinInfo.last_checkin_at).getTime();
        if (Number.isFinite(ms)) {
          actionCandidates.push({ ms, label: "تسجيل حضور يومي على المنصة" });
        }
      }
      actionCandidates.sort((a, b) => b.ms - a.ms);
      const lastAction =
        actionCandidates[0]?.label ||
        (neverLoggedIn ? "لم يدخل المنصة بعد" : "تسجيل دخول وتصفح المنصة");

      const rawLangTrack = String((st as any).languageTrack || (st as any).schoolType || "");
      const languageTrack = /lang|لغات/i.test(rawLangTrack) ? "لغات" : "عربي";

      return {
        id: st.id,
        name: st.name,
        phone: st.phone,
        parentPhone: st.parentPhone,
        email: st.email,
        accessCode: st.accessCode,
        avatarUrl: st.avatarUrl || null,
        status: st.status,
        grade: st.grade,
        languageTrack,
        centerName: (st as any).centerName || null,
        appointmentSlot: (st as any).appointmentSlot || null,
        learningMode: st.learningMode,
        paymentStatus: st.paymentStatus,
        lastLoginAt: st.lastLoginAt,
        lastActiveAt: neverLoggedIn ? null : new Date(referenceMs).toISOString(),
        lastAction,
        neverLoggedIn,
        createdAt: st.createdAt,
        daysInactive,
        isInactive: neverLoggedIn || daysInactive >= 3,
        watchedVideosCount: watchDetails.length,
        completedVideosCount,
        avgWatchProgress,
        quizzesCount: stAttempts.length,
        uniqueQuizzesCount,
        uniqueExamsCount,
        uniqueHomeworksCount,
        passedQuizzesCount: passedUniqueQuizzesCount,
        passRate,
        avgScore,
        centerAttendanceCount,
        dailyCheckinsCount,
        checkedInToday,
        engagementScore,
        watchDetails,
        quizDetails: stAttempts
          .map((a) => {
            const meta = quizMetaMap.get(a.quizId);
            return {
              id: a.id,
              quizId: a.quizId,
              quizTitle: meta?.title || `اختبار #${a.quizId}`,
              isHomework: meta?.scope === "homework",
              score: clampPct(a.score),
              passed: Boolean(a.passed),
              timeSpentSeconds: a.timeSpentSeconds,
              createdAt: a.createdAt,
            };
          })
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
      };
    });

    res.json(report);
  } catch (error) {
    next(error);
  }
});

router.patch("/admin/students/:id", requireAdmin, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const status = String(req.body.status ?? "");
    if (
      !Number.isInteger(id) ||
      (req.body.status !== undefined &&
        !["pending", "approved", "suspended"].includes(status))
    ) {
      res.status(400).json({ error: "Invalid student update" });
      return;
    }
    const [current] = await db
      .select()
      .from(studentsTable)
      .where(eq(studentsTable.id, id))
      .limit(1);
    if (!current) {
      res.status(404).json({ error: "الطالب غير موجود" });
      return;
    }
    const role = getAdminRole(req);

    // Superadmin can always approve. Subadmin can also approve/suspend freely —
    // they are trusted staff handling day-to-day student management.
    // Only an anonymous admin (edge case) would be restricted.
    if (req.body.status === "approved" && current.status !== "approved" && role !== "superadmin" && role !== "subadmin") {
      const [approvedReceipt] = await db
        .select()
        .from(paymentReceiptsTable)
        .where(
          and(
            eq(paymentReceiptsTable.studentId, id),
            eq(paymentReceiptsTable.status, "approved")
          )
        )
        .limit(1);

      if (!approvedReceipt) {
        res.status(403).json({
          error: "عفواً: لا يمكن تفعيل الطالب يدويًا إلا بعد قيام الطالب برفع إيصال التحويل ومراجعته بنجاح في تبويب إدارة المدفوعات.",
        });
        return;
      }
    }
    const requestedCourseIds = Array.isArray(req.body.enrolledCourseIds)
      ? Array.from(
        new Set<number>(
          (req.body.enrolledCourseIds as unknown[])
            .map(Number)
            .filter((value) => Number.isInteger(value) && value > 0),
        ),
      ).slice(0, 50)
      : current.enrolledCourseIds;
    let requestedCategories = Array.isArray(req.body.enrolledCategories)
      ? Array.from(
        new Set<string>(
          (req.body.enrolledCategories as unknown[])
            .map((value) => String(value).trim())
            .filter(Boolean),
        ),
      ).slice(0, 20)
      : current.enrolledCategories;
    const adminExplicitlySetEnrollment =
      req.body.enrolledCourseIds !== undefined ||
      req.body.enrolledCategories !== undefined;
    if (
      adminExplicitlySetEnrollment &&
      requestedCourseIds.length === 0 &&
      requestedCategories.length === 0
    ) {
      requestedCategories = [MANUAL_EMPTY_ENROLLMENT];
    }

    const newGrade = req.body.grade !== undefined ? String(req.body.grade).trim() : undefined;
    const gradeChanged = Boolean(newGrade && newGrade !== current.grade);
    let newEduSystem = current.educationSystem;
    let newEduGrade = current.educationGrade;
    let newSchoolType = current.schoolType;
    let newTrack = current.academicTrack;

    if (newGrade) {
      const dims = getAcademicStageDimensions(newGrade);
      if (dims) {
        newEduSystem = dims.system;
        newEduGrade = dims.grade;
        if (dims.schoolType) newSchoolType = dims.schoolType;
        if (dims.track) newTrack = dims.track;
      }
    }
    if (req.body.schoolType !== undefined) {
      newSchoolType = String(req.body.schoolType).trim();
    }

    let finalCourseIds = requestedCourseIds;
    let finalCategories = requestedCategories;
    if (gradeChanged && !adminExplicitlySetEnrollment) {
      finalCourseIds = [];
      finalCategories = [];
    }

    let [student] = await db
      .update(studentsTable)
      .set({
        grade: newGrade !== undefined ? newGrade : current.grade,
        educationSystem: newEduSystem,
        educationGrade: newEduGrade,
        schoolType: newSchoolType,
        academicTrack: newTrack,
        status: req.body.status !== undefined ? status : current.status,
        accessCode:
          status === "approved"
            ? current.accessCode || await generateAccessCode()
            : current.accessCode,
        enrolledCategories: finalCategories,
        enrolledCourseIds: finalCourseIds,
        learningMode:
          req.body.learningMode !== undefined &&
            ["online", "offline"].includes(String(req.body.learningMode))
            ? String(req.body.learningMode)
            : current.learningMode,
        centerName:
          req.body.centerName !== undefined
            ? (String(req.body.centerName).trim() || null)
            : current.centerName,
        appointmentSlot:
          req.body.appointmentSlot !== undefined
            ? (String(req.body.appointmentSlot).trim() || null)
            : current.appointmentSlot,
        centerConfirmed:
          req.body.centerConfirmed !== undefined
            ? Boolean(req.body.centerConfirmed)
            : current.centerConfirmed,
        centerConfirmedAt:
          req.body.centerConfirmed !== undefined
            ? (req.body.centerConfirmed ? new Date() : null)
            : current.centerConfirmedAt,
        schoolName:
          req.body.schoolName !== undefined
            ? (String(req.body.schoolName).trim() || null)
            : current.schoolName,
        parentPhone:
          req.body.parentPhone !== undefined
            ? (String(req.body.parentPhone).trim() || null)
            : current.parentPhone,
        languageTrack:
          req.body.languageTrack !== undefined
            ? (String(req.body.languageTrack).trim() || null)
            : current.languageTrack,
        paymentStatus:
          req.body.paymentStatus !== undefined &&
            ["paid", "pending_review", "unpaid"].includes(String(req.body.paymentStatus))
            ? String(req.body.paymentStatus)
            : status === "approved"
              ? "paid"
              : current.paymentStatus,
        subscriptionStartDate:
          req.body.paymentStatus === "paid" || status === "approved"
            ? new Date()
            : current.subscriptionStartDate,
        subscriptionStatus:
          req.body.paymentStatus === "paid" || status === "approved"
            ? "active"
            : req.body.paymentStatus === "unpaid"
              ? "expired"
              : current.subscriptionStatus,
        approvedAt:
          status === "approved" || req.body.paymentStatus === "paid"
            ? (current.approvedAt || new Date())
            : current.approvedAt,
        notes:
          req.body.notes !== undefined ? String(req.body.notes) : current.notes,
        updatedAt: new Date(),
      })
      .where(eq(studentsTable.id, id))
      .returning();
    if (req.body.status !== undefined && req.body.status !== "approved") {
      await db
        .delete(studentSessionsTable)
        .where(eq(studentSessionsTable.studentId, id));
    }
    // Only auto-assign courses if the admin did NOT explicitly set enrollment in this request.
    // If enrolledCourseIds or enrolledCategories were sent (even as []), the admin intended
    // that exact value — running auto-assign would silently re-add the deleted courses.
    if (student && student.status === "approved" && !adminExplicitlySetEnrollment) {
      student = await ensureAutomaticCourseAssignments(student);
    }
    if (req.body.paymentStatus === "paid") {
      await db
        .update(studentNotificationsTable)
        .set({ readAt: new Date() })
        .where(
          and(
            eq(studentNotificationsTable.studentId, id),
            eq(studentNotificationsTable.type, "payment_reminder"),
            isNull(studentNotificationsTable.readAt),
          ),
        );
    }
    if (req.body.status === "approved" && current.status !== "approved") {
      await db.insert(studentNotificationsTable).values({
        studentId: id,
        type: "success",
        title: "حسابك اتفعل بنجاح",
        message: "تقدر دلوقتي تدخل على كورساتك وتبدأ التعلم بالكود الخاص بيك.",
      });
      void sendPushToStudent(id, {
        title: "حسابك اتفعل بنجاح 🎉",
        body: "تقدر دلوقتي تدخل على كورساتك وتبدأ التعلم.",
        url: "/platform",
        tag: `approved-${id}`,
      });
    }
    const wasActiveForExams = current.status === "approved" && current.paymentStatus === "paid";
    const isNowActiveForExams = Boolean(student && student.status === "approved" && student.paymentStatus === "paid");
    if (isNowActiveForExams && !wasActiveForExams && student) {
      await notifyActivatedStudentsOfPublishedExams([student]);
    }
    if (req.body.enrolledCourseIds !== undefined || req.body.enrolledCategories !== undefined) {
      await db.insert(studentNotificationsTable).values({
        studentId: id,
        type: "course",
        title: "تم تحديث كورساتك",
        message: "الكورسات والدروس المتاحة لك اتحدثت تلقائيًا. تقدر تبدأ المشاهدة دلوقتي.",
      });
    } else if (gradeChanged) {
      await db.insert(studentNotificationsTable).values({
        studentId: id,
        type: "info",
        title: "تم تحديث مرحلتك الدراسية",
        message: `تم تغيير مرحلتك الدراسية إلى (${newGrade})، وتم تحديث المقررات المتاحة لك تلقائيًا.`,
      });
    } else if (req.body.learningMode !== undefined && student.learningMode !== current.learningMode) {
      await db.insert(studentNotificationsTable).values({
        studentId: id,
        type: "info",
        title: "تم تحديث نظام الدراسة",
        message: "تم تحديث المحتوى المتاح لك حسب نظام الدراسة الجديد.",
      });
    }
    const changes: string[] = [];
    if (gradeChanged) {
      changes.push(`المرحلة التعليمية: من [${current.grade}] إلى [${newGrade}]`);
    }
    if (req.body.status !== undefined && req.body.status !== current.status) {
      changes.push(`الحالة: من [${current.status}] إلى [${req.body.status}]`);
    }
    if (req.body.paymentStatus !== undefined && req.body.paymentStatus !== current.paymentStatus) {
      changes.push(`الدفع: من [${current.paymentStatus}] إلى [${req.body.paymentStatus}]`);
    }
    if (req.body.learningMode !== undefined && req.body.learningMode !== current.learningMode) {
      changes.push(`نظام الدراسة: من [${current.learningMode}] إلى [${req.body.learningMode}]`);
    }
    if (req.body.enrolledCourseIds !== undefined) {
      changes.push(`المواد المسجلة: ${student.enrolledCourseIds.length} كورس (IDs: ${student.enrolledCourseIds.join(",")})`);
    }
    if (req.body.resetDevice === true) {
      await db
        .update(studentsTable)
        .set({ deviceId: null, boundDevices: [], updatedAt: new Date() })
        .where(eq(studentsTable.id, id));
      student.deviceId = null;
      student.boundDevices = [];
      changes.push(`إعادة تعيين الجهاز الفعلي المقترن`);
    }

    const changeSummary = changes.length > 0 ? changes.join(" | ") : "تحديث بيانات أخرى";
    await logAudit(req, "UPDATE_STUDENT", "student", id, `تعديل الطالب (${current.name}): ${changeSummary}`);
    res.json(student);
  } catch (error) {
    next(error);
  }
});

// Admin Endpoint: Directly reset student bound device lock
router.post(
  "/admin/students/:id/reset-device",
  requireAdmin,
  async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: "معرّف الطالب غير صحيح" });
        return;
      }

      const [updated] = await db
        .update(studentsTable)
        .set({ deviceId: null, boundDevices: [], updatedAt: new Date() })
        .where(eq(studentsTable.id, id))
        .returning();

      if (!updated) {
        res.status(404).json({ error: "الطالب غير موجود" });
        return;
      }

      // Also clear active sessions so student has to re-login from new device
      await db
        .delete(studentSessionsTable)
        .where(eq(studentSessionsTable.studentId, id));

      await logAudit(req, "RESET_DEVICE", "student", String(id), `إلغاء وفك قفل أجهزة الطالب: ${updated.name}`);

      res.json({ success: true, message: "تم فك وإلغاء قفل الأجهزة للطالب بنجاح", student: updated });
    } catch (error) {
      next(error);
    }
  },
);

// Admin Endpoint: Update student maximum allowed devices limit (1 or 2)
router.post(
  "/admin/students/:id/set-max-devices",
  requireAdmin,
  async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const maxDevices = Number(req.body.maxDevices);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: "معرّف الطالب غير صحيح" });
        return;
      }
      if (![1, 2].includes(maxDevices)) {
        res.status(400).json({ error: "عدد الأجهزة المسموح به يجب أن يكون 1 أو 2 فقط" });
        return;
      }

      const [updated] = await db
        .update(studentsTable)
        .set({ maxDevices, updatedAt: new Date() })
        .where(eq(studentsTable.id, id))
        .returning();

      if (!updated) {
        res.status(404).json({ error: "الطالب غير موجود" });
        return;
      }

      // Add notification for the student
      await db.insert(studentNotificationsTable).values({
        studentId: id,
        type: "info",
        title: maxDevices === 2 ? "تم الاعتماد: السماح بجهاز ثانٍ 📱📱" : "تحديث الأجهزة المسموحة 📱",
        message: maxDevices === 2
          ? "تمت موافقة الأدمن على فتح حسابك من جهاز ثانٍ. يمكنك تسجيل الدخول الآن من جهازك الثاني."
          : "تم تعيين الحد الأقصى للأجهزة إلى جهاز واحد فقط.",
      });

      res.json({
        success: true,
        message: maxDevices === 2 ? "تمت الموافقة والسماح بفتح جهاز ثانٍ للطالب بنجاح" : "تم ضبط الحد الأقصى للأجهزة إلى جهاز واحد",
        student: updated,
      });
    } catch (error) {
      next(error);
    }
  },
);

// Admin Endpoint: Upload or replace a student's profile photo directly
router.post(
  "/admin/students/:id/avatar",
  requireAdmin,
  async (req, res, next) => {
    try {
      const uploadedOk = await runAvatarUploadMiddleware(req, res);
      if (!uploadedOk) return;
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: "معرّف الطالب غير صحيح" });
        return;
      }
      if (!req.file || !req.file.buffer?.length) {
        res.status(400).json({ error: "اختر صورة صالحة" });
        return;
      }

      const [existing] = await db
        .select({ id: studentsTable.id, name: studentsTable.name })
        .from(studentsTable)
        .where(eq(studentsTable.id, id))
        .limit(1);
      if (!existing) {
        res.status(404).json({ error: "الطالب غير موجود" });
        return;
      }

      const saved = processAndSaveStudentAvatar(
        req.file.buffer,
        req.file.originalname || "",
        id,
      );
      if (!saved.ok) {
        res.status(400).json({ error: saved.error });
        return;
      }

      const [updated] = await db
        .update(studentsTable)
        .set({ avatarUrl: saved.avatarUrl, updatedAt: new Date() })
        .where(eq(studentsTable.id, id))
        .returning();

      await logAudit(
        req,
        "ADMIN_UPLOAD_STUDENT_AVATAR",
        "student",
        String(id),
        `رفع/تحديث صورة البروفايل للطالب (${existing.name}) بواسطة الإدارة`,
      );

      res.json({ avatarUrl: saved.avatarUrl, student: updated });
    } catch (error) {
      next(error);
    }
  },
);

router.get("/admin/recovery-requests", requireAdmin, async (_req, res, next) => {
  try {
    const rows = await db
      .select({
        id: codeRecoveryRequestsTable.id,
        status: codeRecoveryRequestsTable.status,
        createdAt: codeRecoveryRequestsTable.createdAt,
        resolvedAt: codeRecoveryRequestsTable.resolvedAt,
        studentId: studentsTable.id,
        studentName: studentsTable.name,
        phone: studentsTable.phone,
        accessCode: studentsTable.accessCode,
      })
      .from(codeRecoveryRequestsTable)
      .innerJoin(studentsTable, eq(codeRecoveryRequestsTable.studentId, studentsTable.id))
      .orderBy(desc(codeRecoveryRequestsTable.createdAt));
    res.json(rows);
  } catch (error) {
    next(error);
  }
});

router.patch("/admin/recovery-requests/:id", requireAdmin, async (req, res, next) => {
  try {
    const status = String(req.body.status ?? "resolved");
    if (!['pending', 'resolved'].includes(status)) {
      res.status(400).json({ error: "حالة الطلب غير صحيحة" });
      return;
    }
    const [request] = await db
      .update(codeRecoveryRequestsTable)
      .set({ status, resolvedAt: status === "resolved" ? new Date() : null })
      .where(eq(codeRecoveryRequestsTable.id, Number(req.params.id)))
      .returning();
    if (!request) {
      res.status(404).json({ error: "طلب الاسترجاع غير موجود" });
      return;
    }
    res.json(request);
  } catch (error) {
    next(error);
  }
});

router.get("/baccalaureate/honor-wall", async (_req, res, next) => {
  try {
    const students = await db
      .select({
        id: studentsTable.id,
        name: studentsTable.name,
        school: studentsTable.schoolType,
        grade: studentsTable.educationGrade,
        avatarUrl: studentsTable.avatarUrl,
        educationSystem: studentsTable.educationSystem,
      })
      .from(studentsTable)
      .where(ne(studentsTable.status, "pending"));

    const progressRows = await db
      .select({
        studentId: videoProgressTable.studentId,
        videoId: videoProgressTable.videoId,
        progress: videoProgressTable.progress,
        completed: videoProgressTable.completed,
      })
      .from(videoProgressTable);

    const allVideos = await db
      .select({ id: videosTable.id })
      .from(videosTable);

    const totalVideosCount = allVideos.length || 6;

    // Calculate completed count per student
    const studentCompletedMap = new Map<number, number>();
    for (const p of progressRows) {
      if (p.completed || (p.progress || 0) >= 90) {
        const current = studentCompletedMap.get(p.studentId) || 0;
        studentCompletedMap.set(p.studentId, current + 1);
      }
    }

    const honorList = students
      .map((s) => {
        const completedVideos = studentCompletedMap.get(s.id) || 0;
        const total = totalVideosCount;
        const percentage = total > 0 ? Math.round((completedVideos / total) * 100) : 0;
        return {
          id: s.id,
          name: s.name,
          school: s.school || s.educationSystem || "طالب متميز",
          completedVideos,
          totalVideos: total,
          percentage,
          isFullAchiever: percentage >= 80,
          avatarUrl: s.avatarUrl || null,
        };
      })
      .filter((s) => s.percentage >= 80)
      .sort((a, b) => b.completedVideos - a.completedVideos);

    res.json({
      totalBaccVideos: totalVideosCount,
      students: honorList,
    });
  } catch (error) {
    next(error);
  }
});

router.get("/baccalaureate/honor-wall/stream", async (req, res, next) => {
  try {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders();
    res.write("retry: 3000\n\n");

    const sendUpdate = async () => {
      const students = await db
        .select({
          id: studentsTable.id,
          name: studentsTable.name,
          school: studentsTable.schoolType,
          avatarUrl: studentsTable.avatarUrl,
        })
        .from(studentsTable)
        .where(ne(studentsTable.status, "pending"));

      const progressRows = await db
        .select({
          studentId: videoProgressTable.studentId,
          videoId: videoProgressTable.videoId,
          progress: videoProgressTable.progress,
          completed: videoProgressTable.completed,
        })
        .from(videoProgressTable);

      const allVideos = await db
        .select({ id: videosTable.id })
        .from(videosTable);

      const totalVideosCount = allVideos.length || 6;

      const studentCompletedMap = new Map<number, number>();
      for (const p of progressRows) {
        if (p.completed || (p.progress || 0) >= 90) {
          const current = studentCompletedMap.get(p.studentId) || 0;
          studentCompletedMap.set(p.studentId, current + 1);
        }
      }

      const honorList = students
        .map((s) => {
          const completedVideos = studentCompletedMap.get(s.id) || 0;
          const percentage = totalVideosCount > 0 ? Math.round((completedVideos / totalVideosCount) * 100) : 0;
          return {
            id: s.id,
            name: s.name,
            school: s.school || "طالب متميز",
            completedVideos,
            totalVideos: totalVideosCount,
            percentage,
            isFullAchiever: percentage >= 80,
            avatarUrl: s.avatarUrl || null,
          };
        })
        .filter((s) => s.percentage >= 80)
        .sort((a, b) => b.completedVideos - a.completedVideos);

      res.write(`data: ${JSON.stringify({ students: honorList, totalBaccVideos: totalVideosCount })}\n\n`);
    };

    await sendUpdate();
    const interval = setInterval(() => {
      if (res.writableEnded || res.destroyed) {
        clearInterval(interval);
        return;
      }
      sendUpdate().catch(() => {
        clearInterval(interval);
      });
    }, 10_000);
    req.on("close", () => clearInterval(interval));
  } catch (error) {
    next(error);
  }
});

router.get("/learning/notifications", requireStudent, async (_req, res, next) => {
  try {
    const student = res.locals.student as typeof studentsTable.$inferSelect;
    const rows = await db
      .select()
      .from(studentNotificationsTable)
      .where(eq(studentNotificationsTable.studentId, student.id))
      .orderBy(desc(studentNotificationsTable.createdAt))
      .limit(30);
    res.json(rows);
  } catch (error) {
    next(error);
  }
});

router.get("/learning/notifications/stream", requireStudent, async (req, res, next) => {
  try {
    const student = res.locals.student as typeof studentsTable.$inferSelect;
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders();
    res.write("retry: 3000\n\n");

    let latestId = (await db
      .select({ id: studentNotificationsTable.id })
      .from(studentNotificationsTable)
      .where(eq(studentNotificationsTable.studentId, student.id))
      .orderBy(desc(studentNotificationsTable.id))
      .limit(1))[0]?.id ?? 0;
    res.write(`event: ready\ndata: ${JSON.stringify({ latestId })}\n\n`);

    const timer = setInterval(async () => {
      try {
        const currentId = (await db
          .select({ id: studentNotificationsTable.id })
          .from(studentNotificationsTable)
          .where(eq(studentNotificationsTable.studentId, student.id))
          .orderBy(desc(studentNotificationsTable.id))
          .limit(1))[0]?.id ?? 0;
        if (currentId > latestId) {
          const newest = (await db
            .select()
            .from(studentNotificationsTable)
            .where(and(
              eq(studentNotificationsTable.studentId, student.id),
              gt(studentNotificationsTable.id, latestId)
            ))
            .orderBy(desc(studentNotificationsTable.id))
            .limit(1))[0];
          latestId = currentId;
          res.write(`event: refresh\ndata: ${JSON.stringify({ latestId, notification: newest || null })}\n\n`);
        } else {
          res.write(": keep-alive\n\n");
        }
      } catch {
        res.write("event: error\ndata: {}\n\n");
      }
    }, 3000);
    req.on("close", () => clearInterval(timer));
  } catch (error) {
    next(error);
  }
});

router.patch("/learning/notifications/:id/read", requireStudent, async (req, res, next) => {
  try {
    const student = res.locals.student as typeof studentsTable.$inferSelect;
    const [notification] = await db
      .update(studentNotificationsTable)
      .set({ readAt: new Date() })
      .where(and(
        eq(studentNotificationsTable.id, Number(req.params.id)),
        eq(studentNotificationsTable.studentId, student.id),
      ))
      .returning();
    if (!notification) {
      res.status(404).json({ error: "الإشعار غير موجود" });
      return;
    }
    res.json(notification);
  } catch (error) {
    next(error);
  }
});

router.post("/learning/notifications/read-all", requireStudent, async (_req, res, next) => {
  try {
    const student = res.locals.student as typeof studentsTable.$inferSelect;
    await db
      .update(studentNotificationsTable)
      .set({ readAt: new Date() })
      .where(and(
        eq(studentNotificationsTable.studentId, student.id),
        isNull(studentNotificationsTable.readAt),
      ));
    res.json({ success: true, message: "تم تحديد جميع الإشعارات كمقروءة" });
  } catch (error) {
    next(error);
  }
});

router.post("/admin/notifications/broadcast", requireAdmin, async (req, res, next) => {
  try {
    const { title, message, type = "info", targetGrade, studentIds } = req.body;
    if (!title?.trim() || !message?.trim()) {
      res.status(400).json({ error: "عنوان ونص الإشعار مطلوبان" });
      return;
    }

    const allApproved = await db
      .select({ id: studentsTable.id, grade: studentsTable.grade })
      .from(studentsTable)
      .where(ne(studentsTable.status, "suspended"));

    let targets = allApproved;
    // If specific studentIds provided, use them directly
    if (Array.isArray(studentIds) && studentIds.length > 0) {
      const ids = studentIds.map(Number).filter(Number.isInteger);
      targets = allApproved.filter((st) => ids.includes(st.id));
    } else if (targetGrade && targetGrade !== "all") {
      targets = allApproved.filter((st) => st.grade === targetGrade);
    }

    if (targets.length === 0) {
      res.json({ success: true, count: 0, message: "لا يوجد طلاب ينطبق عليهم هذا الشرط" });
      return;
    }

    await db.insert(studentNotificationsTable).values(
      targets.map((st) => ({
        studentId: st.id,
        title: title.trim(),
        message: message.trim(),
        type: type || "info",
      })),
    );

    // Trigger OS-level Web Push even if student has closed the website!
    const pushPayload = {
      title: title.trim(),
      body: message.trim(),
      url: "/platform",
      tag: `broadcast-${Date.now()}`,
    };

    if (Array.isArray(studentIds) && studentIds.length > 0) {
      void sendPushToStudents(targets.map((t) => t.id), pushPayload);
    } else {
      void sendPushToAllStudents(
        pushPayload,
        targetGrade !== "all" ? targetGrade : undefined
      );
    }

    res.json({
      success: true,
      count: targets.length,
      message: `تم إرسال الإشعار بنجاح إلى ${targets.length} طالب`,
    });
  } catch (error) {
    next(error);
  }
});

// ── Web Push Notifications Endpoints ──────────────────────────────────────────
router.get("/push/vapid-public-key", (_req, res) => {
  res.json({ publicKey: VAPID_PUBLIC_KEY });
});

router.post("/push/subscribe", async (req, res, next) => {
  try {
    const student = await getApprovedStudent(req);
    const { subscription, studentId: explicitStudentId } = req.body;
    if (!subscription || !subscription.endpoint || !subscription.keys) {
      res.status(400).json({ error: "بيانات الاشتراك غير مكتملة" });
      return;
    }
    if (!student && !isAdminRequest(req)) {
      res.status(401).json({ error: "يجب تسجيل الدخول لتفعيل الإشعارات" });
      return;
    }
    const userAgent = req.headers["user-agent"] || "";
    await savePushSubscription({
      studentId: student ? student.id : (Number.isInteger(Number(explicitStudentId)) ? Number(explicitStudentId) : null),
      endpoint: subscription.endpoint,
      p256dh: subscription.keys.p256dh,
      auth: subscription.keys.auth,
      userAgent,
    });
    res.json({ success: true, message: "تم تسجيل اشتراك الإشعارات بنجاح" });
  } catch (error) {
    next(error);
  }
});

router.post("/push/unsubscribe", async (req, res, next) => {
  try {
    const student = await getApprovedStudent(req);
    if (!student && !isAdminRequest(req)) {
      res.status(401).json({ error: "يجب تسجيل الدخول لإلغاء اشتراك الإشعارات" });
      return;
    }
    const { endpoint } = req.body;
    if (endpoint) {
      await removePushSubscription(endpoint);
    }
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});


router.delete("/admin/students/:id", requireAdmin, async (req, res, next) => {
  try {
    const studentId = Number(req.params.id);
    if (!Number.isInteger(studentId) || studentId <= 0) {
      res.status(400).json({ error: "معرّف الطالب غير صحيح" });
      return;
    }

    // Clean up linked session tokens and recovery requests
    await db.delete(studentSessionsTable).where(eq(studentSessionsTable.studentId, studentId));
    await db.delete(codeRecoveryRequestsTable).where(eq(codeRecoveryRequestsTable.studentId, studentId));

    const [student] = await db
      .delete(studentsTable)
      .where(eq(studentsTable.id, studentId))
      .returning();

    if (!student) {
      res.status(404).json({ error: "الطالب غير موجود" });
    } else {
      res.json({ success: true, message: "تم حذف حساب الطالب بالكامل وتفريغ بريده وهاتفه ورقم جهازه للتسجيل مجددًا" });
    }
  } catch (error) {
    next(error);
  }
});

router.get("/admin/students/:id/login-logs", requireAdmin, async (req, res, next) => {
  try {
    const studentId = Number(req.params.id);
    if (!Number.isInteger(studentId) || studentId <= 0) {
      res.status(400).json({ error: "ID طالب غير صالح" });
      return;
    }
    const logs = await db
      .select()
      .from(studentLoginLogsTable)
      .where(eq(studentLoginLogsTable.studentId, studentId))
      .orderBy(desc(studentLoginLogsTable.createdAt))
      .limit(100);
    res.json(logs);
  } catch (error) {
    next(error);
  }
});

router.get("/admin/students/:id/whatsapp-message", requireAdmin, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const type = String(req.query.type ?? "");
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "Invalid student ID" });
      return;
    }
    if (!["welcome", "new-content", "reminder"].includes(type)) {
      res.status(400).json({ error: "type must be one of: welcome, new-content, reminder" });
      return;
    }
    const [student] = await db
      .select()
      .from(studentsTable)
      .where(eq(studentsTable.id, id))
      .limit(1);
    if (!student) {
      res.status(404).json({ error: "Student not found" });
      return;
    }
    const name = student.name;
    const accessCode = student.accessCode ?? "";
    let message: string;
    if (type === "welcome") {
      message = `أهلاً ${name}، حسابك اتفعل على منصة د. محمود المهدي. كود الدخول الخاص بيك: ${accessCode}. ادخل من هنا: https://drelmahdy.com/platform`;
    } else if (type === "new-content") {
      message = `أهلاً ${name}، محتوى جديد متاح ليك على المنصة. ادخل دلوقتي وشوف الجديد: https://drelmahdy.com/platform`;
    } else {
      message = `أهلاً ${name}، فاكرينك! كمّل دروسك على المنصة وماتوقفش: https://drelmahdy.com/platform`;
    }
    // Normalise Egyptian phone: strip leading 0, prepend country code 20
    const rawPhone = student.phone.replace(/^\+/, "");
    const normalisedPhone = rawPhone.startsWith("0") ? `2${rawPhone}` : rawPhone.startsWith("20") ? rawPhone : `20${rawPhone}`;
    const whatsappUrl = `https://wa.me/${normalisedPhone}?text=${encodeURIComponent(message)}`;
    res.json({ whatsappUrl, message });
  } catch (error) {
    next(error);
  }
});

// GET /api/admin/students/:id/full-dossier — Complete 360° student profile, timeline, quizzes, essays, videos, mistakes & logins
router.get("/admin/students/:id/full-dossier", requireAdmin, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "معرّف الطالب غير صالح" });
      return;
    }

    const [student] = await db
      .select()
      .from(studentsTable)
      .where(eq(studentsTable.id, id))
      .limit(1);

    if (!student) {
      res.status(404).json({ error: "الطالب غير موجود" });
      return;
    }

    const [
      quizzesRaw,
      videosRaw,
      essaysRaw,
      dailyRaw,
      solvedRaw,
      mistakesRaw,
      loginsRaw,
      attendanceRaw,
    ] = await Promise.all([
      db.execute(sql`
        SELECT qa.id, qa.quiz_id, COALESCE(q.title, 'اختبار #' || qa.quiz_id) AS quiz_title,
               qa.score, qa.passed, qa.correct_count, qa.time_spent_seconds, qa.created_at
        FROM quiz_attempts qa
        LEFT JOIN quizzes q ON q.id = qa.quiz_id
        WHERE qa.student_id = ${id}
        ORDER BY qa.created_at DESC
        LIMIT 80
      `).catch(() => ({ rows: [] as any[] })),
      db.execute(sql`
        SELECT vp.video_id, COALESCE(v.title, 'فيديو #' || vp.video_id) AS video_title,
               COALESCE(vp.progress, 0) AS progress,
               COALESCE(vp.current_time_seconds, 0) AS current_time_seconds,
               COALESCE(vp.duration_seconds, 0) AS duration_seconds,
               COALESCE(vp.view_count, 1) AS view_count,
               COALESCE(vp.completed, false) AS completed,
               vp.updated_at
        FROM video_progress vp
        LEFT JOIN videos v ON v.id = vp.video_id
        WHERE vp.student_id = ${id}
        ORDER BY vp.updated_at DESC
        LIMIT 80
      `).catch(() => ({ rows: [] as any[] })),
      db.execute(sql`
        SELECT ee.id, ee.exam_id, COALESCE(ex.title, 'امتحان مقالي #' || ee.exam_id) AS exam_title,
               ee.status, ee.admin_score, ee.admin_feedback,
               COALESCE(ee.submitted_at, ee.created_at) AS submitted_at
        FROM essay_exam_submissions ee
        LEFT JOIN essay_exams ex ON ex.id = ee.exam_id
        WHERE ee.student_id = ${id}
        ORDER BY COALESCE(ee.submitted_at, ee.created_at) DESC
        LIMIT 40
      `).catch(() => ({ rows: [] as any[] })),
      db.execute(sql`
        SELECT id, challenge_date, score, total_questions, completed,
               COALESCE(completed_at, created_at) AS activity_at
        FROM student_daily_challenges
        WHERE student_id = ${id}
        ORDER BY COALESCE(completed_at, created_at) DESC
        LIMIT 30
      `).catch(() => ({ rows: [] as any[] })),
      db.execute(sql`
        SELECT id, lesson, unit, question_type, is_correct, solved_at
        FROM student_lesson_solved_questions
        WHERE student_id = ${id}
        ORDER BY solved_at DESC
        LIMIT 60
      `).catch(() => ({ rows: [] as any[] })),
      db.execute(sql`
        SELECT id, source_type, unit, lesson, question_prompt, wrong_count, is_resolved, updated_at
        FROM student_mistakes
        WHERE student_id = ${id}
        ORDER BY updated_at DESC
        LIMIT 30
      `).catch(() => ({ rows: [] as any[] })),
      db.execute(sql`
        SELECT id, status, ip_address, device_id, user_agent, created_at
        FROM student_login_logs
        WHERE student_id = ${id}
        ORDER BY created_at DESC
        LIMIT 25
      `).catch(() => ({ rows: [] as any[] })),
      db.execute(sql`
        SELECT id, date, center_name, status, notes, created_at
        FROM student_attendance
        WHERE student_id = ${id}
        ORDER BY date DESC, created_at DESC
        LIMIT 30
      `).catch(() => ({ rows: [] as any[] })),
    ]);

    const quizzes = (quizzesRaw.rows as any[]).map((r) => ({
      id: Number(r.id),
      quizId: Number(r.quiz_id),
      quizTitle: String(r.quiz_title || ""),
      score: Math.max(0, Math.min(100, Number(r.score) || 0)),
      passed: Boolean(r.passed),
      correctCount: r.correct_count != null ? Number(r.correct_count) : null,
      timeSpentSeconds: Number(r.time_spent_seconds) || 0,
      createdAt: r.created_at,
    }));

    const videos = (videosRaw.rows as any[]).map((r) => ({
      videoId: Number(r.video_id),
      videoTitle: String(r.video_title || ""),
      progress: Math.max(0, Math.min(100, Number(r.progress) || 0)),
      watchMinutes: Math.round(((Number(r.current_time_seconds) || 0) / 60) * 10) / 10,
      viewCount: Number(r.view_count) || 1,
      completed: Boolean(r.completed),
      updatedAt: r.updated_at,
    }));

    const essays = (essaysRaw.rows as any[]).map((r) => ({
      id: Number(r.id),
      examId: Number(r.exam_id),
      examTitle: String(r.exam_title || ""),
      status: String(r.status || "submitted"),
      adminScore: r.admin_score != null ? Number(r.admin_score) : null,
      adminFeedback: r.admin_feedback ? String(r.admin_feedback) : null,
      submittedAt: r.submitted_at,
    }));

    const dailyChallenges = (dailyRaw.rows as any[]).map((r) => ({
      id: Number(r.id),
      challengeDate: r.challenge_date,
      score: Number(r.score) || 0,
      totalQuestions: Number(r.total_questions) || 0,
      completed: Boolean(r.completed),
      activityAt: r.activity_at,
    }));

    const solvedRows = solvedRaw.rows as any[];
    const kholasaSolvedTotal = solvedRows.length;
    const kholasaCorrectTotal = solvedRows.filter((r) => Boolean(r.is_correct)).length;

    const mistakes = (mistakesRaw.rows as any[]).map((r) => ({
      id: Number(r.id),
      lesson: String(r.lesson || r.unit || "عام"),
      prompt: String(r.question_prompt || ""),
      wrongCount: Number(r.wrong_count) || 1,
      isResolved: Boolean(r.is_resolved),
      updatedAt: r.updated_at,
    }));

    const loginLogs = (loginsRaw.rows as any[]).map((r) => ({
      id: Number(r.id),
      status: String(r.status || "success"),
      ipAddress: r.ip_address ? String(r.ip_address) : null,
      deviceId: r.device_id ? String(r.device_id) : null,
      createdAt: r.created_at,
    }));

    const attendance = (attendanceRaw.rows as any[]).map((r) => ({
      id: Number(r.id),
      date: r.date || r.created_at,
      centerName: r.center_name ? String(r.center_name) : null,
      status: String(r.status || "present"),
      notes: r.notes ? String(r.notes) : null,
    }));

    // Build unified chronological timeline (newest first, max 60 events)
    type TimelineItem = {
      type: "quiz" | "video" | "essay" | "daily" | "kholasa" | "login" | "attendance";
      title: string;
      detail: string;
      at: string;
      badge?: string;
      tone?: "emerald" | "blue" | "amber" | "rose" | "slate";
    };

    const timeline: TimelineItem[] = [];
    for (const q of quizzes.slice(0, 20)) {
      if (!q.createdAt) continue;
      timeline.push({
        type: "quiz",
        title: `حل اختبار: ${q.quizTitle}`,
        detail: `الدرجة ${q.score}% · ${q.passed ? "ناجح" : "راسب"}`,
        at: new Date(q.createdAt).toISOString(),
        badge: `${q.score}%`,
        tone: q.passed ? "emerald" : "rose",
      });
    }
    for (const v of videos.slice(0, 20)) {
      if (!v.updatedAt) continue;
      timeline.push({
        type: "video",
        title: `شاهد فيديو: ${v.videoTitle}`,
        detail: `وصل إلى ${v.progress}% (${v.watchMinutes} دقيقة)${v.completed ? " · مكتمل" : ""}`,
        at: new Date(v.updatedAt).toISOString(),
        badge: `${v.progress}%`,
        tone: v.completed ? "emerald" : "blue",
      });
    }
    for (const e of essays.slice(0, 15)) {
      if (!e.submittedAt) continue;
      timeline.push({
        type: "essay",
        title: `سلّم امتحان مقالي: ${e.examTitle}`,
        detail: e.adminScore != null ? `الدرجة: ${e.adminScore}` : `الحالة: ${e.status}`,
        at: new Date(e.submittedAt).toISOString(),
        badge: e.adminScore != null ? String(e.adminScore) : "مقالي",
        tone: "amber",
      });
    }
    for (const d of dailyChallenges.slice(0, 10)) {
      if (!d.activityAt) continue;
      timeline.push({
        type: "daily",
        title: "التحدي اليومي",
        detail: `النتيجة: ${d.score}/${d.totalQuestions}`,
        at: new Date(d.activityAt).toISOString(),
        badge: `${d.score}/${d.totalQuestions}`,
        tone: "blue",
      });
    }
    for (const s of solvedRows.slice(0, 12)) {
      if (!s.solved_at) continue;
      timeline.push({
        type: "kholasa",
        title: `حل سؤال خلاصة: ${s.lesson || "درس"}`,
        detail: s.is_correct ? "إجابة صحيحة" : "إجابة خاطئة",
        at: new Date(s.solved_at).toISOString(),
        badge: s.is_correct ? "صح" : "خطأ",
        tone: s.is_correct ? "emerald" : "rose",
      });
    }
    for (const l of loginLogs.slice(0, 12)) {
      if (!l.createdAt) continue;
      timeline.push({
        type: "login",
        title: "تسجيل دخول للمنصة",
        detail: l.ipAddress ? `IP: ${l.ipAddress}` : "جلسة نشطة",
        at: new Date(l.createdAt).toISOString(),
        badge: "دخول",
        tone: "slate",
      });
    }
    for (const a of attendance.slice(0, 10)) {
      if (!a.date) continue;
      timeline.push({
        type: "attendance",
        title: `حضور سنتر${a.centerName ? `: ${a.centerName}` : ""}`,
        detail: a.notes || a.status,
        at: new Date(a.date).toISOString(),
        badge: "حضور",
        tone: "emerald",
      });
    }

    timeline.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());

    const avgScore =
      quizzes.length > 0
        ? Math.round((quizzes.reduce((sum, q) => sum + q.score, 0) / quizzes.length) * 10) / 10
        : null;

    const boundDevices = Array.isArray((student as any).boundDevices)
      ? (student as any).boundDevices.length
      : (student as any).deviceId
        ? 1
        : 0;

    res.json({
      profile: {
        id: student.id,
        name: student.name,
        phone: student.phone,
        parentPhone: student.parentPhone || null,
        email: student.email || null,
        accessCode: student.accessCode || null,
        avatarUrl: student.avatarUrl || null,
        status: student.status,
        paymentStatus: student.paymentStatus,
        grade: (student as any).educationGrade || student.grade || null,
        languageTrack: /lang|لغات/i.test(String((student as any).languageTrack || "")) ? "لغات" : "عربي",
        learningMode: student.learningMode,
        centerName: (student as any).centerName || null,
        appointmentSlot: (student as any).appointmentSlot || null,
        subscriptionStartDate: (student as any).subscriptionStartDate || null,
        subscriptionEndDate: (student as any).subscriptionEndDate || null,
        subscriptionStatus: (student as any).subscriptionStatus || null,
        notes: student.notes || null,
        boundDevices,
        maxDevices: Number((student as any).maxDevices) || 1,
        createdAt: student.createdAt,
        lastLoginAt: student.lastLoginAt || loginLogs[0]?.createdAt || null,
        lastActiveAt: timeline[0]?.at || student.lastActiveAt || student.lastLoginAt || null,
        lastAction: timeline[0] ? `${timeline[0].title} (${timeline[0].detail})` : "لم يدخل المنصة بعد",
      },
      summary: {
        avgScore,
        quizzesCount: quizzes.length,
        videosStarted: videos.length,
        videosCompleted: videos.filter((v) => v.completed).length,
        watchMinutes: Math.round(videos.reduce((s, v) => s + v.watchMinutes, 0) * 10) / 10,
        essaysCount: essays.length,
        dailyChallengesCount: dailyChallenges.length,
        kholasaSolvedTotal,
        kholasaCorrectTotal,
        mistakesCount: mistakes.length,
        loginsCount: loginLogs.length,
        attendanceCount: attendance.length,
      },
      timeline: timeline.slice(0, 60),
      quizzes,
      videos,
      essays,
      dailyChallenges,
      mistakes,
      loginLogs,
      attendance,
    });
  } catch (error) {
    next(error);
  }
});

export default router;
