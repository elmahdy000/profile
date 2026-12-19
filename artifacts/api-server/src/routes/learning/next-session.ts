import { Router, type IRouter } from "express";
import fs from "fs";
import path from "path";
import { randomBytes } from "crypto";
import multer from "multer";
import { eq, sql } from "drizzle-orm";
import {
  db,
  pool,
  studentsTable,
  studentNotificationsTable,
  siteSettingsTable,
} from "@workspace/db";
import { requireAdmin, getAdminIdentity, isAdminRequest } from "../../middleware/auth";
import { requireStudent, getApprovedStudent } from "../../middleware/student-auth";
import { logAudit } from "../../lib/audit";
import { sendPushToStudents } from "../../services/push-notifications";
import { privateUploadDir } from "./shared";

const router: IRouter = Router();

let nextSessionsTableReady = false;
let nextSessionsTablePromise: Promise<void> | null = null;

export async function ensureCenterNextSessionsTable() {
  if (nextSessionsTableReady) return;
  if (nextSessionsTablePromise) return nextSessionsTablePromise;
  nextSessionsTablePromise = (async () => {
    try {
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS center_next_sessions (
          id SERIAL PRIMARY KEY,
          center_name TEXT NOT NULL,
          appointment_slot TEXT,
          title TEXT NOT NULL,
          session_date TEXT,
          requirements TEXT NOT NULL,
          notes TEXT,
          attachment_name TEXT,
          attachment_storage_name TEXT,
          attachment_mime_type TEXT,
          attachment_size_bytes INTEGER,
          is_published BOOLEAN NOT NULL DEFAULT true,
          created_by TEXT,
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_center_next_sessions_center ON center_next_sessions(center_name);
        CREATE INDEX IF NOT EXISTS idx_center_next_sessions_published ON center_next_sessions(is_published, created_at DESC);
      `);
      nextSessionsTableReady = true;
    } catch (err) {
      nextSessionsTablePromise = null;
      console.error("[NextSession] Table ensure error:", err);
      throw err;
    }
  })();
  return nextSessionsTablePromise;
}

const DEFAULT_CANONICAL_CENTERS = [
  "سنتر رافال (Rafal) - عربي",
  "سنتر زاج (Zag) - عربي",
  "سنتر فيوتشر (Future) - عربي",
  "سنتر المجد (El-Magd) - لغات",
  "سنتر الحناوي - لغات",
  "سنتر القنايات - عربي",
  "سنتر إديوفيرس (EduVerse) - لغات",
];

function normalizeArabicText(str?: string | null): string {
  if (!str) return "";
  return String(str)
    .toLowerCase()
    .replace(/أكاديمية\s*/g, "")
    .replace(/اكاديمية\s*/g, "")
    .replace(/اكاديمي\s*/g, "")
    .replace(/أكاديمي\s*/g, "")
    .replace(/academy\s*/gi, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[\(\)\-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function canonicalizeCenterName(raw?: string | null): string {
  if (!raw) return "";
  const trimmed = String(raw).trim();
  if (!trimmed || trimmed.toLowerCase() === "null") return "";
  if (trimmed === "ALL" || trimmed === "الكل" || trimmed === "كل السناتر") return "ALL";
  const norm = normalizeArabicText(trimmed);
  if (norm.includes("رافال") || norm.includes("rafal")) return "سنتر رافال (Rafal) - عربي";
  if (norm.includes("زاج") || norm.includes("zag")) return "سنتر زاج (Zag) - عربي";
  if (norm.includes("فيوتشر") || norm.includes("future")) return "سنتر فيوتشر (Future) - عربي";
  if (norm.includes("المجد") || norm.includes("مجد") || norm.includes("magd")) return "سنتر المجد (El-Magd) - لغات";
  if (norm.includes("حناو") || norm.includes("hennaw") || norm.includes("hannaw") || norm.includes("hinaw")) return "سنتر الحناوي - لغات";
  if (norm.includes("قنايات") || norm.includes("qanayat")) return "سنتر القنايات - عربي";
  if (norm.includes("اديوفيرس") || norm.includes("eduverse")) return "سنتر إديوفيرس (EduVerse) - لغات";
  return trimmed;
}

function normalizeSlot(s?: string | null): string {
  if (!s) return "";
  return String(s)
    .replace(/\(الساعة\s+/g, "(")
    .replace(/الساعة\s+/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function studentMatchesTarget(
  student: { centerName?: string | null; appointmentSlot?: string | null },
  targetCenter: string,
  targetSlot?: string | null,
): boolean {
  const canonTarget = canonicalizeCenterName(targetCenter);
  if (!canonTarget) return false;

  if (canonTarget === "ALL") {
    return true;
  }

  const canonStudent = canonicalizeCenterName(student.centerName);
  if (!canonStudent) return false;

  let centerMatched = canonStudent === canonTarget;
  if (!centerMatched) {
    const normStudent = normalizeArabicText(student.centerName);
    const normTarget = normalizeArabicText(targetCenter);
    if (normStudent && normTarget && (normStudent === normTarget || normStudent.includes(normTarget) || normTarget.includes(normStudent))) {
      centerMatched = true;
    }
  }
  if (!centerMatched) return false;

  const cleanTargetSlot = normalizeSlot(targetSlot);
  if (cleanTargetSlot) {
    const cleanStudentSlot = normalizeSlot(student.appointmentSlot);
    if (!cleanStudentSlot) return false;
    return (
      cleanStudentSlot === cleanTargetSlot ||
      cleanStudentSlot.includes(cleanTargetSlot) ||
      cleanTargetSlot.includes(cleanStudentSlot)
    );
  }
  return true;
}

const allowedAttachmentTypes = new Set([
  "application/pdf",
  "application/zip",
  "application/x-zip-compressed",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "text/plain",
  "image/jpeg",
  "image/png",
  "image/webp",
]);
const allowedAttachmentExts = new Set([
  ".pdf", ".zip", ".doc", ".docx", ".ppt", ".pptx", ".txt",
  ".jpg", ".jpeg", ".png", ".webp",
]);

const nextSessionUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, privateUploadDir),
    filename: (_req, file, cb) => {
      const safeExt = path
        .extname(file.originalname)
        .toLowerCase()
        .replace(/[^.a-z0-9]/g, "");
      cb(null, `next-session-${Date.now()}-${randomBytes(8).toString("hex")}${safeExt}`);
    },
  }),
  limits: { fileSize: 50 * 1024 * 1024 }, // 50MB
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const genericMime = !file.mimetype || file.mimetype === "application/octet-stream";
    if (allowedAttachmentTypes.has(file.mimetype) || (genericMime && allowedAttachmentExts.has(ext))) {
      cb(null, true);
    } else {
      cb(new Error("صيغة المرفق غير مدعومة. استخدم PDF أو صورة أو Word/PowerPoint/TXT/ZIP."));
    }
  },
}).single("attachment");

interface NextSessionRow {
  id: number;
  center_name: string;
  appointment_slot: string | null;
  title: string;
  session_date: string | null;
  requirements: string;
  notes: string | null;
  attachment_name: string | null;
  attachment_storage_name: string | null;
  attachment_mime_type: string | null;
  attachment_size_bytes: number | null;
  is_published: boolean;
  created_by: string | null;
  created_at: Date;
  updated_at: Date;
}

function serializeNextSession(row: NextSessionRow) {
  return {
    id: row.id,
    centerName: row.center_name,
    appointmentSlot: row.appointment_slot,
    title: row.title,
    sessionDate: row.session_date,
    requirements: row.requirements,
    notes: row.notes,
    attachmentName: row.attachment_name,
    attachmentMimeType: row.attachment_mime_type,
    attachmentSizeBytes: row.attachment_size_bytes,
    hasAttachment: Boolean(row.attachment_storage_name),
    isPublished: row.is_published,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function notifyCenterStudents(post: NextSessionRow): Promise<number> {
  const approvedStudents = await db
    .select({
      id: studentsTable.id,
      centerName: studentsTable.centerName,
      appointmentSlot: studentsTable.appointmentSlot,
    })
    .from(studentsTable)
    .where(eq(studentsTable.status, "approved"));

  const recipients = approvedStudents.filter((student) =>
    studentMatchesTarget(student, post.center_name, post.appointment_slot),
  );

  if (recipients.length === 0) return 0;

  const centerLabel = post.center_name === "ALL" ? "جميع السناتر" : post.center_name;
  const dateSuffix = post.session_date ? ` (${post.session_date})` : "";
  const notifTitle = `مطلوب الحصة الجاية 📌`;
  const notifMessage = `${post.title}${dateSuffix} — ${centerLabel}. افتح تاب «الحصة الجاية» لمعرفة التفاصيل المطلوبة.`;

  await db.insert(studentNotificationsTable).values(
    recipients.map((student) => ({
      studentId: student.id,
      type: "next_session",
      title: notifTitle,
      message: notifMessage,
    })),
  );

  void sendPushToStudents(
    recipients.map((s) => s.id),
    {
      title: notifTitle,
      body: `${post.title}${dateSuffix} — افتح الحصة الجاية الآن.`,
      url: "/platform",
      tag: `next-session-${post.id}`,
    },
  );

  return recipients.length;
}

async function getCentersDirectory(): Promise<Array<{ name: string; studentCount: number; slots: string[] }>> {
  const centerMap = new Map<string, { name: string; studentCount: number; slots: Set<string> }>();
  const ensureCenter = (name: string) => {
    const canon = canonicalizeCenterName(name);
    if (!canon || canon === "ALL") return null;
    if (!centerMap.has(canon)) {
      centerMap.set(canon, { name: canon, studentCount: 0, slots: new Set<string>() });
    }
    return centerMap.get(canon)!;
  };

  for (const name of DEFAULT_CANONICAL_CENTERS) {
    ensureCenter(name);
  }

  // Merge configured centers from site_settings if present
  try {
    const [setting] = await db
      .select()
      .from(siteSettingsTable)
      .where(eq(siteSettingsTable.key, "offline_centers_list"))
      .limit(1);
    if (setting?.value) {
      const parsed = JSON.parse(setting.value);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item && typeof item.name === "string") {
            const entry = ensureCenter(item.name);
            if (entry && item.daysStr && item.timeStr) {
              entry.slots.add(`${item.daysStr} (${item.timeStr})`);
            }
          }
        }
      }
    }
  } catch {
    // Non-fatal if settings JSON is absent or malformed
  }

  // Merge student counts & slots from approved students
  const students = await db
    .select({
      centerName: studentsTable.centerName,
      appointmentSlot: studentsTable.appointmentSlot,
    })
    .from(studentsTable)
    .where(eq(studentsTable.status, "approved"));

  for (const s of students) {
    if (!s.centerName?.trim()) continue;
    const entry = ensureCenter(s.centerName);
    if (entry) {
      entry.studentCount += 1;
      if (s.appointmentSlot?.trim()) {
        entry.slots.add(s.appointmentSlot.trim());
      }
    }
  }

  return Array.from(centerMap.values()).map((c) => ({
    name: c.name,
    studentCount: c.studentCount,
    slots: Array.from(c.slots),
  }));
}

// ── 1. GET /api/admin/learning/next-sessions ─────────────────────────────────
router.get("/admin/learning/next-sessions", requireAdmin, async (req, res, next) => {
  try {
    await ensureCenterNextSessionsTable();
    const filterCenter = String(req.query.centerName || "").trim();

    const [{ rows }, centers] = await Promise.all([
      filterCenter && filterCenter !== "all"
        ? pool.query<NextSessionRow>(
            `SELECT * FROM center_next_sessions WHERE center_name = $1 ORDER BY created_at DESC, id DESC`,
            [canonicalizeCenterName(filterCenter) || filterCenter],
          )
        : pool.query<NextSessionRow>(
            `SELECT * FROM center_next_sessions ORDER BY created_at DESC, id DESC`,
          ),
      getCentersDirectory(),
    ]);

    res.json({
      items: rows.map(serializeNextSession),
      centers,
    });
  } catch (err) {
    next(err);
  }
});

// ── 2. POST /api/admin/learning/next-sessions ────────────────────────────────
router.post("/admin/learning/next-sessions", requireAdmin, nextSessionUpload, async (req, res, next) => {
  try {
    await ensureCenterNextSessionsTable();
    const rawCenter = String(req.body?.centerName || "").trim();
    const centerName = canonicalizeCenterName(rawCenter);
    const appointmentSlot = String(req.body?.appointmentSlot || "").trim() || null;
    const title = String(req.body?.title || "").trim();
    const sessionDate = String(req.body?.sessionDate || "").trim() || null;
    const requirements = String(req.body?.requirements || "").trim();
    const notes = String(req.body?.notes || "").trim() || null;
    const isPublished = String(req.body?.isPublished ?? "true") !== "false";
    const sendNotification = String(req.body?.sendNotification ?? "true") !== "false";

    if (!centerName) {
      if (req.file) fs.rmSync(req.file.path, { force: true });
      res.status(400).json({ error: "اختر السنتر المطلوب أولاً." });
      return;
    }
    if (!title || !requirements) {
      if (req.file) fs.rmSync(req.file.path, { force: true });
      res.status(400).json({ error: "عنوان الحصة والمطلوب من الطلاب كلاهما مطلوب." });
      return;
    }

    const admin = getAdminIdentity(req);
    const createdBy = admin?.username || "admin";

    const result = await pool.query<NextSessionRow>(
      `INSERT INTO center_next_sessions (
        center_name, appointment_slot, title, session_date, requirements, notes,
        attachment_name, attachment_storage_name, attachment_mime_type, attachment_size_bytes,
        is_published, created_by
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
      RETURNING *`,
      [
        centerName,
        centerName === "ALL" ? null : appointmentSlot,
        title.slice(0, 200),
        sessionDate ? sessionDate.slice(0, 40) : null,
        requirements.slice(0, 6000),
        notes ? notes.slice(0, 2000) : null,
        req.file ? path.basename(req.file.originalname) : null,
        req.file ? req.file.filename : null,
        req.file ? req.file.mimetype : null,
        req.file ? req.file.size : null,
        isPublished,
        createdBy,
      ],
    );

    const created = result.rows[0];
    let notifiedCount = 0;
    if (created.is_published && sendNotification) {
      notifiedCount = await notifyCenterStudents(created);
    }

    void logAudit(
      req,
      "next_session.create",
      "center_next_sessions",
      String(created.id),
      JSON.stringify({ centerName: created.center_name, title: created.title, notifiedCount }),
    );

    res.status(201).json({
      item: serializeNextSession(created),
      notifiedCount,
    });
  } catch (err) {
    if (req.file) fs.rmSync(req.file.path, { force: true });
    next(err);
  }
});

// ── 3. PATCH /api/admin/learning/next-sessions/:id ───────────────────────────
router.patch("/admin/learning/next-sessions/:id", requireAdmin, nextSessionUpload, async (req, res, next) => {
  try {
    await ensureCenterNextSessionsTable();
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      if (req.file) fs.rmSync(req.file.path, { force: true });
      res.status(400).json({ error: "معرّف غير صالح." });
      return;
    }

    const existingRes = await pool.query<NextSessionRow>(
      `SELECT * FROM center_next_sessions WHERE id = $1 LIMIT 1`,
      [id],
    );
    const existing = existingRes.rows[0];
    if (!existing) {
      if (req.file) fs.rmSync(req.file.path, { force: true });
      res.status(404).json({ error: "العنصر غير موجود." });
      return;
    }

    const centerName =
      req.body?.centerName !== undefined
        ? canonicalizeCenterName(String(req.body.centerName)) || existing.center_name
        : existing.center_name;
    const appointmentSlot =
      req.body?.appointmentSlot !== undefined
        ? String(req.body.appointmentSlot || "").trim() || null
        : existing.appointment_slot;
    const title =
      req.body?.title !== undefined ? String(req.body.title || "").trim() : existing.title;
    const sessionDate =
      req.body?.sessionDate !== undefined
        ? String(req.body.sessionDate || "").trim() || null
        : existing.session_date;
    const requirements =
      req.body?.requirements !== undefined
        ? String(req.body.requirements || "").trim()
        : existing.requirements;
    const notes =
      req.body?.notes !== undefined ? String(req.body.notes || "").trim() || null : existing.notes;
    const isPublished =
      req.body?.isPublished !== undefined
        ? String(req.body.isPublished) !== "false"
        : existing.is_published;
    const removeAttachment = String(req.body?.removeAttachment || "") === "true";
    const resendNotification = String(req.body?.resendNotification || "") === "true";

    if (!title || !requirements) {
      if (req.file) fs.rmSync(req.file.path, { force: true });
      res.status(400).json({ error: "عنوان الحصة والمطلوب من الطلاب كلاهما مطلوب." });
      return;
    }

    let attachmentName = existing.attachment_name;
    let attachmentStorageName = existing.attachment_storage_name;
    let attachmentMimeType = existing.attachment_mime_type;
    let attachmentSizeBytes = existing.attachment_size_bytes;

    if (req.file) {
      if (existing.attachment_storage_name) {
        fs.rmSync(path.join(privateUploadDir, existing.attachment_storage_name), { force: true });
      }
      attachmentName = path.basename(req.file.originalname);
      attachmentStorageName = req.file.filename;
      attachmentMimeType = req.file.mimetype;
      attachmentSizeBytes = req.file.size;
    } else if (removeAttachment) {
      if (existing.attachment_storage_name) {
        fs.rmSync(path.join(privateUploadDir, existing.attachment_storage_name), { force: true });
      }
      attachmentName = null;
      attachmentStorageName = null;
      attachmentMimeType = null;
      attachmentSizeBytes = null;
    }

    const updatedRes = await pool.query<NextSessionRow>(
      `UPDATE center_next_sessions
       SET center_name = $1,
           appointment_slot = $2,
           title = $3,
           session_date = $4,
           requirements = $5,
           notes = $6,
           attachment_name = $7,
           attachment_storage_name = $8,
           attachment_mime_type = $9,
           attachment_size_bytes = $10,
           is_published = $11,
           updated_at = NOW()
       WHERE id = $12
       RETURNING *`,
      [
        centerName,
        centerName === "ALL" ? null : appointmentSlot,
        title.slice(0, 200),
        sessionDate ? sessionDate.slice(0, 40) : null,
        requirements.slice(0, 6000),
        notes ? notes.slice(0, 2000) : null,
        attachmentName,
        attachmentStorageName,
        attachmentMimeType,
        attachmentSizeBytes,
        isPublished,
        id,
      ],
    );

    const updated = updatedRes.rows[0];
    let notifiedCount = 0;
    const justPublished = !existing.is_published && updated.is_published;
    if (updated.is_published && (resendNotification || justPublished)) {
      notifiedCount = await notifyCenterStudents(updated);
    }

    void logAudit(
      req,
      "next_session.update",
      "center_next_sessions",
      String(id),
      JSON.stringify({ centerName: updated.center_name, notifiedCount }),
    );

    res.json({
      item: serializeNextSession(updated),
      notifiedCount,
    });
  } catch (err) {
    if (req.file) fs.rmSync(req.file.path, { force: true });
    next(err);
  }
});

// ── 4. DELETE /api/admin/learning/next-sessions/:id ──────────────────────────
router.delete("/admin/learning/next-sessions/:id", requireAdmin, async (req, res, next) => {
  try {
    await ensureCenterNextSessionsTable();
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "معرّف غير صالح." });
      return;
    }

    const delRes = await pool.query<NextSessionRow>(
      `DELETE FROM center_next_sessions WHERE id = $1 RETURNING *`,
      [id],
    );
    const deleted = delRes.rows[0];
    if (!deleted) {
      res.status(404).json({ error: "العنصر غير موجود." });
      return;
    }

    if (deleted.attachment_storage_name) {
      fs.rmSync(path.join(privateUploadDir, deleted.attachment_storage_name), { force: true });
    }

    void logAudit(
      req,
      "next_session.delete",
      "center_next_sessions",
      String(id),
      JSON.stringify({ centerName: deleted.center_name, title: deleted.title }),
    );

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// ── 5. GET /api/learning/next-sessions (Student) ─────────────────────────────
router.get("/learning/next-sessions", requireStudent, async (_req, res, next) => {
  try {
    await ensureCenterNextSessionsTable();
    const student = res.locals.student as typeof studentsTable.$inferSelect;

    const { rows } = await pool.query<NextSessionRow>(
      `SELECT * FROM center_next_sessions WHERE is_published = true ORDER BY created_at DESC, id DESC LIMIT 40`,
    );

    const matching = rows.filter((post) =>
      studentMatchesTarget(student, post.center_name, post.appointment_slot),
    );

    res.json({
      studentCenterName: canonicalizeCenterName(student.centerName) || student.centerName || null,
      studentAppointmentSlot: student.appointmentSlot || null,
      items: matching.map(serializeNextSession),
    });
  } catch (err) {
    next(err);
  }
});

// ── 6. GET /api/learning/next-sessions/:id/download ──────────────────────────
router.get("/learning/next-sessions/:id/download", async (req, res, next) => {
  try {
    await ensureCenterNextSessionsTable();
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "معرّف غير صالح." });
      return;
    }

    const isAdmin = await isAdminRequest(req);
    const student = isAdmin ? null : await getApprovedStudent(req);
    if (!isAdmin && !student) {
      res.status(401).json({ error: "يلزم تسجيل الدخول." });
      return;
    }

    const { rows } = await pool.query<NextSessionRow>(
      `SELECT * FROM center_next_sessions WHERE id = $1 LIMIT 1`,
      [id],
    );
    const post = rows[0];
    if (!post || !post.attachment_storage_name) {
      res.status(404).json({ error: "المرفق غير موجود." });
      return;
    }

    if (!isAdmin && student) {
      if (!post.is_published || !studentMatchesTarget(student, post.center_name, post.appointment_slot)) {
        res.status(403).json({ error: "غير مصرح بتحميل هذا المرفق." });
        return;
      }
    }

    const filePath = path.join(privateUploadDir, path.basename(post.attachment_storage_name));
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: "الملف غير موجود على السيرفر." });
      return;
    }

    const inline = req.query.preview === "1";
    const mime = post.attachment_mime_type || "application/octet-stream";
    const safeName = encodeURIComponent(post.attachment_name || "attachment");
    res.setHeader("Content-Type", mime);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader(
      "Content-Disposition",
      `${inline ? "inline" : "attachment"}; filename*=UTF-8''${safeName}`,
    );
    fs.createReadStream(filePath).pipe(res);
  } catch (err) {
    next(err);
  }
});

export default router;
