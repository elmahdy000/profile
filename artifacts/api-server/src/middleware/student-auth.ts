import { createHash } from "crypto";
import type { Request, Response, NextFunction } from "express";
import { and, eq, gt, ne, sql } from "drizzle-orm";
import { db, siteSettingsTable, studentSessionsTable, studentsTable } from "@workspace/db";
import { getAcademicStageDimensions } from "../lib/academic-stages";

export const STUDENT_COOKIE = "student_session";

export interface MonthlyRenewalGraceConfig {
  active: boolean;
  startedAt: string;
  deadlineAt: string;
}

let cachedRenewalGrace: { value: MonthlyRenewalGraceConfig | null; expiresAt: number } = {
  value: null,
  expiresAt: 0,
};

export async function getMonthlyRenewalGraceConfig(): Promise<MonthlyRenewalGraceConfig | null> {
  const now = Date.now();
  if (now < cachedRenewalGrace.expiresAt) {
    return cachedRenewalGrace.value;
  }
  try {
    const [row] = await db
      .select({ value: siteSettingsTable.value })
      .from(siteSettingsTable)
      .where(eq(siteSettingsTable.key, "monthly_renewal_grace"))
      .limit(1);
    let parsed: MonthlyRenewalGraceConfig | null = null;
    if (row?.value) {
      const obj = typeof row.value === "string" ? JSON.parse(row.value) : row.value;
      if (obj && obj.active && obj.startedAt && obj.deadlineAt) {
        parsed = {
          active: true,
          startedAt: String(obj.startedAt),
          deadlineAt: String(obj.deadlineAt),
        };
      }
    }
    cachedRenewalGrace = { value: parsed, expiresAt: now + 15_000 };
    return parsed;
  } catch {
    return null;
  }
}

export async function getStudentRenewalStatus(student: ApprovedStudent): Promise<{
  expiredUnpaid: boolean;
  warning: { active: true; deadlineAt: string; serverNow: string } | null;
}> {
  if (
    student.status !== "approved" ||
    student.accessCode?.startsWith("GUEST-") ||
    student.notes?.startsWith("[TOURNAMENT_GUEST]")
  ) {
    return { expiredUnpaid: false, warning: null };
  }
  const grace = await getMonthlyRenewalGraceConfig();
  if (!grace || !grace.active) {
    return { expiredUnpaid: false, warning: null };
  }
  const startedMs = new Date(grace.startedAt).getTime();
  const deadlineMs = new Date(grace.deadlineAt).getTime();
  if (!Number.isFinite(startedMs) || !Number.isFinite(deadlineMs)) {
    return { expiredUnpaid: false, warning: null };
  }
  const subStartMs = student.subscriptionStartDate
    ? new Date(student.subscriptionStartDate).getTime()
    : 0;
  const renewedForCycle = subStartMs >= startedMs;
  if (renewedForCycle) {
    return { expiredUnpaid: false, warning: null };
  }
  const nowMs = Date.now();
  if (nowMs >= deadlineMs) {
    return { expiredUnpaid: true, warning: null };
  }
  return {
    expiredUnpaid: false,
    warning: {
      active: true,
      deadlineAt: grace.deadlineAt,
      serverNow: new Date(nowMs).toISOString(),
    },
  };
}

export type ApprovedStudent = typeof studentsTable.$inferSelect;

function normalizeCategory(value: string | null | undefined) {
  return String(value ?? "")
    .trim()
    .replace(/ى/g, "ي")
    .toLocaleLowerCase("ar");
}

export function getStudentAllowedCategories(
  student: ApprovedStudent,
): string[] {
  const stage =
    student.grade === "أخرى" ? student.otherGradeDetail : student.grade;
  const seen = new Set<string>();
  return [stage, ...(student.enrolledCategories ?? [])]
    .map((value) => String(value ?? "").trim())
    .filter((value) => {
      const normalized = normalizeCategory(value);
      if (!normalized || seen.has(normalized)) return false;
      seen.add(normalized);
      return true;
    });
}

