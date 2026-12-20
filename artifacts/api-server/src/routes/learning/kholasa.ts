import { randomBytes } from "crypto";
import { execFile } from "child_process";
import fs from "fs";
import path from "path";
import multer from "multer";
import { Router, type IRouter } from "express";
import { and, desc, eq, inArray, ne, or, sql } from "drizzle-orm";
import {
  coursesTable,
  db,
  essayQuestionBankTable,
  lessonKholasaMaterialsTable,
  questionBankTable,
  quizzesTable,
  siteSettingsTable,
  studentBookmarksTable,
  studentDailyChallengesTable,
  studentMistakesTable,
  studentNotificationsTable,
  studentsTable,
  videosTable,
  type QuizQuestion,
} from "@workspace/db";
import { validateQuestions } from "./question-parser";
import { getDynamicAdminPassword, isAdminRequest, requireAdmin } from "../../middleware/auth";
import { getEffectiveGeminiApiKey, getMonitorConfig } from "../../services/ai-monitor-agent";
import {
  canStudentAccessContent,
  getApprovedStudent,
  requireStudent,
} from "../../middleware/student-auth";
import {
  assertActivePaidStudent,
  calculateStreak,
  getCairoDayKey,
  gradeQuestionOption,
  kholasaMindmapsDir,
  recordSubmissionMistakes,
  resolveCorrectOptionIndex,
  type MistakeRecordingItem,
} from "../../lib/kholasa-helpers";
import {
  allowedImageExtensions,
  isCompleteValidQuestion,
  normalizeCanonicalStage,
  parseLessonSortOrder,
  parseUnitSortOrder,
  ensureQuizAvailabilityColumns,
  parseOptionalDurationMinutes,
  resolveQuizAvailability,
} from "./shared";
import {
  formatAssessmentCategoryLabel,
  getAllOfficialAssessments,
  getAssessmentMeta,
  getOfficialLessonAssessments,
  normalizeAssessmentPrompt,
  normalizeSearchText,
} from "../../lib/official-assessments";
import {
  ensureProgressCountersSchema,
  recordLessonSolvedQuestion,
} from "./progress-counters";

const router: IRouter = Router();

const mindmapUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, kholasaMindmapsDir),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || "").toLowerCase();
      const safeExt = allowedImageExtensions.has(ext) ? ext : ".png";
      cb(null, `mm-${Date.now()}-${randomBytes(6).toString("hex")}${safeExt}`);
    },
  }),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || "").toLowerCase();
    const mime = (file.mimetype || "").toLowerCase();
    if (mime.startsWith("image/") || allowedImageExtensions.has(ext)) {
      cb(null, true);
    } else {
      cb(new Error("يُسمح برفع صور الخرائط الذهنية فقط (PNG / JPG / WebP)"));
    }
  },
});

function sanitizeQuestionForStudent(q: QuizQuestion | undefined | null) {
  if (!q) return { prompt: "", options: [] };
  const { correctIndex: _ci, correctAnswer: _ca, ...rest } = q;
  return rest;
}

// ── 1. Ultra-Fast Protected Mindmap / Kholasa Media Endpoint ──────────────────
const MEDIA_AUTH_TTL_MS = 60_000;
const mediaAuthCache = new Map<string, number>();

function getMediaAuthCacheKey(req: any): string | null {
  const adminSess = req.cookies?.admin_session || req.headers["x-admin-password"];
  if (adminSess) return `adm:${String(adminSess).slice(0, 48)}`;
  const stuSess =
    req.cookies?.student_session ||
    req.headers["x-student-token"] ||
    req.headers["authorization"] ||
    req.headers["x-student-code"] ||
    req.query?.token ||
    req.query?.code;
  if (stuSess) return `stu:${String(stuSess).slice(0, 64)}`;
  return null;
}

interface CachedMediaEntry {
  buf: Buffer;
  mime: string;
  etag: string;
  mtimeMs: number;
}
const MEDIA_CACHE_MAX_BYTES = 64 * 1024 * 1024;
const mediaFileCache = new Map<string, CachedMediaEntry>();
let mediaCacheBytes = 0;

function getMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".webp") return "image/webp";
  if (ext === ".png") return "image/png";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".gif") return "image/gif";
  if (ext === ".svg") return "image/svg+xml";
  return "application/octet-stream";
}

function setMediaCache(key: string, entry: CachedMediaEntry): void {
  const prev = mediaFileCache.get(key);
  if (prev) {
    mediaCacheBytes -= prev.buf.length;
    mediaFileCache.delete(key);
  }
  if (entry.buf.length > 8 * 1024 * 1024) return;
  while (mediaCacheBytes + entry.buf.length > MEDIA_CACHE_MAX_BYTES && mediaFileCache.size > 0) {
    const oldestKey = mediaFileCache.keys().next().value;
    if (!oldestKey) break;
    const oldest = mediaFileCache.get(oldestKey);
    if (oldest) mediaCacheBytes -= oldest.buf.length;
    mediaFileCache.delete(oldestKey);
  }
  mediaFileCache.set(key, entry);
  mediaCacheBytes += entry.buf.length;
}

function generateWebpCopyAsync(sourcePath: string): void {
  const ext = path.extname(sourcePath).toLowerCase();
  if (ext === ".webp" || ext === ".svg") return;
  const webpPath = sourcePath.slice(0, -ext.length) + ".webp";
  execFile(
    "ffmpeg",
    [
      "-loglevel",
      "error",
      "-y",
      "-i",
      sourcePath,
      "-vf",
      "scale='min(1600,iw)':-2",
      "-c:v",
      "libwebp",
      "-quality",
      "82",
      "-compression_level",
      "5",
      webpPath,
    ],
    { timeout: 25_000 },
    () => {},
  );
}

router.get("/learning/kholasa/media/:filename", async (req, res, next) => {
  try {
    const authKey = getMediaAuthCacheKey(req);
    const now = Date.now();
    const cachedAuthUntil = authKey ? mediaAuthCache.get(authKey) : undefined;
    let authorized = Boolean(cachedAuthUntil && cachedAuthUntil > now);

    if (!authorized) {
      let isAdmin = isAdminRequest(req);
      if (!isAdmin && (req.headers["x-admin-password"] || req.cookies?.admin_session)) {
        await getDynamicAdminPassword().catch(() => {});
        isAdmin = isAdminRequest(req);
      }
      if (isAdmin) {
        authorized = true;
      } else {
        const student = await getApprovedStudent(req);
        if (student && student.status === "approved" && student.paymentStatus === "paid") {
          authorized = true;
        }
      }
      if (!authorized) {
        res.status(403).json({
          error: "عرض الخرائط الذهنية متاح فقط للطلاب المفعلين والمسددين.",
          code: "PAYMENT_REQUIRED",
        });
        return;
      }
      if (authKey) {
        if (mediaAuthCache.size > 2000) mediaAuthCache.clear();
        mediaAuthCache.set(authKey, now + MEDIA_AUTH_TTL_MS);
      }
    }

    const rawName = String(req.params.filename || "");
    const safeName = path.basename(rawName);
    if (!safeName || !/^[a-zA-Z0-9._-]+$/.test(safeName)) {
      res.status(400).json({ error: "اسم الملف غير صالح" });
      return;
    }

    const baseDir = path.resolve(kholasaMindmapsDir);
    let targetPath = path.resolve(baseDir, safeName);
    if (!targetPath.startsWith(baseDir + path.sep)) {
      res.status(403).json({ error: "وصول مرفوض" });
      return;
    }

    const acceptHeader = String(req.headers["accept"] || "");
    const wantsWebp = acceptHeader.includes("image/webp") && !safeName.toLowerCase().endsWith(".webp");
    if (wantsWebp) {
      const ext = path.extname(safeName);
      if (ext) {
        const webpCandidate = path.resolve(baseDir, safeName.slice(0, -ext.length) + ".webp");
        if (webpCandidate.startsWith(baseDir + path.sep) && fs.existsSync(webpCandidate)) {
          targetPath = webpCandidate;
        }
      }
    }

    let entry = mediaFileCache.get(targetPath);
    if (!entry) {
      if (!fs.existsSync(targetPath)) {
        res.status(404).json({ error: "الصورة غير موجودة" });
        return;
      }
      const stat = await fs.promises.stat(targetPath);
      const buf = await fs.promises.readFile(targetPath);
      entry = {
        buf,
        mime: getMimeType(targetPath),
        etag: `W/"${stat.size}-${Math.trunc(stat.mtimeMs)}"`,
        mtimeMs: stat.mtimeMs,
      };
      setMediaCache(targetPath, entry);
    } else {
      mediaFileCache.delete(targetPath);
      mediaFileCache.set(targetPath, entry);
    }

    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Vary", "Accept");
    res.setHeader("ETag", entry.etag);
    res.setHeader("Cache-Control", "private, max-age=31536000, immutable");

    if (req.headers["if-none-match"] === entry.etag) {
      res.status(304).end();
      return;
    }

    res.setHeader("Content-Type", entry.mime);
    res.setHeader("Content-Length", String(entry.buf.length));
    res.end(entry.buf);
  } catch (error) {
    next(error);
  }
});

// ── 2. Student: List All Accessible Kholasa Materials (Active Paid Only) ─────
router.get("/learning/kholasa/materials", requireStudent, async (_req, res, next) => {
  try {
    const student = assertActivePaidStudent(res);
    if (!student) return;

    const [allMaterials, bookmarks, videos, qbCounts, essayCounts] = await Promise.all([
      db
        .select()
        .from(lessonKholasaMaterialsTable)
        .where(eq(lessonKholasaMaterialsTable.isPublished, true))
        .orderBy(lessonKholasaMaterialsTable.lessonOrder, lessonKholasaMaterialsTable.id),
      db
        .select()
        .from(studentBookmarksTable)
        .where(eq(studentBookmarksTable.studentId, student.id)),
      db
        .select({
          id: videosTable.id,
          title: videosTable.title,
          durationText: videosTable.durationText,
          thumbnailUrl: videosTable.thumbnailUrl,
        })
        .from(videosTable)
        .where(eq(videosTable.isPublished, true)),
      db
        .select({
          stage: questionBankTable.stage,
          unit: questionBankTable.unit,
          lesson: questionBankTable.lesson,
          lessonId: questionBankTable.lessonId,
          category: questionBankTable.category,
          qType: sql<string>`COALESCE(${questionBankTable.question}->>'questionType', 'mcq')`,
          cnt: sql<number>`count(*)::int`,
        })
        .from(questionBankTable)
        .groupBy(
          questionBankTable.stage,
          questionBankTable.unit,
          questionBankTable.lesson,
          questionBankTable.lessonId,
          questionBankTable.category,
          sql`COALESCE(${questionBankTable.question}->>'questionType', 'mcq')`,
        ),
      db
        .select({
          stage: essayQuestionBankTable.stage,
          unit: essayQuestionBankTable.unit,
          lesson: essayQuestionBankTable.lesson,
          cnt: sql<number>`count(*)::int`,
        })
        .from(essayQuestionBankTable)
        .groupBy(
          essayQuestionBankTable.stage,
          essayQuestionBankTable.unit,
          essayQuestionBankTable.lesson,
        ),
    ]);

    const filtered = allMaterials.filter((m) =>
      canStudentAccessContent(student, "عام", m.stage, m.stages, m.courseId),
    );

    const bookmarkedKeys = new Set(
      bookmarks.map((b) => `${b.itemType}:${b.itemKey}`),
    );
    const videoById = new Map(videos.map((v) => [v.id, v]));

    const essayMap = new Map<string, number>();
    for (const row of essayCounts) {
      const key = `${row.stage || ""}||${row.unit || ""}||${row.lesson || ""}`;
      essayMap.set(key, (essayMap.get(key) || 0) + (Number(row.cnt) || 0));
    }

    filtered.sort((a, b) => {
      const unitDiff = parseUnitSortOrder(a.unit) - parseUnitSortOrder(b.unit);
      if (unitDiff !== 0) return unitDiff;
      const lessonDiff = parseLessonSortOrder(a.lesson) - parseLessonSortOrder(b.lesson);
      if (lessonDiff !== 0) return lessonDiff;
      return a.lessonOrder - b.lessonOrder;
    });

    res.json({
      materials: filtered.map((m) => {
        let mcq = 0;
        let trueFalse = 0;
        let vip = 0;
        for (const row of qbCounts) {
          if (row.stage !== m.stage || row.unit !== m.unit) continue;
          const matchesLesson = row.lesson === m.lesson || (m.videoId !== null && row.lessonId === m.videoId);
          if (!matchesLesson) continue;
          if (row.category === "vip") vip += Number(row.cnt) || 0;
          else if (row.qType === "true_false") trueFalse += Number(row.cnt) || 0;
          else mcq += Number(row.cnt) || 0;
        }
        const essay = essayMap.get(`${m.stage}||${m.unit}||${m.lesson}`) || 0;
        return {
          ...m,
          isBookmarked: bookmarkedKeys.has(`lesson:${m.id}`),
          video: m.videoId ? videoById.get(m.videoId) ?? null : null,
          questionCounts: { mcq, trueFalse, essay, vip },
        };
      }),
    });
  } catch (error) {
    next(error);
  }
});

