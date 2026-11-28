import { Router, type IRouter } from "express";
import {
  coursesTable,
  db,
  learningFilesTable,
  studentNotificationsTable,
  studentsTable,
  videoFileAttachmentsTable,
  videoProgressTable,
  videosTable,
  lessonKholasaMaterialsTable,
} from "@workspace/db";
import { CreateVideoBody, UpdateVideoBody } from "@workspace/api-zod";
import { requireAdmin, requireSuperAdmin, isAdminRequest } from "../middleware/auth";
import { logAudit } from "./learning";
import { eq, asc, and, inArray, gte, ne, sql } from "drizzle-orm";
import fs from "fs";
import path from "path";
import { createHmac, timingSafeEqual } from "crypto";
import {
  canStudentAccessContent,
  canStudentAccessLearningMode,
  getApprovedStudent,
} from "../middleware/student-auth";
import { isAcceptedAcademicStage } from "../lib/academic-stages";
import { sendPushToStudents } from "../services/push-notifications";

const router: IRouter = Router();

// Stream token secret. Prefer a dedicated secret; fall back to ADMIN_PASSWORD
// only as a last resort and never allow the well-known default to sign tokens
// (otherwise anyone could forge a stream token). See audit fix #4.
const streamTokenSecret = (() => {
  const explicit = process.env.STREAM_TOKEN_SECRET?.trim();
  if (explicit) return explicit;
  const adminPass = process.env.ADMIN_PASSWORD?.trim();
  if (adminPass && adminPass !== "prof1234") return adminPass;
  throw new Error(
    "STREAM_TOKEN_SECRET is required (or a non-default ADMIN_PASSWORD) to sign video stream tokens.",
  );
})();
// Token TTL: 8 hours (long enough for full lesson viewing and study session without mid-playback expiry)
const STREAM_TOKEN_TTL_SECONDS = 60 * 60 * 8;
const VIDEO_CONTENT_TYPES: Record<string, string> = {
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".ogg": "video/ogg",
  ".ogv": "video/ogg",
  ".mov": "video/quicktime",
  ".avi": "video/x-msvideo",
  ".mkv": "video/x-matroska",
};

function createStreamToken(videoId: number): string {
  const expiresAt = Math.floor(Date.now() / 1000) + STREAM_TOKEN_TTL_SECONDS;
  const payload = `${videoId}.${expiresAt}`;
  const signature = createHmac("sha256", streamTokenSecret)
    .update(payload)
    .digest("base64url");
  return `${expiresAt}.${signature}`;
}

function isValidStreamToken(videoId: number, token: unknown): boolean {
  if (typeof token !== "string") return false;
  const [expiresRaw, suppliedSignature] = token.split(".");
  const expiresAt = Number(expiresRaw);
  if (!expiresRaw || !suppliedSignature || !Number.isSafeInteger(expiresAt))
    return false;
  if (expiresAt < Math.floor(Date.now() / 1000)) return false;

  const expectedSignature = createHmac("sha256", streamTokenSecret)
    .update(`${videoId}.${expiresAt}`)
    .digest("base64url");
  const supplied = Buffer.from(suppliedSignature);
  const expected = Buffer.from(expectedSignature);
  return (
    supplied.length === expected.length && timingSafeEqual(supplied, expected)
  );
}

function getProtectedStreamUrl(videoId: number): string {
  return `/api/videos/${videoId}/stream?token=${createStreamToken(videoId)}`;
}

function isGeneratedStreamUrl(value: string, videoId: number): boolean {
  return new RegExp(`^/api/videos/${videoId}/stream(?:\\?|$)`).test(value);
}

/**
 * Strip any server-generated stream token URLs so they are never persisted
 * to the database. If a stream URL is detected, return the raw /uploads/ path
 * extracted from the URL, or null if we can't recover it.
 */
function sanitizeYoutubeUrl(value: string, videoId?: number): string | null {
  // Reject self-referential /api/videos/ stream URLs for *any* video ID.
  if (/^\/api\/videos\/\d+\/stream/.test(value)) {
    // We can't recover the original /uploads path from the URL alone.
    return null;
  }
  return value;
}

function resolveUploadedVideoPath(filename: string): string | null {
  const safeName = path.basename(filename);
  const candidates = [
    path.join(process.cwd(), "public", "uploads", safeName),
    path.join(process.cwd(), "artifacts", "api-server", "public", "uploads", safeName),
  ];
  return candidates.find((candidate) => fs.existsSync(candidate)) ?? null;
}

// In-memory LRU-like caches to avoid repetitive disk stats and DB queries on streaming range requests
const videoCache = new Map<number, { video: typeof videosTable.$inferSelect; cachedAt: number }>();
const fileStatCache = new Map<string, { filePath: string; size: number; mtimeMs: number; cachedAt: number }>();

export function clearVideoCache(videoId?: number) {
  if (typeof videoId === "number") {
    videoCache.delete(videoId);
  } else {
    videoCache.clear();
  }
}

async function getCachedVideo(id: number): Promise<typeof videosTable.$inferSelect | null> {
  const cached = videoCache.get(id);
  if (cached && Date.now() - cached.cachedAt < 60_000) {
    return cached.video;
  }
  const [video] = await db
    .select()
    .from(videosTable)
    .where(eq(videosTable.id, id))
    .limit(1);
  if (video) {
    videoCache.set(id, { video, cachedAt: Date.now() });
  }
  return video ?? null;
}

function getCachedFileStat(filename: string): { filePath: string; size: number; mtimeMs: number } | null {
  const cached = fileStatCache.get(filename);
  if (cached && Date.now() - cached.cachedAt < 120_000) {
    return cached;
  }
  const filePath = resolveUploadedVideoPath(filename);
  if (!filePath) return null;
  const stat = fs.statSync(filePath);
  const data = { filePath, size: stat.size, mtimeMs: stat.mtimeMs, cachedAt: Date.now() };
  fileStatCache.set(filename, data);
  return data;
}