export function canStudentAccessCategory(
  student: ApprovedStudent,
  category: string,
): boolean {
  const normalized = normalizeCategory(category);
  if (
    !normalized ||
    normalized === "عام" ||
    normalized === "general" ||
    normalized === "واجب" ||
    normalized.includes("واجب") ||
    normalized === "homework" ||
    normalized === "hw" ||
    normalized === "مهام" ||
    normalized.includes("مهام") ||
    normalized === "assignment" ||
    normalized === "assignments"
  ) {
    return true;
  }
  const allowed = getStudentAllowedCategories(student);
  if (allowed.some((value) => normalizeCategory(value) === normalized)) {
    return true;
  }
  const studentStage = normalizeCategory(
    student.grade === "أخرى" ? student.otherGradeDetail : student.grade
  );

  // Helper: check school types to prevent cross-track visibility
  let studentSchoolType: "languages" | "arabic" | null = null;
  if (student.schoolType === "languages" || student.schoolType === "arabic") {
    studentSchoolType = student.schoolType;
  } else if (studentStage.includes("لغات") || studentStage.includes("languages")) {
    studentSchoolType = "languages";
  } else if (studentStage.includes("عربي") || studentStage.includes("عربى") || studentStage.includes("arabic")) {
    studentSchoolType = "arabic";
  } else if (student.languageTrack && (student.languageTrack.toLowerCase().includes("lang") || student.languageTrack.toLowerCase().includes("eng"))) {
    studentSchoolType = "languages";
  } else if (student.enrolledCategories?.some((c) => normalizeCategory(c).includes("لغات") || normalizeCategory(c).includes("languages"))) {
    studentSchoolType = "languages";
  } else if (student.enrolledCategories?.some((c) => (normalizeCategory(c).includes("عربي") || normalizeCategory(c).includes("عربى")) && !normalizeCategory(c).includes("لغات"))) {
    studentSchoolType = "arabic";
  }

  const isCatLanguages = normalized.includes("لغات") || normalized.includes("languages");
  const isCatArabic = (normalized.includes("عربي") || normalized.includes("عربى") || normalized.includes("arabic")) && !isCatLanguages;

  if (studentSchoolType === "arabic" && isCatLanguages) {
    return false;
  }
  if (studentSchoolType === "languages" && isCatArabic) {
    return false;
  }

  // Helper: check if category specifically contains a grade level indicator
  const hasGradeMarker =
    normalized.includes("أولى") ||
    normalized.includes("الأول") ||
    normalized.includes("تانية") ||
    normalized.includes("الثاني") ||
    normalized.includes("ثالثة") ||
    normalized.includes("الثالث") ||
    normalized.includes("رابعة") ||
    normalized.includes("الرابع") ||
    normalized.includes("إعدادي") ||
    normalized.includes("prep") ||
    normalized.includes("first") ||
    normalized.includes("second") ||
    normalized.includes("third") ||
    normalized.includes("fourth") ||
    normalized.includes("year_1") ||
    normalized.includes("year_2") ||
    normalized.includes("year_3") ||
    normalized.includes("year_4");

  // Baccalaureate / Secondary track title aliases
  if (
    normalized.includes("بكالوريا") ||
    normalized.includes("ثانوي") ||
    normalized.includes("baccalaureate")
  ) {
    const isBaccalaureateStudent =
      studentStage.includes("بكالوريا") ||
      studentStage.includes("ثانوي") ||
      studentStage.includes("baccalaureate") ||
      student.educationSystem === "baccalaureate" ||
      student.educationSystem === "general_secondary";

    if (isBaccalaureateStudent) {
      if (!hasGradeMarker || isGradeMatch(studentStage, category)) {
        return true;
      }
    }
  }

  // Computer Science / University track title aliases
  if (
    normalized.includes("حاسبات") ||
    normalized.includes("computer") ||
    normalized.includes("cs")
  ) {
    const isCsStudent =
      studentStage.includes("حاسبات") ||
      studentStage.includes("computer") ||
      studentStage.includes("cs") ||
      student.academicTrack === "computer_science";

    if (isCsStudent) {
      if (!hasGradeMarker || isGradeMatch(studentStage, category)) {
        return true;
      }
    }
  }

  // Engineering track title aliases
  if (
    normalized.includes("هندسة") ||
    normalized.includes("engineering")
  ) {
    const isEngStudent =
      studentStage.includes("هندسة") ||
      studentStage.includes("engineering") ||
      student.academicTrack === "engineering";

    if (isEngStudent) {
      if (!hasGradeMarker || isGradeMatch(studentStage, category)) {
        return true;
      }
    }
  }

  return false;
}