// ── 2.5. Student: Get Lesson Questions by Type (MCQ / True-False / Essay) ───
router.get("/learning/kholasa/materials/:id/questions", requireStudent, async (req, res, next) => {
  try {
    const student = assertActivePaidStudent(res);
    if (!student) return;

    const materialId = Number(req.params.id);
    if (!Number.isInteger(materialId) || materialId <= 0) {
      res.status(400).json({ error: "معرف الدرس غير صالح" });
      return;
    }

    const [material] = await db
      .select()
      .from(lessonKholasaMaterialsTable)
      .where(
        and(
          eq(lessonKholasaMaterialsTable.id, materialId),
          eq(lessonKholasaMaterialsTable.isPublished, true),
        ),
      )
      .limit(1);

    if (!material) {
      res.status(404).json({ error: "الدرس غير موجود" });
      return;
    }

    if (!canStudentAccessContent(student, "عام", material.stage, material.stages, material.courseId)) {
      res.status(403).json({ error: "هذا الدرس غير متاح لمرحلتك الدراسية" });
      return;
    }

    const qTypeParam = String(req.query.type || "mcq").trim(); // mcq | true_false | essay
    const diffParam = String(req.query.difficulty || "all").trim(); // all | easy | medium | hard
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(25, Math.max(5, Number(req.query.limit) || 12));
    const offset = (page - 1) * limit;

    const lessonMatchQb = material.videoId
      ? or(
          eq(questionBankTable.lesson, material.lesson),
          eq(questionBankTable.lessonId, material.videoId),
        )
      : eq(questionBankTable.lesson, material.lesson);

    const qbBaseCond = and(
      eq(questionBankTable.stage, material.stage),
      eq(questionBankTable.unit, material.unit),
      lessonMatchQb,
    );

    const essayBaseCond = and(
      eq(essayQuestionBankTable.stage, material.stage),
      eq(essayQuestionBankTable.unit, material.unit),
      eq(essayQuestionBankTable.lesson, material.lesson),
    );

    const [qbCountRows, essayCountRow] = await Promise.all([
      db
        .select({
          category: questionBankTable.category,
          qType: sql<string>`COALESCE(${questionBankTable.question}->>'questionType', 'mcq')`,
          cnt: sql<number>`count(*)::int`,
        })
        .from(questionBankTable)
        .where(qbBaseCond)
        .groupBy(
          questionBankTable.category,
          sql`COALESCE(${questionBankTable.question}->>'questionType', 'mcq')`,
        ),
      db
        .select({ cnt: sql<number>`count(*)::int` })
        .from(essayQuestionBankTable)
        .where(essayBaseCond),
    ]);

    const counts = {
      mcq: 0,
      trueFalse: 0,
      essay: Number(essayCountRow[0]?.cnt) || 0,
      vip: 0,
    };
    for (const r of qbCountRows) {
      if (r.category === "vip") counts.vip += Number(r.cnt) || 0;
      else if (r.qType === "true_false") counts.trueFalse += Number(r.cnt) || 0;
      else counts.mcq += Number(r.cnt) || 0;
    }

    await ensureProgressCountersSchema();
    const solvedRaw = await db.execute(sql`
      SELECT question_type, question_id, selected_option, correct_option, is_correct, solved_at
      FROM student_lesson_solved_questions
      WHERE student_id = ${student.id} AND material_id = ${materialId}
    `);
    const solvedList = (solvedRaw.rows || []) as Array<{
      question_type: string;
      question_id: number;
      selected_option: number | null;
      correct_option: number | null;
      is_correct: boolean;
      solved_at: string | Date;
    }>;
    const activeTypeKey = qTypeParam === "essay" ? "essay" : qTypeParam === "true_false" ? "true_false" : "mcq";
    const solvedForType = new Map<
      number,
      { selectedOption: number | null; correctOption: number | null; isCorrect: boolean; solvedAt: string }
    >();
    for (const s of solvedList) {
      if (s.question_type === activeTypeKey) {
        solvedForType.set(Number(s.question_id), {
          selectedOption: s.selected_option,
          correctOption: s.correct_option,
          isCorrect: Boolean(s.is_correct),
          solvedAt: new Date(s.solved_at).toISOString(),
        });
      }
    }

    if (qTypeParam === "essay") {
      const conds = [essayBaseCond];
      if (diffParam === "easy" || diffParam === "medium" || diffParam === "hard") {
        conds.push(eq(essayQuestionBankTable.difficulty, diffParam));
      }
      const [allEssayIdsRows, items, totalRow] = await Promise.all([
        db
          .select({ id: essayQuestionBankTable.id })
          .from(essayQuestionBankTable)
          .where(and(...conds))
          .orderBy(essayQuestionBankTable.id),
        db
          .select({
            id: essayQuestionBankTable.id,
            difficulty: essayQuestionBankTable.difficulty,
            points: essayQuestionBankTable.points,
            prompt: essayQuestionBankTable.prompt,
            modelAnswer: essayQuestionBankTable.modelAnswer,
            explanation: essayQuestionBankTable.explanation,
            imageUrl: essayQuestionBankTable.imageUrl,
          })
          .from(essayQuestionBankTable)
          .where(and(...conds))
          .orderBy(essayQuestionBankTable.id)
          .limit(limit)
          .offset(offset),
        db
          .select({ cnt: sql<number>`count(*)::int` })
          .from(essayQuestionBankTable)
          .where(and(...conds)),
      ]);
      const total = Number(totalRow[0]?.cnt) || 0;
      const orderedIds = allEssayIdsRows.map((x) => x.id);
      const firstUnsolvedIdx = orderedIds.findIndex((id) => !solvedForType.has(id));
      const solvedCountInFilter = orderedIds.filter((id) => solvedForType.has(id)).length;
      const solvedMap: Record<number, { selectedOption: number | null; correctOption: number | null; isCorrect: boolean; solvedAt: string }> = {};
      for (const it of items) {
        const hit = solvedForType.get(it.id);
        if (hit) solvedMap[it.id] = hit;
      }
      res.json({
        type: "essay",
        counts,
        total,
        page,
        totalPages: Math.max(1, Math.ceil(total / limit)),
        progress: {
          solvedCount: solvedCountInFilter,
          correctCount: solvedCountInFilter,
          totalCount: total,
          nextUnsolvedIndex: firstUnsolvedIdx >= 0 ? firstUnsolvedIdx + 1 : null,
          nextUnsolvedPage: firstUnsolvedIdx >= 0 ? Math.floor(firstUnsolvedIdx / limit) + 1 : null,
          nextUnsolvedQuestionId: firstUnsolvedIdx >= 0 ? orderedIds[firstUnsolvedIdx] : null,
        },
        solvedMap,
        items,
      });
      return;
    }

    const qbConds = [
      qbBaseCond,
      qTypeParam === "vip"
        ? eq(questionBankTable.category, "vip")
        : ne(questionBankTable.category, "vip"),
      qTypeParam === "true_false"
        ? sql`COALESCE(${questionBankTable.question}->>'questionType', 'mcq') = 'true_false'`
        : sql`COALESCE(${questionBankTable.question}->>'questionType', 'mcq') <> 'true_false'`,
    ];
    if (diffParam === "easy" || diffParam === "medium" || diffParam === "hard") {
      qbConds.push(eq(questionBankTable.difficulty, diffParam));
    }

    const [allQbIdsRows, rows, totalRow] = await Promise.all([
      db
        .select({ id: questionBankTable.id })
        .from(questionBankTable)
        .where(and(...qbConds))
        .orderBy(questionBankTable.id),
      db
        .select({
          id: questionBankTable.id,
          difficulty: questionBankTable.difficulty,
          concept: questionBankTable.concept,
          translation: questionBankTable.translation,
          question: questionBankTable.question,
        })
        .from(questionBankTable)
        .where(and(...qbConds))
        .orderBy(questionBankTable.id)
        .limit(limit)
        .offset(offset),
      db
        .select({ cnt: sql<number>`count(*)::int` })
        .from(questionBankTable)
        .where(and(...qbConds)),
    ]);

    const total = Number(totalRow[0]?.cnt) || 0;
    const orderedIds = allQbIdsRows.map((x) => x.id);
    const firstUnsolvedIdx = orderedIds.findIndex((id) => !solvedForType.has(id));
    let solvedCountInFilter = 0;
    let correctCountInFilter = 0;
    for (const id of orderedIds) {
      const hit = solvedForType.get(id);
      if (hit) {
        solvedCountInFilter++;
        if (hit.isCorrect) correctCountInFilter++;
      }
    }
    const solvedMap: Record<
      number,
      {
        selectedOption: number | null;
        correctOption: number | null;
        isCorrect: boolean;
        explanation: string | null;
        translation: string | null;
        solvedAt: string;
      }
    > = {};
    for (const r of rows) {
      const hit = solvedForType.get(r.id);
      if (hit) {
        solvedMap[r.id] = {
          ...hit,
          explanation: r.question?.explanation || null,
          translation: r.translation || r.question?.translation || null,
        };
      }
    }
    res.json({
      type: qTypeParam === "true_false" ? "true_false" : "mcq",
      counts,
      total,
      page,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      progress: {
        solvedCount: solvedCountInFilter,
        correctCount: correctCountInFilter,
        totalCount: total,
        nextUnsolvedIndex: firstUnsolvedIdx >= 0 ? firstUnsolvedIdx + 1 : null,
        nextUnsolvedPage: firstUnsolvedIdx >= 0 ? Math.floor(firstUnsolvedIdx / limit) + 1 : null,
        nextUnsolvedQuestionId: firstUnsolvedIdx >= 0 ? orderedIds[firstUnsolvedIdx] : null,
      },
      solvedMap,
      items: rows.map((r) => ({
        id: r.id,
        difficulty: r.difficulty,
        concept: r.concept || r.question?.concept || null,
        translation: r.translation || r.question?.translation || null,
        question: sanitizeQuestionForStudent(r.question),
      })),
    });
  } catch (error) {
    next(error);
  }
});

