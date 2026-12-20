import { createHash } from "crypto";
import { Router, type IRouter, type NextFunction, type Request, type Response } from "express";
import { and, desc, eq, gt, ne, sql } from "drizzle-orm";
import {
  db,
  diagnosticAssessmentsTable,
  questionBankTable,
  studentSessionsTable,
  studentsTable,
  type DiagnosticAnswerEntry,
  type DiagnosticQuestionItem,
  type DiagnosticReportData,
} from "@workspace/db";
import { requireAdmin } from "../../middleware/auth";
import { STUDENT_COOKIE } from "../../middleware/student-auth";
import { resolveCorrectOptionIndex } from "../../lib/kholasa-helpers";
import {
  getStudentTrack,
  matchStudentToStage,
  parseLessonSortOrder,
  parseUnitSortOrder,
} from "./shared";
import {
  computeOnboardingReport,
  detectObjectiveQuestionType,
  pickBalancedObjectiveQuestions,
  resolveOnboardingTargetCount,
  type OnboardingCandidateQuestion,
  type OnboardingLessonSelection,
} from "./onboarding-rules";

const router: IRouter = Router();

const ONBOARDING_MODE = "onboarding";

type RegisteredStudent = typeof studentsTable.$inferSelect;

/**
 * Strictly requires a valid session token (cookie, Bearer, or x-student-token).
 * Allows newly registered `pending` / `unpaid` students (as well as approved students)
 * so they can take their ONE free onboarding diagnostic assessment before activation.
 * Never allows `suspended` or `guest_trial` accounts.
 */
async function requireRegisteredStudent(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const cookieToken =
      typeof req.cookies?.[STUDENT_COOKIE] === "string" ? req.cookies[STUDENT_COOKIE] : null;
    const authHeader =
      typeof req.headers.authorization === "string" ? req.headers.authorization : null;
    const bearerToken =
      authHeader && authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;
    const headerToken =
      typeof req.headers["x-student-token"] === "string"
        ? req.headers["x-student-token"].trim()
        : null;
    const token = cookieToken || bearerToken || headerToken;

    if (!token) {
      res.status(401).json({ error: "يرجى تسجيل الدخول بكود الطالب أولاً." });
      return;
    }

    const tokenHash = createHash("sha256").update(token).digest("hex");
    const [row] = await db
      .select({ student: studentsTable })
      .from(studentSessionsTable)
      .innerJoin(studentsTable, eq(studentSessionsTable.studentId, studentsTable.id))
      .where(
        and(
          eq(studentSessionsTable.tokenHash, tokenHash),
          gt(studentSessionsTable.expiresAt, new Date()),
          ne(studentsTable.status, "suspended"),
          ne(studentsTable.status, "guest_trial"),
        ),
      )
      .limit(1);

    if (!row?.student) {
      res.status(401).json({ error: "انتهت الجلسة — يرجى تسجيل الدخول بكود الطالب مجدداً." });
      return;
    }

    res.locals.onboardingStudent = row.student;
    next();
  } catch (err) {
    next(err);
  }
}

function isTrackCompatible(
  studentTrack: "ar" | "en",
  stage: string | null,
  unit: string | null,
  lesson: string | null,
): boolean {
  const blob = `${stage || ""} ${unit || ""} ${lesson || ""}`.toLowerCase();
  const isEnRow = /(لغات|languages|english|lesson 1-|lesson 2-|lesson 3-|lesson 4-)/.test(blob);
  return studentTrack === "en" ? isEnRow : !isEnRow;
}