export function isGradeMatch(
  studentStage: string | null | undefined,
  contentStage: string | null | undefined,
): boolean {
  const sNorm = normalizeCategory(studentStage);
  const cNorm = normalizeCategory(contentStage);

  if (!sNorm || !cNorm) return false;
  if (sNorm === cNorm || cNorm === "عام" || cNorm === "general") return true;

  const getSystem = (value: string) => {
    if (value.includes("بكالوريا") || value.includes("baccalaureate")) return "baccalaureate";
    if (value.includes("جامع") || value.includes("كلية") || value.includes("حاسبات") || value.includes("هندسة") || value.includes("university")) return "university";
    if (value.includes("ثانوي") || value.includes("secondary")) return "secondary";
    return null;
  };
  const getUniversityTrack = (value: string) => {
    if (value.includes("حاسبات") || value.includes("computer") || value.includes("cs")) return "computer-science";
    if (value.includes("هندسة") || value.includes("engineering")) return "engineering";
    return null;
  };
  const getSchoolType = (value: string) => {
    if (value.includes("لغات") || value.includes("languages")) return "languages";
    if (value.includes("عربي") || value.includes("عربى") || value.includes("arabic")) return "arabic";
    return null;
  };

  const studentSystem = getSystem(sNorm);
  const contentSystem = getSystem(cNorm);
  // If the student belongs to a known system (baccalaureate/university/secondary)
  // and the content has NO recognizable system marker, deny access by default.
  // This prevents a baccalaureate "سنة ثانية" student from matching a university
  // course whose stage is ambiguously labelled (e.g. "سنة ثانية" without "حاسبات").
  if (studentSystem && !contentSystem) return false;
  if (studentSystem && contentSystem && studentSystem !== contentSystem) return false;

  const studentTrack = getUniversityTrack(sNorm);
  const contentTrack = getUniversityTrack(cNorm);
  if (studentTrack && contentTrack && studentTrack !== contentTrack) return false;

  const studentSchoolType = getSchoolType(sNorm);
  const contentSchoolType = getSchoolType(cNorm);
  if (studentSchoolType && contentSchoolType && studentSchoolType !== contentSchoolType) return false;

  if (sNorm.includes(cNorm) || cNorm.includes(sNorm)) return true;

  // Grade 1 matching
  const g1s = sNorm.includes("أولى") || sNorm.includes("الأول") || sNorm.includes("first") || sNorm.includes("year_1");
  const g1c = cNorm.includes("أولى") || cNorm.includes("الأول") || cNorm.includes("first") || cNorm.includes("year_1");
  if (g1s && g1c) return true;

  // Grade 2 matching
  const g2s = sNorm.includes("تانية") || sNorm.includes("الثاني") || sNorm.includes("second") || sNorm.includes("year_2");
  const g2c = cNorm.includes("تانية") || cNorm.includes("الثاني") || cNorm.includes("second") || cNorm.includes("year_2");
  if (g2s && g2c) return true;

  // Grade 3 matching
  const g3s = sNorm.includes("ثالثة") || sNorm.includes("الثالث") || sNorm.includes("third") || sNorm.includes("year_3");
  const g3c = cNorm.includes("ثالثة") || cNorm.includes("الثالث") || cNorm.includes("third") || cNorm.includes("year_3");
  if (g3s && g3c) return true;

  // Grade 4 matching
  const g4s = sNorm.includes("رابعة") || sNorm.includes("الرابع") || sNorm.includes("fourth") || sNorm.includes("year_4");
  const g4c = cNorm.includes("رابعة") || cNorm.includes("الرابع") || cNorm.includes("fourth") || cNorm.includes("year_4");
  if (g4s && g4c) return true;

  return false;
}