// ── 2.6. Student: Search Any Question Across Accessible Bank & Get Instant Answer ──
router.get("/learning/kholasa/questions/search", requireStudent, async (req, res, next) => {
  try {
    const student = assertActivePaidStudent(res);
    if (!student) return;

    const rawQuery = String(req.query.q || "").trim().slice(0, 140);
    const typeParam = String(req.query.type || "all").trim(); // all | mcq | true_false | essay
    const unitFilter = String(req.query.unit || "").trim();
    const limit = Math.min(60, Math.max(5, Number(req.query.limit) || 30));

    const normQuery = normalizeSearchText(rawQuery);
    const tokens = normQuery ? normQuery.split(" ").filter((t) => t.length >= 1) : [];

    // Collect distinct accessible units for filter dropdown
    const [qbRows, essayRows] = await Promise.all([
      db
        .select({
          id: questionBankTable.id,
          courseId: questionBankTable.courseId,
          category: questionBankTable.category,
          stage: questionBankTable.stage,
          stages: questionBankTable.stages,
          unit: questionBankTable.unit,
          lesson: questionBankTable.lesson,
          difficulty: questionBankTable.difficulty,
          tags: questionBankTable.tags,
          concept: questionBankTable.concept,
          translation: questionBankTable.translation,
          question: questionBankTable.question,
        })
        .from(questionBankTable),
      db
        .select({
          id: essayQuestionBankTable.id,
          courseId: essayQuestionBankTable.courseId,
          category: essayQuestionBankTable.category,
          stage: essayQuestionBankTable.stage,
          stages: essayQuestionBankTable.stages,
          unit: essayQuestionBankTable.unit,
          lesson: essayQuestionBankTable.lesson,
          difficulty: essayQuestionBankTable.difficulty,
          tags: essayQuestionBankTable.tags,
          prompt: essayQuestionBankTable.prompt,
          modelAnswer: essayQuestionBankTable.modelAnswer,
          explanation: essayQuestionBankTable.explanation,
          translation: essayQuestionBankTable.translation,
          imageUrl: essayQuestionBankTable.imageUrl,
        })
        .from(essayQuestionBankTable),
    ]);

    const accessibleUnits = new Set<string>();
    const accessibleQb = qbRows.filter((row) => {
      const ok = canStudentAccessContent(student, row.category, row.stage, row.stages, row.courseId);
      if (ok && row.unit) accessibleUnits.add(row.unit);
      return ok && typeParam !== "essay";
    });
    const accessibleEssay = essayRows.filter((row) => {
      const ok = canStudentAccessContent(student, row.category, row.stage, row.stages, row.courseId);
      if (ok && row.unit) accessibleUnits.add(row.unit);
      return ok && typeParam !== "mcq" && typeParam !== "true_false";
    });

    const sortedUnits = Array.from(accessibleUnits).sort(
      (a, b) => parseUnitSortOrder(a) - parseUnitSortOrder(b) || a.localeCompare(b, "ar"),
    );

    const photoSearchEnabled = await isPhotoSearchEnabledForRequest(req, student);
    const photoSearchRemainingToday = photoSearchEnabled
      ? getPhotoSearchRemaining(student.id, isAdminRequest(req))
      : 0;

    if (normQuery.length < 2) {
      res.json({
        query: rawQuery,
        totalMatched: 0,
        units: sortedUnits,
        items: [],
        photoSearchEnabled,
        photoSearchRemainingToday,
      });
      return;
    }

    const scoreMatch = (promptStr: string, secondaryStr: string): number => {
      const normPrompt = normalizeSearchText(promptStr);
      const normSecondary = normalizeSearchText(secondaryStr);
      const combined = `${normPrompt} ${normSecondary}`;

      if (normPrompt.includes(normQuery)) return 100;
      if (tokens.length > 0 && tokens.every((t) => normPrompt.includes(t))) return 70;
      if (combined.includes(normQuery)) return 55;
      if (tokens.length > 0 && tokens.every((t) => combined.includes(t))) return 40;
      if (tokens.length >= 2) {
        const matchedCount = tokens.filter((t) => normPrompt.includes(t)).length;
        if (matchedCount / tokens.length >= 0.7) return 25;
      }
      return 0;
    };

    type SearchResultItem = {
      id: string;
      sourceType: "mcq" | "true_false" | "essay";
      unit: string;
      lesson: string;
      difficulty: string;
      prompt: string;
      translation: string | null;
      options: string[];
      correctIndex: number | null;
      correctAnswer: string | null;
      modelAnswer: string | null;
      explanation: string | null;
      imageUrl: string | null;
      assessmentBadge: string | null;
      _score: number;
    };

    const results: SearchResultItem[] = [];
    const seenPrompts = new Set<string>();

    for (const row of accessibleQb) {
      if (unitFilter && (row.unit || "") !== unitFilter) continue;
      const qObj = row.question;
      if (!qObj?.prompt) continue;
      const qType: "mcq" | "true_false" =
        qObj.questionType === "true_false" ? "true_false" : "mcq";
      if (typeParam === "mcq" && qType !== "mcq") continue;
      if (typeParam === "true_false" && qType !== "true_false") continue;

      const options = Array.isArray(qObj.options) ? qObj.options.map((o) => String(o || "")) : [];
      const correctIdx = resolveCorrectOptionIndex(qObj);
      const correctAns =
        (correctIdx >= 0 && options[correctIdx]) ||
        (typeof qObj.correctAnswer === "string" ? qObj.correctAnswer : "") ||
        null;
      const secondary = [
        ...options,
        row.translation || qObj.translation || "",
        row.concept || qObj.concept || "",
        qObj.explanation || "",
        row.lesson || "",
        row.unit || "",
      ].join(" ");

      const score = scoreMatch(qObj.prompt, secondary);
      if (score <= 0) continue;

      const pKey = `${qType}:${normalizeAssessmentPrompt(qObj.prompt)}`;
      if (seenPrompts.has(pKey)) continue;
      seenPrompts.add(pKey);

      const assessMeta = getAssessmentMeta(qObj.prompt, row.tags);
      results.push({
        id: `qb-${row.id}`,
        sourceType: qType,
        unit: row.unit || "",
        lesson: row.lesson || "",
        difficulty: row.difficulty || "medium",
        prompt: qObj.prompt,
        translation: row.translation || qObj.translation || null,
        options,
        correctIndex: correctIdx >= 0 ? correctIdx : null,
        correctAnswer: correctAns,
        modelAnswer: null,
        explanation: qObj.explanation || null,
        imageUrl: qObj.imageUrl || null,
        assessmentBadge: assessMeta?.label || null,
        _score: score,
      });
    }

    for (const row of accessibleEssay) {
      if (unitFilter && (row.unit || "") !== unitFilter) continue;
      if (!row.prompt) continue;
      const secondary = [
        row.modelAnswer || "",
        row.explanation || "",
        row.translation || "",
        row.lesson || "",
        row.unit || "",
      ].join(" ");

      const score = scoreMatch(row.prompt, secondary);
      if (score <= 0) continue;

      const pKey = `essay:${normalizeAssessmentPrompt(row.prompt)}`;
      if (seenPrompts.has(pKey)) continue;
      seenPrompts.add(pKey);

      const assessMeta = getAssessmentMeta(row.prompt, row.tags);
      results.push({
        id: `es-${row.id}`,
        sourceType: "essay",
        unit: row.unit || "",
        lesson: row.lesson || "",
        difficulty: row.difficulty || "medium",
        prompt: row.prompt,
        translation: row.translation || null,
        options: [],
        correctIndex: null,
        correctAnswer: null,
        modelAnswer: row.modelAnswer || null,
        explanation: row.explanation || null,
        imageUrl: row.imageUrl || null,
        assessmentBadge: assessMeta?.label || null,
        _score: score,
      });
    }

    // Also include official Unit 3–4 assessment items matching student's track (deduplicated)
    const isLangStudent = Boolean(
      (student.languageTrack && /lang|لغات/i.test(student.languageTrack)) ||
        (student.academicTrack && /lang|لغات/i.test(student.academicTrack)) ||
        (student.schoolType && /lang|لغات/i.test(student.schoolType)) ||
        (student.grade && /lang|لغات/i.test(student.grade)),
    );
    const officialBank = getAllOfficialAssessments(isLangStudent ? "en" : "ar");

    if (typeParam === "all" || typeParam === "mcq") {
      for (const item of officialBank.mcq) {
        if (unitFilter && !unitFilter.includes(item.unitTitle) && parseUnitSortOrder(unitFilter) !== item.unitNumber) {
          continue;
        }
        const pKey = `mcq:${normalizeAssessmentPrompt(item.prompt)}`;
        if (seenPrompts.has(pKey)) continue;
        const secondary = [...item.options, item.correctAnswer, item.lessonTitle, item.unitTitle].join(" ");
        const score = scoreMatch(item.prompt, secondary);
        if (score <= 0) continue;
        seenPrompts.add(pKey);
        results.push({
          id: `off-mcq-${item.id}`,
          sourceType: "mcq",
          unit: isLangStudent ? `Unit ${item.unitNumber}: ${item.unitTitle}` : `الوحدة ${item.unitNumber}: ${item.unitTitle}`,
          lesson: item.lessonTitle,
          difficulty: "medium",
          prompt: item.prompt,
          translation: null,
          options: item.options,
          correctIndex: item.correctIndex,
          correctAnswer: item.correctAnswer,
          modelAnswer: null,
          explanation: item.explanation || null,
          imageUrl: null,
          assessmentBadge: formatAssessmentCategoryLabel(item.category, !isLangStudent),
          _score: score + 5,
        });
      }
    }

    if (typeParam === "all" || typeParam === "essay") {
      for (const item of officialBank.essay) {
        if (unitFilter && !unitFilter.includes(item.unitTitle) && parseUnitSortOrder(unitFilter) !== item.unitNumber) {
          continue;
        }
        const pKey = `essay:${normalizeAssessmentPrompt(item.prompt)}`;
        if (seenPrompts.has(pKey)) continue;
        const secondary = [item.modelAnswer, item.lessonTitle, item.unitTitle].join(" ");
        const score = scoreMatch(item.prompt, secondary);
        if (score <= 0) continue;
        seenPrompts.add(pKey);
        results.push({
          id: `off-es-${item.id}`,
          sourceType: "essay",
          unit: isLangStudent ? `Unit ${item.unitNumber}: ${item.unitTitle}` : `الوحدة ${item.unitNumber}: ${item.unitTitle}`,
          lesson: item.lessonTitle,
          difficulty: "medium",
          prompt: item.prompt,
          translation: null,
          options: [],
          correctIndex: null,
          correctAnswer: null,
          modelAnswer: item.modelAnswer,
          explanation: item.explanation || null,
          imageUrl: null,
          assessmentBadge: formatAssessmentCategoryLabel(item.category, !isLangStudent),
          _score: score + 5,
        });
      }
    }

    results.sort((a, b) => b._score - a._score);
    const totalMatched = results.length;
    const sliced = results.slice(0, limit).map(({ _score: _unused, ...rest }) => rest);

    res.json({
      query: rawQuery,
      totalMatched,
      units: sortedUnits,
      items: sliced,
      photoSearchEnabled,
      photoSearchRemainingToday,
    });
  } catch (error) {
    next(error);
  }
});

// ── 2.6b. Photo Question Search & Smart AI Solver (Beta-Gated!) ──────────────
const PHOTO_SEARCH_PUBLIC_SETTING_KEY = "photo_search_public_enabled";
const PHOTO_SEARCH_DAILY_LIMIT_STUDENT = 15;
const PHOTO_SEARCH_DAILY_LIMIT_ADMIN = 50;
let cachedPhotoSearchPublic: { value: boolean; fetchedAt: number } | null = null;
const photoSearchUsageMap = new Map<string, number>();

async function getPhotoSearchPublicEnabled(): Promise<boolean> {
  if (process.env.PHOTO_SEARCH_PUBLIC_ENABLED === "true") return true;
  const now = Date.now();
  if (cachedPhotoSearchPublic && now - cachedPhotoSearchPublic.fetchedAt < 5_000) {
    return cachedPhotoSearchPublic.value;
  }
  try {
    const [row] = await db
      .select({ value: siteSettingsTable.value })
      .from(siteSettingsTable)
      .where(eq(siteSettingsTable.key, PHOTO_SEARCH_PUBLIC_SETTING_KEY))
      .limit(1);
    const enabled = row?.value === "true";
    cachedPhotoSearchPublic = { value: enabled, fetchedAt: now };
    return enabled;
  } catch {
    return false;
  }
}

async function isPhotoSearchEnabledForRequest(
  req: import("express").Request,
  student: { accessCode?: string | null },
): Promise<boolean> {
  if (await getPhotoSearchPublicEnabled()) return true;
  if (isAdminRequest(req)) return true;
  const code = String(student.accessCode || "").trim().toUpperCase();
  return code.startsWith("DUEL-TEST-") || code.startsWith("DUEL-DEMO-");
}

function getPhotoSearchRemaining(studentId: number, isAdmin: boolean): number {
  const limit = isAdmin ? PHOTO_SEARCH_DAILY_LIMIT_ADMIN : PHOTO_SEARCH_DAILY_LIMIT_STUDENT;
  const key = `${studentId}:${getCairoDayKey()}`;
  const used = photoSearchUsageMap.get(key) ?? 0;
  return Math.max(0, limit - used);
}

function incrementPhotoSearchUsage(studentId: number): void {
  const day = getCairoDayKey();
  const key = `${studentId}:${day}`;
  photoSearchUsageMap.set(key, (photoSearchUsageMap.get(key) ?? 0) + 1);
  // Prune stale days if map grows
  if (photoSearchUsageMap.size > 2000) {
    for (const k of photoSearchUsageMap.keys()) {
      if (!k.endsWith(`:${day}`)) photoSearchUsageMap.delete(k);
    }
  }
}

const PHOTO_STOP_WORDS = new Set([
  "ما", "هو", "هي", "في", "من", "على", "الى", "إلى", "عن", "التي", "الذي", "الذين", "ان", "أن",
  "او", "أو", "مع", "كل", "هذا", "هذه", "ذلك", "تلك", "بين", "عند", "بعد", "قبل", "اختر", "الاجابة",
  "الصحيحة", "مما", "يلي", "التالي", "التالية", "سؤال", "السؤال",
  "the", "is", "are", "was", "were", "a", "an", "of", "to", "in", "for", "on", "with", "at", "by",
  "from", "as", "which", "what", "when", "where", "how", "following", "choose", "correct", "answer",
  "true", "false", "question",
]);

function extractMeaningfulTokens(raw: string): string[] {
  return normalizeSearchText(raw)
    .split(" ")
    .filter((t) => t.length >= 2 && !PHOTO_STOP_WORDS.has(t));
}

let cachedWorkingGemini: { model: string; disableThinking: boolean } | null = null;

async function callGeminiJson(
  apiKey: string,
  parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }>,
): Promise<any> {
  const defaultModels = ["gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-4-hydrogen"];
  const attempts: Array<{ model: string; disableThinking: boolean }> = [];
  if (cachedWorkingGemini) {
    attempts.push(cachedWorkingGemini);
  }
  for (const model of defaultModels) {
    for (const disableThinking of [true, false]) {
      if (
        cachedWorkingGemini &&
        cachedWorkingGemini.model === model &&
        cachedWorkingGemini.disableThinking === disableThinking
      ) {
        continue;
      }
      attempts.push({ model, disableThinking });
    }
  }

  let lastErr: Error | null = null;
  for (const { model, disableThinking } of attempts) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
    try {
      const generationConfig: Record<string, unknown> = {
        temperature: 0.1,
        responseMimeType: "application/json",
        maxOutputTokens: 800,
      };
      if (disableThinking) {
        generationConfig.thinkingConfig = { thinkingBudget: 0 };
      }
      const resp = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts }],
          generationConfig,
        }),
      });
      if (!resp.ok) {
        const errBody = await resp.text().catch(() => "");
        lastErr = new Error(`Gemini ${model} HTTP ${resp.status}: ${errBody.slice(0, 180)}`);
        if (cachedWorkingGemini?.model === model && cachedWorkingGemini?.disableThinking === disableThinking) {
          cachedWorkingGemini = null;
        }
        continue;
      }
      const data = (await resp.json()) as any;
      const textOut = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!textOut) {
        lastErr = new Error(`Gemini ${model} returned empty content`);
        continue;
      }
      const cleaned = String(textOut)
        .replace(/^```json\s*/i, "")
        .replace(/```\s*$/i, "")
        .trim();
      const parsed = JSON.parse(cleaned);
      cachedWorkingGemini = { model, disableThinking };
      return parsed;
    } catch (e) {
      lastErr = e instanceof Error ? e : new Error(String(e));
    }
  }
  throw lastErr ?? new Error("Gemini request failed");
}