async function loadAttachmentMap(videoIds: number[]) {
  const map = new Map<number, Array<Record<string, unknown>>>();
  if (videoIds.length === 0) return map;
  const rows = await db
    .select({
      videoId: videoFileAttachmentsTable.videoId,
      order: videoFileAttachmentsTable.order,
      id: learningFilesTable.id,
      title: learningFilesTable.title,
      description: learningFilesTable.description,
      category: learningFilesTable.category,
      stage: learningFilesTable.stage,
      stages: learningFilesTable.stages,
      targetType: learningFilesTable.targetType,
      subject: learningFilesTable.subject,
      originalName: learningFilesTable.originalName,
      mimeType: learningFilesTable.mimeType,
      sizeBytes: learningFilesTable.sizeBytes,
      isPublished: learningFilesTable.isPublished,
    })
    .from(videoFileAttachmentsTable)
    .innerJoin(
      learningFilesTable,
      eq(videoFileAttachmentsTable.fileId, learningFilesTable.id),
    )
    .where(inArray(videoFileAttachmentsTable.videoId, videoIds))
    .orderBy(asc(videoFileAttachmentsTable.order));
  for (const row of rows)
    map.set(row.videoId, [...(map.get(row.videoId) ?? []), row]);
  return map;
}

async function syncVideoAttachments(videoId: number, fileIds: number[]) {
  const uniqueIds = Array.from(
    new Set(fileIds.filter((id) => Number.isInteger(id) && id > 0)),
  );
  await db
    .delete(videoFileAttachmentsTable)
    .where(eq(videoFileAttachmentsTable.videoId, videoId));
  if (uniqueIds.length)
    await db
      .insert(videoFileAttachmentsTable)
      .values(uniqueIds.map((fileId, order) => ({ videoId, fileId, order })));
}

function classifyVideoUnit(video: typeof videosTable.$inferSelect): { unitName: string; unitGroup: string; priority: number } {
  const cat = (video.category || "").toLowerCase();
  const title = (video.title || "").toLowerCase();

  if (cat.includes("c++") || cat.includes("cpp")) {
    if (title.includes("مصفوف") || title.includes("array") || title.includes("loop") || title.includes("while") || title.includes("foor")) {
      const p = video.id === 21 ? 1 : (title.includes("while") ? 2 : 5);
      return { unitName: "وحدة المصفوفات وحلقات التكرار (C++)", unitGroup: "cpp", priority: p };
    }
    if (title.includes("if") || title.includes("switch") || title.includes("شرط") || title.includes("operator")) {
      const p = video.id === 14 ? 1 : 3;
      return { unitName: "وحدة جمل الشروط والقرارات المنطقية (C++)", unitGroup: "cpp", priority: p };
    }
    const p = video.id === 10 ? 1 : 2;
    return { unitName: "وحدة أساسيات وهيكل لغة C++", unitGroup: "cpp", priority: p };
  }

  if (cat.includes("لغات") || cat.includes("languages")) {
    if (title.includes("unit 2") || title.includes("crypto") || title.includes("security") || title.includes("network")) {
      const p = video.id === 32 ? 1 : 3;
      return { unitName: "Unit 2: Network Security & Cryptography (Languages)", unitGroup: "ai", priority: p };
    }
    const p = video.id === 25 ? 1 : 3;
    return { unitName: "Unit 1: Artificial Intelligence & Tech (Languages)", unitGroup: "baccalaureate", priority: p };
  }

  if (cat.includes("بكالوريا")) {
    if (title.includes("تقييم") || title.includes("مراجعة") || title.includes("امتحان")) {
      const p = video.id === 40 ? 1 : 3;
      return { unitName: "وحدة المراجعات الشاملة وحل التقييمات", unitGroup: "baccalaureate", priority: p };
    }
    if (title.includes("الثانية") || title.includes("التانية") || title.includes("تشفير") || title.includes("مخاطر") || title.includes("أمن")) {
      const p = video.id === 35 ? 1 : 3;
      return { unitName: "الوحدة الثانية: الأمن السيبراني والتشفير", unitGroup: "ai", priority: p };
    }
    const p = video.id === 24 ? 1 : 3;
    return { unitName: "الوحدة الأولى: تكنولوجيا المعلومات والذكاء الاصطناعي", unitGroup: "baccalaureate", priority: p };
  }

  if (cat.includes("logic") || title.includes("logic") || title.includes("number system")) {
    const p = video.id === 16 ? 1 : 3;
    return { unitName: "وحدة التصميم المنطقي والأنظمة العددية", unitGroup: "problem_solving", priority: p };
  }

  if (cat.includes("oop") || title.includes("oop")) {
    return { unitName: "وحدة البرمجة كائنية التوجه (OOP)", unitGroup: "problem_solving", priority: 1 };
  }

  if (cat.includes("script") || cat.includes("web")) {
    return { unitName: "وحدة تطوير تطبيقات الويب وجافاسكريبت", unitGroup: "cpp", priority: 1 };
  }

  return { unitName: video.category, unitGroup: "baccalaureate", priority: 1 };
}