function isStructuredStageMatch(
  student: ApprovedStudent,
  contentStage: string,
): boolean | null {
  const content = getAcademicStageDimensions(contentStage);
  if (!content || !student.educationSystem || !student.educationGrade) return null;
  if (content.system !== student.educationSystem) return false;
  if (content.grade !== student.educationGrade) return false;
  if (content.system === "university") {
    return Boolean(student.academicTrack) && content.track === student.academicTrack;
  }
  const effectiveSchoolType =
    student.schoolType === "arabic" || student.schoolType === "languages"
      ? student.schoolType
      : (student.grade?.includes("لغات") ? "languages" : student.grade?.includes("عربي") ? "arabic" : student.schoolType);

  return Boolean(effectiveSchoolType) && content.schoolType === effectiveSchoolType;
}

export function canStudentAccessContent(
  student: ApprovedStudent,
  category: string,
  stage?: string | null,
  stages?: string[] | null,
  courseId?: number | null,
): boolean {
  const studentStage =
    student.grade === "أخرى" ? student.otherGradeDetail : student.grade;
  const contentStages = stages?.length ? stages : stage ? [stage] : [];

  const normCategory = normalizeCategory(category);

  // 1. Strict School Type Check (عربي vs لغات)
  // Arabic students must NEVER access content exclusively targeted to Languages.
  // Languages students must NEVER access content exclusively targeted to Arabic.
  let studentSchoolType: "languages" | "arabic" | null = null;
  if (student.schoolType === "languages" || student.schoolType === "arabic") {
    studentSchoolType = student.schoolType;
  } else if (studentStage?.includes("لغات") || studentStage?.toLowerCase().includes("languages")) {
    studentSchoolType = "languages";
  } else if (studentStage?.includes("عربي") || studentStage?.includes("عربى") || studentStage?.toLowerCase().includes("arabic")) {
    studentSchoolType = "arabic";
  } else if (student.languageTrack && (student.languageTrack.toLowerCase().includes("lang") || student.languageTrack.toLowerCase().includes("eng"))) {
    studentSchoolType = "languages";
  } else if (student.enrolledCategories?.some((c) => normalizeCategory(c).includes("لغات") || normalizeCategory(c).includes("languages"))) {
    studentSchoolType = "languages";
  } else if (student.enrolledCategories?.some((c) => (normalizeCategory(c).includes("عربي") || normalizeCategory(c).includes("عربى")) && !normalizeCategory(c).includes("لغات"))) {
    studentSchoolType = "arabic";
  }

  if (studentSchoolType) {
    const hasLanguagesInStages = contentStages.some((s) => s.includes("لغات") || s.toLowerCase().includes("languages"));
    const hasArabicInStages = contentStages.some((s) => (s.includes("عربي") || s.includes("عربى")) && !s.includes("لغات"));
    const isBilingualStages = hasLanguagesInStages && hasArabicInStages;

    const isStrictLanguagesContent =
      !isBilingualStages &&
      ((contentStages.length > 0 &&
        hasLanguagesInStages &&
        !hasArabicInStages) ||
        (!contentStages.length && Boolean(stage && (stage.includes("لغات") || stage.toLowerCase().includes("languages")) && !stage.includes("عربي") && !stage.includes("عربى"))) ||
        ((normCategory.includes("لغات") || normCategory.includes("languages")) && !normCategory.includes("عربي") && !normCategory.includes("عربى")));

    const isStrictArabicContent =
      !isBilingualStages &&
      ((contentStages.length > 0 &&
        hasArabicInStages &&
        !hasLanguagesInStages) ||
        (!contentStages.length && Boolean(stage && (stage.includes("عربي") || stage.includes("عربى")) && !stage.includes("لغات") && !stage.toLowerCase().includes("languages"))) ||
        ((normCategory.includes("عربي") || normCategory.includes("عربى") || normCategory.includes("arabic")) && !normCategory.includes("لغات") && !normCategory.includes("languages")));

    if (studentSchoolType === "arabic" && isStrictLanguagesContent) {
      return false;
    }
    if (studentSchoolType === "languages" && isStrictArabicContent) {
      return false;
    }
  }

  const isGeneralContent = contentStages.length === 0;
  const hasCategoryGeneralStage = contentStages.some(
    (value) => normalizeCategory(value) === "عام",
  );

  const categoryHasGradeMarker =
    normCategory.includes("تانية") ||
    normCategory.includes("ثاني") ||
    normCategory.includes("ثانى") ||
    normCategory.includes("أولى") ||
    normCategory.includes("اولى") ||
    normCategory.includes("ثالثة") ||
    normCategory.includes("ثالث") ||
    normCategory.includes("جامع") ||
    normCategory.includes("حاسبات") ||
    normCategory.includes("هندس");

  // If content has empty/general stage but its category specifies a distinct grade, enforce grade match
  if ((isGeneralContent || hasCategoryGeneralStage) && categoryHasGradeMarker) {
    if (!isGradeMatch(studentStage, category)) {
      return false;
    }
  }

  // Strict negative guards for 1st secondary students
  const isStudent1stSec =
    student.educationGrade === "first_secondary" ||
    ((studentStage?.includes("أولى") ||
      studentStage?.includes("اولى") ||
      studentStage?.includes("الأول")) &&
      !studentStage?.includes("جامع") &&
      !studentStage?.includes("كلية") &&
      !studentStage?.includes("الفرقة"));

  if (isStudent1stSec) {
    const hasTarget1stSec = contentStages.some((s) => {
      const ns = normalizeCategory(s);
      return (
        (ns.includes("أولى") ||
          ns.includes("اولى") ||
          ns.includes("الأول") ||
          ns.includes("first")) &&
        !ns.includes("جامع") &&
        !ns.includes("كلية") &&
        !ns.includes("الفرقة")
      );
    });

    if (!hasTarget1stSec) {
      const hasForeignStageMarker =
        normCategory.includes("تانية") ||
        normCategory.includes("ثاني") ||
        normCategory.includes("ثانى") ||
        normCategory.includes("جامع") ||
        normCategory.includes("حاسبات") ||
        normCategory.includes("هندس") ||
        contentStages.some((s) => {
          const ns = normalizeCategory(s);
          return (
            ns.includes("تانية") ||
            ns.includes("ثاني") ||
            ns.includes("جامع") ||
            ns.includes("حاسبات") ||
            ns.includes("هندس")
          );
        });
      if (hasForeignStageMarker) {
        return false;
      }
    }
  }

  const stageMatches =
    isGeneralContent ||
    hasCategoryGeneralStage ||
    contentStages.some((value) => {
      const structuredMatch = isStructuredStageMatch(student, value);
      return structuredMatch ?? isGradeMatch(studentStage, value);
    });

  const assignedCourse = (student.enrolledCategories ?? []).some(
    (value) => normalizeCategory(value) === normalizeCategory(category),
  );
  const assignedCourseId =
    Boolean(courseId) &&
    (student.enrolledCourseIds ?? []).includes(Number(courseId));
  const hasExplicitCourseAssignments =
    (student.enrolledCourseIds ?? []).length > 0 ||
    (student.enrolledCategories ?? []).length > 0;

  const categoryMatches =
    assignedCourse || canStudentAccessCategory(student, category);

  // Content with specific target stages MUST match the student's registered stage,
  // even if the student is enrolled in a multi-stage course (e.g. C++ Programming).
  if (!isGeneralContent && !hasCategoryGeneralStage) {
    if (!stageMatches) return false;
  }

  const isHomeworkContent =
    category === "واجب" ||
    normCategory === "واجب" ||
    normCategory.includes("واجب") ||
    normCategory === "homework" ||
    normCategory === "hw" ||
    normCategory === "assignment" ||
    normCategory === "assignments";

  // Accounts with explicit course assignments match assigned courses OR any content matching their registered stage
  if (hasExplicitCourseAssignments) {
    if (courseId) {
      if (assignedCourseId || assignedCourse) {
        return true;
      }
      return false;
    }
    if (stageMatches && (isHomeworkContent || canStudentAccessCategory(student, category))) {
      return true;
    }
    return false;
  }

  if (isGeneralContent || hasCategoryGeneralStage) {
    return isHomeworkContent || categoryMatches || (stageMatches && canStudentAccessCategory(student, category));
  }
  return stageMatches && (isHomeworkContent || categoryMatches);
}