router.post("/learning/kholasa/questions/photo-search", requireStudent, async (req, res, next) => {
  try {
    const student = assertActivePaidStudent(res);
    if (!student) return;

    const isAdmin = isAdminRequest(req);
    if (!(await isPhotoSearchEnabledForRequest(req, student))) {
      res.status(403).json({
        error: "ميزة البحث بتصوير السؤال قيد التجربة حاليًا ولم تُفتح لجميع الطلاب بعد.",
        code: "PHOTO_SEARCH_BETA_LOCKED",
      });
      return;
    }

    const remainingBefore = getPhotoSearchRemaining(student.id, isAdmin);
    if (remainingBefore <= 0) {
      res.status(429).json({
        error: "وصلت للحد اليومي لتصوير الأسئلة (15 صورة يوميًا) — جرّب تاني بكرة أو استخدم البحث النصي!",
        remainingToday: 0,
      });
      return;
    }

    const cfg = await getMonitorConfig();
    const apiKey = getEffectiveGeminiApiKey(cfg);
    if (!apiKey) {
      res.status(503).json({ error: "خدمة قراءة الصور غير مفعلة حاليًا (مفتاح Gemini غير مضبوط)." });
      return;
    }

    const selectedQuestionText = String(req.body?.selectedQuestionText || "").trim().slice(0, 1000);
    const selectedOptions: string[] = Array.isArray(req.body?.selectedOptions)
      ? req.body.selectedOptions.map((o: unknown) => String(o || "").trim()).filter(Boolean).slice(0, 6)
      : [];
    const imageBase64Raw = String(req.body?.imageBase64 || "").trim();
    const mimeType = String(req.body?.mimeType || "image/jpeg").trim();

    let extractedText = selectedQuestionText;
    let extractedOptions = selectedOptions;
    let detectedLang: "ar" | "en" = /[\u0600-\u06FF]/.test(selectedQuestionText) ? "ar" : "en";
    let precomputedAiSolution: {
      answer: string;
      explanation: string;
      arabicTranslation: string | null;
      language: "ar" | "en";
    } | null = null;

    if (!extractedText) {
      if (!imageBase64Raw) {
        res.status(400).json({ error: "يرجى إرسال صورة للسؤال." });
        return;
      }
      const cleanBase64 = imageBase64Raw.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, "");
      if (cleanBase64.length > 4_200_000) {
        res.status(413).json({ error: "حجم الصورة كبير جدًا — جرّب تقصّ السؤال أو تصوّره أقرب." });
        return;
      }

      // Single-shot fast OCR + Solve (avoids a slow 2nd Gemini round-trip!)
      const ocrPrompt = `Fast OCR & solver for Egyptian Baccalaureate Programming & AI exams (Arabic & English tracks).
Extract every distinct question in the image (ignore headers/page numbers).
- If ONLY 1 question is in the image: ALSO include a concise, accurate "solution" object for it:
  - If English: "answer" & "explanation" in clear English, plus "arabicTranslation" in Arabic.
  - If Arabic: "answer" & "explanation" in clear Arabic, "arabicTranslation": null.
- If MULTIPLE questions are in the image: set "solution": null and list up to 8 questions.
Return STRICT JSON ONLY:
{
  "questions": [{ "text": "...", "options": ["..."], "language": "ar" | "en" }],
  "solution": { "answer": "...", "explanation": "...", "arabicTranslation": null | "...", "language": "ar" | "en" } | null
}`;

      const ocrJson = await callGeminiJson(apiKey, [
        { text: ocrPrompt },
        { inlineData: { mimeType: mimeType || "image/jpeg", data: cleanBase64 } },
      ]);

      incrementPhotoSearchUsage(student.id);
      const remainingAfterOcr = getPhotoSearchRemaining(student.id, isAdmin);

      const detected: Array<{ text: string; options: string[]; language: "ar" | "en" }> = Array.isArray(
        ocrJson?.questions,
      )
        ? ocrJson.questions
            .map((q: any) => ({
              text: String(q?.text || "").trim(),
              options: Array.isArray(q?.options)
                ? q.options.map((o: any) => String(o || "").trim()).filter(Boolean).slice(0, 6)
                : [],
              language: (q?.language === "en" || (!/[\u0600-\u06FF]/.test(String(q?.text || "")) && /[A-Za-z]/.test(String(q?.text || "")))
                ? "en"
                : "ar") as "ar" | "en",
            }))
            .filter((q: any) => q.text.length >= 4)
            .slice(0, 8)
        : [];

      if (detected.length === 0) {
        res.status(422).json({
          error: "مش قادر أقرأ سؤال واضح في الصورة — جرّب تقصّ على السؤال أو تصوّر بإضاءة أوضح.",
          remainingToday: remainingAfterOcr,
        });
        return;
      }

      if (detected.length > 1) {
        res.json({
          multipleDetected: true,
          detectedQuestions: detected,
          remainingToday: remainingAfterOcr,
        });
        return;
      }

      extractedText = detected[0].text;
      extractedOptions = detected[0].options;
      detectedLang = detected[0].language;
      if (ocrJson?.solution?.answer) {
        precomputedAiSolution = {
          answer: String(ocrJson.solution.answer).trim(),
          explanation: String(ocrJson.solution.explanation || "").trim(),
          arabicTranslation: ocrJson.solution.arabicTranslation
            ? String(ocrJson.solution.arabicTranslation).trim()
            : null,
          language: ocrJson.solution.language === "en" ? "en" : detectedLang,
        };
      }
    }

    // ── Search Platform Banks (MCQ + Essay + Official Unit 3-4 Assessments) ──
    const normExtracted = normalizeSearchText(extractedText);
    const queryTokens = extractMeaningfulTokens(extractedText);
    const queryTokenSet = new Set(queryTokens);

    const scorePhotoMatch = (promptStr: string, secondaryStr: string): number => {
      const normPrompt = normalizeSearchText(promptStr);
      if (!normPrompt) return 0;
      if (normPrompt === normExtracted) return 100;
      if (normExtracted.length >= 12 && (normPrompt.includes(normExtracted) || normExtracted.includes(normPrompt))) {
        return 92;
      }
      const promptTokens = extractMeaningfulTokens(promptStr);
      if (queryTokens.length === 0 || promptTokens.length === 0) return 0;

      const promptSet = new Set(promptTokens);
      let overlap = 0;
      for (const t of queryTokenSet) {
        if (promptSet.has(t)) overlap += 1;
      }
      const recall = overlap / queryTokenSet.size;
      const precision = overlap / promptSet.size;
      const f1 = recall + precision > 0 ? (2 * recall * precision) / (recall + precision) : 0;

      if (f1 >= 0.72) return Math.round(70 + f1 * 25);
      if (recall >= 0.6 && overlap >= 3) return Math.round(55 + recall * 20);
      if (f1 >= 0.42 && overlap >= 2) return Math.round(30 + f1 * 35);

      const normSec = normalizeSearchText(secondaryStr);
      if (normSec && queryTokens.length >= 2) {
        const secHits = queryTokens.filter((t) => normSec.includes(t)).length;
        if (secHits / queryTokens.length >= 0.75) return 35;
      }
      return 0;
    };

    const [qbRows, essayRows] = await Promise.all([
      db
        .select({
          id: questionBankTable.id,
          courseId: questionBankTable.courseId,
          category: questionBankTable.category,
          stage: questionBankTable.stage,
          stages: questionBankTable.stages,
          unit: questionBankTable.unit,
          lesson: questionBankTable.lesson,
          difficulty: questionBankTable.difficulty,
          tags: questionBankTable.tags,
          concept: questionBankTable.concept,
          translation: questionBankTable.translation,
          question: questionBankTable.question,
        })
        .from(questionBankTable),
      db
        .select({
          id: essayQuestionBankTable.id,
          courseId: essayQuestionBankTable.courseId,
          category: essayQuestionBankTable.category,
          stage: essayQuestionBankTable.stage,
          stages: essayQuestionBankTable.stages,
          unit: essayQuestionBankTable.unit,
          lesson: essayQuestionBankTable.lesson,
          difficulty: essayQuestionBankTable.difficulty,
          tags: essayQuestionBankTable.tags,
          prompt: essayQuestionBankTable.prompt,
          modelAnswer: essayQuestionBankTable.modelAnswer,
          explanation: essayQuestionBankTable.explanation,
          translation: essayQuestionBankTable.translation,
          imageUrl: essayQuestionBankTable.imageUrl,
        })
        .from(essayQuestionBankTable),
    ]);

    const matches: Array<any> = [];
    const seenPrompts = new Set<string>();

    for (const row of qbRows) {
      if (!canStudentAccessContent(student, row.category, row.stage, row.stages, row.courseId)) continue;
      const qObj = row.question;
      if (!qObj?.prompt) continue;
      const options = Array.isArray(qObj.options) ? qObj.options.map((o) => String(o || "")) : [];
      const score = scorePhotoMatch(qObj.prompt, [...options, row.translation || qObj.translation || ""].join(" "));
      if (score <= 0) continue;
      const qType: "mcq" | "true_false" = qObj.questionType === "true_false" ? "true_false" : "mcq";
      const pKey = `${qType}:${normalizeAssessmentPrompt(qObj.prompt)}`;
      if (seenPrompts.has(pKey)) continue;
      seenPrompts.add(pKey);
      const correctIdx = resolveCorrectOptionIndex(qObj);
      const correctAns =
        (correctIdx >= 0 && options[correctIdx]) ||
        (typeof qObj.correctAnswer === "string" ? qObj.correctAnswer : "") ||
        null;
      const assessMeta = getAssessmentMeta(qObj.prompt, row.tags);
      matches.push({
        id: `qb-${row.id}`,
        sourceType: qType,
        unit: row.unit || "",
        lesson: row.lesson || "",
        difficulty: row.difficulty || "medium",
        prompt: qObj.prompt,
        translation: row.translation || qObj.translation || null,
        options,
        correctIndex: correctIdx >= 0 ? correctIdx : null,
        correctAnswer: correctAns,
        modelAnswer: null,
        explanation: qObj.explanation || null,
        imageUrl: qObj.imageUrl || null,
        assessmentBadge: assessMeta?.label || null,
        _score: score,
      });
    }

    for (const row of essayRows) {
      if (!canStudentAccessContent(student, row.category, row.stage, row.stages, row.courseId)) continue;
      if (!row.prompt) continue;
      const score = scorePhotoMatch(row.prompt, [row.modelAnswer || "", row.translation || ""].join(" "));
      if (score <= 0) continue;
      const pKey = `essay:${normalizeAssessmentPrompt(row.prompt)}`;
      if (seenPrompts.has(pKey)) continue;
      seenPrompts.add(pKey);
      const assessMeta = getAssessmentMeta(row.prompt, row.tags);
      matches.push({
        id: `es-${row.id}`,
        sourceType: "essay",
        unit: row.unit || "",
        lesson: row.lesson || "",
        difficulty: row.difficulty || "medium",
        prompt: row.prompt,
        translation: row.translation || null,
        options: [],
        correctIndex: null,
        correctAnswer: null,
        modelAnswer: row.modelAnswer || null,
        explanation: row.explanation || null,
        imageUrl: row.imageUrl || null,
        assessmentBadge: assessMeta?.label || null,
        _score: score,
      });
    }

    const isLangStudent = Boolean(
      (student.languageTrack && /lang|لغات/i.test(student.languageTrack)) ||
        (student.academicTrack && /lang|لغات/i.test(student.academicTrack)) ||
        (student.schoolType && /lang|لغات/i.test(student.schoolType)) ||
        (student.grade && /lang|لغات/i.test(student.grade)),
    );
    const officialBank = getAllOfficialAssessments(isLangStudent ? "en" : "ar");

    for (const item of officialBank.mcq) {
      const pKey = `mcq:${normalizeAssessmentPrompt(item.prompt)}`;
      if (seenPrompts.has(pKey)) continue;
      const score = scorePhotoMatch(item.prompt, [...item.options, item.correctAnswer].join(" "));
      if (score <= 0) continue;
      seenPrompts.add(pKey);
      matches.push({
        id: `off-mcq-${item.id}`,
        sourceType: "mcq",
        unit: isLangStudent ? `Unit ${item.unitNumber}: ${item.unitTitle}` : `الوحدة ${item.unitNumber}: ${item.unitTitle}`,
        lesson: item.lessonTitle,
        difficulty: "medium",
        prompt: item.prompt,
        translation: null,
        options: item.options,
        correctIndex: item.correctIndex,
        correctAnswer: item.correctAnswer,
        modelAnswer: null,
        explanation: item.explanation || null,
        imageUrl: null,
        assessmentBadge: formatAssessmentCategoryLabel(item.category, !isLangStudent),
        _score: score + 4,
      });
    }

    for (const item of officialBank.essay) {
      const pKey = `essay:${normalizeAssessmentPrompt(item.prompt)}`;
      if (seenPrompts.has(pKey)) continue;
      const score = scorePhotoMatch(item.prompt, item.modelAnswer);
      if (score <= 0) continue;
      seenPrompts.add(pKey);
      matches.push({
        id: `off-es-${item.id}`,
        sourceType: "essay",
        unit: isLangStudent ? `Unit ${item.unitNumber}: ${item.unitTitle}` : `الوحدة ${item.unitNumber}: ${item.unitTitle}`,
        lesson: item.lessonTitle,
        difficulty: "medium",
        prompt: item.prompt,
        translation: null,
        options: [],
        correctIndex: null,
        correctAnswer: null,
        modelAnswer: item.modelAnswer,
        explanation: item.explanation || null,
        imageUrl: null,
        assessmentBadge: formatAssessmentCategoryLabel(item.category, !isLangStudent),
        _score: score + 4,
      });
    }

    matches.sort((a, b) => b._score - a._score);
    const topScore = matches[0]?._score ?? 0;
    const topItems = matches.slice(0, 6).map(({ _score: _u, ...rest }) => rest);

    let aiSolution: {
      answer: string;
      explanation: string;
      arabicTranslation: string | null;
      language: "ar" | "en";
    } | null = null;

    // Hybrid Smart Fallback: if no high-confidence official match in platform bank, use precomputed single-shot AI solution (or solve if picked from multi-question list)
    if (topScore < 62) {
      if (precomputedAiSolution) {
        aiSolution = precomputedAiSolution;
      } else {
        const solvePrompt = `You are a senior Programming & AI teacher for the Egyptian Baccalaureate curriculum (Dr. Mahmoud Elmahdy Platform).
Solve the following student question accurately and clearly.
Question: ${extractedText}
${extractedOptions.length > 0 ? `Options:\n${extractedOptions.map((o, i) => `${i + 1}. ${o}`).join("\n")}` : ""}

Rules:
- If the question is in English (or Languages track): write "answer" and "explanation" in clear, concise English, AND provide a crisp Arabic translation/summary in "arabicTranslation". Set "language": "en".
- If the question is in Arabic: write "answer" and "explanation" in clear, student-friendly Arabic, and set "arabicTranslation": null, "language": "ar".
- Keep explanations concise, accurate, and directly focused on WHY the answer is correct.
Return STRICT JSON ONLY:
{
  "answer": "final answer",
  "explanation": "clear step-by-step explanation",
  "arabicTranslation": "الترجمة العربية للشرح لو السؤال إنجليزي أو null لو عربي",
  "language": "ar" | "en"
}`;
        try {
          const solved = await callGeminiJson(apiKey, [{ text: solvePrompt }]);
          if (solved?.answer) {
            aiSolution = {
              answer: String(solved.answer).trim(),
              explanation: String(solved.explanation || "").trim(),
              arabicTranslation: solved.arabicTranslation ? String(solved.arabicTranslation).trim() : null,
              language: solved.language === "en" ? "en" : detectedLang,
            };
          }
        } catch {
          // Non-fatal: still return closest platform matches
        }
      }
    }

    res.json({
      multipleDetected: false,
      matchSource: topScore >= 62 ? "platform_bank" : aiSolution ? "ai_hybrid" : "platform_similar",
      extractedText,
      detectedLanguage: detectedLang,
      items: topItems,
      aiSolution,
      remainingToday: getPhotoSearchRemaining(student.id, isAdmin),
    });
  } catch (error) {
    next(error);
  }
});

