import { pgTable, serial, text, timestamp, integer, boolean, jsonb, uniqueIndex, index, varchar, type AnyPgColumn } from "drizzle-orm/pg-core";
import { coursesTable } from "./courses";

export const studentsTable = pgTable("students", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  nameChanged: boolean("name_changed").notNull().default(false),
  phone: text("phone").notNull(),
  email: text("email"),
  avatarUrl: text("avatar_url"),
  accessCode: text("access_code"),
  status: text("status").notNull().default("pending"),
  notes: text("notes"),
  governorate: text("governorate"),
  city: text("city"),
  grade: text("grade"),
  educationSystem: text("education_system"),
  educationGrade: text("education_grade"),
  schoolType: text("school_type"),
  academicTrack: text("academic_track"),
  otherGradeDetail: text("other_grade_detail"),
  schoolName: text("school_name"),
  parentPhone: text("parent_phone"),
  languageTrack: text("language_track"),
  centerName: text("center_name"),
  appointmentSlot: text("appointment_slot"),
  centerConfirmed: boolean("center_confirmed").notNull().default(false),
  centerConfirmedAt: timestamp("center_confirmed_at"),
  learningMode: text("learning_mode").notNull().default("online"),
  enrolledCourseIds: jsonb("enrolled_course_ids").$type<number[]>().notNull().default([]),
  enrolledCategories: jsonb("enrolled_categories").$type<string[]>().notNull().default([]),
  paymentStatus: text("payment_status").notNull().default("unpaid"),  // unpaid | pending_review | paid
  subscriptionEndDate: timestamp("subscription_end_date"),  // null = no expiry set
  subscriptionNotifiedAt: timestamp("subscription_notified_at"),  // last time we notified about expiry
  currentSubscriptionId: integer("current_subscription_id").references((): AnyPgColumn => monthlySubscriptionsTable.id, { onDelete: "set null" }),
  subscriptionStartDate: timestamp("subscription_start_date"),
  subscriptionStatus: text("subscription_status").default("active"),  // active | suspended | expired
  deviceId: text("device_id"), // Primary bound device token
  maxDevices: integer("max_devices").notNull().default(2), // Max allowed bound devices (default 2 devices per student)
  boundDevices: jsonb("bound_devices").$type<string[]>().notNull().default([]), // List of all approved bound device IDs
  approvedAt: timestamp("approved_at"),
  lastLoginAt: timestamp("last_login_at"),
  lastActiveAt: timestamp("last_active_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  phoneUnique: uniqueIndex("students_phone_unique").on(table.phone),
  emailUnique: uniqueIndex("students_email_unique").on(table.email),
  accessCodeUnique: uniqueIndex("students_access_code_unique").on(table.accessCode),
  statusIndex: index("students_status_idx").on(table.status),
  subscriptionStatusIndex: index("students_subscription_status_idx").on(table.subscriptionStatus),
}));

export const studentSessionsTable = pgTable("student_sessions", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id").notNull().references(() => studentsTable.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => ({
  tokenUnique: uniqueIndex("student_sessions_token_unique").on(table.tokenHash),
  studentIndex: index("student_sessions_student_idx").on(table.studentId),
}));