// Public showcase endpoint for featured videos on the home page gallery (strictly 1 lesson per unit)
router.get("/videos/featured", async (_req, res, next) => {
  try {
    const publishedVideos = await db
      .select()
      .from(videosTable)
      .where(eq(videosTable.isPublished, true))
      .orderBy(asc(videosTable.order), asc(videosTable.id));

    // Group all published videos by unit and pick strictly ONE representative lesson per unit
    const unitMap = new Map<string, { video: typeof videosTable.$inferSelect; unitName: string; unitGroup: string; priority: number }>();

    for (const video of publishedVideos) {
      const { unitName, unitGroup, priority } = classifyVideoUnit(video);
      const existing = unitMap.get(unitName);
      if (!existing || priority < existing.priority) {
        unitMap.set(unitName, { video, unitName, unitGroup, priority });
      }
    }

    const featured = Array.from(unitMap.values()).map(({ video, unitName, unitGroup }) => {
      const isVideoFile = video.youtubeUrl.startsWith("/uploads/") || video.youtubeUrl.endsWith(".mp4");
      const streamUrl = isVideoFile
        ? getProtectedStreamUrl(video.id)
        : video.youtubeUrl;

      let thumb = video.thumbnailUrl;
      if (!thumb && video.youtubeUrl && !video.youtubeUrl.startsWith("/uploads/")) {
        const match = video.youtubeUrl.match(/(?:youtube\.com\/(?:watch\?v=|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
        if (match?.[1]) {
          thumb = `https://img.youtube.com/vi/${match[1]}/hqdefault.jpg`;
        }
      }

      return {
        id: video.id,
        title: video.title,
        unitName,
        category: unitGroup,
        categoryLabel: video.category,
        stage: video.stage,
        stages: video.stages,
        subject: video.subject,
        description: video.description,
        thumbnailUrl: thumb || "/dr-mahmoud-hero-classroom.webp",
        videoUrl: streamUrl,
        isVideoFile,
        durationText: video.durationText || "15 دقيقة",
        level: video.level || "تأسيس",
      };
    });

    res.json(featured);
  } catch (error) {
    next(error);
  }
});

// List all videos and playlists with gating logic
router.get("/videos", async (req, res, next) => {
  try {
    const [videos, courses] = await Promise.all([
      db.select().from(videosTable).orderBy(asc(videosTable.order)),
      db.select({ id: coursesTable.id, isPublished: coursesTable.isPublished, stages: coursesTable.stages, category: coursesTable.category }).from(coursesTable),
    ]);
    const attachmentMap = await loadAttachmentMap(
      videos.map((video) => video.id),
    );

    const isAdmin = isAdminRequest(req);

    if (isAdmin) {
      // Admins see access keys, but local file paths are still replaced with
      // short-lived stream URLs so uploads never need to be publicly served.
      res.json(
        videos.map((video) => ({
          ...video,
          attachments: attachmentMap.get(video.id) ?? [],
          youtubeUrl: video.youtubeUrl.startsWith("/uploads/")
            ? getProtectedStreamUrl(video.id)
            : video.youtubeUrl,
        })),
      );
      return;
    }

    const approvedStudent = await getApprovedStudent(req);
    if (!approvedStudent) {
      res
        .status(401)
        .json({ error: "Student approval and login are required" });
      return;
    }
    const courseMap = new Map(courses.map((course) => [course.id, course]));
    const publishedCourseIds = new Set(courses.filter((course) => course.isPublished).map((course) => course.id));
    const allowedVideos = videos.filter((video) => {
      const course = video.courseId ? courseMap.get(video.courseId) : null;
      if (video.courseId && (!course || !course.isPublished)) {
        return false;
      }
      if (!video.isPublished) return false;

      const effectiveStages = video.stages?.length
        ? video.stages
        : (course?.stages?.length ? course.stages : (video.stage ? [video.stage] : []));
      const effectiveCategory = video.category || course?.category || "";

      return (
        canStudentAccessContent(
          approvedStudent,
          effectiveCategory,
          video.stage,
          effectiveStages,
          video.courseId,
        ) &&
        canStudentAccessLearningMode(approvedStudent, video.learningMode)
      );
    });

    // 1. Group videos by category to find the first video of each category
    const videosByCategory: Record<string, typeof videos> = {};
    for (const v of allowedVideos) {
      if (!videosByCategory[v.category]) {
        videosByCategory[v.category] = [];
      }
      videosByCategory[v.category].push(v);
    }

    // 2. Determine the first video ID for each category (lowest order, then lowest id)
    const firstVideoIds = new Set<number>();
    for (const cat in videosByCategory) {
      const list = videosByCategory[cat];
      list.sort((a, b) => {
        if (a.order !== b.order) return a.order - b.order;
        return a.id - b.id;
      });
      if (list.length > 0) {
        firstVideoIds.add(list[0].id);
      }
    }

    // Populate free preview IDs (1 free preview for university, 2 for school) matching /stream enforcement
    const isUnpaidStudent = approvedStudent.status !== "approved" || approvedStudent.paymentStatus !== "paid";
    const maxAllowedFreeVideos = approvedStudent.educationSystem === "university" ? 1 : 2;
    const freePreviewIds = new Set<number>();
    {
      const videosByCourse: Record<string, typeof videos> = {};
      for (const v of allowedVideos) {
        const key = String(v.courseId ?? v.category);
        if (!videosByCourse[key]) videosByCourse[key] = [];
        videosByCourse[key].push(v);
      }
      for (const key in videosByCourse) {
        const list = videosByCourse[key];
        list.sort((a, b) => {
          if (a.order !== b.order) return a.order - b.order;
          return a.id - b.id;
        });
        for (let i = 0; i < Math.min(maxAllowedFreeVideos, list.length); i++) {
          freePreviewIds.add(list[i].id);
        }
      }
    }

    // 3. Parse student's unlocked keys from x-unlock-keys header
    const unlockKeysHeader = (
      (req.headers["x-unlock-keys"] as string) || ""
    ).toLowerCase();
    const studentKeys = unlockKeysHeader
      .split(/[\s,]+/)
      .map((k) => k.trim())
      .filter(Boolean);

    // 4. Load student view counts for view-limit display
    const studentProgress = await db
      .select({
        videoId: videoProgressTable.videoId,
        viewCount: videoProgressTable.viewCount,
      })
      .from(videoProgressTable)
      .where(eq(videoProgressTable.studentId, approvedStudent.id));
    const viewCountMap = new Map(studentProgress.map((r) => [r.videoId, r.viewCount]));

    // 5. Return masked videos to the student
    const studentVideos = allowedVideos.map((v) => {
      const isFirstVideo = firstVideoIds.has(v.id);
      const isPreviewVideo = freePreviewIds.has(v.id);
      const isUnlocked =
        !v.isProtected ||
        isFirstVideo ||
        isPreviewVideo ||
        (v.accessKey && studentKeys.includes(v.accessKey.toLowerCase().trim()));

      // Payment gating: unpaid students only get 2 free preview videos (videos #1 and #2 of each course)
      const paymentLocked = isUnpaidStudent && !freePreviewIds.has(v.id);

      const isLocalFile = v.youtubeUrl.startsWith("/uploads/");
      const videoSrcUrl = (!paymentLocked && isUnlocked)
        ? isLocalFile
          ? getProtectedStreamUrl(v.id)
          : v.youtubeUrl
        : "locked";

      return {
        id: v.id,
        courseId: v.courseId,
        category: v.category,
        stage: v.stage,
        stages: v.stages,
        subject: v.subject,
        learningMode: v.learningMode,
        tags: v.tags,
        title: v.title,
        description: v.description,
        youtubeUrl: videoSrcUrl,
        type: v.type,
        order: v.order,
        isProtected: v.isProtected,
        isPublished: v.isPublished,
        accessKey: null, // Never leak access key to clients!
        durationText: v.durationText,
        lessonsCount: v.lessonsCount,
        level: v.level,
        pdfFileId: v.pdfFileId,
        attachments: (attachmentMap.get(v.id) ?? []).filter(
          (attachment) =>
            attachment.isPublished &&
            (attachment.targetType === "videos" || canStudentAccessContent(
              approvedStudent,
              String(attachment.category),
              attachment.stage ? String(attachment.stage) : null,
              Array.isArray(attachment.stages) ? attachment.stages.map(String) : undefined,
            )),
        ),
        thumbnailUrl: v.thumbnailUrl,
        quizId: v.quizId,
        maxViews: v.maxViews,
        viewCount: viewCountMap.get(v.id) ?? 0,
        paymentLocked,
        createdAt: v.createdAt,
      };
    });

    res.json(studentVideos);
  } catch (error) {
    next(error);
  }
});

// Refresh an expiring local-video URL after re-checking the current account,
// course, payment and unlock entitlements. The signed URL itself remains short-lived.
router.get("/videos/:id/stream-url", async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "Invalid video id" });
      return;
    }
    const [video] = await db.select().from(videosTable).where(eq(videosTable.id, id)).limit(1);
    if (!video || !video.youtubeUrl.startsWith("/uploads/")) {
      res.status(404).json({ error: "Video entry not found" });
      return;
    }

    if (!isAdminRequest(req)) {
      const student = await getApprovedStudent(req);
      if (!student) {
        res.status(401).json({ error: "Student approval and login are required" });
        return;
      }
      if (!video.isPublished ||
          !canStudentAccessContent(student, video.category, video.stage, video.stages, video.courseId) ||
          !canStudentAccessLearningMode(student, video.learningMode)) {
        res.status(403).json({ error: "الفيديو مش ضمن الكورس المسجل ليك" });
        return;
      }
      if (video.courseId) {
        const [course] = await db.select({ isPublished: coursesTable.isPublished })
          .from(coursesTable).where(eq(coursesTable.id, video.courseId)).limit(1);
        if (!course?.isPublished) {
          res.status(403).json({ error: "الكورس غير منشور حاليًا" });
          return;
        }
      }

      const courseKey = video.courseId ? eq(videosTable.courseId, video.courseId) : eq(videosTable.category, video.category);
      const firstTwoVideos = await db.select({ id: videosTable.id }).from(videosTable)
        .where(and(courseKey, eq(videosTable.isPublished, true)))
        .orderBy(asc(videosTable.order), asc(videosTable.id)).limit(2);
      const isPreviewVideo = firstTwoVideos.some((row) => row.id === video.id);
      const suppliedKeys = String(req.headers["x-unlock-keys"] ?? "").toLowerCase()
        .split(/[\s,]+/).map((key) => key.trim()).filter(Boolean);
      const unlocked = !video.isProtected || isPreviewVideo ||
        Boolean(video.accessKey && suppliedKeys.includes(video.accessKey.toLowerCase().trim()));
      if (!unlocked) {
        res.status(403).json({ error: "This content is protected and locked." });
        return;
      }

      if (student.status !== "approved" || student.paymentStatus !== "paid") {
        const maxFree = 2;
        const courseKey = video.courseId ? eq(videosTable.courseId, video.courseId) : eq(videosTable.category, video.category);
        const courseVideos = await db.select({ id: videosTable.id }).from(videosTable)
          .where(and(courseKey, eq(videosTable.isPublished, true)))
          .orderBy(asc(videosTable.order), asc(videosTable.id));
        if (courseVideos.findIndex((entry) => entry.id === video.id) >= maxFree) {
          res.status(403).json({ error: "يلزم تأكيد الدفع لفتح هذا الفيديو. متاح فقط أول فيديوهين للمعاينة المجانية.", code: "PAYMENT_REQUIRED" });
          return;
        }
      }
    }

    res.setHeader("Cache-Control", "no-store");
    res.json({ url: getProtectedStreamUrl(video.id) });
  } catch (error) {
    next(error);
  }
});