// Admin Toggle for Photo Question Search (Public Launch Switch)
router.post("/admin/kholasa/photo-search/toggle-public", requireAdmin, async (req, res, next) => {
  try {
    const enabled = Boolean(req.body?.enabled);
    await db
      .insert(siteSettingsTable)
      .values({
        key: PHOTO_SEARCH_PUBLIC_SETTING_KEY,
        value: enabled ? "true" : "false",
        type: "text",
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: siteSettingsTable.key,
        set: { value: enabled ? "true" : "false", updatedAt: new Date() },
      });
    cachedPhotoSearchPublic = { value: enabled, fetchedAt: Date.now() };
    res.json({ photoSearchPublicEnabled: enabled });
  } catch (err) {
    next(err);
  }
});

// ── 2.7. Student: Get Lesson Official Assessments (تقييمات الدرس) ────────────
router.get("/learning/kholasa/materials/:id/assessments", requireStudent, async (req, res, next) => {
  try {
    const student = assertActivePaidStudent(res);
    if (!student) return;

    const materialId = Number(req.params.id);
    if (!Number.isInteger(materialId) || materialId <= 0) {
      res.status(400).json({ error: "معرف الدرس غير صالح" });
      return;
    }

    const [material] = await db
      .select()
      .from(lessonKholasaMaterialsTable)
      .where(
        and(
          eq(lessonKholasaMaterialsTable.id, materialId),
          eq(lessonKholasaMaterialsTable.isPublished, true),
        ),
      )
      .limit(1);

    if (!material) {
      res.status(404).json({ error: "الدرس غير موجود" });
      return;
    }

    if (!canStudentAccessContent(student, "عام", material.stage, material.stages, material.courseId)) {
      res.status(403).json({ error: "هذا الدرس غير متاح لمرحلتك الدراسية" });
      return;
    }

    const isLangMaterial = /lang|لغات/i.test(material.stage || "") || /^lesson\s+/i.test(material.lesson || "");
    const lang: "ar" | "en" = isLangMaterial ? "en" : "ar";
    const unitNum = parseUnitSortOrder(material.unit);
    const lessonNum = parseLessonSortOrder(material.lesson);

    const lessonMatchQb = material.videoId
      ? or(eq(questionBankTable.lesson, material.lesson), eq(questionBankTable.lessonId, material.videoId))
      : eq(questionBankTable.lesson, material.lesson);

    const [qbRows, essayRows, publishedQuizzes] = await Promise.all([
      db
        .select({
          id: questionBankTable.id,
          difficulty: questionBankTable.difficulty,
          tags: questionBankTable.tags,
          concept: questionBankTable.concept,
          translation: questionBankTable.translation,
          question: questionBankTable.question,
        })
        .from(questionBankTable)
        .where(
          and(
            eq(questionBankTable.stage, material.stage),
            eq(questionBankTable.unit, material.unit),
            ne(questionBankTable.category, "vip"),
            lessonMatchQb,
          ),
        )
        .orderBy(questionBankTable.id),
      db
        .select({
          id: essayQuestionBankTable.id,
          difficulty: essayQuestionBankTable.difficulty,
          points: essayQuestionBankTable.points,
          tags: essayQuestionBankTable.tags,
          prompt: essayQuestionBankTable.prompt,
          modelAnswer: essayQuestionBankTable.modelAnswer,
          explanation: essayQuestionBankTable.explanation,
          translation: essayQuestionBankTable.translation,
          imageUrl: essayQuestionBankTable.imageUrl,
        })
        .from(essayQuestionBankTable)
        .where(
          and(
            eq(essayQuestionBankTable.stage, material.stage),
            eq(essayQuestionBankTable.unit, material.unit),
            eq(essayQuestionBankTable.lesson, material.lesson),
          ),
        )
        .orderBy(essayQuestionBankTable.id),
      db
        .select({
          id: quizzesTable.id,
          title: quizzesTable.title,
          category: quizzesTable.category,
          stage: quizzesTable.stage,
          stages: quizzesTable.stages,
          courseId: quizzesTable.courseId,
          durationMinutes: quizzesTable.durationMinutes,
          passingScore: quizzesTable.passingScore,
          questions: quizzesTable.questions,
        })
        .from(quizzesTable)
        .where(eq(quizzesTable.isPublished, true))
        .orderBy(desc(quizzesTable.id)),
    ]);

    type AssessmentMcqOut = {
      id: string;
      prompt: string;
      options: string[];
      correctIndex: number;
      correctAnswer: string;
      explanation: string | null;
      translation: string | null;
      imageUrl: string | null;
      categoryLabel: string;
      isDirectOfficial: boolean;
    };

    type AssessmentEssayOut = {
      id: string;
      prompt: string;
      modelAnswer: string;
      explanation: string | null;
      translation: string | null;
      imageUrl: string | null;
      categoryLabel: string;
      isDirectOfficial: boolean;
    };

    const mcqItems: AssessmentMcqOut[] = [];
    const essayItems: AssessmentEssayOut[] = [];
    const seenMcq = new Set<string>();
    const seenEssay = new Set<string>();

    // Official Ministry Assessment JSON dataset for this exact lesson (Units 1–4 AR+EN)
    const officialForLesson = getOfficialLessonAssessments(lang, unitNum, lessonNum);
    const officialMcqByNorm = new Map<string, (typeof officialForLesson.mcq)[number]>();
    for (const q of officialForLesson.mcq) {
      const k = normalizeAssessmentPrompt(q.prompt);
      if (k && !officialMcqByNorm.has(k)) officialMcqByNorm.set(k, q);
    }
    const officialEssayByNorm = new Map<string, (typeof officialForLesson.essay)[number]>();
    for (const q of officialForLesson.essay) {
      const k = normalizeAssessmentPrompt(q.prompt);
      if (k && !officialEssayByNorm.has(k)) officialEssayByNorm.set(k, q);
    }

    // 1. Preserve EXACT Question Bank order (ORDER BY id ASC) for all assessment questions present in DB
    for (const r of qbRows) {
      const qObj = r.question;
      if (!qObj?.prompt) continue;
      const key = normalizeAssessmentPrompt(qObj.prompt);
      if (!key || seenMcq.has(key)) continue;
      const officialHit = officialMcqByNorm.get(key);
      const meta = getAssessmentMeta(qObj.prompt, r.tags);
      if (!officialHit && !meta) continue;
      seenMcq.add(key);
      const options = Array.isArray(qObj.options) ? qObj.options.map((o) => String(o || "")) : [];
      const correctIndex = resolveCorrectOptionIndex(qObj);
      const correctAnswer =
        (correctIndex >= 0 && options[correctIndex]) ||
        (typeof qObj.correctAnswer === "string" ? qObj.correctAnswer : "");
      mcqItems.push({
        id: `qb-${r.id}`,
        prompt: qObj.prompt,
        options,
        correctIndex: correctIndex >= 0 ? correctIndex : 0,
        correctAnswer,
        explanation: qObj.explanation || officialHit?.explanation || null,
        translation: r.translation || qObj.translation || null,
        imageUrl: qObj.imageUrl || null,
        categoryLabel: officialHit
          ? formatAssessmentCategoryLabel(officialHit.category, lang === "ar")
          : meta!.label,
        isDirectOfficial: Boolean(officialHit) || Boolean(meta?.isDirect),
      });
    }

    // 2. Append any remaining official booklet MCQs not yet in DB, in exact booklet order
    for (const q of officialForLesson.mcq) {
      const key = normalizeAssessmentPrompt(q.prompt);
      if (!key || seenMcq.has(key)) continue;
      seenMcq.add(key);
      mcqItems.push({
        id: `off-mcq-${q.id}`,
        prompt: q.prompt,
        options: q.options,
        correctIndex: q.correctIndex,
        correctAnswer: q.correctAnswer,
        explanation: q.explanation || null,
        translation: null,
        imageUrl: null,
        categoryLabel: formatAssessmentCategoryLabel(q.category, lang === "ar"),
        isDirectOfficial: true,
      });
    }

    // 3. Preserve EXACT Essay Question Bank order (ORDER BY id ASC) for all assessment essays present in DB
    for (const r of essayRows) {
      if (!r.prompt) continue;
      const key = normalizeAssessmentPrompt(r.prompt);
      if (!key || seenEssay.has(key)) continue;
      const officialHit = officialEssayByNorm.get(key);
      const meta = getAssessmentMeta(r.prompt, r.tags);
      if (!officialHit && !meta) continue;
      seenEssay.add(key);
      essayItems.push({
        id: `es-${r.id}`,
        prompt: r.prompt,
        modelAnswer: r.modelAnswer,
        explanation: r.explanation || officialHit?.explanation || null,
        translation: r.translation || null,
        imageUrl: r.imageUrl || null,
        categoryLabel: officialHit
          ? formatAssessmentCategoryLabel(officialHit.category, lang === "ar")
          : meta!.label,
        isDirectOfficial: Boolean(officialHit) || Boolean(meta?.isDirect),
      });
    }

    // 4. Append any remaining official booklet Essays not yet in DB, in exact booklet order
    for (const q of officialForLesson.essay) {
      const key = normalizeAssessmentPrompt(q.prompt);
      if (!key || seenEssay.has(key)) continue;
      seenEssay.add(key);
      essayItems.push({
        id: `off-es-${q.id}`,
        prompt: q.prompt,
        modelAnswer: q.modelAnswer,
        explanation: q.explanation || null,
        translation: null,
        imageUrl: null,
        categoryLabel: formatAssessmentCategoryLabel(q.category, lang === "ar"),
        isDirectOfficial: true,
      });
    }

    // 5. Fallback only if a future custom lesson has no official assessment mapping yet
    let isOfficialOnly = true;
    if (mcqItems.length === 0 && qbRows.length > 0) {
      isOfficialOnly = false;
      const curatedMcq = qbRows
        .filter((r) => r.question?.prompt && r.question?.questionType !== "true_false")
        .slice(0, 15);
      for (const r of curatedMcq) {
        const qObj = r.question;
        const options = Array.isArray(qObj.options) ? qObj.options.map((o) => String(o || "")) : [];
        const correctIndex = resolveCorrectOptionIndex(qObj);
        mcqItems.push({
          id: `qb-${r.id}`,
          prompt: qObj.prompt,
          options,
          correctIndex: correctIndex >= 0 ? correctIndex : 0,
          correctAnswer:
            (correctIndex >= 0 && options[correctIndex]) ||
            (typeof qObj.correctAnswer === "string" ? qObj.correctAnswer : ""),
          explanation: qObj.explanation || null,
          translation: r.translation || qObj.translation || null,
          imageUrl: qObj.imageUrl || null,
          categoryLabel: lang === "ar" ? "تقييم شامل للدرس" : "Lesson Assessment Practice",
          isDirectOfficial: false,
        });
      }
    }

    if (essayItems.length === 0 && essayRows.length > 0) {
      isOfficialOnly = false;
      for (const r of essayRows.slice(0, 10)) {
        essayItems.push({
          id: `es-${r.id}`,
          prompt: r.prompt,
          modelAnswer: r.modelAnswer,
          explanation: r.explanation || null,
          translation: r.translation || null,
          imageUrl: r.imageUrl || null,
          categoryLabel: lang === "ar" ? "تقييم مقالي للدرس" : "Lesson Essay Assessment",
          isDirectOfficial: false,
        });
      }
    }

    // 4. Matching published platform quizzes for this lesson
    const lessonShort = normalizeSearchText(material.lesson.replace(/^.*?:+/, "").trim() || material.lesson);
    const matchingQuizzes = publishedQuizzes
      .filter((qz) => canStudentAccessContent(student, qz.category, qz.stage, qz.stages, qz.courseId))
      .filter((qz) => {
        const normTitle = normalizeSearchText(qz.title || "");
        if (lessonShort.length >= 4 && normTitle.includes(lessonShort)) return true;
        if (unitNum > 0 && lessonNum > 0 && normTitle.includes(`${unitNum} ${lessonNum}`)) return true;
        return false;
      })
      .slice(0, 6)
      .map((qz) => ({
        id: qz.id,
        title: qz.title,
        category: qz.category,
        durationMinutes: qz.durationMinutes,
        passingScore: qz.passingScore,
        questionCount: Array.isArray(qz.questions) ? qz.questions.length : 0,
      }));

    res.json({
      materialId: material.id,
      unit: material.unit,
      lesson: material.lesson,
      isOfficialOnly,
      counts: {
        mcq: mcqItems.length,
        essay: essayItems.length,
        quizzes: matchingQuizzes.length,
        total: mcqItems.length + essayItems.length,
      },
      mcqItems,
      essayItems,
      quizzes: matchingQuizzes,
    });
  } catch (error) {
    next(error);
  }
});