export const learningFilesTable = pgTable("learning_files", {
  id: serial("id").primaryKey(),
  courseId: integer("course_id").references(() => coursesTable.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  description: text("description"),
  category: text("category").notNull().default("عام"),
  unit: text("unit"),
  lesson: text("lesson"),
  stage: text("stage"),
  stages: jsonb("stages").$type<string[]>().notNull().default([]),
  targetType: text("target_type").notNull().default("stages"),
  subject: text("subject"),
  tags: jsonb("tags").$type<string[]>().notNull().default([]),
  order: integer("order").notNull().default(0),
  originalName: text("original_name").notNull(),
  storageName: text("storage_name").notNull(),
  mimeType: text("mime_type").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  isPublished: boolean("is_published").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export type QuizQuestion = {
  id?: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  correctAnswer?: string;     // Text of the correct answer
  explanation?: string;       // Explanation/Feedback for why the correct answer is right
  imageUrl?: string;          // Optional image attachment for the question (e.g. code snippet, diagram)
  points?: number;            // Custom points for this question (default 1)
  questionType?: "mcq" | "true_false" | "matching" | "short_answer" | "essay";
  matchingPairs?: Array<{ left: string; right: string }>; // For matching questions in duels
  translation?: string;       // Arabic/English translation of the question statement
  concept?: string;           // Core concept tag for diagnosis & mistake review
  lesson?: string;            // Lesson attribution for transparent review
  unit?: string;              // Unit attribution
  difficulty?: string;        // Question difficulty (easy, medium, hard)
};

export const quizzesTable = pgTable("quizzes", {
  id: serial("id").primaryKey(),
  courseId: integer("course_id").references(() => coursesTable.id, { onDelete: "set null" }),
  videoId: integer("video_id"),
  scope: text("scope").notNull().default("course"),
  title: text("title").notNull(),
  description: text("description"),
  category: text("category").notNull().default("عام"),
  unit: text("unit"),
  lesson: text("lesson"),
  stage: text("stage"),
  stages: jsonb("stages").$type<string[]>().notNull().default([]),
  durationMinutes: integer("duration_minutes"), // null = no time limit, e.g. 30 = 30-minute exam timer
  openHours: integer("open_hours"), // null = always open; e.g. 24 = open for 24 hours
  availableUntil: timestamp("available_until"), // null = always open; closing timestamp for the exam window
  passingScore: integer("passing_score").notNull().default(60),
  maxAttempts: integer("max_attempts").notNull().default(3),
  requiredProgress: integer("required_progress").notNull().default(80),
  shuffleQuestions: boolean("shuffle_questions").notNull().default(false),
  questionsToShow: integer("questions_to_show"),
  showExplanations: boolean("show_explanations").notNull().default(true),
  questions: jsonb("questions").$type<QuizQuestion[]>().notNull(),
  isPublished: boolean("is_published").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const questionBankTable = pgTable("question_bank", {
  id: serial("id").primaryKey(),
  courseId: integer("course_id").references(() => coursesTable.id, { onDelete: "cascade" }),
  subject: text("subject"),
  stage: text("stage"),
  stages: jsonb("stages").$type<string[]>().notNull().default([]),
  category: text("category").notNull().default("عام"),
  unit: text("unit"), // Unit / Chapter name, e.g. "الوحدة الأولى: بنية الذرة"
  lesson: text("lesson"), // Lesson name, e.g. "الدرس الأول: نموذج طومسون وبور"
  lessonId: integer("lesson_id"), // Optional reference to lesson / video
  difficulty: text("difficulty").notNull().default("medium"), // easy, medium, hard
  points: integer("points").notNull().default(1),
  tags: jsonb("tags").$type<string[]>().notNull().default([]),
  concept: text("concept"),
  skillCategory: text("skill_category"),
  translation: text("translation"),
  question: jsonb("question").$type<QuizQuestion>().notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  courseIdx: index("question_bank_course_idx").on(table.courseId),
  categoryIdx: index("question_bank_category_idx").on(table.category),
  stageUnitLessonIdx: index("question_bank_stage_unit_lesson_idx").on(table.stage, table.unit, table.lesson),
}));

export const quizAttemptsTable = pgTable("quiz_attempts", {
  id: serial("id").primaryKey(),
  quizId: integer("quiz_id").notNull().references(() => quizzesTable.id, { onDelete: "cascade" }),
  studentId: integer("student_id").notNull().references(() => studentsTable.id, { onDelete: "cascade" }),
  answers: jsonb("answers").$type<number[]>().notNull(),
  score: integer("score").notNull(),
  passed: boolean("passed").notNull(),
  timeSpentSeconds: integer("time_spent_seconds").notNull().default(0),
  details: jsonb("details").$type<Array<{
    questionIndex: number;
    selectedOption: number;
    correctOption: number;
    isCorrect: boolean;
  }>>(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => ({
  quizIndex: index("quiz_attempts_quiz_idx").on(table.quizId),
  studentIndex: index("quiz_attempts_student_idx").on(table.studentId),
}));

export const quizViewsTable = pgTable("quiz_views", {
  id: serial("id").primaryKey(),
  quizId: integer("quiz_id").notNull().references(() => quizzesTable.id, { onDelete: "cascade" }),
  studentId: integer("student_id").notNull().references(() => studentsTable.id, { onDelete: "cascade" }),
  firstViewedAt: timestamp("first_viewed_at", { withTimezone: true }).defaultNow(),
  lastViewedAt: timestamp("last_viewed_at", { withTimezone: true }).defaultNow(),
  viewCount: integer("view_count").default(1),
}, (table) => ({
  quizIdx: index("idx_quiz_views_quiz_id").on(table.quizId),
  studentIdx: index("idx_quiz_views_student_id").on(table.studentId),
  uniqueQuizStudent: uniqueIndex("idx_quiz_views_unique_quiz_student").on(table.quizId, table.studentId),
}));

export const quizExtraAttemptsTable = pgTable("quiz_extra_attempts", {
  id: serial("id").primaryKey(),
  quizId: integer("quiz_id").notNull().references(() => quizzesTable.id, { onDelete: "cascade" }),
  studentId: integer("student_id").notNull().references(() => studentsTable.id, { onDelete: "cascade" }),
  extraAttempts: integer("extra_attempts").notNull().default(1),
  reason: text("reason"),
  grantedBy: text("granted_by"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  quizStudentUnique: uniqueIndex("quiz_extra_attempts_unique").on(table.quizId, table.studentId),
  quizIdx: index("quiz_extra_attempts_quiz_idx").on(table.quizId),
  studentIdx: index("quiz_extra_attempts_student_idx").on(table.studentId),
}));

export const quizDraftsTable = pgTable("quiz_drafts", {
  id: serial("id").primaryKey(),
  quizId: integer("quiz_id").notNull().references(() => quizzesTable.id, { onDelete: "cascade" }),
  studentId: integer("student_id").notNull().references(() => studentsTable.id, { onDelete: "cascade" }),
  questionOrder: jsonb("question_order").$type<number[]>().notNull().default([]),
  answersByOriginalIndex: jsonb("answers_by_original_index").$type<Record<string, number>>().notNull().default({}),
  essayByOriginalIndex: jsonb("essay_by_original_index").$type<Record<string, string>>().notNull().default({}),
  flaggedByOriginalIndex: jsonb("flagged_by_original_index").$type<Record<string, boolean>>().notNull().default({}),
  lastQuestionIndex: integer("last_question_index").notNull().default(0),
  elapsedSeconds: integer("elapsed_seconds").notNull().default(0),
  clientSubmissionId: text("client_submission_id"),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  quizStudentUnique: uniqueIndex("quiz_drafts_quiz_student_idx").on(table.quizId, table.studentId),
  studentIdx: index("quiz_drafts_student_idx").on(table.studentId),
}));

export const videoProgressTable = pgTable("video_progress", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id").notNull().references(() => studentsTable.id, { onDelete: "cascade" }),
  videoId: integer("video_id").notNull(),
  progress: integer("progress").notNull().default(0),
  currentTimeSeconds: integer("current_time_seconds").notNull().default(0),
  durationSeconds: integer("duration_seconds").notNull().default(0),
  completed: boolean("completed").notNull().default(false),
  viewCount: integer("view_count").notNull().default(0),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  studentVideoUnique: uniqueIndex("video_progress_student_video_unique").on(table.studentId, table.videoId),
  studentIndex: index("video_progress_student_idx").on(table.studentId),
}));

export const studentNotificationsTable = pgTable("student_notifications", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id").notNull().references(() => studentsTable.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  message: text("message").notNull(),
  type: text("type").notNull().default("info"),
  readAt: timestamp("read_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => ({
  studentIndex: index("student_notifications_student_idx").on(table.studentId),
  createdAtIndex: index("student_notifications_created_at_idx").on(table.createdAt),
}));

export const studentNotesTable = pgTable("student_notes", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id").notNull().references(() => studentsTable.id, { onDelete: "cascade" }),
  videoId: integer("video_id").notNull(),
  content: text("content").notNull(),
  timestampSeconds: integer("timestamp_seconds"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  studentVideoIndex: index("student_notes_student_video_idx").on(table.studentId, table.videoId),
}));

export const codeRecoveryRequestsTable = pgTable("code_recovery_requests", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id").notNull().references(() => studentsTable.id, { onDelete: "cascade" }),
  status: text("status").notNull().default("pending"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  resolvedAt: timestamp("resolved_at"),
}, (table) => ({
  studentIndex: index("code_recovery_requests_student_idx").on(table.studentId),
  statusIndex: index("code_recovery_requests_status_idx").on(table.status),
}));

export const pushSubscriptionsTable = pgTable("push_subscriptions", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id").references(() => studentsTable.id, { onDelete: "cascade" }),
  endpoint: text("endpoint").notNull().unique(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  userAgent: text("user_agent"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  studentIdx: index("idx_push_subscriptions_student").on(table.studentId),
  endpointIdx: index("idx_push_subscriptions_endpoint").on(table.endpoint),
}));

export type PushSubscriptionRow = typeof pushSubscriptionsTable.$inferSelect;
export type InsertPushSubscriptionRow = typeof pushSubscriptionsTable.$inferInsert;

export const paymentReceiptsTable = pgTable("payment_receipts", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id").references(() => studentsTable.id, { onDelete: "set null" }),
  snapshotStudentName: text("snapshot_student_name"),
  snapshotStudentPhone: text("snapshot_student_phone"),
  imageStorageName: text("image_storage_name").notNull(),
  originalName: text("original_name").notNull(),
  mimeType: text("mime_type").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  status: text("status").notNull().default("pending"),  // pending | approved | rejected
  adminNotes: text("admin_notes"),
  reviewedByRole: text("reviewed_by_role"), // superadmin | subadmin
  reviewedByName: text("reviewed_by_name"),
  reviewedAt: timestamp("reviewed_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => ({
  studentIndex: index("payment_receipts_student_idx").on(table.studentId),
  statusIndex: index("payment_receipts_status_idx").on(table.status),
}));