async function loadStudentObjectivePool(
  student: RegisteredStudent,
): Promise<{ track: "ar" | "en"; candidates: OnboardingCandidateQuestion[] }> {
  const track = getStudentTrack(student);
  const rows = await db
    .select({
      id: questionBankTable.id,
      stage: questionBankTable.stage,
      stages: questionBankTable.stages,
      unit: questionBankTable.unit,
      lesson: questionBankTable.lesson,
      concept: questionBankTable.concept,
      question: questionBankTable.question,
    })
    .from(questionBankTable);

  const candidates: OnboardingCandidateQuestion[] = [];
  for (const row of rows) {
    const unit = String(row.unit || "").trim();
    const lesson = String(row.lesson || "").trim();
    if (!unit || !lesson) continue;
    // Strict education system + grade isolation (supports both stage and stages[])
    const stagesList = Array.isArray(row.stages) ? row.stages : [];
    const stageMatches =
      (row.stage ? matchStudentToStage(row.stage, student) : false) ||
      stagesList.some((st) => typeof st === "string" && matchStudentToStage(st, student));
    if (!stageMatches) continue;
    if (!isTrackCompatible(track, row.stage, unit, lesson)) continue;

    const q = row.question;
    if (!q || !q.prompt || !String(q.prompt).trim()) continue;
    const objectiveType = detectObjectiveQuestionType({
      questionType: q.questionType,
      options: q.options,
    });
    if (!objectiveType) continue;

    const options = (q.options || [])
      .map((opt) => String(opt || "").trim())
      .filter(Boolean);
    if (options.length < 2) continue;

    const correctIndex = resolveCorrectOptionIndex(q);
    if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex >= options.length) {
      continue;
    }

    candidates.push({
      id: row.id,
      unit,
      lesson,
      concept: String(row.concept || q.concept || lesson).trim(),
      prompt: String(q.prompt).trim(),
      options,
      correctIndex,
      explanation: q.explanation ? String(q.explanation).trim() : null,
      questionType: objectiveType,
    });
  }

  return { track, candidates };
}

function sanitizeQuestions(items: ReadonlyArray<DiagnosticQuestionItem>) {
  return items.map((q, index) => ({
    index,
    unit: q.unit,
    lesson: q.lesson,
    questionType: q.questionType === "true_false" ? "true_false" : "mcq",
    prompt: q.prompt,
    options: q.options,
  }));
}

function buildTaxonomy(candidates: ReadonlyArray<OnboardingCandidateQuestion>) {
  const unitMap = new Map<
    string,
    {
      unit: string;
      totalQuestions: number;
      mcqCount: number;
      tfCount: number;
      lessons: Map<
        string,
        { unit: string; lesson: string; totalQuestions: number; mcqCount: number; tfCount: number }
      >;
    }
  >();

  for (const q of candidates) {
    let u = unitMap.get(q.unit);
    if (!u) {
      u = {
        unit: q.unit,
        totalQuestions: 0,
        mcqCount: 0,
        tfCount: 0,
        lessons: new Map(),
      };
      unitMap.set(q.unit, u);
    }
    u.totalQuestions += 1;
    if (q.questionType === "true_false") u.tfCount += 1;
    else u.mcqCount += 1;

    let l = u.lessons.get(q.lesson);
    if (!l) {
      l = { unit: q.unit, lesson: q.lesson, totalQuestions: 0, mcqCount: 0, tfCount: 0 };
      u.lessons.set(q.lesson, l);
    }
    l.totalQuestions += 1;
    if (q.questionType === "true_false") l.tfCount += 1;
    else l.mcqCount += 1;
  }

  return Array.from(unitMap.values())
    .sort((a, b) => parseUnitSortOrder(a.unit) - parseUnitSortOrder(b.unit) || a.unit.localeCompare(b.unit, "ar"))
    .map((u) => ({
      unit: u.unit,
      totalQuestions: u.totalQuestions,
      mcqCount: u.mcqCount,
      tfCount: u.tfCount,
      lessons: Array.from(u.lessons.values()).sort(
        (a, b) => parseLessonSortOrder(a.lesson) - parseLessonSortOrder(b.lesson) || a.lesson.localeCompare(b.lesson, "ar"),
      ),
    }));
}

// ── 1. GET /api/learning/onboarding-assessment/overview ──────────────────────
router.get("/learning/onboarding-assessment/overview", requireRegisteredStudent, async (_req, res, next) => {
  try {
    const student = res.locals.onboardingStudent as RegisteredStudent;
    const { track, candidates } = await loadStudentObjectivePool(student);
    const taxonomy = buildTaxonomy(candidates);

    const attempts = await db
      .select()
      .from(diagnosticAssessmentsTable)
      .where(
        and(
          eq(diagnosticAssessmentsTable.studentId, student.id),
          eq(diagnosticAssessmentsTable.mode, ONBOARDING_MODE),
        ),
      )
      .orderBy(desc(diagnosticAssessmentsTable.id))
      .limit(5);

    const inProgress = attempts.find((a) => a.status === "in_progress") ?? null;
    const completed = attempts.find((a) => a.status === "completed") ?? null;
    const isActivated = student.status === "approved" && student.paymentStatus === "paid";

    res.json({
      student: {
        id: student.id,
        name: student.name,
        grade: student.grade,
        status: student.status,
        paymentStatus: student.paymentStatus,
        accessCode: student.accessCode,
        track,
        isActivated,
      },
      taxonomy,
      rules: {
        lessonQuestionCount: 20,
        unitQuestionCount: 30,
        questionTypes: ["mcq", "true_false"],
        singleFreeAttemptBeforeActivation: !isActivated,
      },
      inProgress: inProgress
        ? {
            id: inProgress.id,
            scopeLabel: inProgress.targetUnit || "تقييم شامل",
            totalQuestions: inProgress.totalQuestions,
            answeredCount: Object.keys(inProgress.answers || {}).length,
            questions: sanitizeQuestions(inProgress.questionSnapshot || []),
            answers: inProgress.answers || {},
            startedAt: inProgress.startedAt,
          }
        : null,
      completed: completed
        ? {
            id: completed.id,
            scopeLabel: completed.targetUnit || "تقييم شامل",
            readinessPct: completed.readinessPct ?? 0,
            correctCount: completed.correctCount ?? 0,
            totalQuestions: completed.totalQuestions,
            completedAt: completed.completedAt,
            report: completed.reportData,
          }
        : null,
    });
  } catch (err) {
    next(err);
  }
});