router.post("/learning/kholasa/materials/:id/check-answer", requireStudent, async (req, res, next) => {
  try {
    const student = assertActivePaidStudent(res);
    if (!student) return;

    const materialId = Number(req.params.id);
    const questionBankId = Number(req.body?.questionBankId);
    const selectedOption = Number(req.body?.selectedOption);

    if (!Number.isInteger(materialId) || materialId <= 0) {
      res.status(400).json({ error: "معرف الدرس غير صالح" });
      return;
    }

    if (!Number.isInteger(questionBankId) || questionBankId <= 0) {
      res.status(400).json({ error: "معرف السؤال غير صالح" });
      return;
    }

    const [[material], [row]] = await Promise.all([
      db
        .select()
        .from(lessonKholasaMaterialsTable)
        .where(
          and(
            eq(lessonKholasaMaterialsTable.id, materialId),
            eq(lessonKholasaMaterialsTable.isPublished, true),
          ),
        )
        .limit(1),
      db
        .select()
        .from(questionBankTable)
        .where(eq(questionBankTable.id, questionBankId))
        .limit(1),
    ]);

    if (!material) {
      res.status(404).json({ error: "الدرس غير موجود" });
      return;
    }

    if (!canStudentAccessContent(student, "عام", material.stage, material.stages, material.courseId)) {
      res.status(403).json({ error: "هذا الدرس غير متاح لمرحلتك الدراسية" });
      return;
    }

    if (!row) {
      res.status(404).json({ error: "السؤال غير موجود" });
      return;
    }

    const belongsToMaterial =
      row.stage === material.stage &&
      row.unit === material.unit &&
      (row.lesson === material.lesson || (material.videoId !== null && row.lessonId === material.videoId));

    if (
      !belongsToMaterial ||
      !canStudentAccessContent(student, "عام", row.stage, row.stages)
    ) {
      res.status(403).json({ error: "هذا السؤال غير تابع لهذا الدرس أو غير متاح لمرحلتك" });
      return;
    }

    const q = row.question;
    const { isCorrect, resolvedCorrectOption, normalizedOption } = gradeQuestionOption(q, selectedOption);

    await Promise.all([
      recordSubmissionMistakes({
        studentId: student.id,
        stage: row.stage,
        unit: row.unit,
        lesson: row.lesson,
        sourceType: "quiz",
        sourceId: material.id,
        items: [
          {
            question: q,
            questionBankId: row.id,
            selectedOption: normalizedOption,
            isCorrect,
            unit: row.unit,
            lesson: row.lesson,
            concept: row.concept,
          },
        ],
      }),
      recordLessonSolvedQuestion({
        studentId: student.id,
        materialId: material.id,
        questionType: q.questionType === "true_false" ? "true_false" : "mcq",
        questionId: row.id,
        selectedOption: normalizedOption,
        correctOption: resolvedCorrectOption,
        isCorrect,
        promptSnapshot: q.prompt || "",
        unit: material.unit,
        lesson: material.lesson,
      }),
    ]);

    res.json({
      isCorrect,
      correctOption: resolvedCorrectOption,
      explanation: q.explanation || null,
      translation: q.translation || row.translation || null,
    });
  } catch (error) {
    next(error);
  }
});

// ── 3. Student: Get Kholasa Material for a Specific Video ────────────────────
router.get("/learning/kholasa/video/:videoId", requireStudent, async (req, res, next) => {
  try {
    const student = assertActivePaidStudent(res);
    if (!student) return;

    const videoId = Number(req.params.videoId);
    if (!Number.isInteger(videoId) || videoId <= 0) {
      res.status(400).json({ error: "رقم الفيديو غير صالح" });
      return;
    }

    const [material] = await db
      .select()
      .from(lessonKholasaMaterialsTable)
      .where(
        and(
          eq(lessonKholasaMaterialsTable.videoId, videoId),
          eq(lessonKholasaMaterialsTable.isPublished, true),
        ),
      )
      .limit(1);

    if (!material) {
      res.json({ material: null });
      return;
    }

    if (!canStudentAccessContent(student, "عام", material.stage, material.stages, material.courseId)) {
      res.status(403).json({ error: "المحتوى غير متاح لمرحلتك الدراسية" });
      return;
    }

    const [bookmark] = await db
      .select({ id: studentBookmarksTable.id })
      .from(studentBookmarksTable)
      .where(
        and(
          eq(studentBookmarksTable.studentId, student.id),
          eq(studentBookmarksTable.itemType, "lesson"),
          eq(studentBookmarksTable.itemKey, String(material.id)),
        ),
      )
      .limit(1);

    res.json({
      material: {
        ...material,
        isBookmarked: Boolean(bookmark),
      },
    });
  } catch (error) {
    next(error);
  }
});

// ── 4. Student: Mistakes Hub (ركن غلطاتي) ─────────────────────────────────────
router.get("/learning/mistakes", requireStudent, async (_req, res, next) => {
  try {
    const student = assertActivePaidStudent(res);
    if (!student) return;

    const rows = await db
      .select()
      .from(studentMistakesTable)
      .where(eq(studentMistakesTable.studentId, student.id))
      .orderBy(desc(studentMistakesTable.lastWrongAt));

    const unresolved = rows.filter((r) => !r.mastered);
    const resolvedCount = rows.length - unresolved.length;

    // Build weakness diagnosis buckets grouped by unit/lesson
    const bucketMap = new Map<
      string,
      {
        key: string;
        unit: string;
        lesson: string | null;
        count: number;
        totalWrongs: number;
      }
    >();

    for (const r of unresolved) {
      const unit = r.unit?.trim() || "الوحدة العامة";
      const lesson = r.lesson?.trim() || null;
      const key = lesson ? `${unit}::${lesson}` : `${unit}::__unit__`;
      const existing = bucketMap.get(key);
      const wrongs = Math.max(1, r.wrongCount || 1);
      if (existing) {
        existing.count += 1;
        existing.totalWrongs += wrongs;
      } else {
        bucketMap.set(key, { key, unit, lesson, count: 1, totalWrongs: wrongs });
      }
    }

    const breakdown = Array.from(bucketMap.values()).sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return b.totalWrongs - a.totalWrongs;
    });

    res.json({
      unresolvedCount: unresolved.length,
      resolvedCount,
      totalCount: rows.length,
      topWeakness: breakdown[0] ?? null,
      breakdown,
      mistakes: unresolved.map((m) => {
        const snap = m.questionSnapshot && typeof m.questionSnapshot === "object"
          ? m.questionSnapshot
          : ({ prompt: "", options: [], correctIndex: 0 } as QuizQuestion);
        const safeOptions = Array.isArray(snap.options) ? snap.options : [];
        const resolvedIdx = resolveCorrectOptionIndex({ ...snap, options: safeOptions });
        return {
          id: m.id,
          unit: m.unit,
          lesson: m.lesson,
          concept: m.concept,
          sourceType: m.sourceType,
          wrongCount: m.wrongCount,
          lastWrongAt: m.lastWrongAt,
          question: {
            ...snap,
            prompt: typeof snap.prompt === "string" ? snap.prompt : "",
            options: safeOptions,
            correctIndex: resolvedIdx,
            correctAnswer: safeOptions[resolvedIdx] || snap.correctAnswer || "",
          },
          lastWrongOption: m.lastWrongOption,
        };
      }),
    });
  } catch (error) {
    next(error);
  }
});

router.post("/learning/mistakes/practice", requireStudent, async (req, res, next) => {
  try {
    const student = assertActivePaidStudent(res);
    if (!student) return;

    const unitFilter = typeof req.body?.unit === "string" ? req.body.unit.trim() : "";
    const lessonFilter = typeof req.body?.lesson === "string" ? req.body.lesson.trim() : "";
    const limitCount = Math.min(30, Math.max(1, Number(req.body?.limit) || 15));

    const conditions = [
      eq(studentMistakesTable.studentId, student.id),
      eq(studentMistakesTable.mastered, false),
    ];
    if (unitFilter) conditions.push(eq(studentMistakesTable.unit, unitFilter));
    if (lessonFilter) conditions.push(eq(studentMistakesTable.lesson, lessonFilter));

    const rows = await db
      .select()
      .from(studentMistakesTable)
      .where(and(...conditions))
      .orderBy(desc(studentMistakesTable.wrongCount), desc(studentMistakesTable.lastWrongAt))
      .limit(limitCount);

    const validRows = rows.filter(
      (r) =>
        r.questionSnapshot &&
        typeof r.questionSnapshot === "object" &&
        typeof r.questionSnapshot.prompt === "string" &&
        Array.isArray(r.questionSnapshot.options) &&
        r.questionSnapshot.options.length >= 2,
    );

    if (validRows.length === 0) {
      res.status(404).json({ error: "لا توجد أخطاء متبقية ضمن هذا النطاق حالياً!" });
      return;
    }

    res.json({
      total: validRows.length,
      items: validRows.map((r) => ({
        mistakeId: r.id,
        unit: r.unit,
        lesson: r.lesson,
        concept: r.concept,
        wrongCount: r.wrongCount,
        question: sanitizeQuestionForStudent(r.questionSnapshot),
      })),
    });
  } catch (error) {
    next(error);
  }
});

router.post("/learning/mistakes/practice/submit", requireStudent, async (req, res, next) => {
  try {
    const student = assertActivePaidStudent(res);
    if (!student) return;

    const rawAnswers = Array.isArray(req.body?.answers) ? req.body.answers : [];
    const mistakeIds = rawAnswers
      .map((a: any) => Number(a?.mistakeId))
      .filter((id: number) => Number.isInteger(id) && id > 0);

    if (mistakeIds.length === 0) {
      res.status(400).json({ error: "لم يتم إرسال إجابات صالحة" });
      return;
    }

    const rows = await db
      .select()
      .from(studentMistakesTable)
      .where(
        and(
          eq(studentMistakesTable.studentId, student.id),
          inArray(studentMistakesTable.id, mistakeIds),
        ),
      );

    const rowById = new Map(rows.map((r) => [r.id, r]));
    const recordingItems: MistakeRecordingItem[] = [];
    const review = [];
    let correctCount = 0;

    for (const ans of rawAnswers) {
      const mId = Number(ans?.mistakeId);
      const row = rowById.get(mId);
      if (!row) continue;

      const selectedRaw = Number(ans?.selectedOption);
      const q = row.questionSnapshot;
      if (!q || !Array.isArray(q.options) || q.options.length === 0) continue;

      const { isCorrect, resolvedCorrectOption, normalizedOption } = gradeQuestionOption(q, selectedRaw);

      if (isCorrect) correctCount++;

      // Only update mistake counters for questions the student actually answered;
      // never penalize or overwrite lastWrongOption for skipped questions.
      if (normalizedOption >= 0) {
        recordingItems.push({
          question: q,
          questionBankId: row.questionBankId,
          selectedOption: normalizedOption,
          isCorrect,
          unit: row.unit,
          lesson: row.lesson,
          concept: row.concept,
        });
      }

      review.push({
        mistakeId: row.id,
        prompt: q.prompt || "",
        options: q.options,
        selectedOption: normalizedOption,
        correctOption: resolvedCorrectOption,
        isCorrect,
        explanation: q.explanation ?? null,
        translation: q.translation ?? null,
      });
    }

    if (recordingItems.length > 0) {
      await recordSubmissionMistakes({
        studentId: student.id,
        stage: rows[0]?.stage ?? null,
        sourceType: "mistakes_practice",
        items: recordingItems,
      });
    }

    const total = review.length;
    const score = total > 0 ? Math.round((correctCount / total) * 100) : 0;

    res.json({
      success: true,
      correctCount,
      total,
      score,
      review,
    });
  } catch (error) {
    next(error);
  }
});