export const auditLogsTable = pgTable("audit_logs", {
  id: serial("id").primaryKey(),
  actorRole: text("actor_role").notNull(), // 'superadmin' | 'subadmin'
  actorName: text("actor_name"),
  action: text("action").notNull(), // e.g. 'APPROVE_STUDENT', 'UPDATE_PAYMENT_STATUS', 'BROADCAST_NOTIFICATION', etc.
  targetType: text("target_type").notNull(), // e.g. 'student', 'receipt', 'notification', 'password'
  targetId: text("target_id"),
  details: text("details"),
  ipAddress: text("ip_address"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => ({
  actorRoleIndex: index("audit_logs_actor_role_idx").on(table.actorRole),
  actionIndex: index("audit_logs_action_idx").on(table.action),
  createdAtIndex: index("audit_logs_created_at_idx").on(table.createdAt),
}));

export const subadminAccountsTable = pgTable("subadmin_accounts", {
  id: serial("id").primaryKey(),
  username: text("username").notNull().unique(),
  displayName: text("display_name").notNull(),
  passwordHash: text("password_hash").notNull(),
  permissions: jsonb("permissions").$type<string[] | null>(),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  usernameIndex: index("subadmin_accounts_username_idx").on(table.username),
}));

export const parentsTable = pgTable("parents", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  phone: text("phone").notNull(),
  studentId: integer("student_id").notNull().references(() => studentsTable.id, { onDelete: "cascade" }),
  parentCode: text("parent_code").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  phoneIndex: index("parents_phone_idx").on(table.phone),
  parentCodeUnique: uniqueIndex("parents_code_unique").on(table.parentCode),
  studentIndex: index("parents_student_idx").on(table.studentId),
}));