// Create video (Admin only)
router.post("/videos", requireAdmin, async (req, res, next) => {
  try {
    const validated = CreateVideoBody.parse(req.body);
    if (!validated.courseId) {
      res.status(400).json({ error: "اختيار الكورس مطلوب" });
      return;
    }
    let stages = Array.from(
      new Set(
        (validated.stages ?? (validated.stage ? [validated.stage] : []))
          .map((value) => String(value).trim())
          .filter((value) => isAcceptedAcademicStage(value)),
      ),
    ).slice(0, 10);

    const [selectedCourse] = validated.courseId
      ? await db
        .select()
        .from(coursesTable)
        .where(eq(coursesTable.id, validated.courseId))
        .limit(1)
      : [];
    if (validated.courseId && !selectedCourse) {
      res.status(400).json({ error: "الكورس المختار غير موجود" });
      return;
    }

    // Auto-fallback: if course exists, use course's stages if video stages are empty or mismatch
    if (selectedCourse) {
      const courseStages = selectedCourse.stages?.length
        ? selectedCourse.stages
        : [];
      if (stages.length === 0 && courseStages.length > 0) {
        stages = courseStages;
      }
    }

    if (stages.length === 0) {
      res.status(400).json({ error: "اختار مرحلة دراسية واحدة على الأقل" });
      return;
    }

    const targetCourseId = selectedCourse?.id ?? validated.courseId ?? null;
    const targetCategory = selectedCourse?.title ?? validated.category;
    const courseKey = targetCourseId
      ? eq(videosTable.courseId, targetCourseId)
      : eq(videosTable.category, targetCategory);

    // Calculate order if missing or <= 0 (الرقم اللي عليه الدور)
    let targetOrder = validated.order;
    if (!targetOrder || targetOrder <= 0) {
      const existingVideos = await db
        .select({ order: videosTable.order })
        .from(videosTable)
        .where(courseKey);
      const maxOrder = existingVideos.reduce(
        (max, v) => Math.max(max, Number(v.order) || 0),
        0,
      );
      targetOrder = maxOrder + 1;
    }

    // If order already exists in this course, shift subsequent videos (+1)
    const conflict = await db
      .select({ id: videosTable.id })
      .from(videosTable)
      .where(and(courseKey, eq(videosTable.order, targetOrder)))
      .limit(1);

    if (conflict.length > 0) {
      await db
        .update(videosTable)
        .set({
          order: sql`${videosTable.order} + 1`,
        })
        .where(and(courseKey, gte(videosTable.order, targetOrder)));
    }
    videoCache.clear();

    const [inserted] = await db
      .insert(videosTable)
      .values({
        courseId: targetCourseId,
        category: targetCategory,
        stage: stages[0] ?? null,
        stages,
        subject: validated.subject ?? null,
        learningMode: validated.learningMode ?? "online",
        tags: validated.tags ?? [],
        title: validated.title,
        description: validated.description ?? null,
        youtubeUrl: sanitizeYoutubeUrl(validated.youtubeUrl) ?? validated.youtubeUrl,
        thumbnailUrl: validated.thumbnailUrl ?? null,
        type: validated.type,
        order: targetOrder,
        isProtected: validated.isProtected ?? false,
        isPublished: validated.isPublished ?? true,
        accessKey: validated.accessKey ?? null,
        durationText: validated.durationText ?? null,
        lessonsCount: validated.lessonsCount ?? null,
        level: validated.level ?? null,
        pdfFileId: validated.pdfFileId ?? null,
        quizId: validated.quizId ?? null,
        unit: req.body.unit ? String(req.body.unit).trim() : ((validated as any).unit ?? null),
        lesson: req.body.lesson ? String(req.body.lesson).trim() : ((validated as any).lesson ?? null),
      })
      .returning();

    const attachmentIds =
      validated.attachmentFileIds ??
      (validated.pdfFileId ? [validated.pdfFileId] : []);
    await syncVideoAttachments(inserted.id, attachmentIds);

    const createdUnit = inserted.unit;
    const createdLesson = inserted.lesson;
    if (createdUnit && createdLesson) {
      const stageCond = inserted.stage ? eq(lessonKholasaMaterialsTable.stage, inserted.stage) : undefined;
      const conds = [
        eq(lessonKholasaMaterialsTable.unit, createdUnit),
        eq(lessonKholasaMaterialsTable.lesson, createdLesson),
      ];
      if (stageCond) conds.push(stageCond);
      await db.update(lessonKholasaMaterialsTable).set({ videoId: inserted.id }).where(and(...conds));
    }

    if (inserted.isPublished) {
      const approvedStudents = await db
        .select()
        .from(studentsTable)
        .where(eq(studentsTable.status, "approved"));
      const recipients = approvedStudents.filter((student) =>
        canStudentAccessContent(
          student,
          inserted.category,
          inserted.stage,
          inserted.stages,
          inserted.courseId,
        ) && canStudentAccessLearningMode(student, inserted.learningMode),
      );
      if (recipients.length > 0) {
        await db.insert(studentNotificationsTable).values(
          recipients.map((student) => ({
            studentId: student.id,
            type: "lesson",
            title: "درس جديد اتضاف لك",
            message: `${inserted.title} متاح دلوقتي في كورس ${inserted.category}.`,
          })),
        );
        void sendPushToStudents(
          recipients.map((s) => s.id),
          {
            title: "محاضرة جديدة متاحة لك 🎬",
            body: `${inserted.title} - كورس ${inserted.category}`,
            url: "/platform",
            tag: `lesson-${inserted.id}`,
          }
        );
      }
    }

    res.status(201).json({
      ...inserted,
      attachments:
        (await loadAttachmentMap([inserted.id])).get(inserted.id) ?? [],
    });
  } catch (error) {
    next(error);
  }
});