// ── 2. POST /api/learning/onboarding-assessment/start ────────────────────────
router.post("/learning/onboarding-assessment/start", requireRegisteredStudent, async (req, res, next) => {
  try {
    const student = res.locals.onboardingStudent as RegisteredStudent;
    const isActivated = student.status === "approved" && student.paymentStatus === "paid";

    const existing = await db
      .select()
      .from(diagnosticAssessmentsTable)
      .where(
        and(
          eq(diagnosticAssessmentsTable.studentId, student.id),
          eq(diagnosticAssessmentsTable.mode, ONBOARDING_MODE),
        ),
      )
      .orderBy(desc(diagnosticAssessmentsTable.id))
      .limit(5);

    // Always resume an existing in-progress onboarding assessment
    const inProgress = existing.find((a) => a.status === "in_progress");
    if (inProgress) {
      res.json({
        id: inProgress.id,
        resumed: true,
        scopeLabel: inProgress.targetUnit || "تقييم شامل",
        totalQuestions: inProgress.totalQuestions,
        questions: sanitizeQuestions(inProgress.questionSnapshot || []),
        answers: inProgress.answers || {},
      });
      return;
    }

    // Strict anti-abuse: ONE free completed onboarding assessment before activation
    const completed = existing.find((a) => a.status === "completed");
    if (completed && !isActivated) {
      res.status(409).json({
        code: "ONBOARDING_ALREADY_COMPLETED",
        error: "لقد أنهيت تقييمك الشامل المجاني بالفعل — يمكنك الاطلاع على تقريرك الكامل أو تفعيل حسابك.",
        completedId: completed.id,
      });
      return;
    }

    const selectedUnits: string[] = Array.isArray(req.body?.units)
      ? Array.from(new Set(req.body.units.map((u: unknown) => String(u || "").trim()).filter(Boolean)))
      : [];
    const selectedLessons: OnboardingLessonSelection[] = Array.isArray(req.body?.lessons)
      ? req.body.lessons
          .map((l: unknown) => {
            const obj = (l && typeof l === "object" ? l : {}) as Record<string, unknown>;
            return {
              unit: String(obj.unit || "").trim(),
              lesson: String(obj.lesson || "").trim(),
            };
          })
          .filter((l: OnboardingLessonSelection) => l.unit && l.lesson)
      : [];

    if (selectedUnits.length === 0 && selectedLessons.length === 0) {
      res.status(400).json({ error: "اختر وحدة واحدة على الأقل أو درساً محدداً لبدء التقييم." });
      return;
    }

    const { track, candidates } = await loadStudentObjectivePool(student);
    const unitSet = new Set(selectedUnits);
    const lessonKeySet = new Set(selectedLessons.map((l) => `${l.unit}|||${l.lesson}`));

    const filtered = candidates.filter(
      (q) => unitSet.has(q.unit) || lessonKeySet.has(`${q.unit}|||${q.lesson}`),
    );

    if (filtered.length < 3) {
      res.status(404).json({
        error: "لا توجد أسئلة اختياري أو صح وغلط كافية في الاختيار المحدد — جرّب اختيار وحدة أو دروس أخرى.",
      });
      return;
    }

    // 20 questions if a single lesson is selected; 30 for a unit, multiple units, or multiple lessons
    const targetCount = resolveOnboardingTargetCount({
      units: selectedUnits,
      lessons: selectedLessons,
    });
    const picked = pickBalancedObjectiveQuestions(filtered, Math.min(targetCount, filtered.length));

    const scopeParts: string[] = [];
    if (selectedUnits.length > 0) scopeParts.push(selectedUnits.join(" + "));
    if (selectedLessons.length > 0) {
      const lessonNames = selectedLessons
        .filter((l) => !unitSet.has(l.unit))
        .map((l) => l.lesson);
      if (lessonNames.length > 0) scopeParts.push(lessonNames.join(" + "));
    }
    const scopeLabel = scopeParts.join(" • ") || "تقييم شامل";

    const snapshot: DiagnosticQuestionItem[] = picked.map((q) => ({
      questionBankId: q.id,
      unit: q.unit,
      lesson: q.lesson,
      concept: q.concept,
      pillar: q.concept.split(/\s*[–—:\-]\s*/)[0]?.trim() || q.concept,
      slotRole: q.questionType === "true_false" ? "tf_precision" : "core_concept",
      questionType: q.questionType,
      prompt: q.prompt,
      options: q.options,
      correctIndex: q.correctIndex,
      explanation: q.explanation,
      isMinistry: false,
    }));

    const [created] = await db
      .insert(diagnosticAssessmentsTable)
      .values({
        studentId: student.id,
        track,
        mode: ONBOARDING_MODE,
        targetUnit: scopeLabel,
        attemptNumber: existing.length + 1,
        status: "in_progress",
        totalQuestions: snapshot.length,
        questionSnapshot: snapshot,
        answers: {},
      })
      .returning();

    res.status(201).json({
      id: created.id,
      resumed: false,
      scopeLabel,
      targetCount,
      totalQuestions: created.totalQuestions,
      questions: sanitizeQuestions(snapshot),
      answers: {},
    });
  } catch (err) {
    next(err);
  }
});