export const parentSessionsTable = pgTable("parent_sessions", {
  id: serial("id").primaryKey(),
  parentId: integer("parent_id").notNull().references(() => parentsTable.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => ({
  tokenUnique: uniqueIndex("parent_sessions_token_unique").on(table.tokenHash),
  parentIndex: index("parent_sessions_parent_idx").on(table.parentId),
}));

export const monthlySubscriptionsTable = pgTable("monthly_subscriptions", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id").notNull().references(() => studentsTable.id, { onDelete: "cascade" }),
  monthStartDate: timestamp("month_start_date").notNull(),
  monthEndDate: timestamp("month_end_date").notNull(),
  amountDue: integer("amount_due").notNull().default(500),
  paymentStatus: text("payment_status").notNull().default("pending"),
  paymentDate: timestamp("payment_date"),
  receiptId: integer("receipt_id").references(() => paymentReceiptsTable.id, { onDelete: "set null" }),
  adminNotes: text("admin_notes"),
  notifiedAt: timestamp("notified_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  studentIndex: index("monthly_subscriptions_student_idx").on(table.studentId),
  paymentStatusIndex: index("monthly_subscriptions_payment_status_idx").on(table.paymentStatus),
  monthEndDateIndex: index("monthly_subscriptions_month_end_date_idx").on(table.monthEndDate),
  studentMonthUnique: uniqueIndex("monthly_subscriptions_student_month_unique").on(table.studentId, table.monthStartDate),
}));

export type InsertMonthlySubscription = typeof monthlySubscriptionsTable.$inferInsert;
export type MonthlySubscription = typeof monthlySubscriptionsTable.$inferSelect;

export const studentLessonSummariesTable = pgTable("student_lesson_summaries", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id").notNull().references(() => studentsTable.id, { onDelete: "cascade" }),
  lessonTitle: text("lesson_title").notNull(),
  courseId: integer("course_id"),
  courseTitle: text("course_title"),
  imageUrls: jsonb("image_urls").notNull().$type<string[]>(),
  studentNotes: text("student_notes"),
  status: text("status").notNull().default("pending"), // pending | reviewed | needs_revision
  adminFeedback: text("admin_feedback"),
  reviewedByRole: text("reviewed_by_role"),
  reviewedByName: text("reviewed_by_name"),
  reviewedAt: timestamp("reviewed_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  studentIndex: index("student_summaries_student_idx").on(table.studentId),
  statusIndex: index("student_summaries_status_idx").on(table.status),
}));

export type InsertStudentLessonSummary = typeof studentLessonSummariesTable.$inferInsert;
export type StudentLessonSummary = typeof studentLessonSummariesTable.$inferSelect;

export const studentLoginLogsTable = pgTable("student_login_logs", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id").notNull().references(() => studentsTable.id, { onDelete: "cascade" }),
  deviceId: text("device_id"),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  status: text("status").notNull().default("success"), // success | failed | blocked
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => ({
  studentIndex: index("student_login_logs_student_idx").on(table.studentId),
  createdAtIndex: index("student_login_logs_created_at_idx").on(table.createdAt),
}));

export type InsertStudentLoginLog = typeof studentLoginLogsTable.$inferInsert;
export type StudentLoginLog = typeof studentLoginLogsTable.$inferSelect;

export const studentAttendanceTable = pgTable("student_attendance", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id").notNull().references(() => studentsTable.id, { onDelete: "cascade" }),
  date: varchar("date", { length: 10 }).notNull(), // YYYY-MM-DD
  status: varchar("status", { length: 20 }).notNull().default("present"), // present | absent | late
  attendedAt: timestamp("attended_at"),
  centerName: varchar("center_name", { length: 100 }),
  appointmentSlot: text("appointment_slot"),
  academicStage: varchar("academic_stage", { length: 100 }),
  recordedBy: varchar("recorded_by", { length: 100 }),
  notes: text("notes"),
  parentNotified: boolean("parent_notified").notNull().default(false),
  parentNotifiedAt: timestamp("parent_notified_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  dateIndex: index("idx_student_attendance_date").on(table.date),
  studentIndex: index("idx_student_attendance_student_id").on(table.studentId),
  centerSlotIndex: index("idx_student_attendance_center_slot").on(table.centerName, table.appointmentSlot),
  studentDateUnique: uniqueIndex("idx_student_attendance_student_date").on(table.studentId, table.date),
}));

export type InsertStudentAttendance = typeof studentAttendanceTable.$inferInsert;
export type StudentAttendance = typeof studentAttendanceTable.$inferSelect;

export const selfAssessmentEntitlementsTable = pgTable("self_assessment_entitlements", {
  id: serial("id").primaryKey(),
  phone: varchar("phone", { length: 20 }).notNull().unique(),
  studentName: text("student_name").notNull().default(""),
  governorate: text("governorate"),
  city: text("city"),
  freeAttemptUsed: boolean("free_attempt_used").notNull().default(false),
  paidAttemptsBalance: integer("paid_attempts_balance").notNull().default(0),
  totalPurchasedAttempts: integer("total_purchased_attempts").notNull().default(0),
  lastGrantedBy: text("last_granted_by"),
  lastGrantedAt: timestamp("last_granted_at"),
  notes: text("notes"),
  activationCode: varchar("activation_code", { length: 50 }),
  codeExpiresAt: timestamp("code_expires_at"),
  receiptUrl: text("receipt_url"),
  receiptStatus: varchar("receipt_status", { length: 20 }).default("none"),
  receiptUploadedAt: timestamp("receipt_uploaded_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  phoneIdx: index("idx_self_assessment_entitlements_phone").on(table.phone),
  codeIdx: index("idx_self_assessment_code").on(table.activationCode),
}));