// Update video (Admin only)
router.put("/videos/:id", requireAdmin, async (req, res, next) => {
  try {
    const id = parseInt(req.params.id as string, 10);
    const validated = UpdateVideoBody.parse(req.body);
    const [currentVideo] = await db.select().from(videosTable).where(eq(videosTable.id, id)).limit(1);
    const stages =
      validated.stages !== undefined
        ? Array.from(
          new Set(
            validated.stages
              .map((value) => String(value).trim())
              .filter((value) => isAcceptedAcademicStage(value)),
          ),
        ).slice(0, 10)
        : undefined;
    if (stages !== undefined && stages.length === 0) {
      res.status(400).json({ error: "اختار مرحلة دراسية واحدة على الأقل" });
      return;
    }
    const [selectedCourse] = validated.courseId
      ? await db
        .select()
        .from(coursesTable)
        .where(eq(coursesTable.id, validated.courseId))
        .limit(1)
      : [];
    if (validated.courseId && !selectedCourse) {
      res.status(400).json({ error: "الكورس المختار غير موجود" });
      return;
    }

    if (validated.order !== undefined && validated.order > 0 && currentVideo) {
      if (validated.order !== currentVideo.order) {
        const targetCourseId =
          validated.courseId !== undefined
            ? validated.courseId
            : currentVideo.courseId;
        const targetCategory = selectedCourse
          ? selectedCourse.title
          : (validated.category ?? currentVideo.category);
        const courseKey = targetCourseId
          ? eq(videosTable.courseId, targetCourseId)
          : eq(videosTable.category, targetCategory);

        const conflict = await db
          .select({ id: videosTable.id })
          .from(videosTable)
          .where(
            and(
              courseKey,
              eq(videosTable.order, validated.order),
              ne(videosTable.id, id),
            ),
          )
          .limit(1);

        if (conflict.length > 0) {
          await db
            .update(videosTable)
            .set({
              order: sql`${videosTable.order} + 1`,
            })
            .where(
              and(
                courseKey,
                gte(videosTable.order, validated.order),
                ne(videosTable.id, id),
              ),
            );
        }
        videoCache.clear();
      }
    }

    const [updated] = await db
      .update(videosTable)
      .set({
        ...(validated.courseId !== undefined && {
          courseId: validated.courseId,
          ...(selectedCourse ? { category: selectedCourse.title } : {}),
        }),
        ...(validated.category !== undefined &&
          validated.courseId === undefined && { category: validated.category }),
        ...(stages !== undefined && { stages, stage: stages[0] ?? null }),
        ...(stages === undefined &&
          validated.stage !== undefined && { stage: validated.stage }),
        ...(validated.subject !== undefined && { subject: validated.subject }),
        ...(validated.learningMode !== undefined && {
          learningMode: validated.learningMode,
        }),
        ...(validated.tags !== undefined && { tags: validated.tags }),
        ...(validated.title !== undefined && { title: validated.title }),
        ...(validated.description !== undefined && {
          description: validated.description,
        }),
        ...(validated.youtubeUrl !== undefined &&
          sanitizeYoutubeUrl(validated.youtubeUrl) !== null &&
          !isGeneratedStreamUrl(validated.youtubeUrl, id) && {
          youtubeUrl: sanitizeYoutubeUrl(validated.youtubeUrl)!,
        }),
        ...(validated.thumbnailUrl !== undefined && {
          thumbnailUrl: validated.thumbnailUrl,
        }),
        ...(validated.type !== undefined && { type: validated.type }),
        ...(validated.order !== undefined && { order: validated.order }),
        ...(validated.isProtected !== undefined && {
          isProtected: validated.isProtected,
        }),
        ...(validated.isPublished !== undefined && {
          isPublished: validated.isPublished,
        }),
        ...(validated.accessKey !== undefined && {
          accessKey: validated.accessKey,
        }),
        ...(validated.durationText !== undefined && {
          durationText: validated.durationText,
        }),
        ...(validated.lessonsCount !== undefined && {
          lessonsCount: validated.lessonsCount,
        }),
        ...(validated.level !== undefined && { level: validated.level }),
        ...(validated.pdfFileId !== undefined && {
          pdfFileId: validated.pdfFileId,
        }),
        ...(validated.quizId !== undefined && { quizId: validated.quizId }),
        ...(req.body.unit !== undefined && {
          unit: req.body.unit ? String(req.body.unit).trim() : null,
        }),
        ...(req.body.lesson !== undefined && {
          lesson: req.body.lesson ? String(req.body.lesson).trim() : null,
        }),
      })
      .where(eq(videosTable.id, id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: "Video entry not found" });
      return;
    }

    if (
      validated.attachmentFileIds !== undefined ||
      validated.pdfFileId !== undefined
    ) {
      const attachmentIds =
        validated.attachmentFileIds ??
        (validated.pdfFileId ? [validated.pdfFileId] : []);
      await syncVideoAttachments(updated.id, attachmentIds);
    }

    const finalUnit = req.body.unit !== undefined ? (req.body.unit ? String(req.body.unit).trim() : null) : updated.unit;
    const finalLesson = req.body.lesson !== undefined ? (req.body.lesson ? String(req.body.lesson).trim() : null) : updated.lesson;
    if (finalUnit && finalLesson) {
      const stageCond = updated.stage ? eq(lessonKholasaMaterialsTable.stage, updated.stage) : undefined;
      const conds = [
        eq(lessonKholasaMaterialsTable.unit, finalUnit),
        eq(lessonKholasaMaterialsTable.lesson, finalLesson),
      ];
      if (stageCond) conds.push(stageCond);
      await db.update(lessonKholasaMaterialsTable).set({ videoId: id }).where(and(...conds));
    }

    if (currentVideo && !currentVideo.isPublished && updated.isPublished) {
      const approvedStudents = await db.select().from(studentsTable).where(eq(studentsTable.status, "approved"));
      const recipients = approvedStudents.filter((student) =>
        canStudentAccessContent(student, updated.category, updated.stage, updated.stages, updated.courseId) &&
        canStudentAccessLearningMode(student, updated.learningMode));
      if (recipients.length) {
        await db.insert(studentNotificationsTable).values(recipients.map((student) => ({
          studentId: student.id,
          type: "lesson",
          title: "درس جديد اتضاف لك",
          message: `${updated.title} متاح دلوقتي في كورس ${updated.category}.`,
        })));
        void sendPushToStudents(
          recipients.map((s) => s.id),
          {
            title: "محاضرة جديدة متاحة لك 🎬",
            body: `${updated.title} - كورس ${updated.category}`,
            url: "/platform",
            tag: `lesson-${updated.id}`,
          }
        );
      }
    }

    res.json({
      ...updated,
      attachments:
        (await loadAttachmentMap([updated.id])).get(updated.id) ?? [],
    });
  } catch (error) {
    next(error);
  }
});