// ── 3. PATCH /api/learning/onboarding-assessment/:id/answer ──────────────────
router.patch("/learning/onboarding-assessment/:id/answer", requireRegisteredStudent, async (req, res, next) => {
  try {
    const student = res.locals.onboardingStudent as RegisteredStudent;
    const id = Number(req.params.id);
    const index = Number(req.body?.index);
    const selectedIndex = Number(req.body?.selectedIndex);

    if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(index) || index < 0) {
      res.status(400).json({ error: "بيانات الإجابة غير صالحة." });
      return;
    }

    const [assessment] = await db
      .select()
      .from(diagnosticAssessmentsTable)
      .where(
        and(
          eq(diagnosticAssessmentsTable.id, id),
          eq(diagnosticAssessmentsTable.studentId, student.id),
          eq(diagnosticAssessmentsTable.mode, ONBOARDING_MODE),
        ),
      )
      .limit(1);

    if (!assessment) {
      res.status(404).json({ error: "التقييم غير موجود." });
      return;
    }
    if (assessment.status !== "in_progress") {
      res.status(409).json({ error: "تم تسليم هذا التقييم بالفعل." });
      return;
    }

    const question = (assessment.questionSnapshot || [])[index];
    if (!question) {
      res.status(400).json({ error: "رقم السؤال غير صحيح." });
      return;
    }
    if (!Number.isInteger(selectedIndex) || selectedIndex < 0 || selectedIndex >= question.options.length) {
      res.status(400).json({ error: "الاختيار غير صالح." });
      return;
    }

    const entry: DiagnosticAnswerEntry = {
      selectedIndex,
      timeMs: 0,
      answeredAt: new Date().toISOString(),
    };

    const updated = await db.execute(sql`
      UPDATE diagnostic_assessments
      SET answers = jsonb_set(
            coalesce(answers, '{}'::jsonb),
            ARRAY[${String(index)}],
            ${JSON.stringify(entry)}::jsonb,
            true
          ),
          updated_at = now()
      WHERE id = ${id}
        AND student_id = ${student.id}
        AND status = 'in_progress'
      RETURNING id
    `);

    if ((updated.rows?.length ?? 0) === 0) {
      res.status(409).json({ error: "تم تسليم هذا التقييم بالفعل." });
      return;
    }

    res.json({ ok: true, index, selectedIndex });
  } catch (err) {
    next(err);
  }
});