export type InsertSelfAssessmentEntitlement = typeof selfAssessmentEntitlementsTable.$inferInsert;
export type SelfAssessmentEntitlement = typeof selfAssessmentEntitlementsTable.$inferSelect;

export const selfAssessmentSessionsTable = pgTable("self_assessment_sessions", {
  id: serial("id").primaryKey(),
  sessionId: text("session_id").notNull().unique(),
  studentId: integer("student_id").references(() => studentsTable.id, { onDelete: "set null" }),
  phone: varchar("phone", { length: 20 }),
  studentName: text("student_name").notNull().default(""),
  governorate: text("governorate"),
  city: text("city"),
  stage: text("stage"),
  unit: text("unit"),
  lessons: jsonb("lessons").$type<string[]>().notNull().default([]),
  questionsCount: integer("questions_count").notNull().default(10),
  questions: jsonb("questions").$type<QuizQuestion[]>().notNull(),
  answers: jsonb("answers").$type<number[]>().notNull().default([]),
  score: integer("score"),
  totalPoints: integer("total_points"),
  percentage: integer("percentage"),
  passed: boolean("passed"),
  timeSpentSeconds: integer("time_spent_seconds").notNull().default(0),
  status: text("status").notNull().default("in_progress"),
  details: jsonb("details").$type<Array<{
    questionIndex: number;
    prompt: string;
    options: string[];
    selectedOption: number;
    correctOption: number;
    isCorrect: boolean;
    explanation?: string;
  }>>(),
  isGuest: boolean("is_guest").notNull().default(false),
  isFreeTrial: boolean("is_free_trial").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  completedAt: timestamp("completed_at"),
}, (table) => ({
  sessionIdIdx: index("idx_self_assessment_sessions_session_id").on(table.sessionId),
  phoneIdx: index("idx_self_assessment_sessions_phone").on(table.phone),
  studentIdx: index("idx_self_assessment_sessions_student_id").on(table.studentId),
}));

export type InsertSelfAssessmentSession = typeof selfAssessmentSessionsTable.$inferInsert;
export type SelfAssessmentSession = typeof selfAssessmentSessionsTable.$inferSelect;

// ── Essay / Written Exams System (نظام الاختبارات المقالية والحل المثالي) ──────
export interface EssayQuestion {
  id: string; // e.g. "eq-1"
  prompt: string; // نص السؤال المقالي
  points: number; // درجات السؤال
  modelAnswer: string; // الحل النموذجي والمثالي
  modelAnswerImageUrl?: string; // صورة توضيحية للحل النموذجي (معادلات أو رسم بياني)
  explanation?: string; // إرشادات وخطوات توزيع الدرجات
  imageUrl?: string; // صورة مساعدة مع السؤال
}

export interface EssayAnswer {
  questionId: string;
  writtenText?: string; // النص المكتوب من الطالب
  attachmentUrl?: string; // صورة الحل الورقي المرفوعة بخط اليد
  score?: number; // درجة السؤال بعد التصحيح
  feedback?: string; // ملاحظات الدكتور على السؤال
}

export const essayExamsTable = pgTable("essay_exams", {
  id: serial("id").primaryKey(),
  courseId: integer("course_id").references(() => coursesTable.id, { onDelete: "set null" }),
  videoId: integer("video_id"),
  title: text("title").notNull(),
  description: text("description"),
  stage: text("stage"),
  stages: jsonb("stages").$type<string[]>().notNull().default([]),
  unit: text("unit"),
  lesson: text("lesson"),
  category: text("category").notNull().default("عام"),
  durationMinutes: integer("duration_minutes").notNull().default(60), // ساعة واحدة كإعداد قياسي
  totalPoints: integer("total_points").notNull().default(20),
  questions: jsonb("questions").$type<EssayQuestion[]>().notNull().default([]),
  allowImageUpload: boolean("allow_image_upload").notNull().default(true),
  isPublished: boolean("is_published").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  courseIdx: index("idx_essay_exams_course_id").on(table.courseId),
  categoryIdx: index("idx_essay_exams_category").on(table.category),
  stageUnitLessonIdx: index("idx_essay_exams_stage_unit_lesson").on(table.stage, table.unit, table.lesson),
}));

export type InsertEssayExam = typeof essayExamsTable.$inferInsert;
export type EssayExam = typeof essayExamsTable.$inferSelect;

export const essayExamSubmissionsTable = pgTable("essay_exam_submissions", {
  id: serial("id").primaryKey(),
  examId: integer("exam_id").notNull().references(() => essayExamsTable.id, { onDelete: "cascade" }),
  studentId: integer("student_id").references(() => studentsTable.id, { onDelete: "cascade" }),
  studentName: text("student_name").notNull().default(""),
  studentPhone: varchar("student_phone", { length: 20 }),
  answers: jsonb("answers").$type<EssayAnswer[]>().notNull().default([]),
  timeSpentSeconds: integer("time_spent_seconds").notNull().default(0),
  startedAt: timestamp("started_at").notNull().defaultNow(),
  submittedAt: timestamp("submitted_at"),
  status: text("status").notNull().default("submitted"), // "in_progress", "submitted", "reviewed"
  adminScore: integer("admin_score"),
  adminFeedback: text("admin_feedback"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  examIdx: index("idx_essay_exam_submissions_exam_id").on(table.examId),
  studentIdx: index("idx_essay_exam_submissions_student_id").on(table.studentId),
}));

