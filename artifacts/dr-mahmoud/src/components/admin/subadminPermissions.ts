export type SubadminPermissionKey =
  | "attendance"
  | "students"
  | "center-bookings"
  | "summaries"
  | "grades-sheet"
  | "subscriptions"
  | "payments"
  | "essay-exams"
  | "reports"
  | "self-assessment-packs"
  | "parents"
  | "notifications";

export interface SubadminPermissionOption {
  key: SubadminPermissionKey;
  label: string;
  description: string;
  group: "طلاب وسنتر" | "مالية واشتراكات" | "متابعة وتقييم";
}

export const SUBADMIN_PERMISSION_OPTIONS: SubadminPermissionOption[] = [
  {
    key: "attendance",
    label: "الحضور والغياب (QR Code)",
    description: "مسح أكواد الطلاب وتسجيل الحضور والغياب اليومي والشهري فقط.",
    group: "طلاب وسنتر",
  },
  {
    key: "students",
    label: "إدارة الطلاب",
    description: "عرض قائمة الطلاب وبياناتهم وإدارة حساباتهم.",
    group: "طلاب وسنتر",
  },
  {
    key: "center-bookings",
    label: "حجوزات السنتر",
    description: "متابعة حجوزات المواعيد والسناتر.",
    group: "طلاب وسنتر",
  },
  {
    key: "parents",
    label: "بوابة أولياء الأمور",
    description: "متابعة وإدارة حسابات أولياء الأمور.",
    group: "طلاب وسنتر",
  },
  {
    key: "payments",
    label: "إيصالات الدفع",
    description: "مراجعة واعتماد إيصالات الدفع المرفوعة.",
    group: "مالية واشتراكات",
  },
  {
    key: "subscriptions",
    label: "الاشتراكات الشهرية",
    description: "متابعة حالة الاشتراكات الشهرية للطلاب.",
    group: "مالية واشتراكات",
  },
  {
    key: "self-assessment-packs",
    label: "باقات التقييم الذاتي",
    description: "متابعة وتفعيل باقات التقييم الذاتي.",
    group: "مالية واشتراكات",
  },
  {
    key: "grades-sheet",
    label: "شيت الدرجات",
    description: "عرض وتصدير درجات الطلاب في الامتحانات.",
    group: "متابعة وتقييم",
  },
  {
    key: "summaries",
    label: "تلخيصات الكشكول",
    description: "مراجعة صور تلخيصات الدروس المرفوعة.",
    group: "متابعة وتقييم",
  },
  {
    key: "essay-exams",
    label: "تصحيح المقالي",
    description: "مراجعة وتصحيح إجابات الامتحانات المقالية.",
    group: "متابعة وتقييم",
  },
  {
    key: "reports",
    label: "التقارير والإحصائيات",
    description: "عرض تقارير الأداء وتحليلات الطلاب.",
    group: "متابعة وتقييم",
  },
  {
    key: "notifications",
    label: "إرسال إشعارات",
    description: "إرسال إشعارات وتنبيهات للطلاب.",
    group: "متابعة وتقييم",
  },
];

export const DEFAULT_SUBADMIN_PERMISSIONS: SubadminPermissionKey[] = [
  "attendance",
  "students",
  "center-bookings",
  "summaries",
  "grades-sheet",
  "subscriptions",
  "payments",
  "essay-exams",
  "reports",
  "self-assessment-packs",
];

export const PERMISSION_LABEL_MAP: Record<string, string> = Object.fromEntries(
  SUBADMIN_PERMISSION_OPTIONS.map((o) => [o.key, o.label]),
);

export function getEffectivePermissions(
  role: "superadmin" | "subadmin" | undefined,
  permissions: string[] | null | undefined,
): Set<string> | null {
  if (role !== "subadmin") return null; // null = unrestricted (superadmin)
  if (!permissions || permissions.length === 0) {
    return new Set(DEFAULT_SUBADMIN_PERMISSIONS);
  }
  return new Set(permissions);
}

/** Map a sidebar / launchpad / command item id to the required subadmin permission key. */
export function isAdminItemAllowed(
  itemId: string,
  role: "superadmin" | "subadmin" | undefined,
  permissions: string[] | null | undefined,
): boolean {
  const permSet = getEffectivePermissions(role, permissions);
  if (!permSet) return true; // superadmin

  switch (itemId) {
    case "hub":
      return permSet.size > 1;
    case "attendance":
    case "learning:attendance":
      return permSet.has("attendance");
    case "students":
    case "learning:students":
      return permSet.has("students");
    case "center-bookings":
    case "learning:center-bookings":
    case "bookings":
      return permSet.has("center-bookings");
    case "summaries":
    case "learning:summaries":
      return permSet.has("summaries");
    case "grades-sheet":
    case "learning:grades-sheet":
      return permSet.has("grades-sheet");
    case "subscriptions":
    case "learning:subscriptions":
      return permSet.has("subscriptions");
    case "payments":
    case "learning:payments":
      return permSet.has("payments");
    case "essay-exams":
    case "learning:essay-exams":
      return permSet.has("essay-exams");
    case "self-assessment-packs":
    case "learning:self-assessment-packs":
      return permSet.has("self-assessment-packs");
    case "reports":
    case "learning:reports":
    case "student-analytics":
    case "duels-analytics":
    case "guest-challengers":
    case "diagnostic-analytics":
    case "platform-reviews":
      return permSet.has("reports");
    case "parents":
      return permSet.has("parents");
    case "notifications":
    case "learning:notifications":
      return permSet.has("notifications");
    default:
      // Superadmin-only tabs (settings, courses, curriculums, videos, upload, podcasts, testbank, kholasa, memo-studio, quizzes, ai-agent, files, overview)
      return false;
  }
}

export function getFirstAllowedRouteForSubadmin(
  permissions: string[] | null | undefined,
): { activeTab: "learning" | "parents"; learningSubTab: string } {
  const list = permissions && permissions.length > 0 ? permissions : DEFAULT_SUBADMIN_PERMISSIONS;
  const first = list[0];
  if (first === "parents") {
    return { activeTab: "parents", learningSubTab: "attendance" };
  }
  return { activeTab: "learning", learningSubTab: first || "attendance" };
}