// ── 4. POST /api/learning/onboarding-assessment/:id/submit ───────────────────
router.post("/learning/onboarding-assessment/:id/submit", requireRegisteredStudent, async (req, res, next) => {
  try {
    const student = res.locals.onboardingStudent as RegisteredStudent;
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "معرّف التقييم غير صالح." });
      return;
    }

    const [assessment] = await db
      .select()
      .from(diagnosticAssessmentsTable)
      .where(
        and(
          eq(diagnosticAssessmentsTable.id, id),
          eq(diagnosticAssessmentsTable.studentId, student.id),
          eq(diagnosticAssessmentsTable.mode, ONBOARDING_MODE),
        ),
      )
      .limit(1);

    if (!assessment) {
      res.status(404).json({ error: "التقييم غير موجود." });
      return;
    }

    if (assessment.status === "completed") {
      res.json({
        id: assessment.id,
        alreadySubmitted: true,
        readinessPct: assessment.readinessPct ?? 0,
        correctCount: assessment.correctCount ?? 0,
        totalQuestions: assessment.totalQuestions,
        completedAt: assessment.completedAt,
        report: assessment.reportData,
      });
      return;
    }

    const snapshot = assessment.questionSnapshot || [];
    const mergedAnswers: Record<string, DiagnosticAnswerEntry> = {
      ...(assessment.answers || {}),
    };

    // Allow client to send any unsynced final answers in the submit body safely
    if (req.body?.answers && typeof req.body.answers === "object") {
      for (const [k, v] of Object.entries(req.body.answers as Record<string, unknown>)) {
        const idx = Number(k);
        const q = snapshot[idx];
        const sel = Number((v as { selectedIndex?: unknown })?.selectedIndex);
        if (q && Number.isInteger(sel) && sel >= 0 && sel < q.options.length) {
          mergedAnswers[String(idx)] = {
            selectedIndex: sel,
            timeMs: 0,
            answeredAt: new Date().toISOString(),
          };
        }
      }
    }

    const report = computeOnboardingReport(
      snapshot,
      mergedAnswers,
      assessment.targetUnit || "تقييم شامل",
    );

    const now = new Date();
    const [updated] = await db
      .update(diagnosticAssessmentsTable)
      .set({
        status: "completed",
        answers: mergedAnswers,
        readinessPct: report.readinessPct,
        correctCount: report.correctCount,
        reportData: report as unknown as DiagnosticReportData,
        completedAt: now,
        updatedAt: now,
      })
      .where(
        and(
          eq(diagnosticAssessmentsTable.id, id),
          eq(diagnosticAssessmentsTable.studentId, student.id),
          eq(diagnosticAssessmentsTable.status, "in_progress"),
        ),
      )
      .returning();

    if (!updated) {
      res.status(409).json({ error: "تم تسليم هذا التقييم بالفعل." });
      return;
    }

    res.json({
      id: updated.id,
      readinessPct: report.readinessPct,
      correctCount: report.correctCount,
      totalQuestions: report.totalQuestions,
      completedAt: now,
      report,
    });
  } catch (err) {
    next(err);
  }
});

// ── 5. GET /api/admin/learning/onboarding-assessments ────────────────────────
router.get("/admin/learning/onboarding-assessments", requireAdmin, async (_req, res, next) => {
  try {
    const rows = await db
      .select({
        id: diagnosticAssessmentsTable.id,
        studentId: diagnosticAssessmentsTable.studentId,
        studentName: studentsTable.name,
        studentPhone: studentsTable.phone,
        studentGrade: studentsTable.grade,
        studentStatus: studentsTable.status,
        paymentStatus: studentsTable.paymentStatus,
        accessCode: studentsTable.accessCode,
        track: diagnosticAssessmentsTable.track,
        scopeLabel: diagnosticAssessmentsTable.targetUnit,
        status: diagnosticAssessmentsTable.status,
        readinessPct: diagnosticAssessmentsTable.readinessPct,
        correctCount: diagnosticAssessmentsTable.correctCount,
        totalQuestions: diagnosticAssessmentsTable.totalQuestions,
        reportData: diagnosticAssessmentsTable.reportData,
        startedAt: diagnosticAssessmentsTable.startedAt,
        completedAt: diagnosticAssessmentsTable.completedAt,
      })
      .from(diagnosticAssessmentsTable)
      .innerJoin(studentsTable, eq(diagnosticAssessmentsTable.studentId, studentsTable.id))
      .where(eq(diagnosticAssessmentsTable.mode, ONBOARDING_MODE))
      .orderBy(desc(diagnosticAssessmentsTable.updatedAt))
      .limit(200);

    res.json({ assessments: rows });
  } catch (err) {
    next(err);
  }
});

export default router;