export type InsertEssayExamSubmission = typeof essayExamSubmissionsTable.$inferInsert;
export type EssayExamSubmission = typeof essayExamSubmissionsTable.$inferSelect;

// ── Essay Question Bank (بنك الأسئلة المقالية المستقل) ────────────────────────
export const essayQuestionBankTable = pgTable("essay_question_bank", {
  id: serial("id").primaryKey(),
  courseId: integer("course_id").references(() => coursesTable.id, { onDelete: "set null" }),
  subject: text("subject"),
  stage: text("stage"),
  stages: jsonb("stages").$type<string[]>().notNull().default([]),
  category: text("category").notNull().default("عام"),
  unit: text("unit"), // اسم الوحدة
  lesson: text("lesson"), // اسم الدرس
  difficulty: text("difficulty").notNull().default("medium"), // easy | medium | hard
  points: integer("points").notNull().default(5),
  prompt: text("prompt").notNull(), // نص السؤال المقالي
  modelAnswer: text("model_answer").notNull(), // الإجابة النموذجية والمثالية
  explanation: text("explanation"), // إرشادات التصحيح وعناصر الدرجات
  translation: text("translation"), // الترجمة العربية للسؤال لمدارس اللغات
  imageUrl: text("image_url"), // صورة السؤال إن وجدت
  modelAnswerImageUrl: text("model_answer_image_url"), // صورة توضيحية للحل النموذجي إن وجدت
  tags: jsonb("tags").$type<string[]>().notNull().default([]),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  stageUnitLessonIdx: index("idx_essay_question_bank_stage_unit_lesson").on(table.stage, table.unit, table.lesson),
  courseIdx: index("idx_essay_question_bank_course_id").on(table.courseId),
  categoryIdx: index("idx_essay_question_bank_category").on(table.category),
}));

export type InsertEssayQuestionBankItem = typeof essayQuestionBankTable.$inferInsert;
export type EssayQuestionBankItem = typeof essayQuestionBankTable.$inferSelect;

// ── Kholasa Integration: Lesson Materials (الزتونة، الخرائط الذهنية، البطاقات، الشرح التفاعلي) ──
export interface KholasaSummaryData {
  keyConcepts?: Array<{ title: string; description: string; translation?: string; tag?: string }>;
  definitions?: Array<{ term: string; definition: string; translation?: string; example?: string }>;
  formulas?: Array<{ title: string; formula: string; note?: string }>;
  comparisons?: Array<{ title: string; headers?: string[]; rows?: string[][]; points?: Array<{ label: string; a: string; b: string }> }>;
  examTips?: Array<{ title?: string; tip: string }>;
  commonMistakes?: Array<{ mistake: string; correction: string; why?: string }>;
  checklist?: Array<{ id?: string; text: string }>;
}

export interface KholasaStructuredSection {
  id: string;
  title: string;
  order: number;
  body: string;
  codeExample?: string;
  keyTakeaway?: string;
}

export interface KholasaFlashcard {
  id: string;
  front: string;
  back: string;
  translation?: string;
  tag?: string;
}

export const lessonKholasaMaterialsTable = pgTable("lesson_kholasa_materials", {
  id: serial("id").primaryKey(),
  videoId: integer("video_id"),
  courseId: integer("course_id").references(() => coursesTable.id, { onDelete: "set null" }),
  stage: text("stage").notNull(),
  stages: jsonb("stages").$type<string[]>().notNull().default([]),
  unit: text("unit").notNull(),
  lesson: text("lesson").notNull(),
  lessonOrder: integer("lesson_order").notNull().default(0),
  durationMinutes: integer("duration_minutes").notNull().default(15),
  objectives: jsonb("objectives").$type<string[]>().notNull().default([]),
  summaryData: jsonb("summary_data").$type<KholasaSummaryData>().notNull().default({}),
  mindmapTitle: text("mindmap_title"),
  mindmapImages: jsonb("mindmap_images").$type<string[]>().notNull().default([]),
  mindmapData: jsonb("mindmap_data").$type<{ nodes?: unknown[]; edges?: unknown[]; description?: string | null }>(),
  structuredSections: jsonb("structured_sections").$type<KholasaStructuredSection[]>().notNull().default([]),
  flashcards: jsonb("flashcards").$type<KholasaFlashcard[]>().notNull().default([]),
  audioUrl: text("audio_url"),
  pdfUrl: text("pdf_url"),
  sourceKey: text("source_key"),
  isPublished: boolean("is_published").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  videoIdx: index("idx_kholasa_materials_video_id").on(table.videoId),
  stageUnitLessonIdx: index("idx_kholasa_materials_stage_unit_lesson").on(table.stage, table.unit, table.lesson),
  sourceKeyUnique: uniqueIndex("idx_kholasa_materials_source_key_unique").on(table.sourceKey),
}));

export type InsertLessonKholasaMaterial = typeof lessonKholasaMaterialsTable.$inferInsert;
export type LessonKholasaMaterial = typeof lessonKholasaMaterialsTable.$inferSelect;

