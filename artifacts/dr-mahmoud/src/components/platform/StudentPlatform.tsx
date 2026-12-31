import { Fragment, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "wouter";
import { AnimatePresence, motion } from "framer-motion";
import {
  BarChart3,
  Bell,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ClipboardCheck,
  Clock,
  FileText,
  FolderOpen,
  Home,
  Loader2,
  Lock,
  LogOut,
  MessageCircle,
  Play,
  ShieldCheck,
  Star,
  Trophy,
  User,
  UserPlus,
  Menu,
  X,
  Camera,
  Trash2,
  Eye,
  EyeOff,
  Copy,
  Printer,
  Sparkles,
  AlertCircle,
  Code2,
  Maximize2,
  ExternalLink,
  ArrowLeft,
  BellRing,
  FileEdit,
  Search,
  KeyRound,
  BookCheck,
  Target,
  QrCode,
  FolderDown,
  Flag,
  CalendarDays,
  Swords,
  Headphones,
  Bot,
} from "lucide-react";
import {
  formatExamDayAndTime,
  formatQuizDurationAr,
  formatRemainingWindowAr,
  formatTimerClock,
  getEffectiveQuizDurationMinutes,
  getMotivationTierForScore,
  getNextMotivationMessage,
  isQuizHomework,
} from "@/lib/motivationMessages";
import { analyzeQuizSections, groupQuestionsByLesson } from "@/lib/quizSections";
import { Button } from "@/components/ui/button";
import { VideoLessonsSection } from "@/components/YoutubeSection";
import { toast } from "@/hooks/use-toast";
import { ToastAction } from "@/components/ui/toast";
import { getTrack, getTrackForStage } from "@/data/academic";
import {
  RegistrationStageSelector,
  createDefaultRegistrationStage,
} from "@/components/ui/RegistrationStageSelector";
import { EmptyState, PageHeader, ProfileInfoRow, StatisticCard, StatusBadge, StudentAvatar } from "./StudentDashboardUI";
import { useNotificationSound } from "@/hooks/use-notification-sound";
import { useWebPush } from "@/hooks/use-web-push";
import { ProfileTab } from "./tabs/ProfileTab";
import { StudentCardTab } from "./tabs/StudentCardTab";
import { FilesTab } from "./tabs/FilesTab";
import { QuizzesTab } from "./tabs/QuizzesTab";
import { HomeworkTab } from "./tabs/HomeworkTab";
import { NextSessionTab } from "./tabs/NextSessionTab";
import { DashboardTab } from "./tabs/DashboardTab";
import { SolvedQuestionsTab } from "./tabs/SolvedQuestionsTab";
import { AccessScreen } from "./tabs/AccessScreen";
import { IncompleteProfileModal } from "./tabs/IncompleteProfileModal";
import { MandatoryAvatarModal } from "./tabs/MandatoryAvatarModal";
import { DailyCheckInModal } from "./tabs/DailyCheckInModal";
import { StudentNotificationsModal } from "./tabs/StudentNotificationsModal";
import { MonthlyPaymentReminderModal } from "./tabs/MonthlyPaymentReminderModal";
import { AssessmentQuestionBadge } from "./AssessmentQuestionBadge";
import { ThemeToggle } from "@/components/ThemeToggle";
import { FilePreviewModal } from "./FilePreviewModal";
import { LockedContentNotice } from "./tabs/LockedContentNotice";
import {
  ClosedShadowText,
  isTrustedUserEvent,
  useExamAntiCheat,
} from "@/components/security/ExamAntiCheat";
import { CommandPaletteModal } from "./CommandPaletteModal";
import { OfflineModeBanner } from "./OfflineModeBanner";
import { EduCompanion } from "./EduCompanion";
import { PlatformReviewModal } from "@/components/PlatformReviewWidget";
import { BidiStatement } from "@/components/kholasa/BidiStatement";
import { splitModelAnswerTranslation, isPrimarilyEnglish } from "@/components/kholasa/kholasa-speech";
import { PremiumImageLightbox } from "@/components/ui/PremiumImageLightbox";

// Lazy-loaded heavy student tabs for faster initial load
const StudentSummariesTab = lazy(() =>
  import("./tabs/StudentSummariesTab").then((m) => ({ default: m.StudentSummariesTab })),
);
const SelfAssessmentTab = lazy(() =>
  import("./tabs/SelfAssessmentTab").then((m) => ({ default: m.SelfAssessmentTab })),
);
const EssayExamsTab = lazy(() =>
  import("./tabs/EssayExamsTab").then((m) => ({ default: m.EssayExamsTab })),
);
const KholasaLessonsTab = lazy(() =>
  import("@/components/kholasa/KholasaLessonsTab").then((m) => ({ default: m.KholasaLessonsTab })),
);
const QuestionSearchTab = lazy(() =>
  import("@/components/kholasa/QuestionSearchTab").then((m) => ({ default: m.QuestionSearchTab })),
);
const MistakeHubTab = lazy(() =>
  import("@/components/kholasa/MistakeHubTab").then((m) => ({ default: m.MistakeHubTab })),
);
const DuelsTab = lazy(() =>
  import("@/components/duels/DuelsTab").then((m) => ({ default: m.DuelsTab })),
);
const ChampionsArenaSpotlight = lazy(() =>
  import("@/components/duels/ChampionsArenaSpotlight").then((m) => ({ default: m.ChampionsArenaSpotlight })),
);
const OfflineVaultTab = lazy(() =>
  import("./tabs/OfflineVaultTab").then((m) => ({ default: m.OfflineVaultTab })),
);
const DiagnosticAssessmentTab = lazy(() =>
  import("./tabs/DiagnosticAssessmentTab").then((m) => ({ default: m.DiagnosticAssessmentTab })),
);
const MastabaTab = lazy(() =>
  import("./tabs/MastabaTab").then((m) => ({ default: m.MastabaTab })),
);

const EduTab = lazy(() =>
  import("./tabs/EduTab").then((m) => ({ default: m.EduTab })),
);

function TabSuspenseFallback() {
  return (
    <div className="grid place-items-center py-20" dir="rtl">
      <div className="flex flex-col items-center gap-3 text-muted-foreground">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <span className="text-xs font-bold">جارٍ تحميل القسم...</span>
      </div>
    </div>
  );
}

function PaidGate({
  isUnpaid,
  title,
  description,
  onGoToPreview,
  onOpenPayment,
  children,
}: {
  isUnpaid: boolean;
  title: string;
  description: string;
  onGoToPreview: () => void;
  onOpenPayment: () => void;
  children: React.ReactNode;
}) {
  if (isUnpaid) {
    return (
      <LockedContentNotice
        title={title}
        description={description}
        onGoToPreview={onGoToPreview}
        onOpenPayment={onOpenPayment}
      />
    );
  }
  return <>{children}</>;
}

import type {
  Student,
  LearningFile,
  QuizQuestion,
  Quiz,
  VideoSummary,
  ProgressRow,
  StudentNotification,
} from "@/types/platform";

async function api<T>(url: string, options?: RequestInit): Promise<T> {
  const deviceId = localStorage.getItem("dr_mahmoud_device_id") || "";
  const token = localStorage.getItem("dr_mahmoud_student_token") || "";
  const studentCode = localStorage.getItem("dr_mahmoud_student_code") || "";
  const response = await fetch(url, {
    credentials: "include",
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(deviceId ? { "X-Device-Id": deviceId } : {}),
      ...(token ? { "Authorization": `Bearer ${token}`, "X-Student-Token": token } : {}),
      ...(studentCode ? { "X-Student-Code": studentCode } : {}),
      ...(options?.headers || {}),
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(data.error || "تعذر إتمام الطلب") as Error & { status?: number; code?: string };
    err.status = response.status;
    err.code = data.code;
    throw err;
  }
  return data as T;
}

const isEnglishQuestion = (prompt?: string, options?: string[]): boolean => {
  const allText = ((prompt || "") + " " + (options || []).join(" ")).trim();
  const arabicMatches = allText.match(/[\u0600-\u06FF]/g) || [];
  const latinMatches = allText.match(/[a-zA-Z]/g) || [];
  return latinMatches.length > arabicMatches.length;
};

const getOptionLetter = (index: number, isEng: boolean): string => {
  if (isEng) {
    return ["A", "B", "C", "D", "E", "F"][index] || String.fromCharCode(65 + index);
  }
  return ["أ", "ب", "ج", "د", "هـ", "و"][index] || String(index + 1);
};

function normalizeQuestionPrompt(p?: string | null): string {
  if (!p) return "";
  return p
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[؟?.,!،:;ـ_—\-\(\)\[\]\{\}«»"']/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function AppFilePreviewModal({ file, onClose }: { file: LearningFile | null; onClose: () => void }) {
  return <FilePreviewModal file={file} onClose={onClose} />;
}






async function cropAvatar(file: File): Promise<Blob> {
  const image = await createImageBitmap(file);
  const side = Math.min(image.width, image.height);
  const canvas = document.createElement("canvas");
  canvas.width = 640; canvas.height = 640;
  canvas.getContext("2d")?.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, 640, 640);
  image.close();
  return new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("تعذر تجهيز الصورة")), "image/webp", .88));
}


const GROUPED_CHALLENGES_ID = -999;

export function isChallengeNotification(n: { title: string; message?: string; type?: string | null }): boolean {
  const type = (n.type || "").toLowerCase();
  if (!type.startsWith("duel")) return false;
  return /تحدي|تحدى|يتحداك|مبارزة/.test(n.title || "");
}

let lastNotifSoundAt = 0;
let lastLearningRefreshAt = 0;
const notifToastState: {
  handle: ReturnType<typeof toast> | null;
  count: number;
  lastAt: number;
} = { handle: null, count: 0, lastAt: 0 };