router.post("/learning/mistakes/record", requireStudent, async (req, res, next) => {
  try {
    const student = assertActivePaidStudent(res);
    if (!student) return;

    const { question, selectedOption, isCorrect, unit, lesson, questionBankId } = req.body || {};
    if (!question || typeof question.prompt !== "string" || !Array.isArray(question.options)) {
      res.status(400).json({ error: "بيانات السؤال غير مكتملة" });
      return;
    }

    await recordSubmissionMistakes({
      studentId: student.id,
      stage: student.grade || (student as any).educationGrade || "الصف الثاني الثانوي",
      unit: unit || null,
      lesson: lesson || null,
      sourceType: "mistakes_practice",
      items: [{
        question,
        questionBankId: Number(questionBankId) || null,
        selectedOption: Number(selectedOption) ?? -1,
        isCorrect: Boolean(isCorrect),
        unit: unit || null,
        lesson: lesson || null,
      }],
    });

    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

router.post("/learning/mistakes/:id/resolve", requireStudent, async (req, res, next) => {
  try {
    const student = assertActivePaidStudent(res);
    if (!student) return;

    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "معرف السؤال غير صالح" });
      return;
    }

    const now = new Date();
    const [updated] = await db
      .update(studentMistakesTable)
      .set({
        mastered: true,
        masteredAt: now,
        correctStreak: sql`${studentMistakesTable.correctStreak} + 1`,
        updatedAt: now,
      })
      .where(and(eq(studentMistakesTable.id, id), eq(studentMistakesTable.studentId, student.id)))
      .returning({ id: studentMistakesTable.id });

    if (!updated) {
      res.status(404).json({ error: "العنصر غير موجود" });
      return;
    }

    res.json({ success: true, id: updated.id });
  } catch (error) {
    next(error);
  }
});

// ── 5. Student: Daily Challenge & Streak (التحدي اليومي بتوقيت القاهرة) ──────
router.get("/learning/daily-checkin", requireStudent, async (_req, res, next) => {
  try {
    const student = assertActivePaidStudent(res);
    if (!student) return;

    const todayKey = getCairoDayKey();
    const rawStage = student.grade === "أخرى" ? student.otherGradeDetail : student.grade;
    const canonicalStage = normalizeCanonicalStage(rawStage) || rawStage || null;

    let [todayChallenge] = await db
      .select()
      .from(studentDailyChallengesTable)
      .where(
        and(
          eq(studentDailyChallengesTable.studentId, student.id),
          eq(studentDailyChallengesTable.challengeDate, todayKey),
        ),
      )
      .limit(1);

    if (!todayChallenge && canonicalStage) {
      // Pick up to 25 random candidates from student's exact canonical stage, then validate strictly
      const candidatePool = await db
        .select({
          id: questionBankTable.id,
          stage: questionBankTable.stage,
          stages: questionBankTable.stages,
          question: questionBankTable.question,
          unit: questionBankTable.unit,
          lesson: questionBankTable.lesson,
          concept: questionBankTable.concept,
          translation: questionBankTable.translation,
        })
        .from(questionBankTable)
        .where(
          or(
            eq(questionBankTable.stage, canonicalStage),
            sql`${questionBankTable.stages}::jsonb @> ${JSON.stringify([canonicalStage])}::jsonb`,
          ),
        )
        .orderBy(sql`random()`)
        .limit(25);

      const safeCandidates = candidatePool
        .filter(
          (row) =>
            isCompleteValidQuestion(row.question) &&
            canStudentAccessContent(student, "عام", row.stage, row.stages),
        )
        .slice(0, 5);

      if (safeCandidates.length > 0) {
        const pickedQuestions: QuizQuestion[] = safeCandidates.map((row) => ({
          ...row.question,
          id: String(row.id),
          correctIndex: resolveCorrectOptionIndex(row.question),
          translation: row.question.translation || row.translation || undefined,
          concept: row.question.concept || row.concept || undefined,
        }));
        const pickedIds = safeCandidates.map((row) => row.id);

        const [inserted] = await db
          .insert(studentDailyChallengesTable)
          .values({
            studentId: student.id,
            challengeDate: todayKey,
            stage: canonicalStage,
            questionIds: pickedIds,
            questions: pickedQuestions,
            totalQuestions: pickedQuestions.length,
            completed: false,
          })
          .onConflictDoNothing()
          .returning();

        if (inserted) {
          todayChallenge = inserted;
        } else {
          const [refetched] = await db
            .select()
            .from(studentDailyChallengesTable)
            .where(
              and(
                eq(studentDailyChallengesTable.studentId, student.id),
                eq(studentDailyChallengesTable.challengeDate, todayKey),
              ),
            )
            .limit(1);
          todayChallenge = refetched;
        }
      }
    }

    const completedRows = await db
      .select({
        challengeDate: studentDailyChallengesTable.challengeDate,
        score: studentDailyChallengesTable.score,
        totalQuestions: studentDailyChallengesTable.totalQuestions,
      })
      .from(studentDailyChallengesTable)
      .where(
        and(
          eq(studentDailyChallengesTable.studentId, student.id),
          eq(studentDailyChallengesTable.completed, true),
        ),
      )
      .orderBy(desc(studentDailyChallengesTable.challengeDate));

    const streak = calculateStreak(
      completedRows.map((r) => r.challengeDate),
      todayKey,
    );

    const questionsPayload = todayChallenge
      ? todayChallenge.completed
        ? todayChallenge.questions.map((q) => ({
            ...q,
            correctIndex: resolveCorrectOptionIndex(q),
          }))
        : todayChallenge.questions.map(sanitizeQuestionForStudent)
      : [];

    res.json({
      todayKey,
      streak,
      totalCompletedDays: completedRows.length,
      recentDays: completedRows.slice(0, 7),
      challenge: todayChallenge
        ? {
            id: todayChallenge.id,
            challengeDate: todayChallenge.challengeDate,
            completed: todayChallenge.completed,
            score: todayChallenge.score,
            totalQuestions: todayChallenge.totalQuestions,
            answers: todayChallenge.completed ? todayChallenge.answers : [],
            questions: questionsPayload,
          }
        : null,
    });
  } catch (error) {
    next(error);
  }
});

router.post("/learning/daily-checkin/submit", requireStudent, async (req, res, next) => {
  try {
    const student = assertActivePaidStudent(res);
    if (!student) return;

    const todayKey = getCairoDayKey();
    const [challenge] = await db
      .select()
      .from(studentDailyChallengesTable)
      .where(
        and(
          eq(studentDailyChallengesTable.studentId, student.id),
          eq(studentDailyChallengesTable.challengeDate, todayKey),
        ),
      )
      .limit(1);

    if (!challenge || challenge.questions.length === 0) {
      res.status(404).json({ error: "لا يوجد تحدٍ يومي متاح لليوم" });
      return;
    }

    if (challenge.completed) {
      res.json({
        success: true,
        alreadyCompleted: true,
        score: challenge.score,
        totalQuestions: challenge.totalQuestions,
        questions: challenge.questions.map((q) => ({
          ...q,
          correctIndex: resolveCorrectOptionIndex(q),
        })),
        answers: challenge.answers,
      });
      return;
    }

    const rawAnswers = Array.isArray(req.body?.answers) ? req.body.answers : [];
    const resolvedAnswers: number[] = challenge.questions.map((_, idx) => {
      const val = Number(rawAnswers[idx]);
      return Number.isInteger(val) ? val : -1;
    });

    let correctCount = 0;
    const recordingItems: MistakeRecordingItem[] = [];
    const details = challenge.questions.map((q, idx) => {
      const selectedRaw = resolvedAnswers[idx];
      const { isCorrect, resolvedCorrectOption, normalizedOption } = gradeQuestionOption(q, selectedRaw);
      resolvedAnswers[idx] = normalizedOption;
      if (isCorrect) correctCount++;

      const qbIdNum = Number(challenge.questionIds[idx]);
      recordingItems.push({
        question: q,
        questionBankId: Number.isInteger(qbIdNum) && qbIdNum > 0 ? qbIdNum : null,
        selectedOption: normalizedOption,
        isCorrect,
        concept: q.concept ?? null,
      });

      return {
        questionIndex: idx,
        selectedOption: normalizedOption,
        correctOption: resolvedCorrectOption,
        isCorrect,
        explanation: q.explanation ?? null,
      };
    });

    const now = new Date();
    const [updatedChallenge] = await db
      .update(studentDailyChallengesTable)
      .set({
        answers: resolvedAnswers,
        score: correctCount,
        completed: true,
        completedAt: now,
      })
      .where(and(eq(studentDailyChallengesTable.id, challenge.id), eq(studentDailyChallengesTable.completed, false)))
      .returning({ id: studentDailyChallengesTable.id });

    if (!updatedChallenge) {
      res.json({
        success: true,
        alreadyCompleted: true,
        score: challenge.score,
        totalQuestions: challenge.totalQuestions,
        questions: challenge.questions.map((q) => ({
          ...q,
          correctIndex: resolveCorrectOptionIndex(q),
        })),
        answers: challenge.answers,
      });
      return;
    }

    await recordSubmissionMistakes({
      studentId: student.id,
      stage: challenge.stage,
      sourceType: "daily_challenge",
      sourceId: challenge.id,
      items: recordingItems,
    });

    const completedRows = await db
      .select({ challengeDate: studentDailyChallengesTable.challengeDate })
      .from(studentDailyChallengesTable)
      .where(
        and(
          eq(studentDailyChallengesTable.studentId, student.id),
          eq(studentDailyChallengesTable.completed, true),
        ),
      );
    const streak = calculateStreak(
      completedRows.map((r) => r.challengeDate),
      todayKey,
    );

    res.json({
      success: true,
      score: correctCount,
      totalQuestions: challenge.totalQuestions,
      streak,
      details,
      questions: challenge.questions.map((q) => ({
        ...q,
        correctIndex: resolveCorrectOptionIndex(q),
      })),
      answers: resolvedAnswers,
    });
  } catch (error) {
    next(error);
  }
});

// ── 6. Student: Bookmarks (الإشارات المرجعية) ────────────────────────────────
router.get("/learning/kholasa/bookmarks", requireStudent, async (_req, res, next) => {
  try {
    const student = assertActivePaidStudent(res);
    if (!student) return;

    const bookmarks = await db
      .select()
      .from(studentBookmarksTable)
      .where(eq(studentBookmarksTable.studentId, student.id))
      .orderBy(desc(studentBookmarksTable.createdAt));

    res.json({ bookmarks });
  } catch (error) {
    next(error);
  }
});

router.post("/learning/kholasa/bookmarks/toggle", requireStudent, async (req, res, next) => {
  try {
    const student = assertActivePaidStudent(res);
    if (!student) return;

    const itemType = String(req.body?.itemType || "lesson").trim();
    const itemKey = String(req.body?.itemKey || "").trim();
    const materialId = req.body?.materialId ? Number(req.body.materialId) : null;
    const videoId = req.body?.videoId ? Number(req.body.videoId) : null;
    const title = req.body?.title ? String(req.body.title).trim() : null;

    if (!itemKey) {
      res.status(400).json({ error: "itemKey مطلوب" });
      return;
    }

    const [existing] = await db
      .select({ id: studentBookmarksTable.id })
      .from(studentBookmarksTable)
      .where(
        and(
          eq(studentBookmarksTable.studentId, student.id),
          eq(studentBookmarksTable.itemType, itemType),
          eq(studentBookmarksTable.itemKey, itemKey),
        ),
      )
      .limit(1);

    if (existing) {
      await db.delete(studentBookmarksTable).where(eq(studentBookmarksTable.id, existing.id));
      res.json({ bookmarked: false });
    } else {
      await db.insert(studentBookmarksTable).values({
        studentId: student.id,
        materialId: materialId && Number.isInteger(materialId) ? materialId : null,
        videoId: videoId && Number.isInteger(videoId) ? videoId : null,
        itemType,
        itemKey,
        title,
      });
      res.json({ bookmarked: true });
    }
  } catch (error) {
    next(error);
  }
});

// ── 7. Admin Management Routes (requireAdmin) ────────────────────────────────
router.get("/admin/learning/kholasa/materials", requireAdmin, async (_req, res, next) => {
  try {
    const [materials, videos, qbCounts, essayCounts, quizzes] = await Promise.all([
      db
        .select()
        .from(lessonKholasaMaterialsTable)
        .orderBy(lessonKholasaMaterialsTable.stage, lessonKholasaMaterialsTable.lessonOrder, lessonKholasaMaterialsTable.id),
      db
        .select({
          id: videosTable.id,
          title: videosTable.title,
          durationText: videosTable.durationText,
          thumbnailUrl: videosTable.thumbnailUrl,
          courseId: videosTable.courseId,
          stage: videosTable.stage,
        })
        .from(videosTable),
      db
        .select({
          stage: questionBankTable.stage,
          unit: questionBankTable.unit,
          lesson: questionBankTable.lesson,
          lessonId: questionBankTable.lessonId,
          category: questionBankTable.category,
          qType: sql<string>`COALESCE(${questionBankTable.question}->>'questionType', 'mcq')`,
          cnt: sql<number>`count(*)::int`,
        })
        .from(questionBankTable)
        .groupBy(
          questionBankTable.stage,
          questionBankTable.unit,
          questionBankTable.lesson,
          questionBankTable.lessonId,
          questionBankTable.category,
          sql`COALESCE(${questionBankTable.question}->>'questionType', 'mcq')`,
        ),
      db
        .select({
          stage: essayQuestionBankTable.stage,
          unit: essayQuestionBankTable.unit,
          lesson: essayQuestionBankTable.lesson,
          cnt: sql<number>`count(*)::int`,
        })
        .from(essayQuestionBankTable)
        .groupBy(
          essayQuestionBankTable.stage,
          essayQuestionBankTable.unit,
          essayQuestionBankTable.lesson,
        ),
      db
        .select({
          id: quizzesTable.id,
          videoId: quizzesTable.videoId,
          stage: quizzesTable.stage,
          title: quizzesTable.title,
          description: quizzesTable.description,
        })
        .from(quizzesTable),
    ]);

    const videoById = new Map(videos.map((v) => [v.id, v]));
    const essayMap = new Map<string, number>();
    for (const row of essayCounts) {
      const key = `${row.stage || ""}||${row.unit || ""}||${row.lesson || ""}`;
      essayMap.set(key, (essayMap.get(key) || 0) + (Number(row.cnt) || 0));
    }

    const enriched = materials.map((m) => {
      let mcq = 0;
      let trueFalse = 0;
      let vip = 0;
      for (const row of qbCounts) {
        if (row.stage !== m.stage || row.unit !== m.unit) continue;
        const matchesLesson = row.lesson === m.lesson || (m.videoId !== null && row.lessonId === m.videoId);
        if (!matchesLesson) continue;
        if (row.category === "vip") vip += Number(row.cnt) || 0;
        else if (row.qType === "true_false") trueFalse += Number(row.cnt) || 0;
        else mcq += Number(row.cnt) || 0;
      }
      const essay = essayMap.get(`${m.stage}||${m.unit}||${m.lesson}`) || 0;
      const quizzesCount = quizzes.filter(
        (q) =>
          (m.videoId && q.videoId === m.videoId) ||
          (q.stage === m.stage &&
            (q.title.includes(m.lesson) || (q.description || "").includes(m.lesson))),
      ).length;

      return {
        ...m,
        video: m.videoId ? videoById.get(m.videoId) ?? null : null,
        questionCounts: { mcq, trueFalse, essay, vip },
        quizzesCount,
      };
    });

    res.json({ materials: enriched });
  } catch (error) {
    next(error);
  }
});