// ── Kholasa Integration: Student Mistakes Hub (ركن غلطاتي) ────────────────────
export const studentMistakesTable = pgTable("student_mistakes", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id").notNull().references(() => studentsTable.id, { onDelete: "cascade" }),
  questionBankId: integer("question_bank_id").references(() => questionBankTable.id, { onDelete: "set null" }),
  questionHash: text("question_hash").notNull(),
  stage: text("stage"),
  unit: text("unit"),
  lesson: text("lesson"),
  concept: text("concept"),
  sourceType: text("source_type").notNull().default("quiz"), // quiz | self_assessment | daily_challenge | flashcard
  sourceId: integer("source_id"),
  diagnosisTag: text("diagnosis_tag"),
  questionSnapshot: jsonb("question_snapshot").$type<QuizQuestion>().notNull(),
  lastWrongOption: integer("last_wrong_option"),
  wrongCount: integer("wrong_count").notNull().default(1),
  correctStreak: integer("correct_streak").notNull().default(0),
  mastered: boolean("mastered").notNull().default(false),
  lastWrongAt: timestamp("last_wrong_at").notNull().defaultNow(),
  masteredAt: timestamp("mastered_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  studentQuestionUnique: uniqueIndex("idx_student_mistakes_student_question_unique").on(table.studentId, table.questionHash),
  studentMasteredIdx: index("idx_student_mistakes_student_mastered").on(table.studentId, table.mastered),
  questionBankIdx: index("idx_student_mistakes_question_bank_id").on(table.questionBankId),
}));

export type InsertStudentMistake = typeof studentMistakesTable.$inferInsert;
export type StudentMistake = typeof studentMistakesTable.$inferSelect;

// ── Kholasa Integration: Daily Challenge & Streak (التحدي اليومي) ─────────────
export const studentDailyChallengesTable = pgTable("student_daily_challenges", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id").notNull().references(() => studentsTable.id, { onDelete: "cascade" }),
  challengeDate: varchar("challenge_date", { length: 16 }).notNull(), // YYYY-MM-DD (Africa/Cairo)
  stage: text("stage"),
  questionIds: jsonb("question_ids").$type<number[]>().notNull().default([]),
  questions: jsonb("questions").$type<QuizQuestion[]>().notNull().default([]),
  answers: jsonb("answers").$type<number[]>().notNull().default([]),
  score: integer("score"),
  totalQuestions: integer("total_questions").notNull().default(5),
  completed: boolean("completed").notNull().default(false),
  completedAt: timestamp("completed_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => ({
  studentDateUnique: uniqueIndex("idx_student_daily_challenges_student_date_unique").on(table.studentId, table.challengeDate),
  studentIdx: index("idx_student_daily_challenges_student_id").on(table.studentId),
}));

export type InsertStudentDailyChallenge = typeof studentDailyChallengesTable.$inferInsert;
export type StudentDailyChallenge = typeof studentDailyChallengesTable.$inferSelect;

// ── Kholasa Integration: Student Bookmarks (الإشارات المرجعية والمفضلة) ──────
export const studentBookmarksTable = pgTable("student_bookmarks", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id").notNull().references(() => studentsTable.id, { onDelete: "cascade" }),
  materialId: integer("material_id").references(() => lessonKholasaMaterialsTable.id, { onDelete: "cascade" }),
  videoId: integer("video_id"),
  itemType: text("item_type").notNull().default("lesson"), // lesson | summary | flashcard | question
  itemKey: text("item_key").notNull(),
  title: text("title"),
  note: text("note"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => ({
  studentItemUnique: uniqueIndex("idx_student_bookmarks_student_item_unique").on(table.studentId, table.itemType, table.itemKey),
  studentIdx: index("idx_student_bookmarks_student_id").on(table.studentId),
}));

export type InsertStudentBookmark = typeof studentBookmarksTable.$inferInsert;
export type StudentBookmark = typeof studentBookmarksTable.$inferSelect;

// ── Comprehensive Diagnostic Assessment & Personalized Study Plan ─────────────
export interface DiagnosticQuestionItem {
  questionBankId: number;
  unit: string;
  lesson: string;
  concept: string;
  pillar: string;
  slotRole: "ministry_1" | "ministry_2" | "core_concept" | "high_mistake" | "tf_precision";
  questionType: "mcq" | "true_false";
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation?: string | null;
  difficulty?: string;
}

export interface DiagnosticAnswerEntry {
  selectedIndex: number;
  timeMs: number;
  answeredAt: string;
}

export interface DiagnosticReportData {
  readinessPct: number;
  readinessLevel: "ready" | "strong" | "rescue" | "foundation";
  readinessLabel: string;
  totalQuestions: number;
  correctCount: number;
  wrongCount: number;
  avgTimeSec: number;
  rushedWrongCount: number;
  diagnosisSummary: string;
  unitScores: Array<{
    unit: string;
    total: number;
    correct: number;
    pct: number;
    status: "mastered" | "moderate" | "weak";
  }>;
  lessonScores: Array<{
    unit: string;
    lesson: string;
    total: number;
    correct: number;
    pct: number;
    status: "mastered" | "moderate" | "weak";
    concepts: Array<{
      concept: string;
      isCorrect: boolean;
      slotRole: string;
    }>;
  }>;
  weakConcepts: Array<{
    concept: string;
    unit: string;
    lesson: string;
    wrongCount: number;
  }>;
}

export interface StudyPlanDayTask {
  dayNumber: number;
  title: string;
  unit: string;
  lesson: string;
  currentPct: number;
  priority: "urgent" | "medium" | "review";
  weakConcepts: string[];
  clusterLabel?: string;
  reasonNote?: string;
  estimatedMinutes: number;
  steps: Array<{
    id: string;
    kind: "kholasa" | "mistakes" | "practice" | "essay";
    label: string;
    minutes: number;
    done: boolean;
    doneAt?: string | null;
    scorePct?: number | null;
  }>;
  completed: boolean;
}

export const diagnosticAssessmentsTable = pgTable("diagnostic_assessments", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id").notNull().references(() => studentsTable.id, { onDelete: "cascade" }),
  track: varchar("track", { length: 16 }).notNull().default("ar"), // ar | en
  mode: varchar("mode", { length: 32 }).notNull().default("full_70"), // full_70 | unit_focus
  targetUnit: text("target_unit"),
  attemptNumber: integer("attempt_number").notNull().default(1),
  status: varchar("status", { length: 24 }).notNull().default("in_progress"), // in_progress | completed
  totalQuestions: integer("total_questions").notNull().default(70),
  questionSnapshot: jsonb("question_snapshot").$type<DiagnosticQuestionItem[]>().notNull().default([]),
  answers: jsonb("answers").$type<Record<string, DiagnosticAnswerEntry>>().notNull().default({}),
  readinessPct: integer("readiness_pct"),
  correctCount: integer("correct_count"),
  reportData: jsonb("report_data").$type<DiagnosticReportData | null>(),
  startedAt: timestamp("started_at").notNull().defaultNow(),
  completedAt: timestamp("completed_at"),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  studentIdx: index("idx_diagnostic_assessments_student_id").on(table.studentId),
  statusIdx: index("idx_diagnostic_assessments_status").on(table.status),
  trackIdx: index("idx_diagnostic_assessments_track").on(table.track),
}));