export function canStudentAccessLearningMode(
  _student: ApprovedStudent,
  _contentMode?: string | null,
): boolean {
  // All approved students have full access to platform learning content.
  // Center attendance is a roster preference, NOT a barrier to viewing platform content.
  return true;
}

export async function getApprovedStudent(
  req: Request,
): Promise<ApprovedStudent | null> {
  const cookieToken = typeof req.cookies?.[STUDENT_COOKIE] === "string" ? req.cookies[STUDENT_COOKIE] : null;
  const authHeader = typeof req.headers.authorization === "string" ? req.headers.authorization : null;
  const bearerToken = authHeader && authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;
  const headerToken = typeof req.headers["x-student-token"] === "string" ? req.headers["x-student-token"].trim() : null;
  const queryToken = typeof req.query?.token === "string" ? req.query.token.trim() : null;
  const token = cookieToken || bearerToken || headerToken || queryToken;

  let student: ApprovedStudent | null = null;
  let authenticatedViaSessionToken = false;

  if (token) {
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const [row] = await db
      .select({ student: studentsTable })
      .from(studentSessionsTable)
      .innerJoin(
        studentsTable,
        eq(studentSessionsTable.studentId, studentsTable.id),
      )
      .where(
        and(
          eq(studentSessionsTable.tokenHash, tokenHash),
          gt(studentSessionsTable.expiresAt, new Date()),
          ne(studentsTable.status, "suspended"),
        ),
      )
      .limit(1);
    student = row?.student ?? null;
    if (student) {
      authenticatedViaSessionToken = true;
    }
  }

  const reqDeviceId = String(req.headers["x-device-id"] ?? req.query.deviceId ?? "").trim();
  const reqStudentCode = String(
    req.headers["x-student-code"] ??
    (typeof req.body === "object" && req.body ? (req.body as any).accessCode : null) ??
    req.query.accessCode ??
    ""
  ).trim();

  // Fallback: If session token is missing or invalidated, but student provided valid access code
  if (!student && reqStudentCode) {
    const [foundStudent] = await db
      .select()
      .from(studentsTable)
      .where(
        and(
          sql`LOWER(TRIM(${studentsTable.accessCode})) = LOWER(${reqStudentCode})`,
          ne(studentsTable.status, "suspended"),
        ),
      )
      .limit(1);

    if (foundStudent) {
      // Allow approved accounts everywhere, and allow pending (non-suspended) accounts
      // for profile, avatar, and payment-receipt actions (consistent with studentSessionsTable).
      const reqUrl = req.originalUrl || req.url || "";
      const isPendingAllowedEndpoint =
        reqUrl.includes("/avatar") ||
        reqUrl.includes("/payment-receipt") ||
        reqUrl.includes("/payment-status") ||
        reqUrl.includes("/student/me") ||
        reqUrl.includes("/student/profile");
      if (foundStudent.status === "approved" || isPendingAllowedEndpoint) {
        student = foundStudent;
      }
    }
  }

  if (student && student.status === "guest_trial") {
    const reqUrl = req.originalUrl || req.url || "";
    const isGuestAllowedDuelEndpoint =
      reqUrl.startsWith("/api/learning/duels/guest/") ||
      /^\/api\/learning\/duels\/group\/\d+\/(state|answer)(\?|$)/.test(reqUrl) ||
      /^\/api\/learning\/duels\/\d+(\/(answer|result))?(\?|$)/.test(reqUrl);
    if (!isGuestAllowedDuelEndpoint) {
      return null;
    }
    if (student && student.status === "approved" && student.paymentStatus === "paid") {
    const renewal = await getStudentRenewalStatus(student);
    if (renewal.expiredUnpaid) {
      student = { ...student, paymentStatus: "unpaid" };
    }
  }

  return student;
  }

  if (student) {
    const maxDevices = Math.min(3, Math.max(2, student.maxDevices || 2));
    let boundDevices = Array.isArray(student.boundDevices)
      ? [...student.boundDevices]
      : (student.deviceId ? [student.deviceId] : []);

    if (reqDeviceId) {
      if (!boundDevices.includes(reqDeviceId)) {
        if (boundDevices.length < maxDevices) {
          // Auto-bind device for this approved student
          boundDevices.push(reqDeviceId);
          await db
            .update(studentsTable)
            .set({
              deviceId: boundDevices[0],
              boundDevices,
              updatedAt: new Date(),
            })
            .where(eq(studentsTable.id, student.id));
          student.boundDevices = boundDevices;
          student.deviceId = boundDevices[0];
        } else {
          // Device limit reached.
          // CRITICAL: Never drop active session-token requests (already verified at login)
          // and NEVER reject quiz/exam/progress/avatar/receipt saving for an authenticated student!
          const reqUrl = req.originalUrl || req.url || "";
          const isProtectedSaveOrSession =
            authenticatedViaSessionToken ||
            reqUrl.includes("/submit") ||
            reqUrl.includes("/progress") ||
            reqUrl.includes("/self-assess") ||
            reqUrl.includes("/grade-essay") ||
            reqUrl.includes("/avatar") ||
            reqUrl.includes("/payment-receipt") ||
            reqUrl.includes("/summaries");
          if (!isProtectedSaveOrSession) {
            return null;
          }
        }
      }
    }
  }

  if (student && student.status === "approved" && student.paymentStatus === "paid") {
    const renewal = await getStudentRenewalStatus(student);
    if (renewal.expiredUnpaid) {
      student = { ...student, paymentStatus: "unpaid" };
    }
  }

  return student;
}

export async function requireStudent(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const student = await getApprovedStudent(req);
    if (!student) {
      res
        .status(401)
        .json({ error: "Student approval and login are required" });
      return;
    }
    if (
      req.path.startsWith("/learning/duels") &&
      !req.path.startsWith("/learning/duels/config") &&
      (student.accessCode?.startsWith("GUEST-") || student.notes?.startsWith("[TOURNAMENT_GUEST]"))
    ) {
      res.status(403).json({
        error: "حساب الضيف مخصص للبطولات المفتوحة فقط. اشترك في المنصة لفتح باقي الألعاب والتحديات.",
        code: "GUEST_TOURNAMENT_ONLY",
      });
      return;
    }
    res.locals.student = student;
    next();
  } catch (error) {
    next(error);
  }
}