router.get("/admin/learning/kholasa/materials/:id/bundle", requireAdmin, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "معرف غير صالح" });
      return;
    }

    const [material] = await db
      .select()
      .from(lessonKholasaMaterialsTable)
      .where(eq(lessonKholasaMaterialsTable.id, id))
      .limit(1);

    if (!material) {
      res.status(404).json({ error: "الدرس غير موجود" });
      return;
    }

    const lessonMatchQb = material.videoId
      ? or(eq(questionBankTable.lesson, material.lesson), eq(questionBankTable.lessonId, material.videoId))
      : eq(questionBankTable.lesson, material.lesson);

    const [qbRows, essayRows, allQuizzes] = await Promise.all([
      db
        .select()
        .from(questionBankTable)
        .where(
          and(
            eq(questionBankTable.stage, material.stage),
            eq(questionBankTable.unit, material.unit),
            ne(questionBankTable.category, "vip"),
            lessonMatchQb,
          ),
        )
        .orderBy(desc(questionBankTable.id)),
      db
        .select()
        .from(essayQuestionBankTable)
        .where(
          and(
            eq(essayQuestionBankTable.stage, material.stage),
            eq(essayQuestionBankTable.unit, material.unit),
            eq(essayQuestionBankTable.lesson, material.lesson),
          ),
        )
        .orderBy(desc(essayQuestionBankTable.id)),
      db
        .select({
          id: quizzesTable.id,
          title: quizzesTable.title,
          description: quizzesTable.description,
          scope: quizzesTable.scope,
          videoId: quizzesTable.videoId,
          stage: quizzesTable.stage,
          durationMinutes: quizzesTable.durationMinutes,
          passingScore: quizzesTable.passingScore,
          maxAttempts: quizzesTable.maxAttempts,
          isPublished: quizzesTable.isPublished,
          questions: quizzesTable.questions,
          createdAt: quizzesTable.createdAt,
        })
        .from(quizzesTable)
        .orderBy(desc(quizzesTable.createdAt)),
    ]);

    const mcqQuestions = qbRows.filter((r) => (r.question?.questionType || "mcq") !== "true_false");
    const trueFalseQuestions = qbRows.filter((r) => r.question?.questionType === "true_false");

    const lessonQuizzes = allQuizzes
      .filter(
        (q) =>
          (material.videoId && q.videoId === material.videoId) ||
          (q.stage === material.stage &&
            (q.title.includes(material.lesson) || (q.description || "").includes(material.lesson))),
      )
      .map((q) => ({
        ...q,
        questionsCount: Array.isArray(q.questions) ? q.questions.length : 0,
      }));

    res.json({
      material,
      mcqQuestions,
      trueFalseQuestions,
      essayQuestions: essayRows,
      quizzes: lessonQuizzes,
    });
  } catch (error) {
    next(error);
  }
});

router.post("/admin/learning/kholasa/materials/:id/create-quiz", requireAdmin, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "معرف الدرس غير صالح" });
      return;
    }

    const [material] = await db
      .select()
      .from(lessonKholasaMaterialsTable)
      .where(eq(lessonKholasaMaterialsTable.id, id))
      .limit(1);

    if (!material) {
      res.status(404).json({ error: "الدرس غير موجود" });
      return;
    }

    const title = String(req.body?.title || "").trim();
    const validQuestions = validateQuestions(req.body?.questions);
    if (!title || !validQuestions || validQuestions.length === 0) {
      res.status(400).json({ error: "عنوان الاختبار وقائمة الأسئلة الصالحة مطلوبان" });
      return;
    }

    let resolvedCourseId = material.courseId || null;
    let quizCategory = material.stage || "عام";
    const resolvedVideoId = material.videoId || null;
    const requestedScope = req.body?.scope === "lesson" && resolvedVideoId ? "lesson" : "course";

    if (resolvedVideoId) {
      const [video] = await db
        .select({ courseId: videosTable.courseId, category: videosTable.category })
        .from(videosTable)
        .where(eq(videosTable.id, resolvedVideoId))
        .limit(1);
      if (video) {
        resolvedCourseId = resolvedCourseId ?? video.courseId ?? null;
        quizCategory = video.category || quizCategory;
      }
    }

    if (resolvedCourseId) {
      const [course] = await db
        .select({ title: coursesTable.title })
        .from(coursesTable)
        .where(eq(coursesTable.id, resolvedCourseId))
        .limit(1);
      if (course) quizCategory = course.title;
    }

    const finalStages = material.stages?.length ? material.stages : [material.stage];
    await ensureQuizAvailabilityColumns();
    const isPublished = req.body?.isPublished !== false;
    const { openHours, availableUntil } = resolveQuizAvailability({
      rawOpenHours: req.body?.openHours,
      rawAvailableUntil: req.body?.availableUntil,
      scope: requestedScope,
      isPublished,
      isCreate: true,
    });

    const [createdQuiz] = await db
      .insert(quizzesTable)
      .values({
        title,
        courseId: resolvedCourseId,
        videoId: requestedScope === "lesson" ? resolvedVideoId : null,
        scope: requestedScope,
        description: `اختبار على: ${material.lesson} (${material.unit})`,
        category: quizCategory,
        stage: material.stage,
        stages: finalStages,
        durationMinutes: parseOptionalDurationMinutes(req.body?.durationMinutes),
        openHours,
        availableUntil,
        passingScore: Math.max(0, Math.min(100, Number(req.body?.passingScore ?? 60))),
        maxAttempts: Math.max(0, Math.min(20, Number(req.body?.maxAttempts ?? 3))),
        shuffleQuestions: req.body?.shuffleQuestions !== false,
        showExplanations: req.body?.showExplanations !== false,
        requiredProgress: requestedScope === "lesson" ? Math.max(0, Math.min(100, Number(req.body?.requiredProgress ?? 80))) : 0,
        questions: validQuestions,
        isPublished,
      })
      .returning();

    if (requestedScope === "lesson" && resolvedVideoId) {
      await db
        .update(quizzesTable)
        .set({ videoId: null })
        .where(and(eq(quizzesTable.videoId, resolvedVideoId), ne(quizzesTable.id, createdQuiz.id)));
      await db
        .update(videosTable)
        .set({ quizId: createdQuiz.id })
        .where(eq(videosTable.id, resolvedVideoId));
    }

    if (createdQuiz.isPublished) {
      try {
        const approvedStudents = await db.select().from(studentsTable).where(eq(studentsTable.status, "approved"));
        const recipients = approvedStudents.filter((student) =>
          canStudentAccessContent(student, createdQuiz.category, createdQuiz.stage, createdQuiz.stages, createdQuiz.courseId),
        );
        if (recipients.length > 0) {
          await db.insert(studentNotificationsTable).values(
            recipients.map((student) => ({
              studentId: student.id,
              type: "quiz",
              title: "اختبار جديد متاح لك",
              message: `${createdQuiz.title} جاهز الآن داخل منصة الاختبارات.`,
            })),
          );
        }
      } catch {}
    }

    res.status(201).json({ quiz: createdQuiz });
  } catch (error) {
    next(error);
  }
});

router.post("/admin/learning/kholasa/materials", requireAdmin, async (req, res, next) => {
  try {
    const {
      videoId,
      courseId,
      stage,
      stages,
      unit,
      lesson,
      lessonOrder,
      summaryData,
      mindmapTitle,
      mindmapImages,
      structuredSections,
      flashcards,
      audioUrl,
      pdfUrl,
      isPublished,
    } = req.body || {};

    if (!stage || !unit || !lesson) {
      res.status(400).json({ error: "المرحلة والوحدة والدرس حقول مطلوبة" });
      return;
    }

    const [created] = await db
      .insert(lessonKholasaMaterialsTable)
      .values({
        videoId: videoId ? Number(videoId) : null,
        courseId: courseId ? Number(courseId) : null,
        stage: String(stage).trim(),
        stages: Array.isArray(stages) ? stages : [String(stage).trim()],
        unit: String(unit).trim(),
        lesson: String(lesson).trim(),
        lessonOrder: Number(lessonOrder) || 0,
        summaryData: summaryData || {},
        mindmapTitle: mindmapTitle || lesson,
        mindmapImages: Array.isArray(mindmapImages) ? mindmapImages : [],
        structuredSections: Array.isArray(structuredSections) ? structuredSections : [],
        flashcards: Array.isArray(flashcards) ? flashcards : [],
        audioUrl: audioUrl || null,
        pdfUrl: pdfUrl || null,
        sourceKey: `admin:${Date.now()}:${randomBytes(4).toString("hex")}`,
        isPublished: isPublished !== false,
      })
      .returning();

    res.status(201).json({ material: created });
  } catch (error) {
    next(error);
  }
});

router.patch("/admin/learning/kholasa/materials/:id", requireAdmin, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "معرف غير صالح" });
      return;
    }

    const body = req.body || {};
    const patch: Record<string, unknown> = { updatedAt: new Date() };

    if (body.videoId !== undefined) patch.videoId = body.videoId ? Number(body.videoId) : null;
    if (body.courseId !== undefined) patch.courseId = body.courseId ? Number(body.courseId) : null;
    if (body.stage !== undefined) patch.stage = String(body.stage).trim();
    if (body.stages !== undefined) patch.stages = Array.isArray(body.stages) ? body.stages : [];
    if (body.unit !== undefined) patch.unit = String(body.unit).trim();
    if (body.lesson !== undefined) patch.lesson = String(body.lesson).trim();
    if (body.lessonOrder !== undefined) patch.lessonOrder = Number(body.lessonOrder) || 0;
    if (body.summaryData !== undefined) patch.summaryData = body.summaryData;
    if (body.mindmapTitle !== undefined) patch.mindmapTitle = body.mindmapTitle;
    if (body.mindmapImages !== undefined) patch.mindmapImages = Array.isArray(body.mindmapImages) ? body.mindmapImages : [];
    if (body.structuredSections !== undefined) patch.structuredSections = Array.isArray(body.structuredSections) ? body.structuredSections : [];
    if (body.flashcards !== undefined) patch.flashcards = Array.isArray(body.flashcards) ? body.flashcards : [];
    if (body.audioUrl !== undefined) patch.audioUrl = body.audioUrl || null;
    if (body.pdfUrl !== undefined) patch.pdfUrl = body.pdfUrl || null;
    if (body.isPublished !== undefined) patch.isPublished = Boolean(body.isPublished);

    const [updated] = await db
      .update(lessonKholasaMaterialsTable)
      .set(patch)
      .where(eq(lessonKholasaMaterialsTable.id, id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: "المادة غير موجودة" });
      return;
    }

    res.json({ material: updated });
  } catch (error) {
    next(error);
  }
});

router.delete("/admin/learning/kholasa/materials/:id", requireAdmin, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "معرف غير صالح" });
      return;
    }

    const [deleted] = await db
      .delete(lessonKholasaMaterialsTable)
      .where(eq(lessonKholasaMaterialsTable.id, id))
      .returning({ id: lessonKholasaMaterialsTable.id });

    if (!deleted) {
      res.status(404).json({ error: "المادة غير موجودة" });
      return;
    }

    res.json({ success: true, id: deleted.id });
  } catch (error) {
    next(error);
  }
});

router.post("/admin/learning/kholasa/upload-mindmap", requireAdmin, (req, res, next) => {
  mindmapUpload.single("image")(req, res, (err) => {
    if (err) {
      res.status(400).json({ error: err.message || "فشل رفع صورة الخريطة الذهنية" });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: "لم يتم اختيار ملف صورة" });
      return;
    }
    if (req.file.path) {
      generateWebpCopyAsync(req.file.path);
    }
    res.json({
      success: true,
      filename: req.file.filename,
      url: `/api/learning/kholasa/media/${req.file.filename}`,
    });
  });
});

export default router;