export const studentStudyPlansTable = pgTable("student_study_plans", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id").notNull().references(() => studentsTable.id, { onDelete: "cascade" }),
  assessmentId: integer("assessment_id").notNull().references(() => diagnosticAssessmentsTable.id, { onDelete: "cascade" }),
  track: varchar("track", { length: 16 }).notNull().default("ar"),
  durationDays: integer("duration_days").notNull().default(7),
  planLabel: text("plan_label").notNull(),
  tasks: jsonb("tasks").$type<StudyPlanDayTask[]>().notNull().default([]),
  progressPct: integer("progress_pct").notNull().default(0),
  status: varchar("status", { length: 24 }).notNull().default("active"), // active | completed | superseded
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (table) => ({
  studentIdx: index("idx_student_study_plans_student_id").on(table.studentId),
  assessmentIdx: index("idx_student_study_plans_assessment_id").on(table.assessmentId),
}));

export type DiagnosticAssessment = typeof diagnosticAssessmentsTable.$inferSelect;
export type StudentStudyPlan = typeof studentStudyPlansTable.$inferSelect;

// ── Public Visitor & Student Platform Reviews (تقييمات وآراء الزوار) ──────────
export const platformReviewsTable = pgTable("platform_reviews", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id").references(() => studentsTable.id, { onDelete: "set null" }),
  reviewerName: text("reviewer_name").notNull().default("زائر"),
  reviewerRole: varchar("reviewer_role", { length: 24 }).notNull().default("visitor"), // visitor | student | parent
  rating: integer("rating").notNull(), // 1..5
  comment: text("comment").notNull(),
  likedTag: text("liked_tag"),
  pagePath: text("page_path"),
  isPublic: boolean("is_public").notNull().default(true),
  ipHash: varchar("ip_hash", { length: 64 }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => ({
  createdIdx: index("idx_platform_reviews_created_at").on(table.createdAt),
  publicIdx: index("idx_platform_reviews_is_public").on(table.isPublic),
}));

export type PlatformReview = typeof platformReviewsTable.$inferSelect;

// ── Interactive Essay Coach & Rubric Grading Attempts (المصحح الذكي للمقالي) ──
export const studentEssayPracticeAttemptsTable = pgTable("student_essay_practice_attempts", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id").notNull().references(() => studentsTable.id, { onDelete: "cascade" }),
  essayQuestionId: integer("essay_question_id").notNull().references(() => essayQuestionBankTable.id, { onDelete: "cascade" }),
  track: varchar("track", { length: 16 }).notNull().default("ar"), // ar | en
  unit: text("unit").notNull(),
  lesson: text("lesson").notNull(),
  practiceMode: varchar("practice_mode", { length: 32 }).notNull().default("write"), // write | fill_gap | order_compare
  studentAnswer: text("student_answer").notNull(),
  score: integer("score").notNull().default(0),
  maxPoints: integer("max_points").notNull().default(5),
  scorePct: integer("score_pct").notNull().default(0),
  matchedPoints: jsonb("matched_points").$type<string[]>().notNull().default([]),
  missingPoints: jsonb("missing_points").$type<string[]>().notNull().default([]),
  aiFeedback: text("ai_feedback").notNull().default(""),
  graderEngine: varchar("grader_engine", { length: 24 }).notNull().default("gemini"), // gemini | rubric_fallback
  hintsUsed: integer("hints_used").notNull().default(0),
  attemptNumber: integer("attempt_number").notNull().default(1),
  needsReview: boolean("needs_review").notNull().default(false),
  nextReviewAt: timestamp("next_review_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (table) => ({
  studentIdx: index("idx_essay_practice_student_id").on(table.studentId),
  questionIdx: index("idx_essay_practice_question_id").on(table.essayQuestionId),
  studentReviewIdx: index("idx_essay_practice_needs_review").on(table.studentId, table.needsReview),
}));

export type StudentEssayPracticeAttempt = typeof studentEssayPracticeAttemptsTable.$inferSelect;
export type InsertStudentEssayPracticeAttempt = typeof studentEssayPracticeAttemptsTable.$inferInsert;



