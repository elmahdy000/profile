import React, { useState, useEffect, useRef } from "react";
import {
  X,
  UserCheck,
  UserX,
  RefreshCw,
  Copy,
  Check,
  CreditCard,
  BookOpen,
  Calendar,
  Smartphone,
  Eye,
  Trash2,
  MoreVertical,
  Activity,
  Award,
  FileText,
  ShieldCheck,
  Shield,
  Clock,
  Send,
  Plus,
  MessageCircle,
  Edit2,
  Building2,
  School,
  Save,
  Loader2,
  MapPin,
  Sparkles,
  ExternalLink,
  GraduationCap,
  Camera,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import type { Student as PlatformStudent } from "@/types/platform";
import type { PaymentReceipt } from "./PaymentsTab";
import { AdminConfirmDialog } from "../dashboard/AdminConfirmDialog";
import { defaultOfflineCenters } from "../settings/CentersTab";
import { StudentCardModal } from "./StudentCardModal";
import { StageSelectOptions, ChangeStudentStageModal } from "./LearningHelpers";

const centerMap = new Map<string, { name: string; location: string }>();
defaultOfflineCenters.forEach((c) => {
  if (!centerMap.has(c.name)) {
    centerMap.set(c.name, {
      name: c.name,
      location: c.area ? `${c.area} - الزقازيق` : "منطقة الفلل - الزقازيق",
    });
  }
});
// Ensure aliases for Hennawy exist so any query or select finds it immediately
if (!centerMap.has("سنتر الحناوي - لغات")) {
  centerMap.set("سنتر الحناوي - لغات", {
    name: "سنتر الحناوي - لغات",
    location: "الزقازيق - الحناوي",
  });
}
export const OFFICIAL_CENTERS = Array.from(centerMap.values());

export const OFFICIAL_SLOTS = Array.from(
  new Set(defaultOfflineCenters.map((c) => `${c.daysStr} (${c.timeStr})`))
);

export function normalizeSlotName(rawSlot?: string | null): string {
  if (!rawSlot) return "";
  return String(rawSlot)
    .replace(/\(الساعة\s+/g, "(")
    .replace(/الساعة\s+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeCenterName(rawName?: string | null): string {
  if (!rawName || !rawName.trim()) return "بدون سنتر محدد";
  const clean = rawName.trim().toLowerCase();
  if (clean.includes("حناو") || clean.includes("hennaw") || clean.includes("hinaw") || clean.includes("الحناوي") || clean.includes("الحناوى")) {
    return "سنتر الحناوي - لغات";
  }
  if (clean.includes("قنايات") || clean.includes("qanayat")) {
    return "سنتر القنايات - عربي";
  }
  if (clean.includes("فيوتشر") || clean.includes("future")) {
    return "سنتر فيوتشر (Future) - عربي";
  }
  if (clean.includes("مجد") || clean.includes("magd")) {
    return "سنتر المجد (El-Magd) - لغات";
  }
  if (clean.includes("رافال") || clean.includes("rafal")) {
    return "سنتر رافال (Rafal) - عربي";
  }
  if (clean.includes("زاج") || clean.includes("zag")) {
    return "سنتر زاج (Zag) - عربي";
  }
  if (clean.includes("إديوفيرس") || clean.includes("اديوفيرس") || clean.includes("eduverse")) {
    return "سنتر إديوفيرس (EduVerse) - لغات";
  }
  return rawName.trim();
}

function formatDate(dateStr?: string | null): string {
  if (!dateStr) return "غير متاح";
  try {
    return new Date(dateStr).toLocaleDateString("ar-EG", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return String(dateStr);
  }
}

export function cleanText(val?: string | null, fallback = "غير مسجل"): string {
  if (!val) return fallback;
  const str = String(val).trim();
  if (!str || str.toLowerCase() === "null" || str.toLowerCase() === "undefined") return fallback;
  return str;
}

export type ExtendedStudent = PlatformStudent & {
  accessCode?: string | null;
  deviceId?: string | null;
  maxDevices?: number;
  boundDevices?: string[];
  enrolledCategories?: string[];
  enrolledCourseIds?: number[];
  email?: string | null;
  governorate?: string | null;
  city?: string | null;
  otherGradeDetail?: string | null;
  learningMode?: "online" | "offline";
  createdAt?: string;
  school_name?: string | null;
  parent_phone?: string | null;
  center_name?: string | null;
  appointment_slot?: string | null;
  centerConfirmed?: boolean;
  center_confirmed?: boolean;
  language_track?: string | null;
  lastActiveAt?: string | null;
  lastLoginAt?: string | null;
  updatedAt?: string | null;
};

interface StudentDrawerProps {
  student: ExtendedStudent | null;
  isOpen: boolean;
  onClose: () => void;
  role?: "superadmin" | "subadmin";
  paymentReceipts?: PaymentReceipt[];
  learningCourses?: Array<{ id: number; title: string }>;
  onUpdateStatus?: (id: number, status: "pending" | "approved" | "suspended") => void;
  onUpdatePaymentStatus?: (student: ExtendedStudent, status: string) => void;
  onUpdateMode?: (student: ExtendedStudent, mode: "online" | "offline") => void;
  onResetDevice?: (student: ExtendedStudent) => void;
  onSetMaxDevices?: (student: ExtendedStudent) => void;
  onDeleteStudent?: (id: number) => void;
  onUpdateStudentCourses?: (student: ExtendedStudent, courseIds: number[]) => void;
  onApproveReceipt?: (receiptId: number) => void;
  onSendNotificationToStudent?: (student: ExtendedStudent) => void;
  onStudentUpdated?: (student: ExtendedStudent) => void;
}

export function StudentDrawer({
  student,
  isOpen,
  onClose,
  role = "superadmin",
  paymentReceipts = [],
  learningCourses = [],
  onUpdateStatus,
  onUpdatePaymentStatus,
  onUpdateMode,
  onResetDevice,
  onSetMaxDevices,
  onDeleteStudent,
  onUpdateStudentCourses,
  onApproveReceipt,
  onSendNotificationToStudent,
  onStudentUpdated,
}: StudentDrawerProps) {
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState<"overview" | "payments" | "summaries" | "courses" | "attendance" | "quizzes" | "files" | "security">("overview");
  const [copied, setCopied] = useState(false);
  const [showPhotoModal, setShowPhotoModal] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const adminAvatarInputRef = useRef<HTMLInputElement>(null);
  const [showMoreActions, setShowMoreActions] = useState(false);
  const [localStudent, setLocalStudent] = useState<ExtendedStudent | null>(student);
  const [isCardModalOpen, setIsCardModalOpen] = useState(false);

  // Edit center booking modal state
  const [isEditingBooking, setIsEditingBooking] = useState(false);
  const [isSavingBooking, setIsSavingBooking] = useState(false);
  const [isEditingGradeQuickModal, setIsEditingGradeQuickModal] = useState(false);
  const [editFormData, setEditFormData] = useState({
    grade: "",
    centerName: "",
    appointmentSlot: "",
    schoolName: "",
    parentPhone: "",
    languageTrack: "عربي",
    learningMode: "offline" as "online" | "offline",
  });

  // Action Confirmation Dialog state
  const [confirmState, setConfirmState] = useState<{
    isOpen: boolean;
    title: string;
    description: string;
    variant: "danger" | "warning" | "info";
    action: () => void;
  }>({
    isOpen: false,
    title: "",
    description: "",
    variant: "info",
    action: () => {},
  });

  const [studentSummaries, setStudentSummaries] = useState<Array<{
    id: number;
    lessonTitle: string;
    courseTitle?: string | null;
    imageUrls: string[];
    studentNotes?: string | null;
    status: "pending" | "reviewed" | "needs_revision";
    adminFeedback?: string | null;
    reviewedByName?: string | null;
    createdAt: string;
  }>>([]);
  const [loadingSummaries, setLoadingSummaries] = useState(false);

  const [loginLogs, setLoginLogs] = useState<Array<{
    id: number;
    studentId: number;
    deviceId?: string | null;
    ipAddress?: string | null;
    userAgent?: string | null;
    status: string;
    createdAt: string;
  }>>([]);
  const [loadingLoginLogs, setLoadingLoginLogs] = useState(false);

  useEffect(() => {
    if (activeTab === "summaries" && student?.id) {
      setLoadingSummaries(true);
      fetch(`/api/admin/summaries?studentId=${student.id}`, { credentials: "include" })
        .then((r) => r.json())
        .then((data) => setStudentSummaries(Array.isArray(data) ? data : []))
        .catch(() => {})
        .finally(() => setLoadingSummaries(false));
    }
  }, [activeTab, student?.id]);

  useEffect(() => {
    if (activeTab === "security" && student?.id) {
      setLoadingLoginLogs(true);
      fetch(`/api/admin/students/${student.id}/login-logs`, { credentials: "include" })
        .then((r) => r.json())
        .then((data) => setLoginLogs(Array.isArray(data) ? data : []))
        .catch(() => {})
        .finally(() => setLoadingLoginLogs(false));
    }
  }, [activeTab, student?.id]);
  const [studentAnalytics, setStudentAnalytics] = useState<{
    watchDetails: Array<{
      videoId: number;
      videoTitle: string;
      category: string;
      stage: string;
      progress: number;
      currentTimeSeconds: number;
      durationSeconds: number;
      completed: boolean;
      updatedAt: string;
    }>;
    quizDetails: Array<{
      id: number;
      quizId: number;
      score: number;
      passed: boolean;
      timeSpentSeconds: number;
      createdAt: string;
    }>;
  } | null>(null);

  const [availableFiles, setAvailableFiles] = useState<Array<{
    id: number;
    title: string;
    description: string | null;
    category: string;
    stage: string | null;
    originalName: string;
    sizeBytes: number;
    createdAt: string;
  }>>([]);

  const [isLoadingDetails, setIsLoadingDetails] = useState(false);

  useEffect(() => {
    if (!isOpen || !student?.id) return;
    setIsLoadingDetails(true);

    Promise.all([
      fetch("/api/admin/students/analytics", { credentials: "include" }).then((r) => (r.ok ? r.json() : [])),
      fetch("/api/admin/learning/files", { credentials: "include" }).then((r) => (r.ok ? r.json() : [])),
    ])
      .then(([analyticsList, filesList]) => {
        if (Array.isArray(analyticsList)) {
          const found = analyticsList.find((a: any) => a.id === student.id);
          if (found) {
            setStudentAnalytics({
              watchDetails: found.watchDetails || [],
              quizDetails: found.quizDetails || [],
            });
          }
        }
        if (Array.isArray(filesList)) {
          setAvailableFiles(filesList);
        }
      })
      .catch(() => {})
      .finally(() => setIsLoadingDetails(false));
  }, [isOpen, student?.id]);

  const prevStudentIdRef = useRef<number | null>(null);

  // 1. Sync local student state on prop updates without touching activeTab
  useEffect(() => {
    setLocalStudent(student);
  }, [student]);

  // 2. Reset activeTab ONLY when switching to a different student ID
  useEffect(() => {
    if (student?.id) {
      if (prevStudentIdRef.current !== null && prevStudentIdRef.current !== student.id) {
        setActiveTab("overview");
        setShowMoreActions(false);
      }
      prevStudentIdRef.current = student.id;
    }
  }, [student?.id]);

  if (!isOpen || !student) return null;

  const currentStudent = localStudent || student;
  const receipt = paymentReceipts.find((r) => r.studentId === currentStudent.id);

  const rawSchool = currentStudent.schoolName || currentStudent.school_name || "";
  const resolvedSchoolName = (rawSchool && rawSchool !== "arabic" && rawSchool !== "languages") ? rawSchool : "";
  const resolvedParentPhone = currentStudent.parentPhone || currentStudent.parent_phone || "";
  const resolvedCenterName = currentStudent.centerName || currentStudent.center_name || "";
  const resolvedAppointmentSlot = currentStudent.appointmentSlot || currentStudent.appointment_slot || "";
  const rawTrack = currentStudent.languageTrack || currentStudent.language_track || currentStudent.academicTrack || "";
  const resolvedLanguageTrack = rawTrack === "general" || rawTrack === "arabic" || !rawTrack ? "عربي (عام)" : rawTrack === "languages" ? "لغات (إنجليزي)" : rawTrack;

  const handleOpenEditBooking = () => {
    setEditFormData({
      grade: currentStudent.grade || "",
      centerName: resolvedCenterName || "",
      appointmentSlot: resolvedAppointmentSlot || "",
      schoolName: resolvedSchoolName,
      parentPhone: resolvedParentPhone,
      languageTrack: resolvedLanguageTrack,
      learningMode: currentStudent.learningMode || (resolvedCenterName ? "offline" : "online"),
    });
    setIsEditingBooking(true);
  };

  const handleSaveBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingBooking(true);
    try {
      const res = await fetch(`/api/admin/students/${currentStudent.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          grade: editFormData.grade.trim() || null,
          centerName: editFormData.centerName.trim() || null,
          appointmentSlot: editFormData.appointmentSlot.trim() || null,
          parentPhone: editFormData.parentPhone.trim() || null,
          schoolName: editFormData.schoolName.trim() || null,
          languageTrack: editFormData.languageTrack.trim() || null,
          learningMode: editFormData.learningMode,
          centerConfirmed: Boolean(editFormData.centerName.trim() && editFormData.appointmentSlot.trim()),
        }),
      });

      if (!res.ok) {
        throw new Error("فشل حفظ بيانات حجز السنتر");
      }

      const updated = await res.json();
      const updatedStudent = { ...currentStudent, ...updated, centerConfirmed: true };
      setLocalStudent(updatedStudent);
      onStudentUpdated?.(updatedStudent);
      toast({
        title: "تم تحديث بيانات السنتر بنجاح 📍",
        description: `تم ربط الطالب وتأكيد سنتره بـ ${editFormData.centerName || "السنتر المختار"}`,
      });
      setIsEditingBooking(false);
    } catch (err: any) {
      toast({
        variant: "destructive",
        title: "خطأ في التحديث",
        description: err.message || "حدث خطأ أثناء حفظ التحديث",
      });
    } finally {
      setIsSavingBooking(false);
    }
  };

  const handleUnlockCenter = async () => {
    try {
      const res = await fetch(`/api/admin/students/${currentStudent.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          centerConfirmed: false,
        }),
      });
      if (!res.ok) throw new Error("تعذر فك قفل السنتر");
      const updated = { ...currentStudent, centerConfirmed: false, center_confirmed: false };
      setLocalStudent(updated);
      onStudentUpdated?.(updated);
      toast({
        title: "تم فك قفل السنتر للطالب بنجاح 🔓",
        description: "يستطيع الطالب الآن اختيار وتأكيد سنتره وميعاده مجدداً من حسابه.",
      });
    } catch (err: any) {
      toast({
        variant: "destructive",
        title: "خطأ في فك القفل",
        description: err.message || "حدث خطأ أثناء فك القفل",
      });
    }
  };

  const handleCopyCode = () => {
    if (currentStudent.accessCode) {
      navigator.clipboard.writeText(currentStudent.accessCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleAdminAvatarUpload = async (file?: File) => {
    if (!file || !currentStudent?.id) return;
    if (file.size > 25 * 1024 * 1024) {
      toast({ variant: "destructive", title: "حجم الصورة كبير جداً", description: "الحد الأقصى 25 ميجابايت." });
      return;
    }
    setUploadingAvatar(true);
    try {
      const formData = new FormData();
      formData.append("avatar", file, file.name || "avatar.jpg");
      const res = await fetch(`/api/admin/students/${currentStudent.id}/avatar`, {
        method: "POST",
        credentials: "include",
        body: formData,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "تعذر رفع الصورة");
      }
      const updated = { ...currentStudent, avatarUrl: data.avatarUrl };
      setLocalStudent(updated);
      onStudentUpdated?.(updated);
      toast({ title: "تم حفظ صورة الطالب بنجاح 📸" });
    } catch (err: any) {
      toast({
        variant: "destructive",
        title: "تعذر رفع الصورة",
        description: err.message || "حاول مرة أخرى بصورة أخرى",
      });
    } finally {
      setUploadingAvatar(false);
    }
  };

  const triggerConfirm = (
    title: string,
    description: string,
    variant: "danger" | "warning" | "info",
    action: () => void
  ) => {
    setShowMoreActions(false);
    setConfirmState({
      isOpen: true,
      title,
      description,
      variant,
      action,
    });
  };

  return (
    <>
      <div className="fixed inset-0 z-[80] flex items-center justify-center p-0 sm:p-4 lg:p-6">
        {/* Backdrop */}
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs transition-opacity" onClick={onClose} />

        {/* Drawer Panel */}
        <div className="relative z-10 flex h-dvh w-full flex-col overflow-hidden border border-border bg-card text-foreground shadow-2xl sm:h-[calc(100vh-2rem)] sm:max-w-6xl sm:rounded-[28px] lg:h-[min(900px,calc(100vh-3rem))]">
          {/* Header */}
          <div className="flex items-center justify-between gap-2.5 border-b border-border bg-muted/40 px-3.5 py-3 sm:px-7 sm:py-5 shrink-0">
            <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3.5">
              <input
                ref={adminAvatarInputRef}
                type="file"
                accept="image/*,.heic,.heif,.avif,.jfif,.bmp,.tif,.tiff"
                className="sr-only"
                onChange={(e) => {
                  void handleAdminAvatarUpload(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
              {currentStudent.avatarUrl && currentStudent.avatarUrl.trim() && currentStudent.avatarUrl !== "null" ? (
                <div className="relative h-14 w-14 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowPhotoModal(true)}
                    title="اضغط لتكبير صورة الطالب"
                    className="h-14 w-14 overflow-hidden rounded-2xl border-2 border-blue-500/40 bg-muted shadow-xs hover:border-blue-600 transition cursor-zoom-in"
                  >
                    <img
                      src={currentStudent.avatarUrl}
                      alt={currentStudent.name}
                      className="h-full w-full object-cover"
                    />
                  </button>
                  <button
                    type="button"
                    disabled={uploadingAvatar}
                    onClick={() => adminAvatarInputRef.current?.click()}
                    title="تغيير صورة الطالب"
                    className="absolute -bottom-1 -left-1 grid h-6 w-6 place-items-center rounded-lg border border-border bg-card text-blue-600 shadow-sm hover:bg-blue-50 cursor-pointer"
                  >
                    {uploadingAvatar ? <Loader2 className="h-3 w-3 animate-spin" /> : <Camera className="h-3 w-3" />}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={uploadingAvatar}
                  onClick={() => adminAvatarInputRef.current?.click()}
                  title="رفع صورة للطالب"
                  className="relative flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-2xl border border-dashed border-blue-500/50 bg-blue-500/10 text-xl font-bold text-blue-600 dark:text-blue-400 hover:bg-blue-500/20 transition cursor-pointer"
                >
                  {uploadingAvatar ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    <>
                      <span>{currentStudent.name.charAt(0)}</span>
                      <span className="absolute -bottom-1 -left-1 grid h-5 w-5 place-items-center rounded-md bg-blue-600 text-white shadow-xs">
                        <Camera className="h-3 w-3" />
                      </span>
                    </>
                  )}
                </button>
              )}
              <div className="min-w-0 flex-1">
                <div className="mb-1 flex flex-wrap items-center gap-1.5 sm:gap-2">
                  <h2 className="truncate text-base font-bold text-foreground sm:text-xl">{currentStudent.name}</h2>
                  <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${currentStudent.status === "approved" ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : currentStudent.status === "suspended" ? "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300" : "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300"}`}>
                    {currentStudent.status === "approved" ? "حساب نشط" : currentStudent.status === "suspended" ? "حساب موقوف" : "بانتظار التفعيل"}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span className="dir-ltr text-blue-600 dark:text-blue-400 font-mono font-semibold">{currentStudent.phone}</span>
                  {currentStudent.accessCode && (
                    <button
                      type="button"
                      onClick={handleCopyCode}
                      className="inline-flex items-center gap-1 rounded bg-muted border border-border px-2 py-0.5 text-[11px] font-mono text-blue-600 dark:text-blue-400 hover:bg-muted/80 cursor-pointer"
                    >
                      {copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                      <span>{currentStudent.accessCode}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق ملف الطالب"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-border bg-card text-muted-foreground transition hover:bg-muted hover:text-foreground cursor-pointer sm:h-10 sm:w-10"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Sub-Header Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-3.5 py-2.5 sm:gap-3 sm:px-7 sm:py-3 shrink-0">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              {student.status !== "approved" ? (
                <Button
                  size="sm"
                  onClick={() => onUpdateStatus?.(student.id, "approved")}
                  className="bg-[#10B981] hover:bg-[#059669] text-white font-semibold h-8 text-xs rounded-xl"
                >
                  <UserCheck className="h-3.5 w-3.5 ml-1.5" />
                  {student.status === "suspended" ? "إعادة تفعيل حساب الطالب" : "تفعيل وقبول الطالب"}
                </Button>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] px-3 py-1 text-xs font-bold text-[#10B981]">
                  <Check className="h-3.5 w-3.5" /> حساب نشط ومعتمد
                </span>
              )}

              <Button
                size="sm"
                variant="outline"
                onClick={() => setIsCardModalOpen(true)}
                className="border-blue-200 bg-blue-50 text-xs font-semibold text-blue-700 hover:bg-blue-100 h-8 rounded-xl"
              >
                🎫 بطاقة الطالب (QR Code)
              </Button>

              <Button
                size="sm"
                variant="outline"
                onClick={() => onSendNotificationToStudent?.(student)}
                className="border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold text-[#0F172A] hover:bg-white h-8 rounded-xl"
              >
                <Send className="h-3.5 w-3.5 ml-1.5 text-[#2563EB]" /> إشعار خاص
              </Button>

              {student.phone && (
                <a
                  href={`https://wa.me/${(student.phone.replace(/[^\d+]/g, "").startsWith("0") ? "2" + student.phone.replace(/[^\d+]/g, "") : student.phone.replace(/[^\d+]/g, ""))}?text=${encodeURIComponent(`مرحباً ${student.name} 👋، تواصل من د. محمود المهدي`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 border border-[#A7F3D0] bg-[#ECFDF5] hover:bg-[#D1FAE5] text-[#10B981] text-xs font-semibold h-8 px-3 rounded-xl transition-all"
                >
                  <MessageCircle className="h-3.5 w-3.5 text-[#10B981]" /> تواصل واتساب
                </a>
              )}

              <Button
                size="sm"
                variant="outline"
                onClick={() => onSetMaxDevices?.(student)}
                className="border-purple-200 bg-purple-50 text-xs font-semibold text-purple-700 hover:bg-purple-100 h-8 rounded-xl"
              >
                <Smartphone className="h-3.5 w-3.5 ml-1.5" />
                {(student.maxDevices || 1) === 2 ? "إلغاء الجهاز الثاني" : "السماح بجهاز ثانٍ"}
              </Button>
            </div>

            {/* More Actions Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowMoreActions(!showMoreActions)}
                className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B] hover:bg-white hover:text-[#0F172A]"
              >
                <MoreVertical className="h-4 w-4" />
              </button>

              {showMoreActions && (
                <div className="absolute left-0 top-10 z-20 w-48 rounded-xl border border-[#E2E8F0] bg-white p-1.5 shadow-xl space-y-1">
                  {student.status === "approved" && (
                    <button
                      type="button"
                      onClick={() =>
                        triggerConfirm(
                          "إيقاف حساب الطالب",
                          `هل أنت متأكد من إيقاف حساب الطالب (${student.name})؟ لن يتمكن من مشاهدة الفيديوهات لحين إعادة التفعيل.`,
                          "warning",
                          () => onUpdateStatus?.(student.id, "suspended")
                        )
                      }
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold text-amber-700 hover:bg-amber-50"
                    >
                      <UserX className="h-4 w-4" /> إيقاف الطالب
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      triggerConfirm(
                        "فك قفل الأجهزة",
                        `هل أنت متأكد من إلغاء اقتران الأجهزة الحالية للطالب (${student.name})؟ سيتمكن من التسجيل من جهاز جديد.`,
                        "info",
                        () => onResetDevice?.(student)
                      )
                    }
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold text-[#0F172A] hover:bg-[#F6F8FC]"
                  >
                    <RefreshCw className="h-4 w-4 text-[#2563EB]" /> فك قفل الجهاز
                  </button>

                  {(role === "superadmin" || role === "subadmin") && (
                    <button
                      type="button"
                      onClick={() =>
                        triggerConfirm(
                          "حذف الطالب نهائياً",
                          `تحذير: هل أنت متأكد من حذف الطالب (${student.name}) نهائياً من النظام؟ لا يمكن التراجع عن هذا الإجراء.`,
                          "danger",
                          () => {
                            onDeleteStudent?.(student.id);
                            onClose();
                          }
                        )
                      }
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-4 w-4" /> حذف حساب الطالب
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Navigation Tabs */}
          <div className="grid grid-cols-2 gap-1.5 border-b border-[#E2E8F0] bg-[#F8FAFC] p-2 sm:flex sm:gap-0 sm:overflow-x-auto sm:p-0 sm:px-7 sm:scrollbar-none shrink-0">
            {[
              { id: "overview", label: "نظرة عامة" },
              { id: "payments", label: "الاشتراكات 💳" },
              { id: "summaries", label: "تلخيصات الكشكول 📝" },
              { id: "courses", label: "الكورسات والصلاحيات 📚" },
              { id: "attendance", label: "الحضور والدروس ⏱️" },
              { id: "quizzes", label: "الاختبارات والنتائج 📝" },
              { id: "files", label: "الملفات والمذكرة 📁" },
              { id: "security", label: "الأجهزة والجلسات 📱" },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as any)}
                className={`whitespace-nowrap rounded-lg px-2.5 py-2 text-[11px] font-bold transition-colors text-center sm:rounded-none sm:border-b-2 sm:px-4 sm:py-3 sm:text-xs ${
                  activeTab === tab.id
                    ? "bg-[#EFF6FF] text-[#2563EB] ring-1 ring-[#BFDBFE] sm:bg-transparent sm:ring-0 sm:border-[#2563EB]"
                    : "bg-white/80 text-[#64748B] hover:text-[#0F172A] sm:bg-transparent sm:border-transparent"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Body Content */}
          <div className="flex-1 overflow-y-auto overflow-x-hidden p-3.5 sm:p-7 space-y-5 sm:space-y-6 bg-white">
            {activeTab === "overview" && (
              <div className="grid gap-5 lg:grid-cols-[minmax(0,1.45fr)_minmax(280px,0.75fr)]">
                <section className="min-w-0 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div>
                      <h3 className="text-sm font-bold text-[#0F172A]">بيانات الطالب الأساسية ورغبة الحجز</h3>
                      <p className="mt-1 text-[11px] text-[#64748B]">بيانات التسجيل وتأكيد السنتر والموعد والتواصل.</p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      onClick={handleOpenEditBooking}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] px-3 py-1.5 text-xs font-semibold text-[#2563EB] hover:bg-[#2563EB] hover:text-white transition"
                    >
                      <Edit2 className="h-3.5 w-3.5" /> تعديل بيانات الحجز
                    </Button>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-1.5 relative group hover:border-blue-200 transition-colors">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] text-[#64748B]">المرحلة التعليمية</span>
                        <button
                          type="button"
                          onClick={() => setIsEditingGradeQuickModal(true)}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-[#2563EB] hover:text-[#1D4ED8] hover:underline"
                        >
                          <GraduationCap className="h-3.5 w-3.5" /> تعديل المرحلة
                        </button>
                      </div>
                      <p className="text-sm font-bold text-[#0F172A]">{currentStudent.grade === "أخرى" ? currentStudent.otherGradeDetail || currentStudent.grade : currentStudent.grade || "غير محدد"}</p>
                    </div>
                    <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-1.5">
                      <span className="text-[11px] text-[#64748B]">اسم المدرسة</span>
                      {resolvedSchoolName ? (
                        <p className="text-xs font-bold text-[#0F172A]">{resolvedSchoolName}</p>
                      ) : (
                        <button
                          type="button"
                          onClick={handleOpenEditBooking}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:underline"
                        >
                          <Plus className="h-3 w-3" /> أضف اسم المدرسة
                        </button>
                      )}
                    </div>
                    <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-1.5">
                      <span className="text-[11px] text-[#64748B]">الشعبة والمسار</span>
                      <p className="text-xs font-bold text-purple-700">{resolvedLanguageTrack}</p>
                    </div>
                    <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-1.5">
                      <span className="text-[11px] text-[#64748B]">تليفون ولي الأمر</span>
                      {resolvedParentPhone ? (
                        <p className="text-xs font-bold text-amber-800 dir-ltr text-right">{resolvedParentPhone}</p>
                      ) : (
                        <button
                          type="button"
                          onClick={handleOpenEditBooking}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 hover:underline"
                        >
                          <Plus className="h-3 w-3" /> أضف رقم ولي الأمر
                        </button>
                      )}
                    </div>
                    <div className="rounded-2xl border border-border bg-muted/40 p-4 space-y-2">
                      <span className="block text-[11px] font-semibold text-muted-foreground">السنتر المختار</span>
                      {resolvedCenterName ? (
                        <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400">{resolvedCenterName}</p>
                      ) : (
                        <button
                          type="button"
                          onClick={handleOpenEditBooking}
                          className="inline-flex items-center gap-1 rounded-lg border border-dashed border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" /> حدد السنتر الآن
                        </button>
                      )}
                    </div>
                    <div className="rounded-2xl border border-border bg-muted/40 p-4 space-y-2">
                      <span className="block text-[11px] font-semibold text-muted-foreground">الموعد المتاح</span>
                      {resolvedAppointmentSlot ? (
                        <p className="text-xs font-bold text-amber-700 dark:text-amber-300">{resolvedAppointmentSlot}</p>
                      ) : (
                        <button
                          type="button"
                          onClick={handleOpenEditBooking}
                          className="inline-flex items-center gap-1 rounded-lg border border-dashed border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-xs font-bold text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" /> حدد موعد الحضور
                        </button>
                      )}
                    </div>
                    <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-1.5">
                      <span className="text-[11px] text-[#64748B]">نظام الحضور</span>
                      <p className="text-xs font-bold text-[#2563EB]">
                        {currentStudent.learningMode === "offline" || resolvedCenterName ? "أوفلاين (السنتر)" : "أونلاين بالكامل"}
                      </p>
                    </div>
                    <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-1.5">
                      <span className="text-[11px] text-[#64748B]">المحافظة / المدينة</span>
                      <p className="text-xs font-bold text-[#0F172A]">
                        {currentStudent.governorate ? `${currentStudent.governorate} - ${currentStudent.city || ""}` : "الشرقية - الزقازيق"}
                      </p>
                    </div>
                    <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-1.5">
                      <span className="text-[11px] text-[#64748B]">تأكيد السنتر للطالب</span>
                      <div className="flex items-center justify-between gap-1 pt-0.5">
                        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-black ${
                          currentStudent.centerConfirmed || (currentStudent as any).center_confirmed
                            ? "bg-emerald-100 text-emerald-800 border border-emerald-300"
                            : "bg-amber-100 text-amber-800 border border-amber-300"
                        }`}>
                          {currentStudent.centerConfirmed || (currentStudent as any).center_confirmed ? "مؤكد نهائياً 🔒" : "غير مؤكد ⚠️"}
                        </span>
                        {(currentStudent.centerConfirmed || (currentStudent as any).center_confirmed) && (
                          <button
                            type="button"
                            onClick={handleUnlockCenter}
                            className="text-[10px] font-bold text-blue-600 hover:text-blue-800 hover:underline"
                            title="السماح للطالب باختيار السنتر مجدداً من حسابه"
                          >
                            🔓 فك القفل
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-1.5">
                      <span className="text-[11px] text-[#64748B]">تاريخ التسجيل</span>
                      <p className="text-xs font-semibold text-[#475569]">
                        {currentStudent.createdAt ? new Date(currentStudent.createdAt).toLocaleDateString("ar-EG") : "غير تواريخ"}
                      </p>
                    </div>
                  </div>

                  {receipt && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-amber-800">
                          إيصال دفع مرفوع بتاريخ {new Date(receipt.createdAt).toLocaleDateString("ar-EG")}
                        </span>
                        <a
                          href={`/api/admin/payment-receipts/${receipt.id}/image`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-[#BFDBFE] bg-white px-3 py-1 text-xs font-bold text-[#2563EB] hover:bg-[#EFF6FF]"
                        >
                          <Eye className="h-3.5 w-3.5" /> معاينة الصورة
                        </a>
                      </div>
                    </div>
                  )}
                </section>

                <aside className="space-y-4">
                  <div>
                    <h3 className="text-sm font-bold text-[#0F172A]">ملخص الحساب</h3>
                    <p className="mt-1 text-[11px] text-[#64748B]">أهم الحالات والصلاحيات الحالية.</p>
                  </div>
                  <div className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC]">
                    {(() => {
                      const activeDevicesCount = Array.isArray(currentStudent.boundDevices) && currentStudent.boundDevices.length > 0
                        ? currentStudent.boundDevices.length
                        : (currentStudent.deviceId ? 1 : 0);
                      const maxAllowed = currentStudent.maxDevices || 2;
                      return [
                        ["حالة الاشتراك", currentStudent.paymentStatus === "paid" ? "مدفوع" : currentStudent.paymentStatus === "pending_review" ? "قيد المراجعة" : "مجاني"],
                        ["الكورسات المخصصة", (currentStudent.enrolledCourseIds?.length ?? 0) === 0 ? "كل كورسات المرحلة" : `${currentStudent.enrolledCourseIds?.length} كورس`],
                        ["الأجهزة النشطة / المسموحة", `${activeDevicesCount} من ${maxAllowed} جهاز`],
                        ["الهاتف", currentStudent.phone || "غير مسجل"],
                        ["كود الوصول", currentStudent.accessCode || "غير متاح"],
                      ].map(([label, value], index) => (
                        <div key={label} className={`flex items-center justify-between gap-4 px-4 py-3.5 ${index ? "border-t border-[#E2E8F0]" : ""}`}>
                          <span className="text-[11px] font-semibold text-[#64748B]">{label}</span>
                          <strong className="max-w-[180px] truncate text-left text-xs text-[#0F172A]" title={value}>{value}</strong>
                        </div>
                      ));
                    })()}
                  </div>
                  <button type="button" onClick={() => setActiveTab("courses")} className="flex w-full items-center justify-between rounded-2xl border border-[#BFDBFE] bg-[#EFF6FF] p-4 text-right transition hover:bg-[#DBEAFE]">
                    <span><strong className="block text-xs text-[#2563EB]">إدارة كورسات الطالب</strong><small className="mt-1 block text-[10px] text-[#64748B]">عرض وتعديل صلاحيات الكورسات</small></span>
                    <BookOpen className="h-5 w-5 text-[#2563EB]" />
                  </button>
                </aside>
              </div>
            )}

            {activeTab === "payments" && (
              <div className="space-y-4">
                <div className="flex flex-col gap-4 rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-5 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <span className="text-xs font-bold text-[#0F172A]">حالة الاشتراك الحالية</span>
                    <p className="text-xs text-[#64748B]">حدد ما إذا كان الطالب مشترك مدفوع أو مجاني.</p>
                  </div>
                  <select
                    value={student.paymentStatus || "unpaid"}
                    onChange={(e) => onUpdatePaymentStatus?.(student, e.target.value)}
                    className="rounded-xl border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-bold text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                  >
                    <option value="unpaid">مشاهدة مجانية (أول كورسين)</option>
                    <option value="pending_review">إيصال قيد المراجعة</option>
                    <option value="paid">اشتراك مدفوع (فتح الكل)</option>
                  </select>
                </div>

                {receipt ? (
                  <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold text-[#0F172A]">إيصال الدفع البنكي / المحفظة الإلكترونية</h4>
                      <a
                        href={`/api/admin/payment-receipts/${receipt.id}/image`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-[#2563EB] hover:underline font-semibold"
                      >
                        <ExternalLink className="h-3.5 w-3.5" /> فتح الصورة في نافذة جديدة
                      </a>
                    </div>
                    <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white p-2 text-center">
                      <img
                        src={`/api/admin/payment-receipts/${receipt.id}/image`}
                        alt="إيصال الدفع"
                        className="mx-auto max-h-[520px] rounded-lg object-contain"
                      />
                    </div>
                    {receipt.status !== "approved" && (
                      <Button
                        size="sm"
                        onClick={() => onApproveReceipt?.(receipt.id)}
                        className="w-full bg-[#10B981] hover:bg-[#059669] text-white font-semibold h-9 text-xs rounded-xl"
                      >
                        <UserCheck className="h-4 w-4 ml-1.5" /> تأكيد الإيصال وتفعيل الاشتراك
                      </Button>
                    )}
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-[#E2E8F0] bg-[#F8FAFC] p-6 text-center text-xs text-[#64748B]">
                    لم يقم الطالب برفع إيصال دفع إلكتروني حتى الآن.
                  </div>
                )}
              </div>
            )}

            {activeTab === "courses" && (
              <div className="space-y-4">
                <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 sm:p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3">
                    <div>
                      <h4 className="text-xs font-bold text-[#0F172A]">الكورسات المتاحة للطالب بالظبط</h4>
                      <p className="text-[11px] text-[#64748B]">حدد الكورسات المسموح بها بشكل خاص لهذا الطالب.</p>
                    </div>
                    <span className="rounded-full bg-[#EFF6FF] border border-[#BFDBFE] px-3 py-0.5 text-xs font-semibold text-[#2563EB]">
                      {(student.enrolledCourseIds?.length ?? 0) === 0 ? "كل كورسات المرحلة تلقائياً" : `${student.enrolledCourseIds?.length} كورس`}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-2 pt-2 sm:grid-cols-2 xl:grid-cols-3">
                    {learningCourses.map((c) => {
                      const isSelected = (currentStudent.enrolledCourseIds ?? []).includes(c.id);
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            const current = currentStudent.enrolledCourseIds ?? [];
                            const updated = isSelected
                              ? current.filter((id) => id !== c.id)
                              : [...current, c.id];
                            setLocalStudent((prev) => prev ? { ...prev, enrolledCourseIds: updated } : prev);
                            onUpdateStudentCourses?.(currentStudent, updated);
                          }}
                          className={`flex items-center justify-between rounded-xl px-3 py-2.5 text-xs font-semibold border transition-all ${
                            isSelected
                              ? "border-[#2563EB] bg-[#EFF6FF] text-[#2563EB]"
                              : "border-[#E2E8F0] bg-white text-[#475569] hover:border-[#BFDBFE]"
                          }`}
                        >
                          <span className="dir-ltr text-right">{c.title}</span>
                          <span className={`h-4 w-4 rounded flex items-center justify-center border ${isSelected ? "border-[#2563EB] bg-[#2563EB] text-white" : "border-[#CBD5E1]"}`}>
                            {isSelected && <Check className="h-3 w-3 stroke-[3]" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {activeTab === "attendance" && (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                  <div>
                    <h4 className="text-xs font-bold text-[#0F172A]">سجل مشاهدة الدروس والحضور</h4>
                    <p className="text-[11px] text-[#64748B]">إجمالي الدروس والدروس المكتملة ومشاهدات الطالب الأخيرة</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] px-3 py-1 text-xs font-semibold text-[#2563EB]">
                      {studentAnalytics?.watchDetails?.length ?? 0} درس مطلع عليه
                    </span>
                    <span className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-1 text-xs font-semibold text-[#10B981]">
                      {studentAnalytics?.watchDetails?.filter((w) => w.completed).length ?? 0} مكتمل
                    </span>
                  </div>
                </div>

                {isLoadingDetails ? (
                  <div className="flex items-center justify-center py-10 text-xs font-semibold text-[#64748B]">
                    <Loader2 className="h-5 w-5 animate-spin text-[#2563EB] ml-2" />
                    جاري تحميل سجل حضور ومشاهدات الطالب...
                  </div>
                ) : (studentAnalytics?.watchDetails?.length ?? 0) === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-8 text-center space-y-2">
                    <BookOpen className="mx-auto h-8 w-8 text-[#94A3B8]" />
                    <p className="text-xs font-bold text-[#475569]">لا توجد سجلات مشاهدة دروس حتى الآن</p>
                    <p className="text-[11px] text-[#64748B]">سيظهر هنا تلقائياً أي درس يشاهده الطالب أو يكتمل حضوره فيه.</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {studentAnalytics?.watchDetails.map((w, idx) => (
                      <div key={idx} className="flex flex-col sm:flex-row sm:items-center justify-between rounded-xl border border-[#E2E8F0] bg-white p-3.5 gap-3 hover:border-[#BFDBFE] transition">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className={`h-2 w-2 rounded-full ${w.completed ? "bg-[#10B981]" : "bg-[#F59E0B]"}`} />
                            <h5 className="text-xs font-bold text-[#0F172A]">{w.videoTitle}</h5>
                          </div>
                          <div className="flex items-center gap-3 text-[11px] text-[#64748B]">
                            <span className="rounded bg-[#F1F5F9] px-2 py-0.5 font-medium">{w.stage || w.category || "المنهج"}</span>
                            <span>آخر مشاهدة: {w.updatedAt ? new Date(w.updatedAt).toLocaleDateString("ar-EG", { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "مؤخراً"}</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-3 self-end sm:self-center">
                          <div className="w-28 space-y-1 text-left dir-ltr">
                            <div className="flex justify-between text-[10px] font-semibold text-[#64748B]">
                              <span>{Math.round(w.progress || 0)}%</span>
                              <span>{w.completed ? "مكتمل" : "جاري"}</span>
                            </div>
                            <div className="h-1.5 w-full rounded-full bg-[#E2E8F0] overflow-hidden">
                              <div className={`h-full rounded-full ${w.completed ? "bg-[#10B981]" : "bg-[#2563EB]"}`} style={{ width: `${Math.min(100, Math.max(0, w.progress || 0))}%` }} />
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === "quizzes" && (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                  <div>
                    <h4 className="text-xs font-bold text-[#0F172A]">نتائج واختبارات الطالب التقييمية</h4>
                    <p className="text-[11px] text-[#64748B]">محاولات الاختبارات والدرجات التي أحرزها الطالب في المنصة</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] px-3 py-1 text-xs font-semibold text-[#2563EB]">
                      {studentAnalytics?.quizDetails?.length ?? 0} محاولة
                    </span>
                    <span className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-1 text-xs font-semibold text-[#10B981]">
                      {studentAnalytics?.quizDetails?.filter((q) => q.passed).length ?? 0} ناجح
                    </span>
                  </div>
                </div>

                {isLoadingDetails ? (
                  <div className="flex items-center justify-center py-10 text-xs font-semibold text-[#64748B]">
                    <Loader2 className="h-5 w-5 animate-spin text-[#2563EB] ml-2" />
                    جاري تحميل نتائج اختبارات الطالب...
                  </div>
                ) : (studentAnalytics?.quizDetails?.length ?? 0) === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-8 text-center space-y-2">
                    <Award className="mx-auto h-8 w-8 text-[#94A3B8]" />
                    <p className="text-xs font-bold text-[#475569]">لا توجد محاولات اختبارات مسجلة حتى الآن</p>
                    <p className="text-[11px] text-[#64748B]">ستظهر هنا تلقائياً نتائج ودرجات جميع الاختبارات والتمارين المكتملة.</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {studentAnalytics?.quizDetails.map((q, idx) => (
                      <div key={idx} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-white p-3.5 hover:border-[#BFDBFE] transition">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${q.passed ? "bg-[#ECFDF5] text-[#10B981] border border-[#A7F3D0]" : "bg-red-50 text-red-600 border border-red-200"}`}>
                              {q.passed ? "تم الاجتياز 🟢" : "لم يجتز 🔴"}
                            </span>
                            <h5 className="text-xs font-bold text-[#0F172A]">اختبار تقييمي #{q.quizId}</h5>
                          </div>
                          <p className="text-[11px] text-[#64748B]">
                            التاريخ: {q.createdAt ? new Date(q.createdAt).toLocaleDateString("ar-EG", { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "مؤخراً"}
                            {q.timeSpentSeconds ? ` • المستغرق: ${Math.round(q.timeSpentSeconds / 60)} دقيقة` : ""}
                          </p>
                        </div>
                        <div className="flex items-center gap-3">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={async () => {
                              try {
                                const res = await fetch(`/api/admin/learning/quizzes/${q.quizId}/extra-attempts`, {
                                  method: "POST",
                                  credentials: "include",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({ studentId: student.id, extraAttempts: 1 }),
                                });
                                if (!res.ok) throw new Error("فشل منح المحاولة الإضافية");
                                toast({ title: "تم بنجاح 🎓", description: `تم منح الطالب محاولة إضافية للاختبار #${q.quizId}` });
                                setIsLoadingDetails(true);
                                Promise.all([
                                  fetch("/api/admin/students/analytics", { credentials: "include" }).then((r) => (r.ok ? r.json() : [])),
                                ])
                                  .then(([analyticsList]) => {
                                    if (Array.isArray(analyticsList)) {
                                      const found = analyticsList.find((a: any) => a.id === student.id);
                                      if (found) {
                                        setStudentAnalytics({
                                          watchDetails: found.watchDetails || [],
                                          quizDetails: found.quizDetails || [],
                                        });
                                      }
                                    }
                                  })
                                  .finally(() => setIsLoadingDetails(false));
                              } catch (err) {
                                toast({ variant: "destructive", title: "خطأ", description: (err as Error).message });
                              }
                            }}
                            className="h-7 text-[11px] font-bold bg-[#EFF6FF] text-[#2563EB] border-[#BFDBFE] hover:bg-[#DBEAFE] whitespace-nowrap"
                          >
                            ➕ منح محاولة إضافية
                          </Button>
                          <div className="text-left dir-ltr">
                            <span className={`text-base font-extrabold ${q.passed ? "text-[#10B981]" : "text-red-600"}`}>
                              {q.score}%
                            </span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === "files" && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                  <div>
                    <h4 className="text-xs font-bold text-[#0F172A]">المذكرات والملفات المتاحة للطالب</h4>
                    <p className="text-[11px] text-[#64748B]">الملفات التعليمية والشروحات المحملة في مرحلة الطالب</p>
                  </div>
                  <span className="rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] px-3 py-1 text-xs font-semibold text-[#2563EB]">
                    {availableFiles.length} ملف ومذكرة
                  </span>
                </div>

                {isLoadingDetails ? (
                  <div className="flex items-center justify-center py-10 text-xs font-semibold text-[#64748B]">
                    <Loader2 className="h-5 w-5 animate-spin text-[#2563EB] ml-2" />
                    جاري تحميل المذكرات والملفات...
                  </div>
                ) : availableFiles.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-8 text-center space-y-2">
                    <FileText className="mx-auto h-8 w-8 text-[#94A3B8]" />
                    <p className="text-xs font-bold text-[#475569]">لا توجد مذكرات أو ملفات مرفوعة حالياً</p>
                    <p className="text-[11px] text-[#64748B]">عند رفع مذكرات جديدة من لوحة الإدارة ستظهر هنا فوراً.</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {availableFiles.map((file) => {
                      const fileMb = (file.sizeBytes / (1024 * 1024)).toFixed(1);
                      return (
                        <div key={file.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-white p-3.5 hover:border-[#BFDBFE] transition">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <FileText className="h-4 w-4 text-[#2563EB]" />
                              <h5 className="text-xs font-bold text-[#0F172A]">{file.title}</h5>
                            </div>
                            <p className="text-[11px] text-[#64748B]">
                              {file.category} • {fileMb} MB • {file.stage || "عام"}
                            </p>
                          </div>
                          <a
                            href={`/api/learning/files/${file.id}/preview`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold text-[#0F172A] transition hover:bg-[#EFF6FF] hover:border-[#BFDBFE] hover:text-[#2563EB]"
                          >
                            <Eye className="h-3.5 w-3.5 text-[#2563EB]" />
                            <span>معاينة للعرض فقط</span>
                          </a>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {activeTab === "summaries" && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3">
                  <div>
                    <h3 className="text-sm font-bold text-[#0F172A]">تلخيصات ومذكرات الطالب الكشكولية 📝</h3>
                    <p className="text-xs text-[#64748B] mt-0.5">استعرض كافة المذكرات المرفوعة من هذا الطالب وحالة المراجعة.</p>
                  </div>
                  <span className="text-xs font-extrabold text-[#2563EB] bg-[#EFF6FF] px-2.5 py-1 rounded-lg">
                    {studentSummaries.length} ملخص
                  </span>
                </div>

                {loadingSummaries ? (
                  <div className="flex items-center justify-center p-8 text-xs font-bold text-[#64748B]">
                    <Loader2 className="h-5 w-5 text-[#2563EB] animate-spin ml-2" />
                    <span>جاري تحميل ملخصات الطالب...</span>
                  </div>
                ) : studentSummaries.length === 0 ? (
                  <div className="text-center p-8 rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC]">
                    <FileText className="mx-auto h-8 w-8 text-slate-300 mb-2" />
                    <span className="text-xs font-bold text-[#0F172A] block">لم يقم الطالب برفع أي تلخيصات بعد</span>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {studentSummaries.map((s) => (
                      <div key={s.id} className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <h4 className="text-xs font-black text-[#0F172A]">{s.lessonTitle}</h4>
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            s.status === "reviewed" ? "bg-emerald-100 text-emerald-800" : s.status === "needs_revision" ? "bg-rose-100 text-rose-800" : "bg-amber-100 text-amber-800"
                          }`}>
                            {s.status === "reviewed" ? "معتمد ⭐" : s.status === "needs_revision" ? "تعديل ⚠️" : "معلق ⏳"}
                          </span>
                        </div>
                        {s.imageUrls && s.imageUrls.length > 0 && (
                          <div className="flex gap-1.5 overflow-x-auto">
                            {s.imageUrls.map((url, i) => (
                              <a key={i} href={url} target="_blank" rel="noreferrer" className="h-14 w-14 rounded-lg overflow-hidden border border-[#E2E8F0] shrink-0">
                                <img src={url} alt="" className="h-full w-full object-cover" />
                              </a>
                            ))}
                          </div>
                        )}
                        {s.adminFeedback && (
                          <p className="text-[11px] bg-blue-50 text-blue-900 p-2 rounded-lg font-semibold">
                            ملاحظة المعلم: {s.adminFeedback}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === "security" && (
              <div className="space-y-4 text-right" dir="rtl">
                {/* 1. Device Lock Card */}
                <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-2xs">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Shield className="h-4 w-4 text-[#2563EB]" />
                      <h4 className="text-xs font-bold text-[#0F172A]">الأجهزة المربوطة بالحساب (Device Lock)</h4>
                    </div>
                    <p className="text-xs text-[#64748B] font-mono dir-ltr text-right">
                      {student.deviceId || student.boundDevices?.[0] || "لا يوجد جهاز مقترن حالياً"}
                    </p>
                    <div className="flex items-center gap-2 pt-1">
                      <span className="text-[11px] font-semibold text-[#475569]">
                        الحد الأقصى للأجهزة: <strong className="text-[#2563EB]">{student.maxDevices || 2} أجهزة</strong>
                      </span>
                      {student.boundDevices && student.boundDevices.length > 0 && (
                        <span className="text-[10px] font-bold text-slate-500 bg-slate-200/60 px-2 py-0.5 rounded-full">
                          مسجل {student.boundDevices.length} جهاز
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 w-full sm:w-auto">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => onResetDevice?.(student)}
                      className="w-full sm:w-auto border-[#E2E8F0] bg-white text-xs font-bold text-[#0F172A] hover:bg-[#F6F8FC] cursor-pointer"
                    >
                      <RefreshCw className="h-3.5 w-3.5 ml-1 text-[#2563EB]" /> فك قفل الجهاز
                    </Button>
                  </div>
                </div>

                {/* 2. Login Activity Stats */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="rounded-xl border border-[#E2E8F0] bg-white p-3.5 space-y-1">
                    <span className="text-[11px] font-bold text-[#64748B]">تاريخ آخر دخول (Last Login):</span>
                    <p className="text-xs font-extrabold text-[#0F172A]">
                      {student.lastLoginAt ? formatDate(student.lastLoginAt) : "لم يسجل دخول من قبل"}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#E2E8F0] bg-white p-3.5 space-y-1">
                    <span className="text-[11px] font-bold text-[#64748B]">آخر نشاط بالمنصة (Last Active):</span>
                    <p className="text-xs font-extrabold text-[#0F172A]">
                      {student.lastActiveAt ? formatDate(student.lastActiveAt) : "غير متاح"}
                    </p>
                  </div>
                </div>

                {/* 3. Detailed Student Login History Log */}
                <div className="space-y-3 pt-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-2.5">
                    <div className="flex items-center gap-2">
                      <Clock className="h-4 w-4 text-[#2563EB]" />
                      <h4 className="text-xs font-bold text-[#0F172A]">سجل حركات تسجيل الدخول (Login Audit History)</h4>
                    </div>
                    <span className="text-xs font-extrabold text-[#2563EB] bg-[#EFF6FF] px-2.5 py-0.5 rounded-lg border border-[#BFDBFE]">
                      {loginLogs.length} محاولة دخول
                    </span>
                  </div>

                  {loadingLoginLogs ? (
                    <div className="flex items-center justify-center p-8 text-xs font-bold text-[#64748B]">
                      <Loader2 className="h-5 w-5 text-[#2563EB] animate-spin ml-2" />
                      <span>جاري تحميل سجل عمليات الدخول...</span>
                    </div>
                  ) : loginLogs.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-6 text-center space-y-1">
                      <Clock className="mx-auto h-7 w-7 text-[#94A3B8]" />
                      <p className="text-xs font-bold text-[#475569]">لا توجد عمليات دخول مسجلة مؤخراً</p>
                      <p className="text-[11px] text-[#64748B]">ستظهر هنا كافة حركات الدخول القادمة بهذا الحساب تلقائياً.</p>
                    </div>
                  ) : (
                    <div className="overflow-x-auto rounded-xl border border-[#E2E8F0] bg-white">
                      <table className="w-full text-right text-xs">
                        <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0] font-bold">
                          <tr>
                            <th className="p-3 text-right">التاريخ والوقت</th>
                            <th className="p-3 text-right">عنوان الـ IP</th>
                            <th className="p-3 text-right">معرف الجهاز</th>
                            <th className="p-3 text-right">المتصفح / النظام</th>
                            <th className="p-3 text-center">الحالة</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E2E8F0]">
                          {loginLogs.map((log) => (
                            <tr key={log.id} className="hover:bg-[#F8FAFC] transition-colors">
                              <td className="p-3 font-semibold text-[#0F172A] whitespace-nowrap">
                                {formatDate(log.createdAt)}
                              </td>
                              <td className="p-3 font-mono dir-ltr text-right text-[#475569] font-bold">
                                {log.ipAddress || "غير متاح"}
                              </td>
                              <td className="p-3 font-mono dir-ltr text-right text-[#64748B] text-[11px] truncate max-w-[140px]" title={log.deviceId || ""}>
                                {log.deviceId ? `${log.deviceId.slice(0, 14)}...` : "غير متاح"}
                              </td>
                              <td className="p-3 text-[#64748B] text-[11px] truncate max-w-[180px]" title={log.userAgent || ""}>
                                {log.userAgent ? (
                                  log.userAgent.includes("Chrome") ? "Chrome" : log.userAgent.includes("Safari") ? "Safari" : log.userAgent.includes("Firefox") ? "Firefox" : "متصفح الويب"
                                ) : "عام"}
                              </td>
                              <td className="p-3 text-center">
                                {log.status === "blocked" ? (
                                  <span className="inline-flex items-center gap-1 rounded-md bg-rose-50 px-2 py-0.5 text-[10px] font-extrabold text-rose-700 border border-rose-200">
                                    محظورة 🚫
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-extrabold text-emerald-700 border border-emerald-200">
                                    ناجحة ✓
                                  </span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Confirmation Safeguard Modal */}
      <AdminConfirmDialog
        isOpen={confirmState.isOpen}
        title={confirmState.title}
        description={confirmState.description}
        studentName={student.name}
        variant={confirmState.variant}
        onConfirm={() => {
          confirmState.action();
          setConfirmState((prev) => ({ ...prev, isOpen: false }));
        }}
        onCancel={() => setConfirmState((prev) => ({ ...prev, isOpen: false }))}
      />

      {/* Edit Center Booking & School Details Modal */}
      {isEditingBooking && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/40 p-3 sm:p-4 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-2xl border border-[#E2E8F0] bg-white p-4 sm:p-6 text-right shadow-2xl space-y-4 text-[#0F172A]">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
              <div className="flex items-center gap-2 text-[#0F172A]">
                <Building2 className="h-5 w-5 text-[#2563EB]" />
                <h3 className="text-base font-bold">تعديل بيانات حجز السنتر والمدرسة</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsEditingBooking(false)}
                className="rounded-lg p-1.5 text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveBooking} className="space-y-4 text-xs font-semibold">
              <div className="rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] p-3 text-[#0F172A]">
                <span className="text-[#64748B] text-[11px] block">اسم الطالب:</span>
                <strong className="text-sm font-bold text-[#0F172A]">{currentStudent.name}</strong>
                <span className="text-[#64748B] text-[11px] mr-2">({currentStudent.phone})</span>
              </div>

              {/* Educational Stage */}
              <div className="space-y-1.5">
                <label className="block text-[#475569]">المرحلة التعليمية والدراسية</label>
                <select
                  value={editFormData.grade}
                  onChange={(e) => setEditFormData({ ...editFormData, grade: e.target.value })}
                  className="h-11 w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 text-[#0F172A] font-bold outline-none focus:border-[#2563EB]"
                >
                  <StageSelectOptions currentGrade={currentStudent.grade} />
                </select>
              </div>

              {/* Learning Mode */}
              <div className="space-y-1.5">
                <label className="block text-[#475569]">نظام الحضور والدراسة</label>
                <select
                  value={editFormData.learningMode}
                  onChange={(e) => setEditFormData({ ...editFormData, learningMode: e.target.value as any })}
                  className="h-11 w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 text-[#0F172A] outline-none focus:border-[#2563EB]"
                >
                  <option value="offline">أوفلاين (حضور بالسنتر بالزقازيق)</option>
                  <option value="online">أونلاين بالكامل عبر المنصة</option>
                </select>
              </div>

              {/* Center Name */}
              <div className="space-y-1.5">
                <label className="block text-[#475569]">السنتر المختار بالزقازيق</label>
                <select
                  value={editFormData.centerName}
                  onChange={(e) => setEditFormData({ ...editFormData, centerName: e.target.value })}
                  className="h-11 w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 text-[#0F172A] outline-none focus:border-[#2563EB] font-bold"
                >
                  <option value="">-- بدون سنتر محدد --</option>
                  {OFFICIAL_CENTERS.map((c) => (
                    <option key={c.name} value={c.name}>
                      {c.name} ({c.location})
                    </option>
                  ))}
                  {editFormData.centerName && !OFFICIAL_CENTERS.some((c) => c.name === editFormData.centerName) && (
                    <option value={editFormData.centerName}>
                      {editFormData.centerName} (السنتر المخصص الحالي)
                    </option>
                  )}
                </select>
              </div>

              {/* Appointment Slot */}
              <div className="space-y-1.5">
                <label className="block text-[#475569]">موعد المجموعة المتاح</label>
                <select
                  value={editFormData.appointmentSlot}
                  onChange={(e) => setEditFormData({ ...editFormData, appointmentSlot: e.target.value })}
                  className="h-11 w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 text-[#0F172A] outline-none focus:border-[#2563EB]"
                >
                  <option value="">-- بدون موعد محدد --</option>
                  {OFFICIAL_SLOTS.map((slot) => (
                    <option key={slot} value={slot}>
                      {slot}
                    </option>
                  ))}
                  {editFormData.appointmentSlot && !OFFICIAL_SLOTS.includes(editFormData.appointmentSlot) && (
                    <option value={editFormData.appointmentSlot}>
                      {editFormData.appointmentSlot} (الموعد الحالي)
                    </option>
                  )}
                </select>
              </div>

              {/* School Name & Parent Phone */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-[#475569]">اسم المدرسة</label>
                  <input
                    type="text"
                    value={editFormData.schoolName}
                    onChange={(e) => setEditFormData({ ...editFormData, schoolName: e.target.value })}
                    placeholder="مثال: مدرسة السادات الثانوية"
                    className="h-11 w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 text-[#0F172A] outline-none focus:border-[#2563EB]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[#475569]">رقم ولي الأمر</label>
                  <input
                    type="tel"
                    value={editFormData.parentPhone}
                    onChange={(e) => setEditFormData({ ...editFormData, parentPhone: e.target.value })}
                    placeholder="01XXXXXXXXX"
                    dir="ltr"
                    className="h-11 w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 text-[#0F172A] font-mono text-left outline-none focus:border-[#2563EB]"
                  />
                </div>
              </div>

              {/* Language Track */}
              <div className="space-y-1.5">
                <label className="block text-[#475569]">الشعبة / المسار اللغوي</label>
                <select
                  value={editFormData.languageTrack}
                  onChange={(e) => setEditFormData({ ...editFormData, languageTrack: e.target.value })}
                  className="h-11 w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 text-[#0F172A] outline-none focus:border-[#2563EB]"
                >
                  <option value="عربي">عربي (عام)</option>
                  <option value="لغات (إنجليزي)">لغات (إنجليزي)</option>
                  <option value="لغات (فرنسي)">لغات (فرنسي)</option>
                  <option value="علمي علوم">علمي علوم</option>
                  <option value="علمي رياضة">علمي رياضة</option>
                </select>
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-[#E2E8F0]">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsEditingBooking(false)}
                  className="border-[#E2E8F0] bg-white text-[#475569] hover:bg-[#F6F8FC]"
                >
                  إلغاء
                </Button>
                <Button
                  type="submit"
                  disabled={isSavingBooking}
                  className="bg-[#2563EB] hover:bg-[#1D4ED8] text-white min-w-[120px]"
                >
                  {isSavingBooking ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin ml-1.5" /> جاري الحفظ...
                    </>
                  ) : (
                    <>
                      <Save className="h-4 w-4 ml-1.5" /> حفظ البيانات
                    </>
                  )}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable Student Card Modal */}
      <StudentCardModal
        students={currentStudent ? [currentStudent] : []}
        isOpen={isCardModalOpen}
        onClose={() => setIsCardModalOpen(false)}
      />

      {/* Quick Change Student Stage Modal */}
      <ChangeStudentStageModal
        isOpen={isEditingGradeQuickModal}
        onClose={() => setIsEditingGradeQuickModal(false)}
        student={currentStudent}
        onStageUpdated={(updated) => {
          const updatedStudent = { ...currentStudent, ...updated };
          setLocalStudent(updatedStudent);
          onStudentUpdated?.(updatedStudent);
        }}
      />
      {/* Full-Size Student Photo Modal */}
      {showPhotoModal && currentStudent.avatarUrl && (
        <div
          className="fixed inset-0 z-[160] flex items-center justify-center bg-black/80 p-4"
          dir="rtl"
          onClick={() => setShowPhotoModal(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl border border-border bg-card shadow-2xl overflow-hidden text-right"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative bg-slate-950 aspect-square w-full flex items-center justify-center overflow-hidden">
              <img src={currentStudent.avatarUrl} alt={currentStudent.name} className="h-full w-full object-contain" />
              <button
                type="button"
                onClick={() => setShowPhotoModal(false)}
                className="absolute top-3 left-3 h-9 w-9 rounded-full bg-black/70 hover:bg-black text-white grid place-items-center cursor-pointer"
                title="إغلاق"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-4 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-black text-foreground">{currentStudent.name}</h3>
                <p className="text-xs text-muted-foreground font-mono mt-0.5" dir="ltr">
                  {currentStudent.accessCode || currentStudent.phone}
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={uploadingAvatar}
                onClick={() => adminAvatarInputRef.current?.click()}
                className="rounded-xl text-xs font-bold gap-1.5 cursor-pointer"
              >
                {uploadingAvatar ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Camera className="h-3.5 w-3.5" />}
                تغيير الصورة
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