// Delete video (Super Admin only)
router.delete("/videos/:id", requireSuperAdmin, async (req, res, next) => {
  try {
    const id = parseInt(req.params.id as string, 10);
    const [deleted] = await db
      .delete(videosTable)
      .where(eq(videosTable.id, id))
      .returning();

    if (!deleted) {
      res.status(404).json({ error: "الفيديو غير موجود" });
      return;
    }

    videoCache.delete(id);
    await logAudit(req, "DELETE_VIDEO", "video", String(id), `حذف فيديو / درس: ${deleted.title}`);

    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

// Stream locally uploaded video files securely using Range Requests
router.get("/videos/:id/stream", async (req, res, next) => {
  try {
    const id = parseInt(req.params.id as string, 10);
    const video = await getCachedVideo(id);

    if (!video) {
      res.status(404).json({ error: "Video entry not found" });
      return;
    }

    const isAdmin = isAdminRequest(req);
    const hasValidToken = isValidStreamToken(video.id, req.query.token);

    // Fast-path: short-lived HMAC signed stream tokens are cryptographically verified and pre-authorized
    let approvedStudent: Awaited<ReturnType<typeof getApprovedStudent>> = null;
    if (!hasValidToken && !isAdmin) {
      approvedStudent = await getApprovedStudent(req);
      if (!approvedStudent) {
        res
          .status(401)
          .json({ error: "Student approval and login are required" });
        return;
      }

      const firstVideo = await db
        .select({ id: videosTable.id })
        .from(videosTable)
        .where(eq(videosTable.category, video.category))
        .orderBy(asc(videosTable.order), asc(videosTable.id))
        .limit(1)
        .then((rows) => rows[0]);
      const isFirstVideo = firstVideo?.id === video.id;
      const keysHeader = (
        (req.headers["x-unlock-keys"] as string) || ""
      ).toLowerCase();
      const studentKeys = keysHeader
        .split(/[\s,]+/)
        .map((k) => k.trim())
        .filter(Boolean);

      const isUnlocked =
        !video.isProtected ||
        isFirstVideo ||
        (video.accessKey &&
          studentKeys.includes(video.accessKey.toLowerCase().trim()));

      if (approvedStudent && video.courseId) {
        const course = await db.select({ isPublished: coursesTable.isPublished }).from(coursesTable).where(eq(coursesTable.id, video.courseId)).then((rows) => rows[0]);
        if (!course?.isPublished) {
          res.status(403).json({ error: "الكورس غير منشور حاليًا" });
          return;
        }
      }
      if (
        approvedStudent &&
        (!video.isPublished ||
          !canStudentAccessContent(
            approvedStudent,
            video.category,
            video.stage,
            video.stages,
            video.courseId,
          ) ||
          !canStudentAccessLearningMode(approvedStudent, video.learningMode))
      ) {
        res.status(403).json({ error: "الفيديو مش ضمن الكورس المسجل ليك" });
        return;
      }

      if (!isUnlocked) {
        res.status(403).json({ error: "This content is protected and locked." });
        return;
      }

      // ── Payment gating on stream ──
      if (approvedStudent && (approvedStudent.status !== "approved" || approvedStudent.paymentStatus !== "paid")) {
        const maxAllowedFreeVideos = approvedStudent.educationSystem === "university" ? 1 : 2;
        const courseKey = video.courseId ? eq(videosTable.courseId, video.courseId) : eq(videosTable.category, video.category);
        const courseVideos = await db
          .select({ id: videosTable.id, order: videosTable.order })
          .from(videosTable)
          .where(and(courseKey, eq(videosTable.isPublished, true)))
          .orderBy(asc(videosTable.order), asc(videosTable.id));
        const videoIndex = courseVideos.findIndex((v) => v.id === video.id);
        if (videoIndex === -1 || videoIndex >= maxAllowedFreeVideos) {
          res.status(403).json({
            error: "ادفع رسوم الاشتراك لمشاهدة باقي المحاضرات. يُسمح بمحاضرات المعاينة المجانية فقط.",
            code: "PAYMENT_REQUIRED",
          });
          return;
        }
      }
    }

    if (!video.youtubeUrl.startsWith("/uploads/")) {
      if (video.youtubeUrl.startsWith("http://") || video.youtubeUrl.startsWith("https://")) {
        return res.redirect(302, video.youtubeUrl);
      }
      res.status(400).json({ error: "This video is not locally hosted" });
      return;
    }

    // ── Video view-count enforcement ──
    if (approvedStudent && video.maxViews && video.maxViews > 0) {
      const range = req.headers.range;
      const isNewPlaySession = !range || range.startsWith("bytes=0-");
      if (isNewPlaySession) {
        const [progressRow] = await db
          .select()
          .from(videoProgressTable)
          .where(
            and(
              eq(videoProgressTable.studentId, approvedStudent.id),
              eq(videoProgressTable.videoId, video.id),
            ),
          )
          .limit(1);
        const currentViews = progressRow?.viewCount ?? 0;

        if (currentViews >= video.maxViews) {
          res.status(403).json({
            error: "استنفدت عدد المشاهدات المتاحة لهذا الفيديو",
            code: "VIEW_LIMIT_REACHED",
            viewCount: currentViews,
            maxViews: video.maxViews,
          });
          return;
        }

        const lastUpdatedMs = progressRow?.updatedAt ? new Date(progressRow.updatedAt).getTime() : 0;
        const nowMs = Date.now();
        const debounceWindowMs = 15 * 60 * 1000;
        const shouldIncrement = !progressRow || (nowMs - lastUpdatedMs > debounceWindowMs);

        if (shouldIncrement) {
          await db
            .insert(videoProgressTable)
            .values({
              studentId: approvedStudent.id,
              videoId: video.id,
              viewCount: 1,
              updatedAt: new Date(),
            })
            .onConflictDoUpdate({
              target: [videoProgressTable.studentId, videoProgressTable.videoId],
              set: {
                viewCount: (progressRow?.viewCount ?? 0) + 1,
                updatedAt: new Date(),
              },
            });
        }
      }
    }

    const filename = path.basename(video.youtubeUrl.replace("/uploads/", ""));
    const fileStat = getCachedFileStat(filename);

    if (!fileStat) {
      res.status(404).json({ error: "Video file not found on disk" });
      return;
    }

    const { filePath, size: fileSize, mtimeMs } = fileStat;
    const range = req.headers.range;

    const etag = `"${fileSize.toString(16)}-${Math.floor(mtimeMs).toString(16)}"`;
    const lastModified = new Date(mtimeMs).toUTCString();

    // 304 Not Modified is ONLY valid for full non-range GET requests (RFC 7233)
    const ifNoneMatch = req.headers["if-none-match"];
    if (!range && ifNoneMatch && (ifNoneMatch === etag || ifNoneMatch === `W/${etag}`)) {
      res.status(304).end();
      return;
    }

    const contentType =
      VIDEO_CONTENT_TYPES[path.extname(filename).toLowerCase()] ||
      "video/mp4";
    const cacheControl = "private, max-age=86400, stale-while-revalidate=3600";

    if (range) {
      const match = range.match(/^bytes=(\d*)-(\d*)$/);
      if (!match) {
        res
          .status(416)
          .setHeader("Content-Range", `bytes */${fileSize}`)
          .send("Requested range not satisfiable");
        return;
      }

      let start: number;
      let end: number;

      const rawStart = match[1];
      const rawEnd = match[2];

      if (rawStart === "" && rawEnd !== "") {
        // Suffix byte range (used by iOS/Safari to read MP4 moov atom at end of file): bytes=-500000
        const suffixLength = parseInt(rawEnd, 10);
        if (isNaN(suffixLength) || suffixLength <= 0) {
          res.status(416).setHeader("Content-Range", `bytes */${fileSize}`).end();
          return;
        }
        start = Math.max(0, fileSize - suffixLength);
        end = fileSize - 1;
      } else if (rawStart !== "" && rawEnd === "") {
        // Open-ended range: bytes=1000-
        // Stream seamlessly to the end of file so the browser buffer does not starve after 10s
        start = parseInt(rawStart, 10);
        if (isNaN(start) || start >= fileSize || start < 0) {
          res.status(416).setHeader("Content-Range", `bytes */${fileSize}`).end();
          return;
        }
        end = fileSize - 1;
      } else if (rawStart !== "" && rawEnd !== "") {
        // Explicit range: bytes=0-1000
        start = parseInt(rawStart, 10);
        const requestedEnd = parseInt(rawEnd, 10);
        if (isNaN(start) || isNaN(requestedEnd) || start > requestedEnd || start >= fileSize || start < 0) {
          res.status(416).setHeader("Content-Range", `bytes */${fileSize}`).end();
          return;
        }
        end = Math.min(requestedEnd, fileSize - 1);
      } else {
        res.status(416).setHeader("Content-Range", `bytes */${fileSize}`).end();
        return;
      }

      const chunksize = end - start + 1;
      const file = fs.createReadStream(filePath, { start, end });
      const head = {
        "Content-Range": `bytes ${start}-${end}/${fileSize}`,
        "Accept-Ranges": "bytes",
        "Content-Length": chunksize,
        "Content-Type": contentType,
        "Cache-Control": cacheControl,
        "ETag": etag,
        "Last-Modified": lastModified,
      };

      res.writeHead(206, head);
      file.pipe(res);
      const cleanup = () => { file.destroy(); };
      req.on("close", cleanup);
      res.on("close", cleanup);
    } else {
      const head = {
        "Content-Length": fileSize,
        "Content-Type": contentType,
        "Accept-Ranges": "bytes",
        "Cache-Control": cacheControl,
        "ETag": etag,
        "Last-Modified": lastModified,
      };
      res.writeHead(200, head);
      const file = fs.createReadStream(filePath);
      file.pipe(res);
      const cleanup = () => { file.destroy(); };
      req.on("close", cleanup);
      res.on("close", cleanup);
    }
  } catch (error) {
    next(error);
  }
});

export default router;