function shortNotifText(text: string, max = 90): string {
  const flat = String(text || "").replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

// Shows ONE quiet toast; further notifications within 8s update the same toast instead of stacking.
function showCoalescedNotificationToast(
  notif: { id: number; title: string; message: string; type?: string | null },
  openOne: () => void,
  openAll: () => void,
) {
  if (typeof window !== "undefined" && Boolean((window as any).__drMahmoudInActiveGame)) {
    return;
  }
  const now = Date.now();
  if (notifToastState.handle && now - notifToastState.lastAt < 8000) {
    notifToastState.count += 1;
    notifToastState.lastAt = now;
    notifToastState.handle.update({
      id: notifToastState.handle.id,
      open: true,
      title: `عندك ${notifToastState.count} إشعارات جديدة`,
      description: "اضغط لفتح الإشعارات",
      onClick: openAll,
    });
    return;
  }
  notifToastState.count = 1;
  notifToastState.lastAt = now;
  notifToastState.handle = toast({
    title: shortNotifText(notif.title, 48),
    description: shortNotifText(notif.message, 65),
    onClick: openOne,
  });
}

export function getNotificationTarget(notification: { title: string; message: string; type?: string | null }): {
  tab: "dashboard" | "next-session" | "lessons" | "essay-exams" | "summaries" | "files" | "quizzes" | "homework" | "self-assessment" | "duels" | "profile" | "external";
  label: string;
  url?: string;
  subview?: "tournaments";
} {
  const type = (notification.type || "").toLowerCase();
  const titleMsg = (notification.title + " " + notification.message).toLowerCase();

  // 1. Direct external links
  const urlMatch = notification.message.match(/https?:\/\/[^\s]+/) || notification.title.match(/https?:\/\/[^\s]+/);
  if (urlMatch) {
    return { tab: "external", label: "رابط خارجي 🔗", url: urlMatch[0] };
  }

  // 2. Honor Board
  if (
    titleMsg.includes("لوحة الشرف") ||
    titleMsg.includes("شرف") ||
    titleMsg.includes("أوائل") ||
    titleMsg.includes("متفوق") ||
    titleMsg.includes("تكريم")
  ) {
    return { tab: "external", label: "لوحة الشرف 🏆", url: "/honor-board" };
  }

  // 2.2. Duels & Challenges (must run BEFORE "درس" / "أسئلة" checks so challenge text routes to Duels)
  if (
    type === "tournament_guide" ||
    titleMsg.includes("ساحة الأبطال") ||
    titleMsg.includes("بطولة") ||
    titleMsg.includes("التصفيات") ||
    titleMsg.includes("كأس التفوق")
  ) {
    return { tab: "duels", label: "ساحة الأبطال", subview: "tournaments" };
  }
  if (
    type.startsWith("duel") ||
    type === "challenge" ||
    titleMsg.includes("تحدي") ||
    titleMsg.includes("تحدى") ||
    titleMsg.includes("يتحداك") ||
    titleMsg.includes("مبارزة") ||
    titleMsg.includes("ساحة التحدي") ||
    titleMsg.includes("ساحة الألعاب")
  ) {
    return { tab: "duels", label: "ساحة التحدي" };
  }

  // 2.5. Next Session (الحصة الجاية)
  if (
    type === "next_session" ||
    type === "next-session" ||
    titleMsg.includes("الحصة الجاية") ||
    titleMsg.includes("الحصه الجايه")
  ) {
    return { tab: "next-session", label: "الحصة الجاية 📌" };
  }

  // 3. Homework (الواجبات والمهام المنزلية)
  if (
    type === "homework" ||
    type === "hw" ||
    titleMsg.includes("واجب")
  ) {
    return { tab: "homework", label: "الواجب المنزلي 📚" };
  }

  // 3. Self-Assessment (باقات التقييم والتدريب الذاتي)
  if (
    type === "self-assessment" ||
    type === "self_assessment" ||
    type === "assessment" ||
    titleMsg.includes("تقييم") ||
    titleMsg.includes("باقة") ||
    titleMsg.includes("بنك") ||
    titleMsg.includes("اسئلة") ||
    titleMsg.includes("أسئلة")
  ) {
    return { tab: "self-assessment", label: "التقييم الذاتي 🎯" };
  }

  // 3.5. Essay Exams (الامتحانات المقالية)
  if (
    type === "essay" ||
    type === "essay_exam" ||
    titleMsg.includes("مقالي") ||
    titleMsg.includes("مقال")
  ) {
    return { tab: "essay-exams", label: "الامتحانات المقالية ✍️" };
  }

  // 4. Quizzes & Exams (امتحانات واختبارات)
  if (
    type === "quiz" ||
    type === "exam" ||
    type === "test" ||
    titleMsg.includes("امتحان") ||
    titleMsg.includes("اختبار") ||
    titleMsg.includes("كويز") ||
    titleMsg.includes("واجب") ||
    titleMsg.includes("درجة") ||
    titleMsg.includes("درجات") ||
    titleMsg.includes("سؤال") ||
    titleMsg.includes("نتيجة")
  ) {
    return { tab: "quizzes", label: "الاختبارات 📝" };
  }

  // 5. Lessons & Videos (فيديوهات وشروحات الكورسات)
  if (
    type === "lesson" ||
    type === "video" ||
    type === "course" ||
    titleMsg.includes("درس") ||
    titleMsg.includes("فيديو") ||
    titleMsg.includes("محاضرة") ||
    titleMsg.includes("شرح") ||
    titleMsg.includes("كورس") ||
    titleMsg.includes("فصل") ||
    titleMsg.includes("وحدة")
  ) {
    return { tab: "lessons", label: "فيديوهات المنصة 🎬" };
  }

  // 6. Summaries & Notes (كشكول الطالب والتلخيصات)
  if (
    type === "summary" ||
    type === "notebook" ||
    type === "note" ||
    titleMsg.includes("كشكول") ||
    titleMsg.includes("تلخيص") ||
    titleMsg.includes("تلخيصات") ||
    titleMsg.includes("مذكرة") ||
    titleMsg.includes("مذكراتي") ||
    titleMsg.includes("ملاحظة") ||
    titleMsg.includes("تعديل مطلوب")
  ) {
    return { tab: "summaries", label: "مذكراتي 📝" };
  }

  // 7. Files & Attachments (ملازم وملفات PDF)
  if (
    type === "file" ||
    type === "pdf" ||
    type === "attachment" ||
    titleMsg.includes("ملزمة") ||
    titleMsg.includes("ملف") ||
    titleMsg.includes("pdf") ||
    titleMsg.includes("مستند") ||
    titleMsg.includes("مذكرات")
  ) {
    return { tab: "files", label: "الملفات 📁" };
  }

  // 8. Account & Subscription & Devices (الحساب، الاشتراكات، الأجهزة)
  if (
    type === "subscription" ||
    type === "payment" ||
    type === "receipt" ||
    type === "center" ||
    type === "device" ||
    titleMsg.includes("اشتراك") ||
    titleMsg.includes("دفع") ||
    titleMsg.includes("إيصال") ||
    titleMsg.includes("حسابك") ||
    titleMsg.includes("تفعيل") ||
    titleMsg.includes("سنتر") ||
    titleMsg.includes("كود") ||
    titleMsg.includes("جهاز") ||
    titleMsg.includes("أجهزة") ||
    titleMsg.includes("بيانات")
  ) {
    return { tab: "profile", label: "حسابي 👤" };
  }

  // 9. C++ Compiler (محرر الأكواد) - redirect to videos
  if (
    type === "compiler" ||
    type === "code" ||
    type === "cpp" ||
    titleMsg.includes("محرر") ||
    titleMsg.includes("كود") ||
    titleMsg.includes("برمجة") ||
    titleMsg.includes("c++")
  ) {
    return { tab: "lessons", label: "فيديوهات المنصة 🎬" };
  }

  return { tab: "dashboard", label: "الرئيسية 🏠" };
}

export type PlatformTab =
  | "dashboard"
  | "lessons"
  | "next-session"
  | "offline-vault"
  | "kholasa"
  | "mastaba"
  | "question-search"
  | "solved-questions"
  | "duels"
  | "diagnostic"
  | "edu"
  | "mistakes"
  | "essay-exams"
  | "summaries"
  | "files"
  | "quizzes"
  | "homework"
  | "self-assessment"
  | "card"
  | "profile";

export function resolveTabFromPath(pathname: string): PlatformTab {
  const clean = pathname.split("?")[0].replace(/^\/platform\/?/, "").split("/")[0].toLowerCase().trim();
  switch (clean) {
    case "lessons":
    case "videos":
      return "lessons";
    case "next-session":
    case "next-sessions":
      return "next-session";
    case "offline-vault":
    case "offline":
    case "saved":
      return "offline-vault";
    case "kholasa":
      return "kholasa";
    case "mastaba":
    case "zatoona":
      return "mastaba";
    case "question-search":
    case "search":
    case "search-questions":
      return "question-search";
    case "solved-questions":
    case "solved":
      return "solved-questions";
    case "duels":
    case "compete":
    case "arena":
      return "duels";
    case "diagnostic":
    case "study-plan":
    case "placement":
      return "diagnostic";
    case "mistakes":
      return "mistakes";
    case "edu":
    case "mastery":
    case "edu-map":
      return "edu";
    case "essay-exams":
    case "essay":
    case "essays":
      return "essay-exams";
    case "summaries":
      return "summaries";
    case "files":
      return "files";
    case "quizzes":
    case "exams":
      return "quizzes";
    case "homework":
    case "hw":
    case "assignments":
    case "home-work":
    case "homeworks":
      return "homework";
    case "self-assessment":
    case "assessment":
      return "self-assessment";
    case "card":
    case "qrcode":
    case "qr":
      return "card";
    case "profile":
      return "profile";
    case "dashboard":
    case "":
    default:
      return "dashboard";
  }
}

export function buildPlatformUrl(targetTab: PlatformTab): string {
  if (targetTab === "dashboard") return "/platform";
  return `/platform/${targetTab}`;
}

interface RenewalWarningInfo {
  active: boolean;
  deadlineAt: string;
  serverOffsetMs: number;
}

function MonthlyRenewalCountdownBanner({
  deadlineAt,
  serverOffsetMs,
  onPayClick,
  onExpire,
}: {
  deadlineAt: string;
  serverOffsetMs: number;
  onPayClick: () => void;
  onExpire: () => void;
}) {
  const [remainingSec, setRemainingSec] = useState(() =>
    Math.max(0, Math.floor((new Date(deadlineAt).getTime() - (Date.now() + serverOffsetMs)) / 1000)),
  );

  useEffect(() => {
    let fired = false;
    const tick = () => {
      const sec = Math.max(
        0,
        Math.floor((new Date(deadlineAt).getTime() - (Date.now() + serverOffsetMs)) / 1000),
      );
      setRemainingSec(sec);
      if (sec === 0 && !fired) {
        fired = true;
        onExpire();
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [deadlineAt, serverOffsetMs, onExpire]);

  const hours = Math.floor(remainingSec / 3600);
  const mins = Math.floor((remainingSec % 3600) / 60);
  const secs = remainingSec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");

  return (
    <div
      className="mb-5 rounded-2xl bg-gradient-to-l from-[#991B1B] via-[#B91C1C] to-[#DC2626] text-white border border-rose-400/40 shadow-[0_10px_28px_-10px_rgba(220,38,38,0.45)] px-4 py-3 sm:px-5 sm:py-3.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3"
      dir="rtl"
    >
      <div className="flex items-center gap-3">
        <span className="h-9 w-9 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
          <Clock className="h-4 w-4 text-white" />
        </span>
        <div>
          <div className="text-xs sm:text-sm font-extrabold leading-snug">
            باقي يومين على سداد اشتراك الشهر — سيتم إيقاف المنصة تلقائياً عند انتهاء العداد
          </div>
          <div className="text-[11px] text-rose-100 mt-0.5">
            يختفي هذا التنبيه فوراً وتُفعَّل المنصة بمجرد تأكيد السكرتارية للدفع
          </div>
        </div>
      </div>
      <div className="flex items-center gap-2.5 self-end sm:self-center shrink-0">
        <div
          dir="ltr"
          className="flex items-center gap-1 bg-black/30 border border-white/20 rounded-xl px-3 py-1.5 font-mono text-sm sm:text-base font-black tabular-nums tracking-wider"
        >
          <span>{pad(hours)}</span>
          <span className="text-rose-200">:</span>
          <span>{pad(mins)}</span>
          <span className="text-rose-200">:</span>
          <span>{pad(secs)}</span>
        </div>
        <button
          type="button"
          onClick={onPayClick}
          className="px-3.5 py-2 rounded-xl bg-white text-[#991B1B] hover:bg-rose-50 text-xs font-black cursor-pointer transition shadow-xs"
        >
          تفاصيل الدفع
        </button>
      </div>
    </div>
  );
}

export function StudentPlatform() {
  const [location, setLocation] = useLocation();
  const tab = useMemo(() => resolveTabFromPath(location), [location]);

  const setTab = useCallback((newTab: PlatformTab) => {
    const targetUrl = buildPlatformUrl(newTab);
    if (location !== targetUrl) {
      setLocation(targetUrl);
    }
  }, [location, setLocation]);

  useEffect(() => {
    const tabTitles: Record<PlatformTab, string> = {
      dashboard: "الرئيسية",
      "next-session": "الحصة الجاية",
      lessons: "فيديوهات المنصة والدروس",
      "offline-vault": "محفظة الأوفلاين والمحتوى المحفوظ ⚡",
      kholasa: "الخلاصة والخرائط الذهنية",
      "question-search": "ابحث عن سؤال وإجابته",
      "solved-questions": "سجل ما تم حله",
      duels: "ساحة التنافس الفردي (1 ضد 1)",
      diagnostic: "التقييم الشامل وخطة المذاكرة",
      edu: "إيدو — خريطة الإتقان والتدريب العلاجي",
      mastaba: "قعدة المصطبة — الزتونة الصوتية",
      mistakes: "ركن غلطاتي والتشخيص الذكي",
      "essay-exams": "الامتحانات المقالية",
      summaries: "مذكراتي وتلخيصاتي",
      files: "الملفات والملازم التعليمية",
      quizzes: "الاختبارات الإلكترونية",
      homework: "الواجبات والمهام المنزلية",
      "self-assessment": "التقييم الذاتي وبنك الأسئلة",
      card: "بطاقة الطالب ورمز الحضور QR",
      profile: "الحساب الشخصي والإعدادات",
    };
    const title = tabTitles[tab] || "المنصة التعليمية";
    document.title = `${title} | د. محمود المهدي`;
  }, [tab]);

  useEffect(() => {
    const onNavigate = (ev: Event) => {
      const detail = (ev as CustomEvent<{ tab?: PlatformTab }>).detail;
      if (detail?.tab) setTab(detail.tab);
    };
    window.addEventListener("platform:navigate", onNavigate);
    return () => window.removeEventListener("platform:navigate", onNavigate);
  }, [setTab]);

  const [student, setStudent] = useState<Student | null>(null);
  const [loading, setLoading] = useState(true);
  const [files, setFiles] = useState<LearningFile[]>([]);
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [videos, setVideos] = useState<VideoSummary[]>([]);
  const [progress, setProgress] = useState<ProgressRow[]>([]);
  const [notifications, setNotifications] = useState<StudentNotification[]>([]);
  const [linkedPreviewFile, setLinkedPreviewFile] = useState<LearningFile | null>(null);
  const [showNotifications, setShowNotifications] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState("");
  const [autoOpenSummaryUpload, setAutoOpenSummaryUpload] = useState(false);
  const [initialVideoId, setInitialVideoId] = useState<number | null>(null);
  const [kholasaTarget, setKholasaTarget] = useState<{ unit: string | null; lesson: string | null } | null>(null);
  const [eduDrillKey, setEduDrillKey] = useState<string | null>(null);
  const clearEduDrillKey = useCallback(() => setEduDrillKey(null), []);
  const [flaggedQuestions, setFlaggedQuestions] = useState<Record<number, boolean>>({});
  const [showSubmitConfirmModal, setShowSubmitConfirmModal] = useState(false);
  const [unresolvedMistakesCount, setUnresolvedMistakesCount] = useState(0);
  const [duelsEnabledForStudent, setDuelsEnabledForStudent] = useState(false);
  const [duelsOpenForTournament, setDuelsOpenForTournament] = useState(false);

  useEffect(() => {
    if (!student?.id) {
      setDuelsEnabledForStudent(false);
      return;
    }
    const isTestCode = Boolean(
      student.accessCode &&
        (student.accessCode.toUpperCase().startsWith("DUEL-TEST-") ||
          student.accessCode.toUpperCase().startsWith("DUEL-DEMO-")),
    );
    setDuelsEnabledForStudent(isTestCode);
    api<{ enabledForStudent?: boolean }>("/api/learning/duels/config")
      .then((cfg) => {
        if (typeof cfg?.enabledForStudent === "boolean") {
          setDuelsEnabledForStudent(cfg.enabledForStudent);
        }
      })
      .catch(() => {});
  }, [student?.id, student?.accessCode]);
  const [copiedCode, setCopiedCode] = useState(false);
  const latestNotificationIdRef = useRef(0);
  const handleNotificationClickRef = useRef<(n: StudentNotification) => void>(() => {});
  const openNotificationsRef = useRef<() => void>(() => {});
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [renewalWarning, setRenewalWarning] = useState<RenewalWarningInfo | null>(null);
  const [eduLesson,setEduLesson]=useState<{unit?:string;lesson?:string}>();
  const openEduCoach=useCallback((unit?:string,lesson?:string)=>{
    setEduLesson({unit,lesson});
    setTab("essay-exams");
    if(tab==="essay-exams")window.dispatchEvent(new CustomEvent("edu:launch-essay-coach",{detail:{unit,lesson}}));
  },[tab,setTab]);
  useEffect(()=>{if(tab!=="essay-exams")setEduLesson(undefined)},[tab]);
  const [eduSlot,setEduSlot]=useState<HTMLDivElement|null>(null);
  const isUnpaid = Boolean(student && (student.status !== "approved" || student.paymentStatus !== "paid"));
  const isTournamentGuest = Boolean(student && student.accessCode?.startsWith("GUEST-"));

  useEffect(() => {
    if (isTournamentGuest && tab !== "duels") {
      setTab("duels");
    }
  }, [isTournamentGuest, tab, setTab]);

  const homeworkQuizzes = useMemo(
    () => quizzes.filter((q) => q.scope === "homework" || q.category === "واجب" || q.title.toLowerCase().includes("واجب")),
    [quizzes]
  );
  const examQuizzes = useMemo(
    () => quizzes.filter((q) => !(q.scope === "homework" || q.category === "واجب" || q.title.toLowerCase().includes("واجب"))),
    [quizzes]
  );

  const {
    isSupported: isPushSupported,
    permission: pushPermission,
    isSubscribed: isPushSubscribed,
    loading: pushLoading,
    subscribeToPush,
  } = useWebPush(student?.id);

  const [dismissedPushBanner, setDismissedPushBanner] = useState(() => {
    try {
      return localStorage.getItem("dr_mahmoud_dismissed_pwa_push_v2") === "true";
    } catch {
      return false;
    }
  });

  const [isStandalonePwa, setIsStandalonePwa] = useState(() => {
    if (typeof window === "undefined") return false;
    return (
      window.matchMedia("(display-mode: standalone)").matches ||
      Boolean((window.navigator as { standalone?: boolean }).standalone)
    );
  });
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState<
    (Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> }) | null
  >(null);

  const isIosDevice =
    typeof window !== "undefined" &&
    /iPad|iPhone|iPod/.test(window.navigator.userAgent) &&
    !(window as { MSStream?: unknown }).MSStream;

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredInstallPrompt(
        e as Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> },
      );
    };
    const onInstalled = () => {
      setIsStandalonePwa(true);
      setDeferredInstallPrompt(null);
      toast({
        title: "تم تثبيت التطبيق بنجاح ✅",
        description: "تقدر دلوقتي تفتح المنصة من الشاشة الرئيسية وتستقبل الإشعارات حتى والموبايل مقفول.",
      });
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, [toast]);

  const handleInstallPwa = async () => {
    if (!deferredInstallPrompt) return;
    try {
      await deferredInstallPrompt.prompt();
      const choice = await deferredInstallPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setIsStandalonePwa(true);
        setDeferredInstallPrompt(null);
      }
    } catch {}
  };

  const handleEnablePush = async () => {
    const success = await subscribeToPush();
    if (success) {
      toast({
        title: "تم تفعيل الإشعارات الفورية بنجاح 🎉",
        description: "ستصلك الآن تنبيهات الكورسات والاختبارات وملاحظات الدكتور حتى لو كنت قافل الموقع تماماً!",
      });
    } else {
      toast({
        variant: "destructive",
        title: "تعذر تفعيل الإشعارات",
        description: "اسمح بالإشعارات من إعدادات المتصفح أو علامة القفل اللي جنب رابط الموقع.",
      });
    }
  };

  const handleDismissPushBanner = () => {
    setDismissedPushBanner(true);
    try {
      localStorage.setItem("dr_mahmoud_dismissed_pwa_push_v2", "true");
    } catch {}
  };

  // Automatically request push notification permission from browser on login/visit
  useEffect(() => {
    if (!student || !isPushSupported) return;
    if (typeof Notification !== "undefined" && Notification.permission === "default") {
      const autoPrompt = async () => {
        try {
          await subscribeToPush();
        } catch {}
      };

      // Attempt prompt immediately
      void autoPrompt();

      // Also trigger on first user interaction anywhere on the platform
      const onFirstTap = () => {
        if (Notification.permission === "default") {
          void autoPrompt();
        }
        window.removeEventListener("click", onFirstTap);
        window.removeEventListener("touchstart", onFirstTap);
      };

      window.addEventListener("click", onFirstTap, { once: true });
      window.addEventListener("touchstart", onFirstTap, { once: true });
      return () => {
        window.removeEventListener("click", onFirstTap);
        window.removeEventListener("touchstart", onFirstTap);
      };
    }
    return undefined;
  }, [student?.id, isPushSupported, subscribeToPush]);

  // Lock body scroll and handle Escape key when mobile sidebar is open
  useEffect(() => {
    if (!sidebarOpen) return;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSidebarOpen(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [sidebarOpen]);

  // Global Command Palette Shortcut (Ctrl + K or Cmd + K)
  const [openCommandPalette, setOpenCommandPalette] = useState(false);
  const [collapsedNavGroups, setCollapsedNavGroups] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem("dr_mahmoud_student_nav_groups");
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });
  const toggleNavGroup = (groupKey: string) => {
    setCollapsedNavGroups((prev) => {
      const next = { ...prev, [groupKey]: !prev[groupKey] };
      try {
        localStorage.setItem("dr_mahmoud_student_nav_groups", JSON.stringify(next));
      } catch {}
      return next;
    });
  };
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === "k" || e.key === "K")) {
        e.preventDefault();
        setOpenCommandPalette((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, []);

  // Quiz active states & Timer
  const [activeQuiz, setActiveQuiz] = useState<Quiz | null>(null);
  useEffect(() => {
    setShowSubmitConfirmModal(false);
  }, [activeQuiz?.id]);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);
  const [quizAnswers, setQuizAnswers] = useState<number[]>([]);
  const [essayTextAnswers, setEssayTextAnswers] = useState<Record<number, string>>({});
  const [quizTimeRemaining, setQuizTimeRemaining] = useState<number | null>(null);
  const [quizStartTime, setQuizStartTime] = useState<number>(0);
  const [quizResult, setQuizResult] = useState<{
    score: number;
    passed: boolean;
    correct: number;
    total: number;
    attemptsUsed: number;
    attemptsRemaining?: number | null;
    selectedAttemptId?: number;
    attemptsHistory?: Array<{
      id: number;
      score: number;
      passed: boolean;
      timeSpentSeconds?: number;
      createdAt: string;
      attemptNumber: number;
    }>;
    details?: Array<{ questionIndex: number; prompt?: string; selectedOption: number; correctOption: number; isCorrect: boolean }>;
  } | null>(null);
  const [quizSubmitting, setQuizSubmitting] = useState(false);
  const lastAntiCheatToastRef = useRef(0);
  const isActiveProtectedQuiz = Boolean(
    activeQuiz &&
      !quizResult &&
      !(activeQuiz.scope === "homework" || activeQuiz.category === "واجب" || activeQuiz.title.toLowerCase().includes("واجب")),
  );

  useExamAntiCheat({
    enabled: isActiveProtectedQuiz,
    allowInputTyping: true,
    onViolation: (kind) => {
      const now = Date.now();
      if (now - lastAntiCheatToastRef.current < 8000) return;
      if (kind === "copy_attempt" || kind === "devtools_shortcut" || kind === "extension_injected") {
        lastAntiCheatToastRef.current = now;
        toast({
          variant: "destructive",
          title: "تنبيه حماية الاختبار",
          description: "ممنوع النسخ أو استخدام إضافات المساعدة أثناء الاختبار.",
        });
      }
    },
  });
  const [quizSubmitFailedError, setQuizSubmitFailedError] = useState("");
  const [quizElapsedSeconds, setQuizElapsedSeconds] = useState(0);
  const submitQuizRef = useRef<(isAuto?: boolean, skipConfirm?: boolean) => Promise<void>>(() => Promise.resolve());
  // Synchronous re-entrancy guard: setState is async, so a second trigger in the
  // same tick could slip past the state-based checks. This ref blocks that.
  const quizSubmitInFlightRef = useRef(false);
  const quizSubmissionIdRef = useRef<string>("");
  const lastQuestionIndexRef = useRef<number>(0);
  const serverDraftTimerRef = useRef<number | null>(null);
  const [resumedNotice, setResumedNotice] = useState<string>("");
  const quizScrollContainerRef = useRef<HTMLDivElement>(null);
  const playNotificationSound = useNotificationSound();

  // In-exam emergency re-authentication state (preserves answers if session expires or disconnects)
  const [showQuizReauthModal, setShowQuizReauthModal] = useState(false);
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [reauthCode, setReauthCode] = useState("");
  const [reauthLoading, setReauthLoading] = useState(false);
  const [reauthError, setReauthError] = useState("");
  const [liveMotivation, setLiveMotivation] = useState<string>("");
  const [resultMotivation, setResultMotivation] = useState<string>("");
  const lastMilestoneRef = useRef<number>(0);
  const quizElapsedSecondsRef = useRef<number>(0);

  useEffect(() => {
    quizElapsedSecondsRef.current = quizElapsedSeconds;
  }, [quizElapsedSeconds]);

  // Realtime Timer Sync: polls lightweight /timer endpoint every 10s so admin duration edits apply live!
  useEffect(() => {
    if (!activeQuiz?.id || quizResult) return;
    let cancelled = false;

    const syncTimer = async () => {
      try {
        const data = await api<{
          id: number;
          durationMinutes: number | null;
          openHours?: number | null;
          availableUntil?: string | null;
        }>(
          `/api/learning/quizzes/${activeQuiz.id}/timer`
        );
        if (cancelled || !data) return;
        const incomingDuration = data.durationMinutes ?? null;
        const currentDuration = activeQuiz.durationMinutes ?? null;
        const incomingOpenHours = data.openHours ?? null;
        const incomingAvailableUntil = data.availableUntil ?? null;
        const availabilityChanged =
          incomingOpenHours !== (activeQuiz.openHours ?? null) ||
          incomingAvailableUntil !== (activeQuiz.availableUntil ?? null);

        if (incomingDuration !== currentDuration || availabilityChanged) {
          const updatedQuiz = {
            ...activeQuiz,
            durationMinutes: incomingDuration,
            openHours: incomingOpenHours,
            availableUntil: incomingAvailableUntil,
          };
          const nextEffective = getEffectiveQuizDurationMinutes(updatedQuiz);
          setActiveQuiz((prev) =>
            prev && prev.id === activeQuiz.id
              ? {
                  ...prev,
                  durationMinutes: incomingDuration,
                  openHours: incomingOpenHours,
                  availableUntil: incomingAvailableUntil,
                }
              : prev
          );
          setQuizzes((prev) =>
            prev.map((q) =>
              q.id === activeQuiz.id
                ? {
                    ...q,
                    durationMinutes: incomingDuration,
                    openHours: incomingOpenHours,
                    availableUntil: incomingAvailableUntil,
                  }
                : q
            )
          );
          if (incomingDuration !== currentDuration) {
            if (nextEffective !== null) {
              const remaining = Math.max(0, nextEffective * 60 - quizElapsedSecondsRef.current);
              setQuizTimeRemaining(remaining);
              const extended = currentDuration !== null && incomingDuration !== null && incomingDuration > currentDuration;
              toast({
                title: extended ? "⏱️ تم زيادة الوقت!" : "⏱️ تم تحديث الوقت",
                description: `الوقت الجديد: ${formatQuizDurationAr(nextEffective)} (اتحدّث تلقائياً).`,
              });
            } else {
              setQuizTimeRemaining(null);
              toast({
                title: "✅ تم إلغاء المؤقت",
                description: "أصبح الاختبار الآن مفتوحاً بدون مؤقت أثناء الحل.",
              });
            }
          } else if (availabilityChanged && incomingAvailableUntil) {
            const winInfo = formatRemainingWindowAr(incomingAvailableUntil, incomingOpenHours);
            toast({
              title: "🕒 تم تحديث مدة إتاحة الاختبار",
              description: winInfo.label,
            });
          }
        }
      } catch {
        // Ignore transient network errors during background timer sync
      }
    };

    const interval = setInterval(() => {
      void syncTimer();
    }, 10000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [activeQuiz?.id, activeQuiz?.durationMinutes, quizResult]);

  // Prevent accidental page refresh / navigation during active exam AND flush draft to server immediately
  useEffect(() => {
    if (!activeQuiz || quizResult) return;
    const flushNow = () => {
      if (isQuizHomework(activeQuiz)) return;
      const payload = buildDraftPayload(
        activeQuiz,
        quizAnswers,
        essayTextAnswers,
        flaggedQuestions,
        lastQuestionIndexRef.current,
      );
      try {
        localStorage.setItem(getQuizDraftKeyV2(activeQuiz.id), JSON.stringify(payload));
      } catch {}
      syncServerDraftNow(activeQuiz.id, payload, true);
    };
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      flushNow();
      e.preventDefault();
      e.returnValue = "";
    };
    const handleVisibilityOrHide = () => {
      if (document.visibilityState === "hidden") {
        flushNow();
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    window.addEventListener("pagehide", flushNow);
    document.addEventListener("visibilitychange", handleVisibilityOrHide);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      window.removeEventListener("pagehide", flushNow);
      document.removeEventListener("visibilitychange", handleVisibilityOrHide);
    };
  }, [activeQuiz, quizResult, quizAnswers, essayTextAnswers, flaggedQuestions]);

  // Exam & Homework Countdown Timer Effect
  useEffect(() => {
    if (!activeQuiz || quizResult) return;
    const isHw = isQuizHomework(activeQuiz);
    const timer = setInterval(() => {
      setQuizElapsedSeconds((prev) => prev + 1);
      setQuizTimeRemaining((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          clearInterval(timer);
          if (isHw) {
            setTimeout(() => {
              toast({
                title: "⏰ خلص وقت الواجب!",
                description: "لو لسه بتكمل في الكشكول خلّص آخر سؤال وراجع إجاباتك كويس.",
              });
            }, 0);
            return 0;
          }
          setTimeout(() => {
            toast({ title: "انتهى وقت الاختبار", description: "جاري تسليم إجاباتك تلقائياً..." });
            void submitQuizRef.current(true);
          }, 0);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [activeQuiz, quizResult]);

  // Live non-repeating milestone motivation as student progresses through questions
  useEffect(() => {
    if (!activeQuiz || quizResult || activeQuiz.questions.length === 0) return;
    const answered = activeQuiz.questions.filter((q: any, i: number) => {
      const origIdx = q._originalIndex !== undefined ? q._originalIndex : i;
      const isEssayQ = q.questionType === "essay" || !q.options || q.options.length === 0;
      if (isEssayQ) return Boolean((essayTextAnswers[origIdx] ?? essayTextAnswers[i] ?? "").trim());
      return (quizAnswers[i] ?? -1) >= 0;
    }).length;
    const pct = Math.round((answered / activeQuiz.questions.length) * 100);
    const bucket = pct >= 100 ? 4 : pct >= 75 ? 3 : pct >= 50 ? 2 : pct >= 25 ? 1 : 0;
    if (bucket > lastMilestoneRef.current) {
      lastMilestoneRef.current = bucket;
      setLiveMotivation(getNextMotivationMessage("milestone"));
    }
  }, [activeQuiz, quizResult, quizAnswers, essayTextAnswers]);

  const getQuizDraftKeyV2 = (quizId: number) =>
    `dr_mahmoud_quiz_draft_v2_${student?.id || "anon"}_${quizId}`;

  const buildDraftPayload = (
    quizObj: Quiz,
    nextAnswers: number[],
    nextEssay: Record<number, string>,
    nextFlags: Record<number, boolean>,
    lastQuestionIndex: number,
  ) => {
    const answersByOriginalIndex: Record<string, number> = {};
    const flaggedByOriginalIndex: Record<string, boolean> = {};
    const questionOrder: number[] = [];

    quizObj.questions.forEach((q: any, displayIdx: number) => {
      const origIdx = typeof q._originalIndex === "number" ? q._originalIndex : displayIdx;
      questionOrder.push(origIdx);
      const sel = nextAnswers[displayIdx];
      if (typeof sel === "number" && sel >= 0) {
        answersByOriginalIndex[String(origIdx)] = sel;
      }
      if (nextFlags[displayIdx]) {
        flaggedByOriginalIndex[String(origIdx)] = true;
      }
    });

    const essayByOriginalIndex: Record<string, string> = {};
    for (const [k, v] of Object.entries(nextEssay)) {
      if (typeof v === "string" && v.trim()) {
        essayByOriginalIndex[String(k)] = v;
      }
    }

    return {
      version: 2,
      studentId: student?.id ?? null,
      quizId: quizObj.id,
      questionOrder,
      answersByOriginalIndex,
      essayByOriginalIndex,
      flaggedByOriginalIndex,
      lastQuestionIndex,
      attemptCountAtSave: quizObj.attemptsUsed || 0,
      clientSubmissionId: quizSubmissionIdRef.current,
      elapsedSeconds: quizElapsedSecondsRef.current,
      savedAt: Date.now(),
    };
  };

  const syncServerDraftNow = (
    quizId: number,
    payload: ReturnType<typeof buildDraftPayload>,
    keepalive = false,
  ) => {
    if (!quizId || isUnpaid) return;
    const body = JSON.stringify({
      questionOrder: payload.questionOrder,
      answersByOriginalIndex: payload.answersByOriginalIndex,
      essayByOriginalIndex: payload.essayByOriginalIndex,
      flaggedByOriginalIndex: payload.flaggedByOriginalIndex,
      lastQuestionIndex: payload.lastQuestionIndex,
      elapsedSeconds: payload.elapsedSeconds,
      clientSubmissionId: payload.clientSubmissionId,
    });
    const deviceId = localStorage.getItem("dr_mahmoud_device_id") || "";
    const token = localStorage.getItem("dr_mahmoud_student_token") || "";
    const studentCode = localStorage.getItem("dr_mahmoud_student_code") || "";
    fetch(`/api/learning/quizzes/${quizId}/draft`, {
      method: "PUT",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        ...(deviceId ? { "X-Device-Id": deviceId } : {}),
        ...(token ? { Authorization: `Bearer ${token}`, "X-Student-Token": token } : {}),
        ...(studentCode ? { "X-Student-Code": studentCode } : {}),
      },
      body,
      keepalive,
    }).catch(() => {});
  };

  const persistQuizDraft = (
    quizObj: Quiz | null,
    nextAnswers: number[],
    nextEssay: Record<number, string>,
    nextFlags: Record<number, boolean>,
    overrideLastIndex?: number,
    immediateServerSync = false,
  ) => {
    if (!quizObj?.id || isQuizHomework(quizObj)) return;
    if (typeof overrideLastIndex === "number" && overrideLastIndex >= 0) {
      lastQuestionIndexRef.current = overrideLastIndex;
    }
    const payload = buildDraftPayload(
      quizObj,
      nextAnswers,
      nextEssay,
      nextFlags,
      lastQuestionIndexRef.current,
    );
    try {
      localStorage.setItem(getQuizDraftKeyV2(quizObj.id), JSON.stringify(payload));
      localStorage.removeItem(`dr_mahmoud_quiz_draft_${quizObj.id}`);
    } catch {}

    // Keep ExamCard draft summary synced locally
    setQuizzes((prev) =>
      prev.map((item) =>
        item.id === quizObj.id
          ? {
              ...item,
              draft: {
                questionOrder: payload.questionOrder,
                answersByOriginalIndex: payload.answersByOriginalIndex,
                essayByOriginalIndex: payload.essayByOriginalIndex,
                flaggedByOriginalIndex: payload.flaggedByOriginalIndex,
                lastQuestionIndex: payload.lastQuestionIndex,
                elapsedSeconds: payload.elapsedSeconds,
                clientSubmissionId: payload.clientSubmissionId,
                updatedAt: new Date(payload.savedAt).toISOString(),
              },
            }
          : item,
      ),
    );

    if (serverDraftTimerRef.current) {
      window.clearTimeout(serverDraftTimerRef.current);
      serverDraftTimerRef.current = null;
    }
    if (immediateServerSync) {
      syncServerDraftNow(quizObj.id, payload, true);
    } else {
      serverDraftTimerRef.current = window.setTimeout(() => {
        syncServerDraftNow(quizObj.id, payload, false);
      }, 750);
    }
  };

  /** Saves active quiz progress at the next unsolved question and closes the exam overlay. */
  const handleSaveAndExitQuiz = () => {
    if (activeQuiz && !quizResult && !isQuizHomework(activeQuiz)) {
      let resumeIdx = lastQuestionIndexRef.current;
      let highestDone = -1;
      let answeredCount = 0;
      const isQDone = (qItem: any, idx: number) => {
        const orig = qItem?._originalIndex !== undefined ? qItem._originalIndex : idx;
        const isEssayQ = qItem?.questionType === "essay" || !qItem?.options || qItem.options.length === 0;
        if (isEssayQ) return Boolean((essayTextAnswers[orig] ?? "").trim());
        return (quizAnswers[idx] ?? -1) >= 0;
      };
      for (let idx = 0; idx < activeQuiz.questions.length; idx++) {
        if (isQDone(activeQuiz.questions[idx], idx)) {
          highestDone = idx;
          answeredCount++;
        }
      }
      if (highestDone >= 0 && highestDone < activeQuiz.questions.length - 1) {
        const nextUnsolved = activeQuiz.questions.findIndex(
          (qItem: any, idx: number) => idx > highestDone && !isQDone(qItem, idx),
        );
        if (nextUnsolved !== -1) resumeIdx = nextUnsolved;
      }
      persistQuizDraft(activeQuiz, quizAnswers, essayTextAnswers, flaggedQuestions, resumeIdx, true);
      toast({
        title: "تم حفظ تقدمك بنجاح 💾",
        description: `حفظنا ${answeredCount} من ${activeQuiz.questions.length} إجابة — عند العودة ستكمل من بعد الجزء المحلول (السؤال #${resumeIdx + 1}).`,
      });
    }
    setResumedNotice("");
    setActiveQuiz(null);
    setQuizResult(null);
  };

  // Auto-retry pending failed quiz submission immediately when internet connection returns
  useEffect(() => {
    if (!activeQuiz || quizResult || !quizSubmitFailedError) return;
    const handleOnline = () => {
      toast({
        title: "عاد الاتصال بالإنترنت 🌐",
        description: "جاري إعادة إرسال وحفظ نتيجة اختبارك تلقائياً...",
      });
      void submitQuizRef.current(true, true);
    };
    window.addEventListener("online", handleOnline);
    return () => window.removeEventListener("online", handleOnline);
  }, [activeQuiz, quizResult, quizSubmitFailedError]);

  const startQuiz = (quiz: Quiz) => {
    if (isUnpaid) {
      toast({
        variant: "destructive",
        title: "🔒 يلزم سداد اشتراك الشهر أولاً",
        description: "تم قفل الاختبارات لحين سداد اشتراك الشهر الجديد وتأكيد الدفع. متاح لك فقط أول فيديوهين للمعاينة المجانية.",
      });
      setShowPaymentModal(true);
      return;
    }
    const hasAttemptLimit = quiz.maxAttempts !== undefined && quiz.maxAttempts !== null && quiz.maxAttempts > 0;
    if (quiz.locked || (hasAttemptLimit && (quiz.attemptsUsed || 0) >= (quiz.maxAttempts as number))) {
      toast({
        variant: "destructive",
        title: "الاختبار غير متاح الآن",
        description: quiz.lockedReason || "استخدمت كل المحاولات المتاحة لهذا الاختبار.",
      });
      return;
    }

    // Remove legacy v1 index-based draft key so shuffled questions can NEVER be scrambled
    try {
      localStorage.removeItem(`dr_mahmoud_quiz_draft_${quiz.id}`);
    } catch {}

    // Tag each question with its original DB index BEFORE shuffling
    const originalTotal = quiz.questions.length;
    const allMapped = quiz.questions.map((q, idx) => ({ ...q, _originalIndex: idx, _originalTotal: originalTotal }));
    const targetCount =
      quiz.questionsToShow && quiz.questionsToShow > 0 && quiz.questionsToShow < allMapped.length
        ? quiz.questionsToShow
        : allMapped.length;

    let mappedQuestions = [...allMapped];
    let initialAnswers: number[] | null = null;
    let initialEssayAnswers: Record<number, string> = {};
    let initialFlagged: Record<number, boolean> = {};
    let initialElapsed = 0;
    let initialLastIdx = 0;
    let restoredSubmissionId = "";
    let wasResumed = false;

    const isDraftOrderValid = (draftObj: any) =>
      draftObj &&
      Array.isArray(draftObj.questionOrder) &&
      draftObj.questionOrder.length === targetCount &&
      draftObj.questionOrder.every(
        (origIdx: unknown) => typeof origIdx === "number" && origIdx >= 0 && origIdx < originalTotal,
      );

    // Pick freshest valid draft between localStorage (7-day TTL) and server-side quiz.draft
    let chosenDraft: any = null;
    try {
      const savedRaw = localStorage.getItem(getQuizDraftKeyV2(quiz.id));
      const localDraft = savedRaw ? JSON.parse(savedRaw) : null;
      const matchesCurrentAttempt =
        localDraft?.attemptCountAtSave === undefined ||
        Number(localDraft.attemptCountAtSave) === Number(quiz.attemptsUsed || 0);
      if (localDraft && !matchesCurrentAttempt) {
        try {
          localStorage.removeItem(getQuizDraftKeyV2(quiz.id));
        } catch {}
      }
      const localValid =
        localDraft?.version === 2 &&
        matchesCurrentAttempt &&
        Date.now() - (localDraft?.savedAt || 0) < 7 * 24 * 60 * 60 * 1000 &&
        isDraftOrderValid(localDraft);
      const serverDraft = quiz.draft && isDraftOrderValid(quiz.draft) ? quiz.draft : null;

      if (localValid && serverDraft) {
        const localTime = Number(localDraft.savedAt) || 0;
        const serverTime = serverDraft.updatedAt ? new Date(serverDraft.updatedAt).getTime() : 0;
        chosenDraft = serverTime > localTime ? serverDraft : localDraft;
      } else if (localValid) {
        chosenDraft = localDraft;
      } else if (serverDraft) {
        chosenDraft = serverDraft;
      }
    } catch {
      if (quiz.draft && isDraftOrderValid(quiz.draft)) {
        chosenDraft = quiz.draft;
      }
    }

    if (chosenDraft) {
      wasResumed = true;
      mappedQuestions = chosenDraft.questionOrder.map((origIdx: number) => allMapped[origIdx]);
      const ansMap = chosenDraft.answersByOriginalIndex || {};
      initialAnswers = mappedQuestions.map((q: any) => {
        const val = ansMap[q._originalIndex] ?? ansMap[String(q._originalIndex)];
        if (typeof val !== "number" || val < 0) return -1;
        if (Array.isArray(q.options) && q.options.length > 0 && val >= q.options.length) return -1;
        return val;
      });
      if (chosenDraft.essayByOriginalIndex && typeof chosenDraft.essayByOriginalIndex === "object") {
        initialEssayAnswers = chosenDraft.essayByOriginalIndex;
      }
      if (chosenDraft.flaggedByOriginalIndex && typeof chosenDraft.flaggedByOriginalIndex === "object") {
        mappedQuestions.forEach((q: any, dIdx: number) => {
          if (chosenDraft.flaggedByOriginalIndex[q._originalIndex] || chosenDraft.flaggedByOriginalIndex[String(q._originalIndex)]) {
            initialFlagged[dIdx] = true;
          }
        });
      }
      initialElapsed = Math.max(0, Math.floor(Number(chosenDraft.elapsedSeconds) || 0));
      const savedLastIdx = Math.max(0, Math.min(mappedQuestions.length - 1, Number(chosenDraft.lastQuestionIndex) || 0));

      const isQuestionAnswered = (qItem: any, dIdx: number) => {
        const origIdx = qItem?._originalIndex !== undefined ? qItem._originalIndex : dIdx;
        const isEssayQ = qItem?.questionType === "essay" || !qItem?.options || qItem.options.length === 0;
        if (isEssayQ) return Boolean((initialEssayAnswers[origIdx] ?? "").trim());
        return (initialAnswers![dIdx] ?? -1) >= 0;
      };

      let highestAnsweredIdx = -1;
      let firstUnansweredAnywhere = -1;
      for (let dIdx = 0; dIdx < mappedQuestions.length; dIdx++) {
        if (isQuestionAnswered(mappedQuestions[dIdx], dIdx)) {
          highestAnsweredIdx = dIdx;
        } else if (firstUnansweredAnywhere === -1) {
          firstUnansweredAnywhere = dIdx;
        }
      }

      if (highestAnsweredIdx >= 0 && isQuestionAnswered(mappedQuestions[savedLastIdx], savedLastIdx)) {
        const nextAfterSolved = mappedQuestions.findIndex(
          (qItem: any, dIdx: number) => dIdx > highestAnsweredIdx && !isQuestionAnswered(qItem, dIdx),
        );
        initialLastIdx =
          nextAfterSolved !== -1
            ? nextAfterSolved
            : firstUnansweredAnywhere !== -1
              ? firstUnansweredAnywhere
              : savedLastIdx;
      } else {
        initialLastIdx = savedLastIdx;
      }

      if (typeof chosenDraft.clientSubmissionId === "string" && chosenDraft.clientSubmissionId) {
        restoredSubmissionId = chosenDraft.clientSubmissionId;
      }
    }

    if (!initialAnswers) {
      if (targetCount < mappedQuestions.length) {
        if (quiz.shuffleQuestions) {
          for (let i = mappedQuestions.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [mappedQuestions[i], mappedQuestions[j]] = [mappedQuestions[j], mappedQuestions[i]];
          }
        }
        mappedQuestions = mappedQuestions.slice(0, targetCount);
      }
      // Group cleanly by Lesson (and Unit when multi-unit), shuffling only inside each lesson
      mappedQuestions = groupQuestionsByLesson(mappedQuestions, Boolean(quiz.shuffleQuestions));
      initialAnswers = Array(mappedQuestions.length).fill(-1);
    }

    quizSubmissionIdRef.current =
      restoredSubmissionId ||
      `sub_${student?.id || 0}_${quiz.id}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    quizSubmitInFlightRef.current = false;
    lastQuestionIndexRef.current = initialLastIdx;
    const preparedQuiz = { ...quiz, questions: mappedQuestions };
    // Persist question order & initial draft state locally + sync to server
    persistQuizDraft(preparedQuiz, initialAnswers, initialEssayAnswers, initialFlagged, initialLastIdx, false);

    // Compute how many questions were already answered when resuming
    const resumedAnsweredCount = mappedQuestions.filter((q: any, dIdx: number) => {
      const origIdx = q._originalIndex !== undefined ? q._originalIndex : dIdx;
      const isEssayQ = q.questionType === "essay" || !q.options || q.options.length === 0;
      if (isEssayQ) return Boolean((initialEssayAnswers[origIdx] ?? "").trim());
      return (initialAnswers![dIdx] ?? -1) >= 0;
    }).length;

    if (wasResumed && (resumedAnsweredCount > 0 || initialLastIdx > 0)) {
      const resumeMsg =
        resumedAnsweredCount > 0 && resumedAnsweredCount < mappedQuestions.length
          ? `تم استكمال الاختبار من بعد الجزء المحلول (تم حفظ ${resumedAnsweredCount} من ${mappedQuestions.length} إجابة — بدءاً من السؤال #${initialLastIdx + 1})`
          : `تم استكمال الاختبار من مكان ما وقفت (السؤال #${initialLastIdx + 1} · ${resumedAnsweredCount} من ${mappedQuestions.length} إجابة محفوظة)`;
      setResumedNotice(resumeMsg);
      setTimeout(() => {
        requestAnimationFrame(() => {
          document.getElementById(`quiz-q-${initialLastIdx}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
        });
      }, 280);
    } else {
      setResumedNotice("");
    }

    // _originalTotal is carried on every question so submitQuiz can build the right-sized array
    setActiveQuiz(preparedQuiz);
    // Track that the student opened this quiz or homework
    if (quiz.id) {
      void api(`/api/learning/quizzes/${quiz.id}/view`, { method: "POST" }).catch(() => {});
    }
    setQuizAnswers(initialAnswers);
    setEssayTextAnswers(initialEssayAnswers);
    setFlaggedQuestions(initialFlagged);
    setQuizResult(null);
    setQuizSubmitFailedError("");
    setShowQuizReauthModal(false);
    setReauthError("");
    quizSubmitInFlightRef.current = false;
    setQuizStartTime(Date.now() - initialElapsed * 1000);
    setQuizElapsedSeconds(initialElapsed);
    const effectiveDuration = getEffectiveQuizDurationMinutes(preparedQuiz);
    setQuizTimeRemaining(
      effectiveDuration ? Math.max(1, effectiveDuration * 60 - initialElapsed) : null,
    );
    lastMilestoneRef.current = 0;
    setResultMotivation("");
    setLiveMotivation(getNextMotivationMessage("start"));
  };

  const startQuizReview = async (quiz: Quiz, attemptId?: number) => {
    try {
      const qs = attemptId ? `?attemptId=${attemptId}` : "";
      const res = await api<{
        quiz: Quiz;
        attempt: any;
        selectedAttemptId?: number;
        attemptsHistory?: Array<{
          id: number;
          score: number;
          passed: boolean;
          timeSpentSeconds?: number;
          createdAt: string;
          attemptNumber: number;
        }>;
        score: number;
        passed: boolean;
        correct: number;
        total: number;
        attemptsUsed: number;
        details?: Array<{ questionIndex: number; selectedOption: number; correctOption: number; isCorrect: boolean }>;
      }>(`/api/learning/quizzes/${quiz.id}/review${qs}`);

      const reviewQuiz = res.quiz || quiz;
      const originalTotal = reviewQuiz.questions.length;
      const rawMapped = reviewQuiz.questions.map((q, idx) => ({ ...q, _originalIndex: idx, _originalTotal: originalTotal }));
      const groupedQuestions = groupQuestionsByLesson(rawMapped, false);

      setResumedNotice("");
      setActiveQuiz({ ...reviewQuiz, questions: groupedQuestions });
      setFlaggedQuestions({});
      setQuizSubmitFailedError("");

      const studentAnswers = groupedQuestions.map((q: any) => {
        const origIdx = typeof q._originalIndex === "number" ? q._originalIndex : 0;
        const found = res.details?.find((d) => d.questionIndex === origIdx);
        return found ? found.selectedOption : -1;
      });

      const loadedEssayAnswers: Record<number, string> = {};
      res.details?.forEach((d: any) => {
        if (d.textAnswer) {
          loadedEssayAnswers[d.questionIndex] = d.textAnswer;
        }
      });
      setEssayTextAnswers(loadedEssayAnswers);

      setQuizAnswers(studentAnswers);
      setQuizResult({
        score: res.score,
        passed: res.passed,
        correct: res.correct,
        total: res.total,
        attemptsUsed: res.attemptsUsed,
        attemptsRemaining: null,
        selectedAttemptId: res.selectedAttemptId || res.attempt?.id,
        attemptsHistory: res.attemptsHistory,
        details: res.details,
      });
      setQuizTimeRemaining(null);
    } catch (err: any) {
      toast({
        variant: "destructive",
        title: "تنبيه",
        description: err.message || "تعذر تحميل مراجعة إجابات هذا الاختبار",
      });
    }
  };

  const submitQuiz = async (isAuto = false, skipConfirm = false) => {
    // Guard against double/late submission: timer expiry, anti-cheat auto-submit,
    // and the manual button can all fire close together. Only submit once.
    if (!activeQuiz || quizResult || quizSubmitting || quizSubmitInFlightRef.current) return;

    // Check if there are unanswered questions when manually submitted
    if (!isAuto && !skipConfirm) {
      const answeredCount = activeQuiz.questions.filter((q: any, i: number) => {
        const isEssay = q.questionType === "essay" || (!q.options || q.options.length === 0);
        if (isEssay) {
          const origIdx = q._originalIndex !== undefined ? q._originalIndex : i;
          const txt = essayTextAnswers[origIdx] ?? essayTextAnswers[i] ?? "";
          return txt.trim().length > 0;
        }
        return (quizAnswers[i] ?? -1) >= 0;
      }).length;

      const totalQuestions = activeQuiz.questions.length;
      if (answeredCount < totalQuestions) {
        setShowSubmitConfirmModal(true);
        return;
      }
    }
    setShowSubmitConfirmModal(false);

    quizSubmitInFlightRef.current = true;
    setQuizSubmitting(true);
    setQuizSubmitFailedError("");
    const timeSpentSeconds = Math.max(
      quizElapsedSecondsRef.current,
      Math.round((Date.now() - quizStartTime) / 1000),
    );

    const firstQ: any = activeQuiz.questions[0];
    const originalTotal: number = firstQ?._originalTotal ?? activeQuiz.questions.length;
    const answersToSend = Array<number>(originalTotal).fill(-1);

    const detailedAnswers = activeQuiz.questions.map((q: any, i: number) => {
      const originalIdx: number = q._originalIndex !== undefined ? q._originalIndex : i;
      const isEssay = q.questionType === "essay" || (!q.options || q.options.length === 0);
      const textAns = essayTextAnswers[originalIdx] ?? essayTextAnswers[i] ?? "";
      const rawChoice = quizAnswers[i] ?? -1;
      const boundedChoice =
        Array.isArray(q.options) && q.options.length > 0 && rawChoice >= q.options.length
          ? -1
          : rawChoice;
      const optVal = isEssay ? (textAns.trim() ? 0 : -1) : boundedChoice;

      if (originalIdx >= 0 && originalIdx < originalTotal) {
        answersToSend[originalIdx] = optVal;
      }
      return {
        prompt: q.prompt,
        selectedOption: optVal,
        textAnswer: textAns,
        originalIndex: originalIdx,
        questionIndex: i,
        questionType: q.questionType,
      };
    });

    if (!quizSubmissionIdRef.current) {
      quizSubmissionIdRef.current = `sub_${student?.id || 0}_${activeQuiz.id}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    }

    try {
      const studentCode = student?.accessCode || localStorage.getItem("dr_mahmoud_student_code") || "";
      const payloadBody = JSON.stringify({
        answers: answersToSend,
        detailedAnswers,
        timeSpentSeconds,
        accessCode: studentCode,
        clientSubmissionId: quizSubmissionIdRef.current,
      });

      type SubmitQuizResponse = {
        score: number;
        bestScore?: number;
        improved?: boolean;
        passed: boolean;
        correct: number;
        total: number;
        attemptsUsed: number;
        attemptsRemaining: number | null;
        details?: Array<{ questionIndex: number; prompt?: string; selectedOption: number; correctOption: number; isCorrect: boolean }>;
      };

      let res: SubmitQuizResponse | null = null;
      let lastErr: unknown = null;
      for (let attemptIdx = 0; attemptIdx < 3; attemptIdx++) {
        try {
          res = await api<SubmitQuizResponse>(
            `/api/learning/quizzes/${activeQuiz.id}/submit`,
            {
              method: "POST",
              body: payloadBody,
            },
          );
          break;
        } catch (reqErr: any) {
          lastErr = reqErr;
          const status = Number(reqErr?.status || 0);
          const isTransient = !status || status >= 500 || status === 408 || status === 429;
          if (!isTransient || attemptIdx === 2) {
            throw reqErr;
          }
          await new Promise((r) => setTimeout(r, 1200 * (attemptIdx + 1)));
        }
      }
      if (!res) throw lastErr || new Error("تعذر تسليم الاختبار");

      setQuizResult(res);
      setQuizSubmitFailedError("");
      setQuizTimeRemaining(null);
      setShowQuizReauthModal(false);
      const freshMotivation = getNextMotivationMessage(getMotivationTierForScore(res.score, res.passed));
      setResultMotivation(freshMotivation);
      if (!isUnpaid) {
        api<{ unresolvedCount?: number }>("/api/learning/mistakes")
          .then((mk) => setUnresolvedMistakesCount(Number(mk?.unresolvedCount) || 0))
          .catch(() => undefined);
      }
      try {
        localStorage.removeItem(getQuizDraftKeyV2(activeQuiz.id));
        localStorage.removeItem(`dr_mahmoud_quiz_draft_${activeQuiz.id}`);
      } catch {}

      // Play completion chime & trigger instant notification toast
      try { playNotificationSound(); } catch (e) {}
      const bestNotice =
        typeof res.bestScore === "number" && res.bestScore > res.score
          ? ` (تظل أعلى درجة محسوبة لك: ${res.bestScore}% 🏆)`
          : res.improved
            ? " 🎉 تحسنت درجتك وتم اعتمادها كأعلى درجة!"
            : "";
      toast({
        title: res.passed ? "مبروك يا بطل! نجحت في الاختبار 🎓" : "تم تسليم الاختبار وحفظ درجتك 📝",
        description: `${res.score}% (${res.correct}/${res.total})${bestNotice} — ${freshMotivation}`,
      });

      // Auto-scroll to top to reveal result card immediately
      setTimeout(() => {
        quizScrollContainerRef.current?.scrollTo({ top: 0, behavior: "smooth" });
      }, 50);
      setQuizzes((current) =>
        current.map((quiz) =>
          quiz.id === activeQuiz.id
            ? {
                ...quiz,
                draft: null,
                bestScore:
                  typeof res.bestScore === "number"
                    ? res.bestScore
                    : typeof quiz.bestScore === "number"
                      ? Math.max(quiz.bestScore, res.score)
                      : res.score,
                attemptsUsed: res.attemptsUsed,
                locked: res.attemptsRemaining === 0,
                lockedReason: res.attemptsRemaining === 0 ? "استخدمت كل المحاولات المتاحة" : quiz.lockedReason,
              }
            : quiz,
        ),
      );
    } catch (err: any) {
      quizSubmitInFlightRef.current = false;
      const errStatus = Number(err?.status || 0);
      const errMsg = (err as Error).message || "";
      const isAuthErr =
        errStatus === 401 ||
        errMsg.includes("approval and login") ||
        errMsg.includes("Student approval") ||
        errMsg.includes("401");

      // Keep answers safely persisted on disk so zero work is lost
      persistQuizDraft(activeQuiz, quizAnswers, essayTextAnswers, flaggedQuestions);

      if (isAuthErr) {
        const savedCode = student?.accessCode || localStorage.getItem("dr_mahmoud_student_code") || "";
        setReauthCode(savedCode);
        setShowQuizReauthModal(true);
        setReauthError("انتهت جلسة تسجيل الدخول مؤقتاً أثناء أداء الاختبار. إجاباتك محفوظة بالكامل! أكّد كود الدخول لتسليم الاختبار فوراً.");
      } else {
        const friendlyErr =
          !errStatus || errMsg === "Failed to fetch" || errMsg.toLowerCase().includes("network")
            ? "انقطع الاتصال بالإنترنت مؤقتاً — إجاباتك محفوظة بالكامل على جهازك. اضغط «إعادة إرسال النتيجة» فور استقرار الشبكة."
            : errMsg;
        setQuizSubmitFailedError(friendlyErr);
        toast({ variant: "destructive", title: "لم يتم إرسال النتيجة بعد (إجاباتك محفوظة)", description: friendlyErr });
      }
    } finally {
      quizSubmitInFlightRef.current = false;
      setQuizSubmitting(false);
    }
  };
  submitQuizRef.current = submitQuiz;

  useEffect(() => {
    api<{
      student: Student | null;
      renewalWarning?: { active: boolean; deadlineAt: string; serverNow?: string } | null;
    }>("/api/student/me")
      .then((r) => {
        setStudent(r.student);
        if (r.renewalWarning?.active && r.renewalWarning.deadlineAt) {
          const offset = r.renewalWarning.serverNow
            ? new Date(r.renewalWarning.serverNow).getTime() - Date.now()
            : 0;
          setRenewalWarning({
            active: true,
            deadlineAt: r.renewalWarning.deadlineAt,
            serverOffsetMs: offset,
          });
        } else {
          setRenewalWarning(null);
        }
        if (r.student?.accessCode) {
          localStorage.setItem("dr_mahmoud_student_code", r.student.accessCode.trim().toUpperCase());
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);
  const loadLearningData = async () => {
    if (!student) return;
    setDataLoading(true);
    setDataError("");
    try {
      const [f, q, v, p, n] = await Promise.all([
        api<LearningFile[]>("/api/learning/files"),
        api<Quiz[]>("/api/learning/quizzes"),
        api<VideoSummary[]>("/api/videos"),
        api<ProgressRow[]>("/api/learning/progress"),
        api<StudentNotification[]>("/api/learning/notifications"),
      ]);
      const progressRes: any = p;
      const progressRows: ProgressRow[] = Array.isArray(progressRes) ? progressRes : (progressRes?.rows || []);
      setFiles(f);
      setQuizzes(q);
      setVideos(v);
      setProgress(progressRows);
      setNotifications(n);
      latestNotificationIdRef.current = Math.max(0, ...n.map((item) => item.id));
      if (student.status === "approved" && student.paymentStatus === "paid") {
        api<{ unresolvedCount?: number }>("/api/learning/mistakes")
          .then((mk) => setUnresolvedMistakesCount(Number(mk?.unresolvedCount) || 0))
          .catch(() => undefined);
      } else {
        setUnresolvedMistakesCount(0);
      }
    } catch (err) {
      setDataError((err as Error).message || "مقدرناش نحمّل محتواك دلوقتي.");
    } finally {
      setDataLoading(false);
    }
  };
  useEffect(() => {
    void loadLearningData();
  }, [student]);

  useEffect(() => {
    if (!student || student.status !== "approved" || student.paymentStatus !== "paid") return;
    const syncMistakesCount = () => {
      api<{ unresolvedCount?: number }>("/api/learning/mistakes")
        .then((mk) => setUnresolvedMistakesCount(Number(mk?.unresolvedCount) || 0))
        .catch(() => undefined);
    };
    window.addEventListener("kholasa:mistakes-updated", syncMistakesCount);
    return () => window.removeEventListener("kholasa:mistakes-updated", syncMistakesCount);
  }, [student]);

  // Keep Dashboard progress state live-synced whenever a lesson player updates progress
  useEffect(() => {
    const handleProgressSynced = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (!detail || !Number.isInteger(detail.videoId)) return;
      setProgress((prev) => {
        const idx = prev.findIndex((r) => r.videoId === detail.videoId);
        const nowIso = new Date().toISOString();
        if (idx >= 0) {
          const cur = prev[idx];
          const nextPct = Math.max(cur.progress || 0, detail.progress || 0);
          const updated: ProgressRow = {
            ...cur,
            progress: nextPct,
            currentTimeSeconds: detail.currentTimeSeconds || cur.currentTimeSeconds,
            durationSeconds: detail.durationSeconds || cur.durationSeconds,
            completed: Boolean(cur.completed || nextPct >= 90),
            updatedAt: nowIso,
          };
          const copy = [...prev];
          copy[idx] = updated;
          return copy;
        }
        return [
          ...prev,
          {
            videoId: detail.videoId,
            progress: detail.progress || 0,
            currentTimeSeconds: detail.currentTimeSeconds || 0,
            durationSeconds: detail.durationSeconds || 0,
            completed: Boolean((detail.progress || 0) >= 90),
            updatedAt: nowIso,
          },
        ];
      });
    };
    window.addEventListener("learning_progress_synced", handleProgressSynced);
    return () => window.removeEventListener("learning_progress_synced", handleProgressSynced);
  }, []);

  useEffect(() => {
    if (!student) return;
    const deviceId = localStorage.getItem("dr_mahmoud_device_id") || "";
    const token = localStorage.getItem("dr_mahmoud_student_token") || "";
    const studentCode = student.accessCode || localStorage.getItem("dr_mahmoud_student_code") || "";
    const streamParams = new URLSearchParams();
    if (deviceId) streamParams.set("deviceId", deviceId);
    if (token) streamParams.set("token", token);
    if (studentCode) streamParams.set("accessCode", studentCode);
    const streamQs = streamParams.toString();
    const stream = new EventSource(`/api/learning/notifications/stream${streamQs ? `?${streamQs}` : ""}`, { withCredentials: true });
    const refresh = (event: Event) => {
      try {
        const payload = JSON.parse((event as MessageEvent).data || "{}");
        const latestId = Number(payload.latestId || 0);
        if (latestId) latestNotificationIdRef.current = latestId;
        const notif: StudentNotification | undefined = payload.notification;

        const inGameNow = Boolean((window as any).__drMahmoudInActiveGame);
        const isDuelOrTourn = Boolean(notif && String(notif.type || "").startsWith("duel"));
        const nowTs = Date.now();
        if (!inGameNow && nowTs - lastNotifSoundAt > 4000) {
          lastNotifSoundAt = nowTs;
          playNotificationSound();
        }
        // Skip heavy full-platform data re-fetch during gameplay or for lightweight duel/tournament alerts
        if (!inGameNow && !isDuelOrTourn && nowTs - lastLearningRefreshAt > 12000) {
          lastLearningRefreshAt = nowTs;
          void loadLearningData();
        }

        if (notif && notif.title) {
          // Prepend quietly to bell list
          setNotifications((prev) => {
            if (prev.some((item) => item.id === notif.id)) return prev;
            return [notif, ...prev];
          });

          if (!inGameNow) {
            showCoalescedNotificationToast(
              notif,
              () => handleNotificationClickRef.current(notif),
              () => openNotificationsRef.current(),
            );
          }

          // Also trigger browser OS notification if window is minimized or inactive
          if (
            typeof Notification !== "undefined" &&
            Notification.permission === "granted" &&
            document.visibilityState !== "visible"
          ) {
            try {
              new Notification(notif.title, {
                body: notif.message,
                icon: "/logo.webp",
                tag: `notif-${notif.id}`,
              });
            } catch {}
          }
        }
      } catch {}
    };
    stream.addEventListener("refresh", refresh);
    return () => {
      stream.removeEventListener("refresh", refresh);
      stream.close();
    };
  }, [student?.id]);
  useEffect(() => {
    if (!student) return;
    const poll = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        // Also check if student approval status, payment status, or enrolled courses updated from admin side
        const meRes = await api<{
          student: Student | null;
          renewalWarning?: { active: boolean; deadlineAt: string; serverNow?: string } | null;
        }>("/api/student/me").catch(() => null);
        if (meRes) {
          if (meRes.renewalWarning?.active && meRes.renewalWarning.deadlineAt) {
            const offset = meRes.renewalWarning.serverNow
              ? new Date(meRes.renewalWarning.serverNow).getTime() - Date.now()
              : 0;
            setRenewalWarning({
              active: true,
              deadlineAt: meRes.renewalWarning.deadlineAt,
              serverOffsetMs: offset,
            });
          } else {
            setRenewalWarning(null);
          }
        }
        if (meRes?.student) {
          const statusChanged = meRes.student.status !== student.status || meRes.student.paymentStatus !== student.paymentStatus;
          const oldCourses = [...(student.enrolledCourseIds ?? [])].sort().join(",");
          const newCourses = [...(meRes.student.enrolledCourseIds ?? [])].sort().join(",");
          const coursesChanged = oldCourses !== newCourses;

          if (statusChanged || coursesChanged) {
            setStudent(meRes.student);
            playNotificationSound();
            if (coursesChanged) {
              toast({
                title: "تم تفعيل المواد الدراسية الخاصة بك 🎓",
                description: "قام الأدمن بتحديث وتحديد الكورسات المتاحة لك، تم فتح المحتوى بنجاح.",
                variant: "success",
                action: (
                  <ToastAction
                    altText="فتح الكورسات"
                    onClick={() => {
                      setTab("lessons");
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                  >
                    فتح الكورسات ←
                  </ToastAction>
                ),
                onClick: () => {
                  setTab("lessons");
                  window.scrollTo({ top: 0, behavior: "smooth" });
                },
              });
            } else if (statusChanged) {
              toast({
                title: "تم تحديث وتفعيل حسابك ✅",
                description: "تم تفعيل الاشتراك وفك تشغيل باقي الدروس والاختبارات بنجاح.",
                variant: "success",
                action: (
                  <ToastAction
                    altText="بدء التعلم"
                    onClick={() => {
                      setTab("lessons");
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                  >
                    بدء التعلم ←
                  </ToastAction>
                ),
                onClick: () => {
                  setTab("lessons");
                  window.scrollTo({ top: 0, behavior: "smooth" });
                },
              });
            }
          }
        }

        const rows = await api<StudentNotification[]>("/api/learning/notifications");
        const latestId = Math.max(0, ...rows.map((item) => item.id));
        const prevLatestId = latestNotificationIdRef.current;
        if (prevLatestId > 0 && latestId > prevLatestId) {
          latestNotificationIdRef.current = latestId;
          setNotifications(rows);
          const inGameNow = Boolean((window as any).__drMahmoudInActiveGame);
          const freshRows = rows.filter((r) => r.id > prevLatestId && !r.readAt).slice(0, 5).reverse();
          const allLight = freshRows.every((r) => String(r.type || "").startsWith("duel"));
          const nowTs = Date.now();
          if (!inGameNow && nowTs - lastNotifSoundAt > 4000) {
            lastNotifSoundAt = nowTs;
            playNotificationSound();
          }
          if (!inGameNow && !allLight && nowTs - lastLearningRefreshAt > 12000) {
            lastLearningRefreshAt = nowTs;
            void loadLearningData();
          }
          if (!inGameNow) {
            for (const fresh of freshRows) {
              showCoalescedNotificationToast(
                fresh,
                () => handleNotificationClickRef.current(fresh),
                () => openNotificationsRef.current(),
              );
            }
          }
        } else {
          latestNotificationIdRef.current = latestId;
          setNotifications(rows);
        }
      } catch {
        // SSE keeps retrying; the next poll provides an independent fallback.
      }
    };
    // Fallback polling every 30 seconds (SSE already provides instantaneous real-time push)
    const timer = window.setInterval(poll, 30000);
    return () => window.clearInterval(timer);
  }, [student?.id, student?.status, student?.paymentStatus, JSON.stringify(student?.enrolledCourseIds)]);
  useEffect(() => {
    if (!student) return;
    let lastRefresh = 0;
    const refreshWhenVisible = () => {
      if (document.visibilityState !== "visible") return;
      // Debounce: skip if refreshed within the last 30 seconds
      const now = Date.now();
      if (now - lastRefresh < 30_000) return;
      lastRefresh = now;
      void loadLearningData();
    };
    document.addEventListener("visibilitychange", refreshWhenVisible);
    window.addEventListener("focus", refreshWhenVisible);
    return () => {
      document.removeEventListener("visibilitychange", refreshWhenVisible);
      window.removeEventListener("focus", refreshWhenVisible);
    };
  }, [student?.id]);
  if (loading)
    return (
      <div className="min-h-[70vh] grid place-items-center">
        <Loader2 className="h-9 w-9 animate-spin text-primary" />
      </div>
    );
  if (!student)
    return (
      <AccessScreen
        onLogin={(nextStudent) => {
          setStudent(nextStudent);
          window.dispatchEvent(new Event("student-auth-changed"));
        }}
      />
    );
  const logout = async () => {
    try {
      await api("/api/student/logout", { method: "POST" });
    } catch {
      // Clear local credentials even if server logout fails
    }
    localStorage.removeItem("dr_mahmoud_student_token");
    localStorage.removeItem("dr_mahmoud_student_code");
    localStorage.removeItem("dr_mahmoud_watch_progress");
    localStorage.removeItem("dr_mahmoud_watch_positions");
    localStorage.removeItem("dr_mahmoud_bookmarks");
    setStudent(null);
    window.dispatchEvent(new Event("student-auth-changed"));
  };
  const markNotificationRead = async (notification: StudentNotification) => {
    // Instantly remove notification from list so it disappears and doesn't linger
    setNotifications((current) => current.filter((item) => item.id !== notification.id));
    if (notification.readAt) return;
    try {
      await api<StudentNotification>(
        `/api/learning/notifications/${notification.id}/read`,
        { method: "PATCH" },
      );
    } catch {
      // Reading notifications should never interrupt the learning experience.
    }
  };
  const markAllNotificationsRead = async () => {
    // Instantly clear all notifications from list
    setNotifications([]);
    try {
      await api("/api/learning/notifications/read-all", { method: "POST" });
    } catch {
      // Reading notifications should never interrupt the learning experience.
    }
  };

  const markGroupedChallengesRead = () => {
    const group = notifications.filter((n) => !n.readAt && isChallengeNotification(n));
    const ids = new Set(group.map((n) => n.id));
    setNotifications((current) => current.filter((n) => !ids.has(n.id)));
    group.forEach((n) => {
      void api(`/api/learning/notifications/${n.id}/read`, { method: "PATCH" }).catch(() => undefined);
    });
  };

  const handleNotificationClick = (notification: StudentNotification) => {
    if (notification.id === GROUPED_CHALLENGES_ID) {
      markGroupedChallengesRead();
    } else {
      void markNotificationRead(notification);
    }
    setShowNotifications(false);

    const target = getNotificationTarget(notification);
    if (target.tab === "external" && target.url) {
      if (target.url.startsWith("http")) {
        window.open(target.url, "_blank");
      } else {
        window.location.href = target.url;
      }
      return;
    }

    if (target.tab !== "external") {
      setTab(target.tab);
      if (target.tab === "duels") {
        window.setTimeout(() => {
          window.dispatchEvent(
            new CustomEvent("duels:navigate", { detail: { subview: target.subview ?? "map" } }),
          );
        }, 50);
      }
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };
  handleNotificationClickRef.current = handleNotificationClick;
  openNotificationsRef.current = () => setShowNotifications(true);

  const unreadNotifications = notifications.filter((item) => !item.readAt).length;

  // Group several pending challenges into ONE calm row so the bell never floods the student
  const pendingChallengeNotifs = notifications.filter((n) => !n.readAt && isChallengeNotification(n));
  const displayNotifications: StudentNotification[] =
    pendingChallengeNotifs.length > 1
      ? [
          {
            id: GROUPED_CHALLENGES_ID,
            title: `عندك ${pendingChallengeNotifs.length} تحديات مستنية ردك`,
            message: pendingChallengeNotifs
              .slice(0, 3)
              .map((n) => shortNotifText(n.message || n.title, 60))
              .join("\n"),
            type: "duel",
            createdAt: pendingChallengeNotifs[0].createdAt,
            readAt: null,
          } as StudentNotification,
          ...notifications.filter((n) => !pendingChallengeNotifs.includes(n)),
        ]
      : notifications;

  const copyStudentCode = () => {
    if (!student?.accessCode) return;
    void navigator.clipboard?.writeText(student.accessCode);
    setCopiedCode(true);
    toast({
      title: "تم نسخ كود الطالب بنجاح",
      description: `كودك: ${student.accessCode}`,
    });
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const canAccessDuelsBeta = duelsEnabledForStudent;

  const nav = [
    ["dashboard", "الصفحة الرئيسية", Home],
    ["next-session", "الحصة الجاية", CalendarDays],
    ["lessons", "فيديوهات الشرح", BookOpen],
    ["homework", "الواجب المنزلي", BookCheck],
    ["kholasa", "الخلاصة والخرائط", Sparkles],
    ["question-search", "ابحث عن سؤال", Search],
    ["solved-questions", "ما تم حله", ClipboardCheck],
    ...(canAccessDuelsBeta ? ([["duels", "التنافس (1 ضد 1)", Swords]] as const) : []),
    ["mistakes", "ركن غلطاتي", Target],
    ["edu", "إيدو وتدريب علاجي", Bot],
    ["essay-exams", "الامتحانات المقالية", FileEdit],
    ["quizzes", "الاختبارات الدورية", ClipboardCheck],
    ["summaries", "مذكراتي وتلخيصاتي", FileText],
    ["files", "الملازم والملفات", FolderOpen],
    ["self-assessment", "التقييم الذاتي", Sparkles],
    ["card", "بطاقة الحضور QR", QrCode],
    ["profile", "الإعدادات وحسابي", User],
  ] as const;

  const navSections = [
    {
      id: "main",
      title: "الرئيسية",
      items: [
        { id: "dashboard" as const, label: "الصفحة الرئيسية", icon: Home },
        { id: "next-session" as const, label: "الحصة الجاية", icon: CalendarDays },
      ],
    },
    {
      id: "study",
      title: "المذاكرة والمنهج",
      items: [
        { id: "lessons" as const, label: "فيديوهات الشرح", icon: BookOpen },
        { id: "kholasa" as const, label: "الخلاصة والخرائط", icon: Sparkles },
        { id: "mastaba" as const, label: "قعدة المصطبة", icon: Headphones },
        { id: "question-search" as const, label: "ابحث عن سؤال", icon: Search },
        { id: "files" as const, label: "الملازم والملفات", icon: FolderOpen },
        { id: "summaries" as const, label: "مذكراتي وتلخيصاتي", icon: FileText },
        { id: "offline-vault" as const, label: "محفظة الأوفلاين", icon: FolderDown },
      ],
    },
    {
      id: "exams",
      title: "الامتحانات والتقييم",
      items: [
        { id: "homework" as const, label: "الواجب المنزلي", icon: BookCheck },
        { id: "quizzes" as const, label: "الاختبارات الدورية", icon: ClipboardCheck },
        { id: "essay-exams" as const, label: "الامتحانات المقالية", icon: FileEdit },
        { id: "self-assessment" as const, label: "التقييم الذاتي", icon: Sparkles },
      ],
    },
    {
      id: "performance",
      title: "مستواك الدراسي",
      items: [
        { id: "diagnostic" as const, label: "التقييم الشامل وخطة المذاكرة", icon: Target },
        { id: "solved-questions" as const, label: "ما تم حله", icon: ClipboardCheck },
        ...(canAccessDuelsBeta
          ? [{ id: "duels" as const, label: "التنافس (1 ضد 1)", icon: Swords }]
          : []),
        { id: "mistakes" as const, label: "ركن غلطاتي", icon: Target },
        { id: "edu" as const, label: "إيدو وتدريب علاجي", icon: Bot },
      ],
    },
    {
      id: "account",
      title: "الحساب والدعم",
      items: [
        { id: "card" as const, label: "بطاقة الحضور QR", icon: QrCode },
        { id: "profile" as const, label: "الإعدادات وحسابي", icon: User },
      ],
    },
  ] as const;

  const navLabels: Record<string, string> = {
    dashboard: "الصفحة الرئيسية",
    "next-session": "الحصة الجاية",
    lessons: "فيديوهات الشرح",
    homework: "الواجب المنزلي",
    "offline-vault": "محفظة الأوفلاين",
    kholasa: "الخلاصة والخرائط",
    mastaba: "قعدة المصطبة",
    "question-search": "ابحث عن سؤال وإجابته",
    "solved-questions": "سجل ما تم حله",
    duels: "التنافس (1 ضد 1)",
    diagnostic: "التقييم الشامل وخطة المذاكرة",
    edu: "إيدو — خريطة الإتقان",
    mistakes: "ركن غلطاتي",
    "essay-exams": "الامتحانات المقالية",
    quizzes: "الاختبارات الدورية",
    summaries: "مذكراتي وتلخيصاتي",
    files: "الملازم والملفات",
    "self-assessment": "التقييم الذاتي",
    card: "بطاقة الحضور QR",
    profile: "الإعدادات وحسابي",
  };

  return (
    <main
      className="min-h-screen bg-background pb-24 lg:pb-0"
      dir="rtl"
      onClickCapture={(event) => {
        const link = (event.target as HTMLElement).closest<HTMLAnchorElement>('a[href*="/api/learning/files/"]');
        if (!link) return;
        const match = link.getAttribute("href")?.match(/\/api\/learning\/files\/(\d+)\/(?:download|preview)/);
        const file = match ? files.find((item) => item.id === Number(match[1])) : undefined;
        if (!file) return;
        event.preventDefault();
        setLinkedPreviewFile(file);
      }}
    >
      <div className="mx-auto grid max-w-[1440px] lg:grid-cols-[256px_1fr]">
        {/* Backdrop for mobile drawer */}
        {sidebarOpen && (
          <div
            className="fixed inset-0 z-[65] bg-slate-950/60 backdrop-blur-xs transition-opacity duration-200 lg:hidden"
            aria-hidden="true"
            onClick={() => setSidebarOpen(false)}
          />
        )}

        {/* Responsive Sidebar */}
        <aside
          aria-label="قائمة التنقل الجانبية"
          className={`fixed inset-y-0 right-0 z-[70] flex h-dvh max-h-dvh w-[280px] max-w-[85vw] flex-col border-l border-border bg-sidebar text-sidebar-foreground shadow-2xl transition-transform duration-300 ease-in-out lg:sticky lg:top-0 lg:z-20 lg:h-screen lg:w-[256px] lg:translate-x-0 lg:shadow-none ${
            sidebarOpen
              ? "translate-x-0 visible pointer-events-auto"
              : "translate-x-full invisible pointer-events-none lg:visible lg:pointer-events-auto"
          }`}
        >
          {/* Top Brand & Close Button Header */}
          <div className="shrink-0 flex items-center justify-between border-b border-border px-3.5 py-2.5 bg-card/60">
            <div className="flex items-center gap-2.5">
              <img
                src="/logo.webp"
                alt="شعار منصة د. محمود المهدي"
                className="h-8 w-8 rounded-xl object-cover ring-1 ring-slate-200/80 dark:ring-white/10 shadow-2xs"
              />
              <div>
                <div className="flex items-center gap-1.5">
                  <strong className="block text-[13px] font-black text-slate-900 dark:text-white">بوابة الطالب</strong>
                  <span className="rounded-full bg-blue-500/10 px-1.5 py-0.5 text-[9px] font-mono font-bold text-blue-600 dark:text-blue-400 border border-blue-500/20">2026</span>
                </div>
                <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">د. محمود المهدي</span>
              </div>
            </div>
            <button
              type="button"
              className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition lg:hidden cursor-pointer"
              onClick={() => setSidebarOpen(false)}
              aria-label="إغلاق القائمة"
            >
              <X className="h-4.5 w-4.5" />
            </button>
          </div>

          {/* Student Info Card (Crisp single-line badges, zero awkward wrapping) */}
          <div className="shrink-0 mx-2.5 mt-2.5 rounded-xl border border-slate-200/80 dark:border-[#1E2E48] bg-slate-50/80 dark:bg-[#0D1726] p-2.5 shadow-2xs space-y-2">
            <div className="flex items-center gap-2.5">
              <StudentAvatar name={student.name} src={student.avatarUrl} size="sm" showOnlineStatus={true} />
              <div className="min-w-0 flex-1">
                <strong className="block truncate text-[12.5px] font-black text-slate-900 dark:text-white">
                  {student.name}
                </strong>
                <span className="block truncate text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                  {student.grade || "حساب طالب"}
                </span>
              </div>
            </div>
            <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-slate-200/60 dark:border-[#1E2E48]">
              {isUnpaid ? (
                <span className="whitespace-nowrap inline-flex items-center gap-1 text-[10px] text-amber-600 dark:text-amber-400 font-bold bg-amber-500/10 px-2 py-0.5 rounded-lg border border-amber-500/20">
                  باقة المعاينة
                </span>
              ) : (
                <span className="whitespace-nowrap inline-flex items-center gap-1 text-[10px] text-emerald-600 dark:text-emerald-400 font-bold bg-emerald-500/10 px-2 py-0.5 rounded-lg border border-emerald-500/20">
                  <CheckCircle2 className="h-3 w-3 shrink-0" />
                  <span>مشترك مفعّل</span>
                </span>
              )}
              {student.accessCode && (
                <button
                  type="button"
                  onClick={copyStudentCode}
                  title="انقر لنسخ كود الطالب"
                  dir="ltr"
                  className="whitespace-nowrap font-mono text-[10px] font-extrabold text-blue-600 dark:text-[#60A5FA] bg-blue-50 dark:bg-blue-950/60 px-2 py-0.5 rounded-lg border border-blue-200/70 dark:border-blue-800/50 hover:bg-blue-100 dark:hover:bg-blue-900/40 transition-colors cursor-pointer inline-flex items-center gap-1 shrink-0"
                >
                  <span>{student.accessCode}</span>
                  {copiedCode ? <Check className="h-2.5 w-2.5 text-emerald-500 shrink-0" /> : <Copy className="h-2.5 w-2.5 opacity-60 shrink-0" />}
                </button>
              )}
            </div>
          </div>

          {/* Navigation Items (Collapsible Categorized Hierarchy — Zero Emojis) */}
          <nav className="flex-1 min-h-0 overflow-y-auto overscroll-contain py-2.5 px-2.5 space-y-2">
            {navSections.map((section, sIdx) => {
              const isCollapsed = Boolean(collapsedNavGroups[section.id]);
              return (
                <div
                  key={section.id}
                  className={`space-y-0.5 ${
                    sIdx > 0 ? "pt-2 border-t border-border/70" : ""
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => toggleNavGroup(section.id)}
                    aria-expanded={!isCollapsed}
                    className="flex w-full items-center justify-between px-2.5 py-1 text-[10.5px] font-extrabold tracking-wide text-muted-foreground hover:text-foreground transition-colors cursor-pointer rounded-lg"
                  >
                    <span>{section.title}</span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 transition-transform duration-200 ${
                        isCollapsed ? "rotate-90" : ""
                      }`}
                    />
                  </button>

                  {!isCollapsed && (
                    <div className="space-y-0.5 pt-0.5">
                      {section.items.map((item) => {
                        const isLockedTab = isUnpaid && ["quizzes", "homework", "essay-exams", "self-assessment", "kholasa", "mastaba", "question-search", "mistakes", "files", "summaries", "diagnostic"].includes(item.id);
                        const isPreviewTab = isUnpaid && !isTournamentGuest && item.id === "lessons";
                        const isDiagnosticRed = item.id === "diagnostic";
                        const isNextSessionHighlight = item.id === "next-session";
                        const isActive = tab === item.id;
                        const Icon = item.icon;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              setTab(item.id);
                              setSidebarOpen(false);
                            }}
                            aria-current={isActive ? "page" : undefined}
                            className={`group relative flex min-h-[36px] w-full items-center gap-2.5 rounded-xl px-2.5 text-right text-[12.5px] font-bold transition-colors duration-150 cursor-pointer ${
                              isNextSessionHighlight
                                ? isActive
                                  ? "bg-gradient-to-l from-amber-500 to-orange-500 text-white font-black shadow-md shadow-amber-500/30 border border-amber-400"
                                  : "bg-amber-500/15 hover:bg-amber-500/25 text-amber-800 dark:text-amber-300 font-extrabold border border-amber-500/40"
                                : isDiagnosticRed
                                  ? isActive
                                    ? "bg-gradient-to-l from-rose-600 to-red-600 text-white font-black shadow-md shadow-rose-600/25 border border-rose-500"
                                    : "bg-rose-500/12 hover:bg-rose-500/20 text-rose-700 dark:text-rose-300 font-extrabold border border-rose-500/30"
                                  : isActive
                                    ? "bg-blue-500/10 text-blue-700 dark:text-blue-400 font-extrabold border border-blue-500/25"
                                    : "text-muted-foreground hover:bg-muted/70 hover:text-foreground border border-transparent"
                            }`}
                          >
                            {isActive && !isDiagnosticRed && !isNextSessionHighlight && (
                              <span className="absolute right-0 top-1.5 bottom-1.5 w-1 rounded-l-full bg-blue-600 dark:bg-blue-500" />
                            )}
                            <Icon
                              className={`h-[16px] w-[16px] shrink-0 transition-colors ${
                                isNextSessionHighlight
                                  ? isActive
                                    ? "text-white"
                                    : "text-amber-600 dark:text-amber-400"
                                  : isDiagnosticRed
                                    ? isActive
                                      ? "text-white"
                                      : "text-rose-600 dark:text-rose-400"
                                    : isActive
                                      ? "text-blue-600 dark:text-blue-400"
                                      : "text-muted-foreground group-hover:text-foreground"
                              }`}
                            />
                            <span className="truncate flex-1">{item.label}</span>
                            {isNextSessionHighlight && (
                              <span
                                className={`rounded-full px-1.5 py-0.5 text-[9px] font-black shrink-0 ${
                                  isActive
                                    ? "bg-white/25 text-white"
                                    : "bg-amber-500 text-white"
                                }`}
                              >
                                مطلوب
                              </span>
                            )}
                            {isDiagnosticRed && !isLockedTab && (
                              <span
                                className={`rounded-full px-1.5 py-0.5 text-[9px] font-black shrink-0 ${
                                  isActive
                                    ? "bg-white/20 text-white"
                                    : "bg-rose-600 text-white"
                                }`}
                              >
                                مهم
                              </span>
                            )}
                            {isLockedTab && (
                              <span className="rounded-md bg-amber-500/10 px-1.5 py-0.5 text-[9.5px] font-bold text-amber-700 dark:text-amber-400 border border-amber-500/20 flex items-center gap-1 shrink-0">
                                <Lock className="h-2.5 w-2.5" /> مقفول
                              </span>
                            )}
                            {!isLockedTab && item.id === "mistakes" && unresolvedMistakesCount > 0 && (
                              <span className="rounded-full bg-rose-600 px-1.5 py-0.5 text-[9.5px] font-mono font-black text-white shrink-0">
                                {unresolvedMistakesCount}
                              </span>
                            )}
                            {isPreviewTab && (
                              <span className="rounded-md bg-emerald-500/10 px-1.5 py-0.5 text-[9.5px] font-bold text-emerald-700 dark:text-emerald-400 border border-emerald-500/20 shrink-0">
                                معاينة
                              </span>
                            )}
                          </button>
                        );
                      })}

                      {section.id === "account" && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowReviewModal(true);
                            setSidebarOpen(false);
                          }}
                          className="group relative flex min-h-[36px] w-full items-center gap-2.5 rounded-xl px-2.5 text-right text-[12.5px] font-bold text-amber-700 dark:text-amber-300 hover:bg-amber-500/15 bg-amber-500/10 border border-amber-500/20 transition-colors cursor-pointer mt-1"
                        >
                          <Star className="h-[16px] w-[16px] shrink-0 fill-amber-400 text-amber-500" />
                          <span className="truncate flex-1">قيّم المنصة بصراحة</span>
                        </button>
                      )}

                      {section.id === "performance" && (
                        <a
                          href="/honor-board"
                          target="_blank"
                          rel="noreferrer"
                          className="group relative flex min-h-[36px] w-full items-center gap-2.5 rounded-xl px-2.5 text-right text-[12.5px] font-bold text-amber-700 dark:text-amber-300 hover:bg-amber-500/15 bg-amber-500/10 border border-amber-500/20 transition-colors cursor-pointer mt-1"
                        >
                          <Trophy className="h-[16px] w-[16px] shrink-0 text-amber-600 dark:text-amber-400" />
                          <span className="truncate flex-1">لوحة الشرف</span>
                          <ExternalLink className="h-3 w-3 opacity-70" />
                        </a>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </nav>

          {/* Compact Bottom Footer Actions */}
          <div className="shrink-0 mt-auto space-y-1.5 border-t border-border bg-card/60 p-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <ThemeToggle className="h-8.5 w-full text-foreground border-border bg-card shadow-2xs" />
            <div className="grid grid-cols-2 gap-1.5">
              <a
                href={`https://wa.me/201066711545?text=${encodeURIComponent(
                  `مرحباً د. محمود، أود الاستفسار من داخل حسابي بالمنصة:\n- الاسم: ${student.name}\n- رقم الهاتف: ${student.phone}\n- المرحلة الدراسية: ${student.grade || "غير محدد"}\n- نظام التعليم: ${student.educationSystem || "غير محدد"}\n- وضع التعلم: ${student.learningMode === "offline" ? "سنتر" : "أونلاين"}`
                )}`}
                target="_blank"
                rel="noreferrer"
                className="flex h-8.5 items-center justify-center gap-1.5 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-2 text-[11px] font-bold text-emerald-700 dark:text-emerald-400 transition-colors hover:bg-emerald-500/20"
              >
                <MessageCircle className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">الدعم والمساعدة</span>
              </a>
              <button
                type="button"
                onClick={logout}
                className="flex h-8.5 w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-card px-2 text-[11px] font-bold text-muted-foreground transition-colors hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400 hover:border-rose-500/25 cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5 shrink-0" />
                <span>تسجيل الخروج</span>
              </button>
            </div>
          </div>
        </aside>
        <section className="min-w-0 bg-background min-h-screen">
          <div className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-border bg-card/90 px-4 backdrop-blur-md md:px-6 shadow-2xs">
            {/* Right in RTL: Menu + Breadcrumbs + Live Status */}
            <div className="flex items-center gap-3">
              <button
                className="grid h-9 w-9 place-items-center rounded-xl border border-slate-200/80 dark:border-[#1E2E48] bg-white dark:bg-[#0D1726] text-slate-600 dark:text-slate-300 lg:hidden hover:border-slate-300 dark:hover:border-slate-700 transition-colors cursor-pointer shadow-2xs"
                onClick={() => setSidebarOpen(true)}
                aria-label="فتح القائمة"
              >
                <Menu className="h-[18px] w-[18px]" />
              </button>

              <div className="flex items-center gap-2 text-xs font-semibold">
                <span className="hidden sm:inline text-slate-400 dark:text-slate-500">بوابة الطالب</span>
                <span className="hidden sm:inline text-slate-300 dark:text-slate-700 font-mono">/</span>
                <span className="font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5 bg-slate-100/90 dark:bg-[#0D1726] px-2.5 py-1 rounded-lg border border-slate-200/70 dark:border-[#1E2E48] shadow-2xs">
                  {tab === "dashboard" && <Home className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />}
                  {tab === "next-session" && <CalendarDays className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />}
                  {tab === "lessons" && <BookOpen className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />}
                  {tab === "offline-vault" && <FolderDown className="h-3.5 w-3.5 text-amber-500" />}
                  {tab === "kholasa" && <Sparkles className="h-3.5 w-3.5 text-amber-500" />}
                  {tab === "question-search" && <Search className="h-3.5 w-3.5 text-primary" />}
                  {tab === "mistakes" && <Target className="h-3.5 w-3.5 text-rose-500" />}
                  {tab === "edu" && <Bot className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />}
                  {tab === "homework" && <BookCheck className="h-3.5 w-3.5 text-amber-500" />}
                  {tab === "quizzes" && <ClipboardCheck className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />}
                  {tab === "essay-exams" && <FileEdit className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />}
                  {tab === "summaries" && <FileText className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />}
                  {tab === "files" && <FolderOpen className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />}
                  {tab === "self-assessment" && <Sparkles className="h-3.5 w-3.5 text-amber-500" />}
                  {tab === "card" && <QrCode className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />}
                  {tab === "profile" && <User className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />}
                  <span>{navLabels[tab] || "المنصة"}</span>
                </span>
              </div>

              <div className="hidden md:inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                <span className="relative flex h-1.5 w-1.5">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-500" />
                </span>
                <span>متصل بالمنصة</span>
              </div>

              {unresolvedMistakesCount > 0 && !isUnpaid && (
                <button
                  type="button"
                  onClick={() => setTab("mistakes")}
                  title="افتح ركن غلطاتي لمراجعة أخطائك"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/50 px-2.5 py-1 text-xs font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/40 transition-colors cursor-pointer shadow-2xs"
                >
                  <Target className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                  <span className="hidden sm:inline">أخطاء للمراجعة</span>
                  <span className="inline sm:hidden">غلطاتي</span>
                  <span className="min-w-[18px] h-4.5 px-1 rounded-full bg-rose-600 text-white font-mono text-[10px] font-black flex items-center justify-center">
                    {unresolvedMistakesCount}
                  </span>
                </button>
              )}
            </div>

            {/* Left in RTL: Quick Search + Notifications + Student Profile + Logout */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setOpenCommandPalette(true)}
                title="بحث سريع في المنصة (Ctrl + K)"
                className="flex items-center gap-2 rounded-xl border border-slate-200/80 dark:border-[#1E2E48] bg-slate-50/70 dark:bg-[#0D1726] px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:border-blue-500/40 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-white dark:hover:bg-[#0A101D] transition-all cursor-pointer shadow-2xs group"
              >
                <Search className="h-3.5 w-3.5 text-slate-400 group-hover:text-blue-500 transition-colors" />
                <span className="hidden sm:inline">بحث سريع...</span>
                <kbd className="hidden md:inline-flex items-center gap-0.5 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#070D18] px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-400 shadow-2xs">
                  ⌘K
                </kbd>
              </button>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowNotifications((current) => !current)}
                  aria-label="الإشعارات"
                  aria-expanded={showNotifications}
                  className="relative grid h-9 w-9 place-items-center rounded-xl border border-slate-200/80 dark:border-[#1E2E48] bg-white dark:bg-[#0D1726] text-slate-600 dark:text-slate-300 transition-all hover:text-blue-600 hover:border-blue-500/30 hover:shadow-2xs active:scale-95 cursor-pointer shadow-2xs"
                >
                  <Bell className="h-[18px] w-[18px]" />
                  {unreadNotifications > 0 && (
                    <span className="absolute -left-1.5 -top-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-red-600 px-1 text-[9px] font-bold text-white shadow-sm ring-2 ring-white dark:ring-[#070D18]">
                      {Math.min(unreadNotifications, 9)}
                    </span>
                  )}
                </button>
                <AnimatePresence>
                  {showNotifications && (
                    <motion.div
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.15 }}
                      className="absolute left-0 top-11 z-50 w-[min(360px,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-slate-200/80 dark:border-[#1E2E48] bg-white dark:bg-[#0A101D] shadow-xl"
                    >
                      <div className="flex items-center justify-between border-b border-slate-200/80 dark:border-[#1E2E48] px-4 py-3 bg-slate-50/50 dark:bg-[#0D1726]/60">
                        <div>
                          <strong className="text-[13px] font-bold text-slate-900 dark:text-white">الإشعارات</strong>
                          <p className="text-[10.5px] text-muted-foreground">كل جديد في حسابك وكورساتك</p>
                        </div>
                        {unreadNotifications > 0 && (
                          <button
                            type="button"
                            onClick={() => void markAllNotificationsRead()}
                            className="rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-200/60 dark:border-blue-800/40 px-2.5 py-1 text-[10.5px] font-bold text-blue-600 dark:text-blue-400 transition-colors hover:bg-blue-100 dark:hover:bg-blue-900/40 cursor-pointer"
                          >
                            تحديد الكل كمقروء
                          </button>
                        )}
                      </div>

                      {/* Push Notification Prompt in Dropdown */}
                      {isPushSupported && !isPushSubscribed && (
                        <div className="mx-2 my-2 rounded-xl bg-blue-500/10 border border-blue-500/20 p-2.5 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <BellRing className="h-4 w-4 text-blue-500 shrink-0 animate-bounce" />
                            <span className="text-[11px] font-semibold text-foreground">
                              تنبيهات فورية حتى لو قفلت الموقع
                            </span>
                          </div>
                          <Button
                            size="sm"
                            disabled={pushLoading}
                            onClick={handleEnablePush}
                            className="h-6 px-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-bold shrink-0"
                          >
                            {pushLoading ? <Loader2 className="h-3 w-3 animate-spin" /> : "تفعيل"}
                          </Button>
                        </div>
                      )}

                      <div className="max-h-80 overflow-y-auto p-1.5 space-y-1">
                        {displayNotifications.length === 0 ? (
                          <div className="py-8 text-center text-muted-foreground space-y-1">
                            <CheckCircle2 className="h-6 w-6 mx-auto text-emerald-500/70" />
                            <p className="text-[13px] font-semibold text-foreground">مفيش إشعارات جديدة</p>
                            <p className="text-[11px]">تم قراءة ومراجعة جميع التنبيهات</p>
                          </div>
                        ) : displayNotifications.map((notification) => {
                          const target = getNotificationTarget(notification);
                          const isTrophy = notification.type === "tournament_guide";
                          const isDuel = target.tab === "duels";
                          return (
                            <div
                              key={notification.id}
                              className={`group mb-1 flex items-start gap-1.5 rounded-xl border p-3 transition-all ${
                                isTrophy
                                  ? "bg-[#0B1736] text-white border-[#F4B740]/55 hover:border-[#F4B740]"
                                  : isDuel
                                    ? "bg-emerald-50/60 dark:bg-emerald-950/25 border-emerald-200/70 dark:border-emerald-800/50 hover:border-emerald-500/50"
                                    : "bg-slate-50 dark:bg-slate-900/40 border-slate-200/60 dark:border-slate-800/60 hover:border-blue-500/30"
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => handleNotificationClick(notification)}
                                className="flex-1 text-right flex items-start gap-2.5 cursor-pointer min-w-0"
                              >
                                {isTrophy ? (
                                  <img
                                    src="/images/tournaments/champions-trophy.webp"
                                    alt="كأس التفوق"
                                    className="h-10 w-10 rounded-xl border border-[#F4B740]/45 object-cover shrink-0"
                                  />
                                ) : (
                                  <span
                                    className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                                      isDuel ? "bg-emerald-500" : "bg-blue-600"
                                    }`}
                                  />
                                )}
                                <span className="flex-1 min-w-0 space-y-1">
                                  <strong
                                    className={`block text-[12.5px] font-extrabold leading-snug break-words ${
                                      isTrophy ? "text-[#F4B740]" : "text-foreground"
                                    }`}
                                  >
                                    <bdi>{notification.title}</bdi>
                                  </strong>
                                  <span
                                    className={`block text-[11.5px] leading-5 break-words whitespace-pre-line ${
                                      isTrophy ? "text-slate-200 line-clamp-3" : "text-muted-foreground line-clamp-2"
                                    }`}
                                  >
                                    <bdi>{notification.message}</bdi>
                                  </span>
                                  <span className="pt-1 flex items-center justify-between gap-2">
                                    <span
                                      className={`shrink-0 text-[10px] font-extrabold px-2.5 py-0.5 rounded-full inline-flex items-center gap-1 transition-colors ${
                                        isTrophy
                                          ? "text-white bg-[#FF7816] group-hover:bg-[#e5680f]"
                                          : isDuel
                                            ? "text-emerald-700 dark:text-emerald-300 bg-emerald-500/15 group-hover:bg-emerald-600 group-hover:text-white"
                                            : "text-blue-600 dark:text-blue-400 bg-blue-500/10 group-hover:bg-blue-600 group-hover:text-white"
                                      }`}
                                    >
                                      <span>{isTrophy ? "افتح ساحة الأبطال" : target.label}</span>
                                      <ArrowLeft className="h-2.5 w-2.5" />
                                    </span>
                                    <span
                                      className={`text-[10px] shrink-0 ${
                                        isTrophy ? "text-slate-300" : "text-muted-foreground/75"
                                      }`}
                                    >
                                      {new Date(notification.createdAt).toLocaleDateString("ar-EG")}
                                    </span>
                                  </span>
                                </span>
                              </button>
                              <button
                                type="button"
                                title="إخفاء الإشعار"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (notification.id === GROUPED_CHALLENGES_ID) {
                                    markGroupedChallengesRead();
                                  } else {
                                    void markNotificationRead(notification);
                                  }
                                }}
                                className={`grid h-6 w-6 place-items-center rounded-lg transition-colors shrink-0 ${
                                  isTrophy
                                    ? "text-slate-300 hover:text-white hover:bg-white/10"
                                    : "text-muted-foreground/60 hover:text-foreground hover:bg-muted"
                                }`}
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <button
                type="button"
                onClick={() => setTab("profile")}
                className="flex items-center gap-2 rounded-xl p-1 sm:px-2.5 sm:py-1.5 transition-all hover:bg-slate-100 dark:hover:bg-[#0D1726] border border-transparent hover:border-slate-200/80 dark:hover:border-[#1E2E48] cursor-pointer shadow-2xs"
              >
                <StudentAvatar name={student.name} src={student.avatarUrl} size="sm" showOnlineStatus={true} />
                <div className="hidden sm:block text-right">
                  <span className="block max-w-36 truncate text-[12px] font-bold text-slate-900 dark:text-white leading-tight">{student.name}</span>
                  <span className="block text-[10px] text-muted-foreground">{student.accessCode || "طالب مفعّل"}</span>
                </div>
              </button>
              <button
                type="button"
                onClick={logout}
                title="تسجيل الخروج"
                className="lg:hidden grid h-9 w-9 place-items-center rounded-xl border border-slate-200/80 dark:border-[#1E2E48] bg-white dark:bg-[#0D1726] text-slate-500 hover:bg-red-50 hover:text-red-600 hover:border-red-200 dark:hover:bg-red-950/30 dark:hover:border-red-900/50 transition-colors cursor-pointer shadow-2xs"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div className="mx-auto max-w-[1440px] p-4 pb-8 sm:p-6 lg:p-8">
            {renewalWarning?.active && !isUnpaid && !isTournamentGuest && (
              <MonthlyRenewalCountdownBanner
                deadlineAt={renewalWarning.deadlineAt}
                serverOffsetMs={renewalWarning.serverOffsetMs}
                onPayClick={() => setShowPaymentModal(true)}
                onExpire={() => {
                  api<{
                    student: Student | null;
                    renewalWarning?: { active: boolean; deadlineAt: string; serverNow?: string } | null;
                  }>("/api/student/me")
                    .then((r) => {
                      if (r?.student) setStudent(r.student);
                      if (!r?.renewalWarning?.active) setRenewalWarning(null);
                    })
                    .catch(() => {});
                }}
              />
            )}
            {/* Minimal Clean PWA & Offline Push Notifications Banner */}
            {!dismissedPushBanner && ((isPushSupported && !isPushSubscribed) || !isStandalonePwa) && (
              <div className="mb-6 rounded-2xl border border-border/80 bg-card p-4 sm:p-5 shadow-[0_8px_24px_-12px_rgba(15,23,42,0.12)]">
                <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
                      <BellRing className="h-5 w-5" />
                    </div>
                    <div className="space-y-1">
                      <strong className="block text-sm font-extrabold text-foreground">
                        نزّل تطبيق المنصة على موبايلك وفعّل الإشعارات
                      </strong>
                      <p className="text-xs text-muted-foreground leading-relaxed">
                        عشان توصلك تنبيهات البطولات والدروس والواجبات فوراً حتى لو الموبايل مقفول أو المتصفح مغلق تماماً.
                      </p>
                      {isPushSupported && pushPermission === "denied" && (
                        <p className="text-[11px] font-bold text-amber-600 dark:text-amber-400">
                          الإشعارات محظورة حالياً في المتصفح — افتح علامة القفل (🔒) بجانب الرابط واسمح بالإشعارات.
                        </p>
                      )}
                      {!isStandalonePwa && isIosDevice && (
                        <p className="text-[11px] font-bold text-blue-600 dark:text-blue-400">
                          على الآيفون: اضغط زر المشاركة (⬆️) ثم «إضافة إلى الشاشة الرئيسية» عشان تشتغل الإشعارات.
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 self-end lg:self-center shrink-0">
                    {!isStandalonePwa && deferredInstallPrompt && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void handleInstallPwa()}
                        className="h-9 px-4 rounded-full border-blue-500/30 text-blue-600 dark:text-blue-400 hover:bg-blue-500/10 font-bold text-xs cursor-pointer"
                      >
                        تثبيت التطبيق على الموبايل
                      </Button>
                    )}
                    {isPushSupported && !isPushSubscribed && pushPermission !== "denied" && (
                      <Button
                        size="sm"
                        disabled={pushLoading}
                        onClick={handleEnablePush}
                        className="h-9 px-4 rounded-full bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white dark:text-slate-900 text-white font-bold text-xs cursor-pointer flex items-center gap-1.5"
                      >
                        {pushLoading ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <BellRing className="h-3.5 w-3.5" />
                        )}
                        تفعيل الإشعارات الآن ✓
                      </Button>
                    )}
                    <button
                      type="button"
                      onClick={handleDismissPushBanner}
                      className="text-xs text-muted-foreground hover:text-foreground px-3 py-1.5 rounded-full hover:bg-muted/50 transition-colors cursor-pointer"
                    >
                      لاحقاً
                    </button>
                  </div>
                </div>
              </div>
            )}
            <OfflineModeBanner onOpenVault={() => setTab("offline-vault")} />

            <AnimatePresence mode="wait">
              <motion.div
                key={tab}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16, ease: "easeOut" }}
              >
            {tab === "dashboard" && !isUnpaid && <div ref={setEduSlot} />}
            {tab === "dashboard" && canAccessDuelsBeta && (
              <div className="mb-4">
                <Suspense fallback={null}>
                  <ChampionsArenaSpotlight
                    onOpenArena={(tid) => {
                      setDuelsOpenForTournament(true);
                      setTab("duels");
                      window.setTimeout(() => {
                        window.dispatchEvent(
                          new CustomEvent("duels:navigate", {
                            detail: { subview: "tournaments", tournamentId: tid ?? null },
                          }),
                        );
                      }, 60);
                    }}
                  />
                </Suspense>
              </div>
            )}
            {tab === "dashboard" ? (
            <DashboardTab
              student={student}
              files={files}
              quizzes={quizzes}
              videos={videos}
              progress={progress}
              dataLoading={dataLoading}
              dataError={dataError}
              onRetry={loadLearningData}
              onOpen={(newTab) => {
                if (newTab === "summaries") setAutoOpenSummaryUpload(true);
                setTab(newTab);
              }}
              onPlayLesson={(videoId) => {
                setInitialVideoId(videoId);
                setTab("lessons");
              }}
              onStartQuiz={startQuiz}
              onPreviewFile={(file) => setLinkedPreviewFile(file)}
              onOpenSearch={() => setOpenCommandPalette(true)}
              unresolvedMistakesCount={isUnpaid ? 0 : unresolvedMistakesCount}
            />
          ) : tab === "lessons" ? (
            <VideoLessonsSection
              student={student}
              videos={videos}
              files={files}
              quizzes={quizzes}
              onStartQuiz={startQuiz}
              initialVideoId={initialVideoId}
              onInitialVideoHandled={() => setInitialVideoId(null)}
            />
          ) : tab === "offline-vault" ? (
            <Suspense fallback={<TabSuspenseFallback />}>
              <OfflineVaultTab
                onBackToDashboard={() => setTab("dashboard")}
                onNavigateToLessons={() => setTab("lessons")}
              />
            </Suspense>
          ) : tab === "kholasa" ? (
            <PaidGate
              isUnpaid={isUnpaid}
              title="الخلاصة والخرائط الذهنية"
              description="تم قفل الخلاصة والخرائط الذهنية والتسميع لحين سداد اشتراك الشهر الجديد وتأكيد الدفع."
              onGoToPreview={() => setTab("lessons")}
              onOpenPayment={() => setShowPaymentModal(true)}
            >
              <Suspense fallback={<TabSuspenseFallback />}>
                <KholasaLessonsTab
                  student={student}
                  initialUnit={kholasaTarget?.unit}
                  initialLesson={kholasaTarget?.lesson}
                  onInitialTargetHandled={() => setKholasaTarget(null)}
                  onOpenQuestionSearch={() => setTab("question-search")}
                  onStartQuizById={(quizId) => {
                    const targetQuiz = quizzes.find((qz) => qz.id === quizId);
                    if (targetQuiz) {
                      void startQuiz(targetQuiz);
                    } else {
                      setTab("quizzes");
                    }
                  }}
                  onPlayVideo={(videoId) => {
                    setInitialVideoId(videoId);
                    setTab("lessons");
                  }}
                />
              </Suspense>
            </PaidGate>
          ) : tab === "solved-questions" ? (
            <PaidGate
              isUnpaid={isUnpaid}
              title="سجل ما تم حله"
              description="سجل الأسئلة المحلولة ومؤشر الإكمال متاح للطلاب المفعلين والمسددين."
              onGoToPreview={() => setTab("lessons")}
              onOpenPayment={() => setShowPaymentModal(true)}
            >
              <SolvedQuestionsTab
                onBackToDashboard={() => setTab("dashboard")}
                onResumeLesson={() => setTab("kholasa")}
              />
            </PaidGate>
          ) : tab === "question-search" ? (
            <PaidGate
              isUnpaid={isUnpaid}
              title="البحث الفوري في بنك الأسئلة"
              description="تم قفل البحث في بنك الأسئلة والإجابات النموذجية لحين سداد اشتراك الشهر الجديد وتأكيد الدفع."
              onGoToPreview={() => setTab("lessons")}
              onOpenPayment={() => setShowPaymentModal(true)}
            >
              <Suspense fallback={<TabSuspenseFallback />}>
                <QuestionSearchTab
                  isLanguages={Boolean(
                    (student.languageTrack && /lang|لغات/i.test(student.languageTrack)) ||
                      (student.academicTrack && /lang|لغات/i.test(student.academicTrack)) ||
                      (student.schoolType && /lang|لغات/i.test(student.schoolType)) ||
                      (student.grade && /lang|لغات/i.test(student.grade)),
                  )}
                  onOpenLessonInKholasa={(unit, lesson) => {
                    setKholasaTarget({ unit, lesson });
                    setTab("kholasa");
                  }}
                />
              </Suspense>
            </PaidGate>
          ) : tab === "duels" ? (
            !canAccessDuelsBeta && !isTournamentGuest ? (
              <div className="max-w-md mx-auto my-12 rounded-2xl border border-border bg-card p-6 text-center space-y-3" dir="rtl">
                <Swords className="h-10 w-10 mx-auto text-[#2563EB]" />
                <h2 className="text-base font-black">ساحة التنافس قريبًا!</h2>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  يتم حاليًا اختبار نظام التنافس الفردي (1 ضد 1) وسيتم إتاحته لجميع الطلاب قريبًا.
                </p>
                <Button size="sm" onClick={() => setTab("dashboard")}>
                  العودة للرئيسية
                </Button>
              </div>
            ) : (
            <PaidGate
              isUnpaid={isUnpaid && !isTournamentGuest && !duelsOpenForTournament}
              title="ساحة التنافس الفردي (1 ضد 1)"
              description="تم قفل التنافس الفردي لحين سداد اشتراك الشهر الجديد وتأكيد الدفع."
              onGoToPreview={() => setTab("lessons")}
              onOpenPayment={() => setShowPaymentModal(true)}
            >
              <Suspense fallback={<TabSuspenseFallback />}>
                <DuelsTab
                  studentName={student.name}
                  studentAvatar={student.avatarUrl}
                  isTournamentGuest={isTournamentGuest}
                  onRequestUpgrade={() => setShowPaymentModal(true)}
                  onOpenMistakes={() => setTab("mistakes")}
                  onMistakeCountChange={setUnresolvedMistakesCount}
                />
              </Suspense>
            </PaidGate>
            )
          ) : tab === "mastaba" ? (
            <PaidGate
              isUnpaid={isUnpaid}
              title="قعدة المصطبة — الزتونة الصوتية"
              description="تم قفل قعدة المصطبة والزتونة الصوتية للدروس لحين سداد اشتراك الشهر الجديد وتأكيد الدفع."
              onGoToPreview={() => setTab("lessons")}
              onOpenPayment={() => setShowPaymentModal(true)}
            >
              <Suspense fallback={<TabSuspenseFallback />}>
                <MastabaTab
                  studentName={student.name}
                  onOpenKholasaLesson={(unit, lesson) => {
                    setKholasaTarget({ unit, lesson });
                    setTab("kholasa");
                  }}
                />
              </Suspense>
            </PaidGate>
          ) : tab === "diagnostic" ? (
            <PaidGate
              isUnpaid={isUnpaid}
              title="التقييم التشخيصي الشامل وخطة المذاكرة"
              description="تم قفل التقييم الشامل وخطة المذاكرة الذكية لحين سداد اشتراك الشهر الجديد وتأكيد الدفع."
              onGoToPreview={() => setTab("lessons")}
              onOpenPayment={() => setShowPaymentModal(true)}
            >
              <Suspense fallback={<TabSuspenseFallback />}>
                <DiagnosticAssessmentTab
                  studentName={student.name}
                  onOpenKholasaLesson={(unit, lesson) => {
                    setKholasaTarget({ unit, lesson });
                    setTab("kholasa");
                  }}
                  onOpenMistakes={() => setTab("mistakes")}
                  onOpenDuels={() => setTab("duels")}
                  onOpenEssayCoach={openEduCoach}
                />
              </Suspense>
            </PaidGate>
          ) : tab === "edu" ? (
            <PaidGate
              isUnpaid={isUnpaid}
              title="إيدو — خريطة الإتقان والتدريب العلاجي"
              description="تم قفل خريطة إتقان الدروس والتدريب العلاجي لحين سداد اشتراك الشهر الجديد وتأكيد الدفع."
              onGoToPreview={() => setTab("lessons")}
              onOpenPayment={() => setShowPaymentModal(true)}
            >
              <Suspense fallback={<TabSuspenseFallback />}>
                <EduTab
                  studentName={student.name}
                  initialDrillKey={eduDrillKey}
                  onInitialDrillHandled={clearEduDrillKey}
                  onOpenKholasaLesson={(unit, lesson) => {
                    setKholasaTarget({ unit, lesson });
                    setTab("kholasa");
                  }}
                  onOpenEssayCoach={openEduCoach}
                  onNavigateTab={(target) => setTab(target as PlatformTab)}
                />
              </Suspense>
            </PaidGate>
          ) : tab === "mistakes" ? (
            <PaidGate
              isUnpaid={isUnpaid}
              title="ركن غلطاتي والتشخيص الذكي"
              description="تم قفل ركن غلطاتي وامتحانات المراجعة الذكية لحين سداد اشتراك الشهر الجديد وتأكيد الدفع."
              onGoToPreview={() => setTab("lessons")}
              onOpenPayment={() => setShowPaymentModal(true)}
            >
              <Suspense fallback={<TabSuspenseFallback />}>
                <MistakeHubTab
                  onMistakeCountChange={setUnresolvedMistakesCount}
                  onOpenLessonInKholasa={(unit, lesson) => {
                    setKholasaTarget({ unit, lesson });
                    setTab("kholasa");
                  }}
                />
              </Suspense>
            </PaidGate>
          ) : tab === "essay-exams" ? (
            <PaidGate
              isUnpaid={isUnpaid}
              title="الامتحانات المقالية"
              description="تم قفل الامتحانات المقالية ونماذج الإجابة لحين سداد اشتراك الشهر الجديد وتأكيد الدفع."
              onGoToPreview={() => setTab("lessons")}
              onOpenPayment={() => setShowPaymentModal(true)}
            >
              <Suspense fallback={<TabSuspenseFallback />}>
                <EssayExamsTab initialUnit={eduLesson?.unit} initialLesson={eduLesson?.lesson} student={student} onBackToDashboard={() => setTab("dashboard")} />
              </Suspense>
            </PaidGate>
          ) : tab === "summaries" ? (
            <PaidGate
              isUnpaid={isUnpaid}
              title="ملخصات الطلاب ومذكرات الشرح"
              description="تم قفل قسم ملخصات الطلاب والمذكرات لحين سداد اشتراك الشهر الجديد وتأكيد الدفع."
              onGoToPreview={() => setTab("lessons")}
              onOpenPayment={() => setShowPaymentModal(true)}
            >
              <Suspense fallback={<TabSuspenseFallback />}>
                <StudentSummariesTab
                  student={student}
                  courses={videos.map((v) => ({ id: v.id, title: v.title }))}
                  lessons={videos.map((v) => ({ id: v.id, title: v.title, courseId: v.courseId }))}
                  autoOpenUpload={autoOpenSummaryUpload}
                  onModalClosed={() => setAutoOpenSummaryUpload(false)}
                />
              </Suspense>
            </PaidGate>
          ) : tab === "next-session" ? (
            <NextSessionTab />
          ) : tab === "files" ? (
            <PaidGate
              isUnpaid={isUnpaid}
              title="المذكرات والملفات التعليمية"
              description="تم قفل المذكرات والملفات التعليمية الخاصة لحين سداد اشتراك الشهر الجديد وتأكيد الدفع."
              onGoToPreview={() => setTab("lessons")}
              onOpenPayment={() => setShowPaymentModal(true)}
            >
              <FilesTab files={files} />
            </PaidGate>
          ) : tab === "homework" ? (
            <PaidGate
              isUnpaid={isUnpaid}
              title="الواجبات والمهام المنزلية"
              description="تم قفل الواجبات والمهام المنزلية لحين سداد اشتراك الشهر الجديد وتأكيد الدفع."
              onGoToPreview={() => setTab("lessons")}
              onOpenPayment={() => setShowPaymentModal(true)}
            >
              <HomeworkTab
                homework={homeworkQuizzes}
                onStartHomework={startQuiz}
                onReviewHomework={startQuizReview}
              />
            </PaidGate>
          ) : tab === "quizzes" ? (
            <PaidGate
              isUnpaid={isUnpaid}
              title="الاختبارات الدورية والإلكترونية"
              description="تم قفل الاختبارات والامتحانات التراكمية لحين سداد اشتراك الشهر الجديد وتأكيد الدفع."
              onGoToPreview={() => setTab("lessons")}
              onOpenPayment={() => setShowPaymentModal(true)}
            >
              <QuizzesTab
                quizzes={examQuizzes}
                onStartQuiz={startQuiz}
                onReviewQuiz={startQuizReview}
              />
            </PaidGate>
          ) : tab === "self-assessment" ? (
            <PaidGate
              isUnpaid={isUnpaid}
              title="تقييم القدرات الذاتي وبنك الأسئلة"
              description="تم قفل اختبارات تقييم القدرات وتحديد المستوى لحين سداد اشتراك الشهر الجديد وتأكيد الدفع."
              onGoToPreview={() => setTab("lessons")}
              onOpenPayment={() => setShowPaymentModal(true)}
            >
              <Suspense fallback={<TabSuspenseFallback />}>
                <SelfAssessmentTab student={student} onBackToDashboard={() => setTab("dashboard")} />
              </Suspense>
            </PaidGate>
          ) : tab === "card" ? (
            <StudentCardTab student={student} onBackToDashboard={() => setTab("dashboard")} />
          ) : (
            <ProfileTab student={student} onStudentChange={setStudent} />
          )}
              </motion.div>
            </AnimatePresence>
          </div>
        </section>
      </div>

      {/* Mobile Bottom Navigation Dock (5 Clean Student Tabs — Zero Emojis) */}
      <nav
        aria-label="التنقل الرئيسي"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card/95 px-1.5 pb-[max(0.25rem,env(safe-area-inset-bottom))] shadow-lg backdrop-blur-md lg:hidden"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5 gap-1 items-center">
          <button
            type="button"
            onClick={() => { setTab("dashboard"); setSidebarOpen(false); }}
            aria-current={tab === "dashboard" ? "page" : undefined}
            className={`my-1 flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-xl px-1 text-[10.5px] font-bold transition-colors cursor-pointer relative ${
              tab === "dashboard"
                ? "bg-blue-500/10 text-blue-600 dark:text-blue-400 font-black before:absolute before:top-0 before:h-0.5 before:w-6 before:bg-blue-600 dark:before:bg-blue-400 before:rounded-full"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Home className={`h-[20px] w-[20px] ${tab === "dashboard" ? "stroke-[2.5]" : ""}`} />
            <span>الرئيسية</span>
          </button>

          <button
            type="button"
            onClick={() => { setTab("lessons"); setSidebarOpen(false); }}
            aria-current={tab === "lessons" ? "page" : undefined}
            className={`my-1 flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-xl px-1 text-[10.5px] font-bold transition-colors cursor-pointer relative ${
              tab === "lessons" || tab === "files"
                ? "bg-blue-500/10 text-blue-600 dark:text-blue-400 font-black before:absolute before:top-0 before:h-0.5 before:w-6 before:bg-blue-600 dark:before:bg-blue-400 before:rounded-full"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <BookOpen className={`h-[20px] w-[20px] ${tab === "lessons" ? "stroke-[2.5]" : ""}`} />
            <span>المذاكرة</span>
          </button>

          {/* Center: الخلاصة */}
          <button
            type="button"
            onClick={() => { setTab("kholasa"); setSidebarOpen(false); }}
            aria-current={tab === "kholasa" ? "page" : undefined}
            className={`my-1 flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-xl px-1 text-[10.5px] font-bold transition-colors cursor-pointer relative ${
              tab === "kholasa"
                ? "bg-amber-500/15 text-amber-700 dark:text-amber-400 font-black before:absolute before:top-0 before:h-0.5 before:w-6 before:bg-amber-500 before:rounded-full"
                : "text-amber-700/80 dark:text-amber-400/80 hover:text-amber-700 dark:hover:text-amber-300"
            }`}
          >
            <Sparkles className={`h-[20px] w-[20px] ${tab === "kholasa" ? "stroke-[2.5]" : ""}`} />
            <span className="font-extrabold">الخلاصة</span>
          </button>

          <button
            type="button"
            onClick={() => { setTab("quizzes"); setSidebarOpen(false); }}
            aria-current={tab === "quizzes" ? "page" : undefined}
            className={`my-1 flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-xl px-1 text-[10.5px] font-bold transition-colors cursor-pointer relative ${
              tab === "quizzes" || tab === "homework" || tab === "essay-exams"
                ? "bg-blue-500/10 text-blue-600 dark:text-blue-400 font-black before:absolute before:top-0 before:h-0.5 before:w-6 before:bg-blue-600 dark:before:bg-blue-400 before:rounded-full"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <ClipboardCheck className={`h-[20px] w-[20px] ${tab === "quizzes" ? "stroke-[2.5]" : ""}`} />
            <span>الاختبارات</span>
          </button>

          <button
            type="button"
            onClick={() => setSidebarOpen((prev) => !prev)}
            aria-label="فتح القائمة الكاملة"
            className={`my-1 flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-xl px-1 text-[10.5px] font-bold transition-colors cursor-pointer relative ${
              sidebarOpen || ["mistakes", "self-assessment", "profile", "summaries", "offline-vault", "card"].includes(tab)
                ? "bg-blue-500/10 text-blue-600 dark:text-blue-400 font-black before:absolute before:top-0 before:h-0.5 before:w-6 before:bg-blue-600 dark:before:bg-blue-400 before:rounded-full"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Menu className="h-[20px] w-[20px]" />
            <span>المزيد</span>
            {!isUnpaid && unresolvedMistakesCount > 0 && (
              <span className="absolute top-1.5 left-2 h-2 w-2 rounded-full bg-rose-600" aria-hidden="true" />
            )}
          </button>
        </div>
      </nav>

      <AnimatePresence>
        {linkedPreviewFile && <AppFilePreviewModal file={linkedPreviewFile} onClose={() => setLinkedPreviewFile(null)} />}
        {activeQuiz && (() => {
          const isHomework = isQuizHomework(activeQuiz);
          const effectiveDurationMinutes = getEffectiveQuizDurationMinutes(activeQuiz);
          const examDateInfo = formatExamDayAndTime(activeQuiz.createdAt);
          const totalQ = activeQuiz.questions.length;
          const answeredQ = activeQuiz.questions.filter((q: any, i: number) => {
            const origIdx = q._originalIndex !== undefined ? q._originalIndex : i;
            const isEssayQ = q.questionType === "essay" || !q.options || q.options.length === 0;
            if (isEssayQ) return Boolean((essayTextAnswers[origIdx] ?? essayTextAnswers[i] ?? "").trim());
            return (quizAnswers[i] ?? -1) >= 0;
          }).length;
          const progressPct = totalQ > 0 ? Math.round((answeredQ / totalQ) * 100) : 0;
          const flaggedCount = Object.values(flaggedQuestions).filter(Boolean).length;
          const sectionAnalysis = analyzeQuizSections(
            activeQuiz.questions,
            quizAnswers,
            essayTextAnswers,
            (quizResult as any)?.details,
            Boolean(quizResult),
          );
          return (
            <motion.div
              className={`fixed inset-0 z-[100] bg-slate-50/95 dark:bg-[#070D18]/95 backdrop-blur-md flex flex-col overflow-hidden ${isHomework ? "select-auto" : "select-none"}`}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              {/* ── 1. Compact Sticky Header Bar (Mobile-First, Zero Overflow) ── */}
              <header className="sticky top-0 z-30 shrink-0 border-b border-slate-200/80 dark:border-[#1E2E48] bg-white/95 dark:bg-[#070D18]/95 backdrop-blur-xl shadow-xs">
                <div className="max-w-5xl mx-auto px-3 sm:px-6 py-2 sm:py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2" dir="rtl">
                  {/* Top/Right: Compact Title & Metadata + Mobile Save-Exit */}
                  <div className="min-w-0 flex-1 flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1 text-right space-y-0.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className={`shrink-0 inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-black border ${
                          isHomework
                            ? "bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 border-amber-200/80 dark:border-amber-800/60"
                            : "bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 border-blue-200/80 dark:border-blue-800/60"
                        }`}>
                          {isHomework ? "واجب 📝" : "اختبار 📝"}
                        </span>
                        <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white leading-tight truncate" dir="auto" title={activeQuiz.title}>
                          {activeQuiz.title}
                        </h2>
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400 truncate">
                        <span className="shrink-0"><span className="font-mono tabular-nums">{totalQ}</span> سؤال</span>
                        <span className="shrink-0">•</span>
                        {isHomework ? (
                          <span className="text-amber-600 dark:text-amber-400 font-black truncate">تسليم ورقي بالحصة ✍️</span>
                        ) : (
                          <span className="shrink-0">النجاح <span className="font-mono tabular-nums">{activeQuiz.passingScore}%</span></span>
                        )}
                        {examDateInfo && (
                          <span className="hidden md:inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 shrink-0">
                            <span>•</span>
                            <CalendarDays className="h-3 w-3 text-blue-600 dark:text-blue-400" />
                            <span>{examDateInfo.fullLabel}</span>
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Save & Exit on mobile row 1 (prevents horizontal overflow) */}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={handleSaveAndExitQuiz}
                      className="sm:hidden h-8 px-2 text-[11px] font-bold text-slate-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/30 rounded-lg shrink-0 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5 ml-1" />
                      <span>{quizResult || isHomework ? "إغلاق" : "حفظ وخروج"}</span>
                    </Button>
                  </div>

                  {/* Bottom on mobile / Left on desktop: Timer + Submit + Desktop Save-Exit */}
                  <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0" dir="rtl">
                    {!quizResult && (() => {
                      const winInfo = !isHomework
                        ? formatRemainingWindowAr(activeQuiz.availableUntil, activeQuiz.openHours)
                        : null;
                      if (quizTimeRemaining !== null) {
                        return (
                          <div
                            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold shadow-2xs transition-all duration-300 ${
                              quizTimeRemaining <= 60
                                ? "bg-red-500/15 text-red-600 dark:text-red-400 border border-red-500/40 animate-pulse ring-1 ring-red-500/20"
                                : quizTimeRemaining <= 300
                                ? "bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30"
                                : isHomework
                                ? "bg-amber-50/90 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-400/40"
                                : "bg-blue-50/80 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 border border-blue-500/25 shadow-2xs"
                            }`}
                            dir="ltr"
                            title={isHomework ? "مؤقت حل الواجب" : "الوقت المتبقي للاختبار"}
                          >
                            <Clock className="h-3.5 w-3.5 shrink-0" />
                            <span className="font-black font-mono text-xs sm:text-sm tabular-nums tracking-wider">
                              {formatTimerClock(quizTimeRemaining)}
                            </span>
                            {effectiveDurationMinutes && (
                              <span className="text-[10px] font-bold font-mono opacity-70 hidden md:inline">
                                {`/ ${formatTimerClock(effectiveDurationMinutes * 60)}`}
                              </span>
                            )}
                          </div>
                        );
                      }
                      return (
                        <div
                          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold border shadow-2xs shrink-0 ${
                            winInfo?.expired
                              ? "bg-red-500/15 text-red-600 dark:text-red-400 border-red-500/40"
                              : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25"
                          }`}
                          title="بدون مؤقت زمني أثناء الحل"
                        >
                          <Clock className="h-3 w-3 shrink-0" />
                          <span>{isHomework ? "بدون وقت محدد" : "بدون مؤقت"}</span>
                          {!isHomework && winInfo && (
                            <span className="hidden md:inline opacity-80">· {winInfo.label}</span>
                          )}
                        </div>
                      );
                    })()}

                    <div className="flex items-center gap-1.5">
                      {isHomework && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => window.print()}
                          className="h-8 px-2.5 rounded-lg border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 text-xs font-bold gap-1 cursor-pointer shadow-xs"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          <span>طباعة 🖨️</span>
                        </Button>
                      )}

                      {!isHomework && !quizResult && (
                        <Button
                          type="button"
                          size="sm"
                          disabled={quizSubmitting}
                          onClick={() => void submitQuiz(false)}
                          className="h-8 px-3 sm:px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black gap-1.5 cursor-pointer shadow-xs"
                        >
                          {quizSubmitting ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          )}
                          <span>تسليم الاختبار</span>
                        </Button>
                      )}

                      {/* Desktop Save & Exit button */}
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={handleSaveAndExitQuiz}
                        className="hidden sm:inline-flex h-8 px-2.5 text-xs font-bold text-slate-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/30 rounded-lg transition-all cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5 ml-1" />
                        <span>{quizResult || isHomework ? "إغلاق" : "حفظ وخروج"}</span>
                      </Button>
                    </div>
                  </div>
                </div>

                {/* Persistent Recovery Banner if Submission Encountered a Network Error */}
                {!quizResult && quizSubmitFailedError && (
                  <div className="border-t border-rose-500/30 bg-rose-500/10 px-3 sm:px-4 py-2" dir="rtl">
                    <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-extrabold text-rose-700 dark:text-rose-300">
                        <AlertCircle className="h-4 w-4 shrink-0" />
                        <span>{quizSubmitFailedError}</span>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        disabled={quizSubmitting}
                        onClick={() => void submitQuiz(true, true)}
                        className="h-8 px-3.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-black shrink-0 cursor-pointer"
                      >
                        {quizSubmitting ? "جاري الإرسال..." : "إعادة إرسال النتيجة المحفوظة الآن"}
                      </Button>
                    </div>
                  </div>
                )}

                {/* Slim Single-Line Progress Bar */}
                {!quizResult && totalQ > 0 && (
                  <div className="border-t border-slate-200/70 dark:border-slate-800/80 bg-slate-50/90 dark:bg-[#0A1324]">
                    <div className="max-w-5xl mx-auto px-3 sm:px-6 py-1.5 space-y-1" dir="rtl">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {!isHomework ? (
                            <>
                              <span className="inline-flex items-center gap-1 font-black text-slate-800 dark:text-slate-100">
                                <span className={`h-1.5 w-1.5 rounded-full ${progressPct === 100 ? "bg-emerald-500" : "bg-blue-600 animate-pulse"}`} />
                                التقدم: <span className="font-mono text-blue-600 dark:text-blue-400">{answeredQ}/{totalQ}</span>
                              </span>
                              <span className={`px-1.5 py-0.5 rounded-full font-mono font-black text-[10px] ${
                                progressPct === 100
                                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                  : "bg-blue-500/10 text-blue-700 dark:text-blue-300"
                              }`}>
                                {progressPct}%
                              </span>
                              {flaggedCount > 0 && (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300 font-bold text-[10px]">
                                  <Flag className="h-2.5 w-2.5 fill-current" />
                                  {flaggedCount}
                                </span>
                              )}
                            </>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-black text-amber-700 dark:text-amber-300">
                              <Clock className="h-3 w-3" />
                              <span>وقتك شغال للواجب — ركّز على مهلك</span>
                            </span>
                          )}
                        </div>
                        {liveMotivation ? (
                          <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-extrabold text-indigo-700 dark:text-indigo-300 truncate max-w-md">
                            <Sparkles className="h-3 w-3 text-amber-500 shrink-0" />
                            <span className="truncate">{liveMotivation}</span>
                          </span>
                        ) : (
                          !isHomework && totalQ - answeredQ > 0 && (
                            <span className="text-[10px] text-slate-500 dark:text-slate-400 font-bold">
                              متبقي {totalQ - answeredQ} سؤال
                            </span>
                          )
                        )}
                      </div>

                      {/* Thin Animated Progress Bar */}
                      <div className="h-1.5 w-full rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ease-out relative ${
                            isHomework && quizTimeRemaining !== null && effectiveDurationMinutes
                              ? quizTimeRemaining <= 60
                                ? "bg-rose-600"
                                : "bg-amber-500"
                              : progressPct === 100
                              ? "bg-emerald-600"
                              : "bg-blue-600"
                          }`}
                          style={{
                            width: `${
                              isHomework && quizTimeRemaining !== null && effectiveDurationMinutes
                                ? Math.max(2, Math.min(100, (quizTimeRemaining / (effectiveDurationMinutes * 60)) * 100))
                                : Math.max(progressPct > 0 ? 4 : 0, progressPct)
                            }%`,
                          }}
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* Thin Countdown Bar for Online Exams */}
                {!isHomework && quizTimeRemaining !== null && !quizResult && effectiveDurationMinutes && (
                  <div className="h-1 w-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full transition-all duration-1000 ease-linear ${
                        quizTimeRemaining <= 60 ? "bg-red-500" : quizTimeRemaining <= 300 ? "bg-amber-500" : "bg-blue-600"
                      }`}
                      style={{ width: `${Math.max(0, Math.min(100, (quizTimeRemaining / (effectiveDurationMinutes * 60)) * 100))}%` }}
                    />
                  </div>
                )}

                {/* Compact Interactive Question Navigator Strip */}
                {!isHomework && activeQuiz.questions.length > 1 && (
                  <div className="border-t border-slate-200/60 dark:border-slate-800/80 bg-slate-50/70 dark:bg-[#0A1324]/70">
                    <div className="max-w-5xl mx-auto px-3 sm:px-6 py-1.5 flex items-center gap-1 overflow-x-auto scrollbar-none" dir="rtl">
                      <span className="text-[10px] font-black text-slate-400 shrink-0 ml-1">الأسئلة:</span>
                      {activeQuiz.questions.map((navQ: any, nIdx: number) => {
                        const navOrigIdx = navQ._originalIndex !== undefined ? navQ._originalIndex : nIdx;
                        const navIsEssay = navQ.questionType === "essay" || !navQ.options || navQ.options.length === 0;
                        const navAnswered = navIsEssay
                          ? Boolean((essayTextAnswers[navOrigIdx] ?? essayTextAnswers[nIdx] ?? "").trim())
                          : (quizAnswers[nIdx] ?? -1) >= 0;
                        const navFlagged = Boolean(flaggedQuestions[nIdx]);
                        const navDetail = (quizResult as any)?.details?.find((d: any) => d.questionIndex === navOrigIdx);
                        const navCorrect = quizResult
                          ? navDetail
                            ? navDetail.isCorrect
                            : navQ.correctIndex !== undefined && quizAnswers[nIdx] === navQ.correctIndex
                          : false;

                        let pillClass =
                          "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-blue-400";
                        if (quizResult) {
                          pillClass = navIsEssay
                            ? "bg-purple-500/15 border-purple-400 text-purple-700 dark:text-purple-300"
                            : navCorrect
                            ? "bg-emerald-500/20 border-emerald-500 text-emerald-700 dark:text-emerald-300"
                            : "bg-rose-500/20 border-rose-500 text-rose-700 dark:text-rose-300";
                        } else if (navFlagged) {
                          pillClass = "bg-amber-500/20 border-amber-500 text-amber-700 dark:text-amber-300 ring-1 ring-amber-400/40";
                        } else if (navAnswered) {
                          pillClass = "bg-blue-600 border-blue-600 text-white shadow-2xs";
                        }

                        return (
                          <button
                            key={nIdx}
                            type="button"
                            onClick={() => {
                              lastQuestionIndexRef.current = nIdx;
                              if (!quizResult && !isHomework) {
                                persistQuizDraft(activeQuiz, quizAnswers, essayTextAnswers, flaggedQuestions, nIdx, false);
                              }
                              document.getElementById(`quiz-q-${nIdx}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
                            }}
                            title={`الانتقال للسؤال ${nIdx + 1}${navFlagged ? " (معلّم للمراجعة)" : ""}`}
                            className={`h-6 min-w-[24px] px-1.5 rounded-md border text-[10.5px] font-mono font-black transition shrink-0 cursor-pointer flex items-center justify-center gap-0.5 ${pillClass}`}
                          >
                            <span>{nIdx + 1}</span>
                            {!quizResult && navFlagged && <Flag className="h-2.5 w-2.5 fill-current" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </header>

            {/* ── 2. Full-Screen Scrollable Content (Takes 100% Height, Comfortable Reading) ── */}
            <div
              ref={quizScrollContainerRef}
              className="flex-1 overflow-y-auto px-4 sm:px-6 py-6 md:py-8 scroll-smooth"
            >
              <div className="max-w-3xl lg:max-w-4xl mx-auto space-y-6 pb-20">
                {/* Resumed Progress Banner */}
                {!quizResult && resumedNotice && (
                  <div
                    className="rounded-2xl border border-indigo-500/35 bg-indigo-500/10 px-4 py-3 text-xs sm:text-sm font-bold text-indigo-800 dark:text-indigo-200 flex items-center justify-between gap-2"
                    dir="rtl"
                  >
                    <span>⏸️ {resumedNotice}</span>
                    <button
                      type="button"
                      onClick={() => setResumedNotice("")}
                      className="text-xs opacity-70 hover:opacity-100 cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                )}

                {/* Result Card: Placed at TOP when exam is finished */}
                {quizResult && (
                  <div
                    className={`rounded-3xl p-6 md:p-8 text-center shadow-xl transition-all border relative overflow-hidden ${
                      quizResult.passed
                        ? "bg-emerald-500/10 dark:bg-emerald-950/40 border-emerald-500/30 text-emerald-900 dark:text-emerald-200"
                        : "bg-red-500/10 dark:bg-red-950/40 border-red-500/30 text-red-900 dark:text-red-200"
                    }`}
                    dir="rtl"
                  >
                    <div className={`absolute -top-10 -right-10 h-40 w-40 rounded-full blur-3xl opacity-20 ${quizResult.passed ? "bg-emerald-500" : "bg-red-500"}`} />

                    <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-white dark:bg-[#0F1D32] shadow-md mb-3.5 border border-current/10">
                      {quizResult.passed ? (
                        <Sparkles className="h-9 w-9 text-emerald-500 animate-bounce" />
                      ) : (
                        <AlertCircle className="h-9 w-9 text-red-500" />
                      )}
                    </div>

                    <strong className="block text-2xl md:text-3xl font-black tracking-tight">
                      {quizResult.passed ? "مبروك يا بطل! نجحت في الاختبار 🎉" : "معلش يا بطل، لسه محتاج تراجع شوية 💪"}
                    </strong>

                    {resultMotivation && (
                      <div className="mt-3 mx-auto max-w-lg rounded-2xl bg-white/85 dark:bg-[#0F1D32]/90 border border-current/15 px-4 py-2.5 shadow-sm">
                        <p className="text-sm md:text-base font-black text-slate-900 dark:text-white leading-relaxed">
                          {resultMotivation}
                        </p>
                      </div>
                    )}

                    <p className="mt-2 text-xs md:text-sm font-semibold opacity-90 max-w-md mx-auto">
                      {quizResult.passed
                        ? "نتيجتك اتحفظت في حسابك خلاص."
                        : `درجة النجاح المطلوبة هي ${activeQuiz?.passingScore}%، راجع الأسئلة اللي تحت وجرب تاني.`}
                    </p>

                    {/* Progress Bar for Score */}
                    <div className="mt-5 mb-2 max-w-md mx-auto space-y-1.5" dir="rtl">
                      <div className="flex justify-between items-center text-xs font-extrabold px-1">
                        <span>الدرجة المكتسبة</span>
                        <span className="font-mono text-sm font-black tabular-nums text-blue-600 dark:text-blue-400">{quizResult.score}%</span>
                      </div>
                      <div className="h-3.5 w-full bg-white/80 dark:bg-[#070D18]/80 rounded-full overflow-hidden p-0.5 border border-current/15 shadow-inner">
                        <div
                          className={`h-full rounded-full transition-all duration-1000 ${
                            quizResult.passed
                              ? "bg-emerald-600"
                              : "bg-rose-600"
                          }`}
                          style={{ width: `${quizResult.score}%` }}
                        />
                      </div>
                    </div>

                    {/* Stats Grid: RTL with explicit LTR number handling */}
                    <div className="grid grid-cols-3 gap-2 md:gap-4 mt-5 pt-5 border-t border-current/15 max-w-lg mx-auto" dir="rtl">
                      <div className="rounded-2xl bg-white/80 dark:bg-[#0F1D32]/80 p-3 text-center shadow-xs border border-current/5 flex flex-col items-center justify-center">
                        <span className="block text-[11px] md:text-xs font-bold text-slate-500 dark:text-slate-400 whitespace-nowrap">النسبة</span>
                        <strong className="block text-base md:text-lg font-black font-mono tabular-nums text-blue-600 dark:text-blue-400">{quizResult.score}%</strong>
                      </div>

                      <div className="rounded-2xl bg-white/80 dark:bg-[#0F1D32]/80 p-3 text-center shadow-xs border border-current/5 flex flex-col items-center justify-center min-w-0">
                        <span className="block text-[11px] md:text-xs font-bold text-slate-500 dark:text-slate-400 whitespace-nowrap truncate w-full">الإجابات الصحيحة</span>
                        <div dir="ltr" className="flex items-center justify-center gap-0.5 whitespace-nowrap font-mono w-full">
                          <span className="text-sm md:text-base font-black font-mono tabular-nums text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                            {quizResult.correct} / {quizResult.total}
                          </span>
                        </div>
                      </div>

                      <div className="rounded-2xl bg-white/80 dark:bg-[#0F1D32]/80 p-3 text-center shadow-xs border border-current/5 flex flex-col items-center justify-center">
                        <span className="block text-[11px] md:text-xs font-bold text-slate-500 dark:text-slate-400 whitespace-nowrap">المحاولات المتبقية</span>
                        <strong className="block text-xs md:text-sm font-black font-mono tabular-nums text-amber-600 dark:text-amber-400 whitespace-nowrap">
                          {quizResult.attemptsRemaining === null ? "بلا حدود" : quizResult.attemptsRemaining}
                        </strong>
                      </div>
                    </div>

                    <div className="mt-4 pt-2 text-center text-xs font-bold text-slate-500 dark:text-slate-400">
                      <span>↓ مرر لأسفل لمراجعة الأسئلة والشروحات التفصيلية</span>
                    </div>

                    {/* Saved Attempts Switcher (when multiple attempts exist in review) */}
                    {quizResult.attemptsHistory && quizResult.attemptsHistory.length > 1 && activeQuiz && (
                      <div className="mt-4 pt-4 border-t border-current/15 text-right space-y-2">
                        <span className="text-[11px] font-black text-slate-600 dark:text-slate-300 block">
                          المحاولات المحفوظة لهذا الامتحان:
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {quizResult.attemptsHistory.map((att) => {
                            const isActiveAtt = att.id === quizResult.selectedAttemptId;
                            return (
                              <button
                                key={att.id}
                                type="button"
                                onClick={() => void startQuizReview(activeQuiz, att.id)}
                                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                                  isActiveAtt
                                    ? "bg-blue-600 text-white border-blue-600 shadow-xs"
                                    : "bg-white/80 dark:bg-[#0F1D32]/80 text-slate-700 dark:text-slate-200 border-current/15 hover:border-blue-500/50"
                                }`}
                              >
                                محاولة #{att.attemptNumber} ({att.score}%)
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Per-Lesson / Per-Unit Weakness Breakdown */}
                    {sectionAnalysis.aggregatedSections.length > 0 && (
                      <div className="mt-4 pt-4 border-t border-current/15 text-right space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <strong className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">
                            📊 مستواك في كل درس{sectionAnalysis.hasMultipleUnits ? " ووحدة" : ""}
                          </strong>
                          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                            اضغط على الدرس للانتقال لأسئلته
                          </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {sectionAnalysis.aggregatedSections.map((sec) => {
                            const secPct = sec.count > 0 ? Math.round((sec.correctCount / sec.count) * 100) : 0;
                            const isWeak = secPct < 60;
                            const isStrong = secPct >= 85;
                            return (
                              <button
                                key={sec.key}
                                type="button"
                                onClick={() => {
                                  document.getElementById(`quiz-sec-${sec.startIndex}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
                                }}
                                className="text-right rounded-2xl bg-white/85 dark:bg-[#0F1D32]/85 border border-current/15 hover:border-blue-500/50 p-3 space-y-1.5 transition cursor-pointer"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0 flex-1 space-y-0.5">
                                    {sectionAnalysis.hasMultipleUnits && sec.unit && (
                                      <span className="block text-[10px] font-bold text-blue-600 dark:text-blue-400 truncate">
                                        {sec.unit}
                                      </span>
                                    )}
                                    <span className="block text-xs font-black text-slate-900 dark:text-white line-clamp-1">
                                      {sec.lesson || sec.unit}
                                    </span>
                                  </div>
                                  <span
                                    className={`shrink-0 px-2 py-0.5 rounded-lg text-[10.5px] font-mono font-black ${
                                      isStrong
                                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                        : isWeak
                                          ? "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                                          : "bg-blue-500/15 text-blue-700 dark:text-blue-300"
                                    }`}
                                  >
                                    {sec.correctCount}/{sec.count} ({secPct}%)
                                  </span>
                                </div>
                                <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                                  <div
                                    className={`h-full rounded-full ${
                                      isStrong ? "bg-emerald-500" : isWeak ? "bg-rose-500" : "bg-blue-500"
                                    }`}
                                    style={{ width: `${secPct}%` }}
                                  />
                                </div>
                                {isWeak && (
                                  <span className="block text-[10px] font-bold text-rose-600 dark:text-rose-400">
                                    ⚠️ جزء يحتاج مراجعة
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Manual Submission Notice for Homework */}
                {isHomework && (
                  <div className="p-4 sm:p-5 rounded-2xl bg-amber-500/10 border-2 border-amber-500/30 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-amber-900 dark:text-amber-200" dir="rtl">
                    <div className="flex items-start gap-3">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-500/20 text-amber-700 dark:text-amber-300">
                        <BookCheck className="h-5 w-5" />
                      </span>
                      <div className="space-y-1">
                        <h4 className="text-xs sm:text-sm font-black text-amber-900 dark:text-amber-100">
                          📌 تعليمات تسليم الواجب: تسليم يدوي ورقي بالحصة
                        </h4>
                        <p className="text-xs text-amber-800/90 dark:text-amber-300/90 leading-relaxed font-medium">
                          الواجب ده للمذاكرة والتطبيق الورقي؛ انقل وحلّ الأسئلة في كشكول الواجب بتاعك وسلمه باليد في الحصة الجاية بالسنتر.
                        </p>
                        <p className="text-xs text-blue-900 dark:text-blue-200 leading-relaxed font-bold pt-1">
                          💡 نصيحة قبل ما تبدأ: خليك قد المسؤولية واعتمد على نفسك من غير نقل؛ كل سؤال بتحله بمجهودك بيقربك خطوة من الدرجة النهائية!
                        </p>
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => window.print()}
                      className="shrink-0 h-9 px-3.5 rounded-xl border-amber-400/60 bg-white/70 dark:bg-slate-900/50 text-amber-900 dark:text-amber-200 hover:bg-amber-500/20 text-xs font-bold gap-1.5 cursor-pointer shadow-xs"
                    >
                      <Printer className="h-4 w-4" />
                      <span>طباعة الأسئلة 🖨️</span>
                    </Button>
                  </div>
                )}

                {/* Questions List */}
                {activeQuiz.questions.map((q, qi) => {
                  const origIdx = (q as any)._originalIndex !== undefined ? (q as any)._originalIndex : qi;
                  const details = (quizResult as any)?.details as Array<{ questionIndex: number; prompt?: string; selectedOption: number; correctOption: number; isCorrect: boolean }> | undefined;
                  const normPrompt = normalizeQuestionPrompt(q.prompt);
                  const detail = details?.find((d: any) => 
                    d.questionIndex === origIdx ||
                    (d.prompt && normalizeQuestionPrompt(d.prompt) === normPrompt)
                  );
                  const isSelected = quizAnswers[qi] !== undefined && quizAnswers[qi] >= 0;
                  const correctOptionIndex = detail ? detail.correctOption : q.correctIndex;
                  const isCorrect = detail ? detail.isCorrect : Boolean(quizResult && correctOptionIndex !== undefined && quizAnswers[qi] === correctOptionIndex);
                  const isWrong = quizResult && isSelected && !isCorrect;
                  const isEng = isEnglishQuestion(q.prompt, q.options);
                  const isEssay = q.questionType === "essay" || (!q.options || q.options.length === 0);
                  const sectionHeader = sectionAnalysis.contiguousSectionsByStartIndex.get(qi);
                  const showSectionHeader = Boolean(
                    sectionHeader &&
                      (sectionHeader.lesson || sectionHeader.unit) &&
                      (sectionAnalysis.hasMultipleLessons || sectionAnalysis.hasMultipleUnits || qi === 0),
                  );

                  return (
                    <Fragment key={qi}>
                      {showSectionHeader && sectionHeader && (
                        <div
                          id={`quiz-sec-${sectionHeader.startIndex}`}
                          className="rounded-2xl border border-blue-500/30 bg-blue-50/80 dark:bg-blue-950/35 px-4 py-3 flex flex-wrap items-center justify-between gap-2 shadow-2xs"
                          dir="rtl"
                        >
                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                            {sectionAnalysis.hasMultipleUnits && sectionHeader.unit && (
                              <span className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 text-white px-2.5 py-0.5 text-[11px] font-black shrink-0">
                                <span>{sectionHeader.unit}</span>
                              </span>
                            )}
                            <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-black text-slate-900 dark:text-white">
                              <BookOpen className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
                              <span>{sectionHeader.lesson || sectionHeader.unit}</span>
                            </span>
                          </div>
                          <div className="flex items-center gap-2 text-[11px] font-bold shrink-0">
                            <span className="px-2 py-0.5 rounded-lg bg-white/80 dark:bg-slate-900/80 border border-border text-slate-700 dark:text-slate-200 font-mono">
                              س {sectionHeader.startIndex + 1} – {sectionHeader.endIndex + 1} ({sectionHeader.count})
                            </span>
                            {quizResult && (() => {
                              const secPct = sectionHeader.count > 0 ? Math.round((sectionHeader.correctCount / sectionHeader.count) * 100) : 0;
                              return (
                                <span
                                  className={`px-2 py-0.5 rounded-lg font-mono font-black ${
                                    secPct >= 85
                                      ? "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300"
                                      : secPct < 60
                                        ? "bg-rose-500/20 text-rose-700 dark:text-rose-300"
                                        : "bg-blue-500/20 text-blue-700 dark:text-blue-300"
                                  }`}
                                >
                                  {sectionHeader.correctCount}/{sectionHeader.count} ({secPct}%)
                                </span>
                              );
                            })()}
                          </div>
                        </div>
                      )}
                    <div
                      id={`quiz-q-${qi}`}
                      className={`relative overflow-hidden space-y-4 rounded-3xl border p-5 sm:p-7 transition-all shadow-xs ${isEng ? "text-left" : "text-right"} ${
                        quizResult
                          ? isCorrect
                            ? "border-emerald-500/40 bg-emerald-500/5 dark:bg-emerald-950/20"
                            : isWrong
                            ? "border-red-500/40 bg-red-500/5 dark:bg-red-950/20"
                            : "border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#0A101D]"
                          : flaggedQuestions[qi]
                          ? "border-amber-400/70 bg-amber-50/30 dark:bg-amber-950/15 ring-1 ring-amber-400/25 shadow-xs"
                          : isSelected
                          ? "border-blue-500/50 bg-white dark:bg-[#0A101D] ring-1 ring-blue-500/15 shadow-xs"
                          : "border-slate-200/80 dark:border-[#1E2E48] bg-white dark:bg-[#0A101D] hover:border-slate-300 dark:hover:border-slate-700"
                      }`}
                    >
                      {/* Flag for Review button during active quiz */}
                      {!isHomework && !quizResult && (
                        <div className="flex justify-end" dir="rtl">
                          <button
                            type="button"
                            onClick={() => {
                              setFlaggedQuestions((prev) => {
                                const nextFlags = { ...prev, [qi]: !prev[qi] };
                                persistQuizDraft(activeQuiz, quizAnswers, essayTextAnswers, nextFlags, qi);
                                return nextFlags;
                              });
                            }}
                            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-bold transition cursor-pointer ${
                              flaggedQuestions[qi]
                                ? "border-amber-400 bg-amber-500/15 text-amber-700 dark:text-amber-300"
                                : "border-slate-200 dark:border-slate-700 text-slate-500 hover:border-amber-400/60 hover:text-amber-600"
                            }`}
                          >
                            <Flag className={`h-3 w-3 ${flaggedQuestions[qi] ? "fill-current" : ""}`} />
                            <span>{flaggedQuestions[qi] ? "معلّم للمراجعة" : "علّم للمراجعة"}</span>
                          </button>
                        </div>
                      )}
                      {/* Question Header & Prompt */}
                      <div className="w-full space-y-3">
                        <div className={`flex items-start justify-between gap-3 w-full ${isEng ? "flex-row" : "flex-row-reverse"}`}>
                          <div className="flex-1 space-y-2.5">
                            {(() => {
                              if (!isEng) {
                                return (
                                  <div className="space-y-1.5">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <span className="inline-flex items-center justify-center h-6 min-w-[28px] px-2 rounded-lg bg-blue-50 dark:bg-blue-950/70 border border-blue-200/60 dark:border-blue-900/50 text-blue-700 dark:text-blue-300 text-xs font-black font-mono tabular-nums shrink-0">
                                        #{qi + 1}
                                      </span>
                                      <AssessmentQuestionBadge question={q} />
                                    </div>
                                    <h3 dir="rtl" className="text-base sm:text-lg font-black text-slate-900 dark:text-slate-100 text-right leading-relaxed whitespace-pre-line break-words pt-0.5">
                                      {!isHomework && !quizResult ? (
                                        <ClosedShadowText text={q.prompt} dir="rtl" asBlock />
                                      ) : (
                                        <BidiStatement text={q.prompt} />
                                      )}
                                    </h3>
                                  </div>
                                );
                              }

                              const lines = q.prompt.split("\n").map((l) => l.trim()).filter(Boolean);
                              const arLines = lines.filter((l) => /[\u0600-\u06FF]/.test(l));
                              const enLines = lines.filter((l) => !/[\u0600-\u06FF]/.test(l));

                              const titleLine = enLines[0] || q.prompt;
                              const codeLines = enLines.slice(1);

                              return (
                                <>
                                  {/* English Title Line */}
                                  <div className="space-y-1.5">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <span className="inline-flex items-center justify-center h-6 min-w-[28px] px-2 rounded-lg bg-blue-50 dark:bg-blue-950/70 border border-blue-200/60 dark:border-blue-900/50 text-blue-700 dark:text-blue-300 text-xs font-black font-mono tabular-nums shrink-0">
                                        #{qi + 1}
                                      </span>
                                      <AssessmentQuestionBadge question={q} />
                                    </div>
                                    <h3 dir="ltr" className="text-base sm:text-lg font-black text-slate-900 dark:text-slate-100 text-left leading-relaxed break-words whitespace-pre-line pt-0.5">
                                      {!isHomework && !quizResult ? (
                                        <ClosedShadowText text={titleLine} dir="ltr" asBlock />
                                      ) : (
                                        titleLine
                                      )}
                                    </h3>
                                  </div>

                                  {/* Code Block if lines look like C++/Code */}
                                  {codeLines.length > 0 && (
                                    <div dir="ltr" className="my-3 overflow-x-auto rounded-2xl bg-slate-950 p-4 text-xs sm:text-sm font-mono text-emerald-400 border border-slate-800 shadow-inner leading-relaxed">
                                      {codeLines.map((cLine, ci) => (
                                        <div key={ci} className="whitespace-pre">{cLine}</div>
                                      ))}
                                    </div>
                                  )}

                                  {/* Arabic Translation Badge Card */}
                                  {arLines.length > 0 && (
                                    <div dir="rtl" className="text-right text-xs sm:text-sm font-bold text-blue-700 dark:text-blue-300 bg-blue-50/80 dark:bg-blue-950/40 border border-blue-200/60 dark:border-blue-900/40 rounded-xl px-4 py-2.5 mt-2 leading-relaxed">
                                      {arLines.join(" ")}
                                    </div>
                                  )}

                                  {/* Direct Question Translation from DB */}
                                  {q.translation && arLines.length === 0 && (
                                    <div dir="rtl" className="text-right text-xs sm:text-sm font-bold text-blue-700 dark:text-blue-300 bg-blue-50/80 dark:bg-blue-950/40 border border-blue-200/60 dark:border-blue-900/40 rounded-xl px-4 py-2.5 mt-2 leading-relaxed">
                                      <span className="block text-[11px] font-black text-blue-600 dark:text-blue-400 mb-0.5">🌐 ترجمة السؤال:</span>
                                      <BidiStatement text={q.translation} />
                                    </div>
                                  )}
                                </>
                              );
                            })()}
                          </div>

                          {quizResult && (
                            <span className={`text-xs font-bold px-3 py-1 rounded-full shrink-0 shadow-2xs ${
                              isEssay
                                ? "bg-purple-500/15 text-purple-700 dark:text-purple-300 border border-purple-500/20"
                                : isCorrect
                                ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20"
                                : "bg-red-500/15 text-red-600 dark:text-red-400 border border-red-500/20"
                            }`}>
                              {isEssay ? "✍️ سؤال مقالي (اتحفظ)" : isCorrect ? "✓ إجابة صح" : "✗ إجابة غلط"}
                            </span>
                          )}
                        </div>
                      </div>

                      {q.imageUrl && (
                        <div className="my-3 sm:my-4 overflow-hidden rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-100 dark:bg-slate-900/60 p-2 sm:p-4 flex flex-col items-center justify-center">
                          <img
                            src={q.imageUrl}
                            alt={`Question ${qi + 1} image`}
                            onClick={() => setLightboxImage(q.imageUrl || null)}
                            className="object-contain max-h-[55vh] sm:max-h-[65vh] w-auto max-w-full rounded-xl cursor-zoom-in transition duration-200 hover:scale-[1.01] active:scale-95 shadow-sm"
                            title="اضغط لتكبير الصورة بملء الشاشة"
                          />
                          <button
                            type="button"
                            onClick={() => setLightboxImage(q.imageUrl || null)}
                            className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 transition cursor-pointer"
                          >
                            <Maximize2 className="h-3.5 w-3.5" />
                            <span>اضغط لتكبير الصورة وفحص التفاصيل بدقة</span>
                          </button>
                        </div>
                      )}

                      {/* Essay Question Input or Options Radio List */}
                      {isEssay ? (
                        <div className="space-y-3 pt-1">
                          {isHomework ? (
                            <div className="p-4 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border-2 border-dashed border-amber-300 dark:border-amber-700/60 space-y-2">
                              <div className="flex items-center gap-2 text-xs font-black text-amber-800 dark:text-amber-300" dir={isEng ? "ltr" : "rtl"}>
                                <FileText className="h-4 w-4 text-amber-600 shrink-0" />
                                <span>
                                  {isEng
                                    ? "📓 Written Essay — Write & solve in your homework notebook to hand in during class ✍️"
                                    : "📓 سؤال مقالي ورقي — يُنقل ويُحل في كشكول الواجب بخط اليد ويُسلّم بالحصة القادمة ✍️"}
                                </span>
                              </div>
                              <div className="space-y-2.5 pt-1 opacity-75">
                                <div className="border-b border-dashed border-amber-300/80 dark:border-amber-700/50 h-5" />
                                <div className="border-b border-dashed border-amber-300/80 dark:border-amber-700/50 h-5" />
                                <div className="border-b border-dashed border-amber-300/80 dark:border-amber-700/50 h-5" />
                              </div>
                              <p className="text-[10px] text-amber-700 dark:text-amber-400 font-bold" dir={isEng ? "ltr" : "rtl"}>
                                {isEng
                                  ? "💡 Notice: No typing required on the platform. Solve manually in your notebook or print the sheet."
                                  : "💡 تنبيه: لا يتطلب الحل كتابة إلكترونية على المنصة، قم بنقله أو طباعة الورقة وحله ورقياً."}
                              </p>
                            </div>
                          ) : (
                            <div className="space-y-1.5">
                              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                                <FileText className="h-4 w-4 text-purple-600" />
                                <span>إجابة الطالب المقالية:</span>
                              </label>
                              <textarea
                                disabled={Boolean(quizResult)}
                                rows={4}
                                value={essayTextAnswers[origIdx] ?? ""}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setEssayTextAnswers((prev) => {
                                    const nextEssay = { ...prev, [origIdx]: val };
                                    persistQuizDraft(activeQuiz, quizAnswers, nextEssay, flaggedQuestions, qi);
                                    return nextEssay;
                                  });
                                }}
                                placeholder="اكتب إجابتك المقالية وخطوات الحل هنا بالتفصيل..."
                                className="w-full p-3.5 rounded-2xl border border-slate-200/80 dark:border-[#1F314A] bg-background text-sm font-medium focus:ring-2 focus:ring-purple-500/30 focus:outline-none"
                              />
                            </div>
                          )}

                          {quizResult && (
                            <div className="p-4 rounded-2xl border border-emerald-500/30 bg-emerald-50/50 dark:bg-emerald-950/20 space-y-1.5">
                              <strong className="text-xs font-black text-emerald-800 dark:text-emerald-300 block">
                                الإجابة النموذجية المعتمدة والمعيارية:
                              </strong>
                              <p className="text-xs sm:text-sm font-bold text-foreground whitespace-pre-line leading-relaxed select-text">
                                {q.correctAnswer || q.explanation || "لم يتم تحديد إجابة نموذجية"}
                              </p>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="space-y-3 pt-1" dir={isEng ? "ltr" : "rtl"}>
                          {q.options.map((option, oi) => {
                            const optionSelected = quizAnswers[qi] === oi;
                            const correctOptionIndex = detail ? detail.correctOption : q.correctIndex;
                            const optionIsCorrect = correctOptionIndex !== undefined && correctOptionIndex === oi;
                            let optionStyle = "border-slate-200/80 dark:border-[#1F314A] hover:bg-slate-50/70 dark:hover:bg-slate-800/40 hover:border-slate-300 dark:hover:border-slate-700";

                            if (quizResult) {
                              if (optionIsCorrect) {
                                optionStyle = "border-emerald-500 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 font-bold";
                              } else if (optionSelected && !optionIsCorrect) {
                                optionStyle = "border-red-500 bg-red-500/15 text-red-800 dark:text-red-200 line-through opacity-80";
                              } else {
                                optionStyle = "border-slate-200/80 dark:border-slate-800 opacity-50";
                              }
                            } else if (optionSelected) {
                              optionStyle = "border-blue-600 dark:border-blue-500 bg-blue-50/70 dark:bg-blue-950/40 text-blue-950 dark:text-blue-100 font-bold ring-2 ring-blue-500/20 shadow-xs";
                            }

                            const letter = getOptionLetter(oi, isEng);

                            return (
                              <label
                                key={oi}
                                dir={isEng ? "ltr" : "rtl"}
                                className={`flex min-h-12 sm:min-h-14 cursor-pointer items-center gap-3 sm:gap-3.5 rounded-2xl border px-3.5 sm:px-4 py-3 sm:py-3.5 transition-all select-none active:scale-[0.99] ${optionStyle}`}
                              >
                                <input
                                  type="radio"
                                  disabled={Boolean(quizResult)}
                                  name={`q-${qi}`}
                                  checked={optionSelected}
                                  onChange={(e) => {
                                    if (!isHomework && !isTrustedUserEvent(e)) return;
                                    const nextAnswers = quizAnswers.map((a, i) => (i === qi ? oi : a));
                                    setQuizAnswers(nextAnswers);
                                    persistQuizDraft(activeQuiz, nextAnswers, essayTextAnswers, flaggedQuestions, qi);
                                  }}
                                  className="text-blue-600 focus:ring-blue-500 h-4 w-4 shrink-0 cursor-pointer"
                                />
                                <span
                                  className={`flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-xl text-xs sm:text-sm font-black font-mono transition-colors ${
                                    optionSelected
                                      ? "bg-blue-600 text-white shadow-2xs"
                                      : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                                  }`}
                                >
                                  {letter}
                                </span>
                                <span dir={isEng ? "ltr" : "rtl"} className={`text-sm sm:text-base font-semibold flex-1 leading-relaxed break-words whitespace-pre-line ${isEng ? "text-left" : "text-right"}`}>
                                  {!isHomework && !quizResult ? (
                                    <ClosedShadowText text={option} dir={isEng ? "ltr" : "rtl"} />
                                  ) : (
                                    option
                                  )}
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      )}

                      {quizResult && activeQuiz.showExplanations !== false && q.explanation && (() => {
                        const { main: expMain, translation: expTrans } = splitModelAnswerTranslation(q.explanation);
                        const isMainEng = isPrimarilyEnglish(expMain);
                        return (
                          <div
                            className={`mt-4 rounded-2xl border border-blue-200/80 dark:border-blue-900/50 bg-blue-50/60 dark:bg-blue-950/30 p-4 text-xs sm:text-sm text-slate-800 dark:text-slate-200 space-y-2 ${
                              isMainEng ? "text-left" : "text-right"
                            }`}
                          >
                            <strong className="block font-bold text-blue-700 dark:text-blue-300" dir="rtl">
                              💡 توضيح وشرح الإجابة:
                            </strong>
                            <div dir={isMainEng ? "ltr" : "rtl"} className={`text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line ${isMainEng ? "text-left font-sans" : "text-right"}`}>
                              <BidiStatement text={expMain} />
                            </div>
                            {expTrans && (
                              <div dir="rtl" className="mt-2 pt-2 border-t border-blue-200/50 dark:border-blue-900/40 text-right text-emerald-800 dark:text-emerald-300 bg-emerald-50/60 dark:bg-emerald-950/20 p-2.5 rounded-xl whitespace-pre-line">
                                <span className="text-[11px] font-black block mb-0.5">🌐 الترجمة العربية للشرح:</span>
                                <BidiStatement text={expTrans} />
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                    </Fragment>
                  );
                })}

                {/* ── 3. Bottom Action Section ── */}
                {isHomework ? (
                  <div className="pt-4 pb-8 space-y-4 text-center" dir="rtl">
                    <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-900 dark:text-amber-200 text-xs sm:text-sm font-bold flex items-center justify-center gap-2">
                      <span className="text-base">✍️</span>
                      <span>تذكير بالتسليم: انقل وحل أسئلة هذا الواجب في كشكولك الورقي وسلّمه باليد لمساعد المعلم في الحصة القادمة.</span>
                    </div>
                    <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                      <Button
                        onClick={() => window.print()}
                        className="w-full sm:w-auto h-12 px-6 text-sm sm:text-base font-black rounded-xl shadow-lg bg-amber-600 hover:bg-amber-700 text-white transition-all flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Printer className="h-5 w-5" />
                        <span>طباعة ورقة أسئلة الواجب (A4) 🖨️</span>
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() => {
                          setActiveQuiz(null);
                          setQuizResult(null);
                        }}
                        className="w-full sm:w-auto h-12 px-6 text-sm sm:text-base font-black rounded-xl border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all cursor-pointer"
                      >
                        <span>إغلاق والعودة للمنصة ✕</span>
                      </Button>
                    </div>
                  </div>
                ) : !quizResult ? (
                  <div className="pt-4 pb-8 space-y-3 text-center">
                    <Button
                      onClick={() => submitQuiz(false)}
                      disabled={quizSubmitting}
                      className="w-full h-14 text-base sm:text-lg font-black rounded-2xl shadow-xl shadow-blue-600/20 bg-blue-600 hover:bg-blue-700 text-white transition-all active:scale-[0.99] flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {quizSubmitting ? (
                        <div className="flex items-center justify-center gap-2">
                          <Loader2 className="animate-spin h-5 w-5" />
                          <span>جارٍ التصحيح وحساب النتيجة...</span>
                        </div>
                      ) : (
                        "تسليم وتصحيح الاختبار 🏁"
                      )}
                    </Button>
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      اتأكد إنك جاوبت على كل الأسئلة قبل ما تسلم، ونتيجتك هتتحفظ على طول.
                    </p>
                  </div>
                ) : (
                  <div className="pt-4 pb-8 text-center">
                    <Button
                      onClick={() => {
                        setActiveQuiz(null);
                        setQuizResult(null);
                      }}
                      className="w-full h-13 text-base font-black rounded-2xl shadow-md bg-blue-600 hover:bg-blue-700 text-white transition-all cursor-pointer"
                    >
                      إغلاق نافذة الاختبار ومتابعة الكورس ✕
                    </Button>
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        ); })()}
        <PremiumImageLightbox
          src={lightboxImage}
          alt="تكبير صورة السؤال"
          onClose={() => setLightboxImage(null)}
        />

        {/* Custom Unanswered-Questions Confirmation Modal */}
        {showSubmitConfirmModal && activeQuiz && !quizResult && (() => {
          const unansweredIndices = activeQuiz.questions
            .map((q: any, i: number) => {
              const isEssayQ = q.questionType === "essay" || !q.options || q.options.length === 0;
              const origIdx = q._originalIndex !== undefined ? q._originalIndex : i;
              const answered = isEssayQ
                ? Boolean((essayTextAnswers[origIdx] ?? essayTextAnswers[i] ?? "").trim())
                : (quizAnswers[i] ?? -1) >= 0;
              return answered ? -1 : i;
            })
            .filter((idx) => idx >= 0);

          return (
            <div
              className="fixed inset-0 z-[210] grid place-items-center bg-black/75 backdrop-blur-sm p-4"
              onClick={() => setShowSubmitConfirmModal(false)}
              dir="rtl"
            >
              <div
                className="w-full max-w-md rounded-3xl border border-amber-500/30 bg-white dark:bg-[#0B1528] p-6 shadow-2xl space-y-4 text-right"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-start gap-3">
                  <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
                    <AlertCircle className="h-6 w-6" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-base font-black text-slate-900 dark:text-white">
                      لديك {unansweredIndices.length} {unansweredIndices.length === 1 ? "سؤال" : "أسئلة"} بدون إجابة
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      يمكنك الضغط على رقم أي سؤال ناقص للرجوع إليه فوراً، أو تسليم الاختبار وتصحيحه الآن.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5 rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 p-3 max-h-36 overflow-y-auto">
                  {unansweredIndices.map((uIdx) => (
                    <button
                      key={uIdx}
                      type="button"
                      onClick={() => {
                        setShowSubmitConfirmModal(false);
                        setTimeout(() => {
                          document.getElementById(`quiz-q-${uIdx}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
                        }, 60);
                      }}
                      className="h-8 min-w-[36px] px-2.5 rounded-xl border border-amber-400/60 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs font-mono font-black hover:bg-amber-500/20 transition cursor-pointer"
                    >
                      #{uIdx + 1}
                    </button>
                  ))}
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setShowSubmitConfirmModal(false)}
                    className="rounded-xl text-xs font-bold cursor-pointer"
                  >
                    الرجوع للمراجعة
                  </Button>
                  <Button
                    type="button"
                    onClick={() => void submitQuiz(false, true)}
                    className="rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black cursor-pointer"
                  >
                    تسليم وتصحيح الآن 🏁
                  </Button>
                </div>
              </div>
            </div>
          );
        })()}
        {student && (
          <IncompleteProfileModal
            student={student}
            onStudentUpdated={(updatedStudent) => setStudent(updatedStudent)}
          />
        )}
        {student && student.status === "approved" && (
          <MandatoryAvatarModal
            student={student}
            onAvatarUploaded={(avatarUrl) =>
              setStudent((prev) => (prev ? { ...prev, avatarUrl } : prev))
            }
          />
        )}
        {student && student.status === "approved" && (
          <DailyCheckInModal
            student={student}
            enabled={Boolean(
              student.avatarUrl &&
                student.avatarUrl.trim() &&
                student.avatarUrl !== "null" &&
                !activeQuiz
            )}
          />
        )}
        {student &&
          student.status === "approved" &&
          Boolean(student.avatarUrl && student.avatarUrl.trim() && student.avatarUrl !== "null") &&
          !activeQuiz && (
            <StudentNotificationsModal
              notifications={notifications}
              onMarkOneRead={markNotificationRead}
              onMarkAllRead={markAllNotificationsRead}
              onNavigateTab={(targetTab) => setTab(targetTab as any)}
              onOpenPayment={() => setShowPaymentModal(true)}
            />
          )}
        {student && (
          <MonthlyPaymentReminderModal
            student={student}
            forceOpen={showPaymentModal}
            onCloseForceOpen={() => setShowPaymentModal(false)}
            onReceiptUploaded={() => {
              void loadLearningData();
              api<{ student: Student | null }>("/api/student/me")
                .then((r) => setStudent(r.student))
                .catch(() => {});
            }}
          />
        )}
        <CommandPaletteModal
          isOpen={openCommandPalette}
          onClose={() => setOpenCommandPalette(false)}
          videos={videos}
          quizzes={quizzes}
          files={files}
          onSelectTab={(newTab) => {
            if (newTab === "summaries") setAutoOpenSummaryUpload(true);
            setTab(newTab);
          }}
          onSelectVideo={(videoId) => {
            setInitialVideoId(videoId);
            setTab("lessons");
          }}
          onStartQuiz={(quiz) => {
            startQuiz(quiz);
          }}
        />
        {showQuizReauthModal && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-in fade-in duration-200">
            <div className="w-full max-w-md bg-[#0B1528] border border-amber-500/40 rounded-3xl p-6 shadow-2xl text-white space-y-4 text-center">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-500/20 text-amber-400 flex items-center justify-center text-2xl font-black">
                <KeyRound className="h-7 w-7 text-amber-400" />
              </div>
              <h3 className="text-xl font-black text-amber-400">
                تأكيد كود الدخول لتسليم الاختبار
              </h3>
              <p className="text-slate-300 text-sm leading-relaxed">
                متقلقش، إجاباتك كلها محفوظة ومضاعش حاجة! النت فصل لحظة، اكتب كود الدخول بتاعك عشان نحفظ درجتك على طول:
              </p>
              <div className="space-y-2">
                <input
                  type="text"
                  value={reauthCode}
                  onChange={(e) => {
                    setReauthCode(e.target.value.toUpperCase().trim());
                    setReauthError("");
                  }}
                  placeholder="أدخل كود الدخول (مثال: HTVXJF)"
                  className="w-full text-center text-xl font-mono font-black tracking-widest bg-slate-900 border border-slate-700 rounded-2xl py-3 px-4 text-amber-300 focus:outline-none focus:border-amber-500"
                  autoFocus
                />
                {reauthError && <p className="text-red-400 text-xs font-bold">{reauthError}</p>}
              </div>
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  disabled={reauthLoading || !reauthCode.trim()}
                  onClick={async () => {
                    setReauthLoading(true);
                    setReauthError("");
                    try {
                      const deviceId = localStorage.getItem("dr_mahmoud_device_id") || "";
                      const res = await api<{ student: Student; token?: string }>("/api/student/login", {
                        method: "POST",
                        body: JSON.stringify({ accessCode: reauthCode.trim().toUpperCase(), deviceId }),
                      });
                      if (res.token) {
                        localStorage.setItem("dr_mahmoud_student_token", res.token);
                      }
                      localStorage.setItem("dr_mahmoud_student_code", reauthCode.trim().toUpperCase());
                      setStudent(res.student);
                      setShowQuizReauthModal(false);
                      toast({ title: "تم تجديد الجلسة بنجاح ✅", description: "جاري تسليم وتصحيح الاختبار الآن..." });
                      setTimeout(() => {
                        void submitQuizRef.current(false, true);
                      }, 300);
                    } catch (loginErr) {
                      setReauthError((loginErr as Error).message || "كود الدخول غير صحيح");
                    } finally {
                      setReauthLoading(false);
                    }
                  }}
                  className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-black py-3 px-4 rounded-2xl shadow-lg transition active:scale-95 disabled:opacity-50 cursor-pointer"
                >
                  {reauthLoading ? "جاري التحقق والتسليم..." : "تأكيد الكود وتسليم الاختبار 🚀"}
                </button>
              </div>
            </div>
          </div>
        )}
      </AnimatePresence>

      {/* إيدو — AI Tech Companion (auto-hides during quizzes, exams, live games, or modals) */}
      <EduCompanion
        key={student.id}
        slot={eduSlot}
        onOpenCoach={openEduCoach}
        studentName={student.name}
        activeTab={tab}
        unresolvedMistakesCount={isUnpaid ? 0 : unresolvedMistakesCount}
        isHidden={Boolean(
          isUnpaid ||
          activeQuiz ||
          showPaymentModal ||
          showNotifications ||
          showQuizReauthModal ||
          showReviewModal ||
          linkedPreviewFile ||
          sidebarOpen,
        )}
        onNavigateTab={(target) => setTab(target as PlatformTab)}
        onOpenEduDrill={(lessonKey) => {
          setEduDrillKey(lessonKey);
          setTab("edu");
        }}
        onOpenKholasaLesson={(unit, lesson) => {
          setKholasaTarget({ unit, lesson });
          setTab("kholasa");
        }}
      />

      <PlatformReviewModal
        open={showReviewModal}
        onClose={() => setShowReviewModal(false)}
        defaultName={student.name}
        defaultRole="student"
      />
    </main>
  );
}
