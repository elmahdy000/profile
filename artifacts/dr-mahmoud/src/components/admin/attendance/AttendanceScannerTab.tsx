import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import jsQR from "jsqr";
import {
  Camera,
  CameraOff,
  QrCode,
  CheckCircle2,
  XCircle,
  Clock,
  Search,
  Filter,
  Users,
  UserCheck,
  UserX,
  AlertTriangle,
  RotateCcw,
  RefreshCw,
  Bell,
  Send,
  Printer,
  Sparkles,
  Phone,
  Calendar,
  Layers,
  MapPin,
  Volume2,
  VolumeX,
  FileSpreadsheet,
  Building2,
  ShieldCheck,
  Wifi,
  WifiOff,
  Download,
  Copy,
  ExternalLink,
  Settings,
  Link2,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { OFFICIAL_CENTERS, OFFICIAL_SLOTS, normalizeSlotName, normalizeCenterName } from "../learning/StudentDrawer";
import { defaultOfflineCenters } from "../settings/CentersTab";
import { MonthlyCenterAttendanceTab } from "./MonthlyCenterAttendanceTab";
import {
  cacheStudentRoster,
  findStudentOffline,
  queueOfflineScan,
  getPendingOfflineCount,
  syncOfflineAttendance,
  EVENT_ATTENDANCE_QUEUE_CHANGED,
} from "@/lib/offlineAttendance";

export interface GroupBreakdownItem {
  centerName: string;
  appointmentSlot: string;
  totalEnrolled: number;
  presentCount: number;
  absentCount: number;
  lateCount: number;
  unmarkedCount: number;
  makeupCount: number;
  attendanceRate: number;
}

interface AttendanceRecord {
  id: number;
  studentId: number;
  name: string;
  phone: string;
  accessCode: string;
  grade: string;
  center: string | null;
  appointmentSlot?: string | null;
  enrolledSlot?: string | null;
  enrolledCenter?: string | null;
  isCrossGroup?: boolean;
  isCrossCenter?: boolean;
  learningMode: string;
  parentPhone: string | null;
  attendanceId: number | null;
  date: string;
  status: "present" | "absent" | "late" | "unmarked";
  checkInTime: string | null;
  notes: string | null;
  parentNotified: boolean;
  parentName: string | null;
  parentAccountPhone: string | null;
  hasParentAccount: boolean;
}

interface AttendanceStats {
  totalStudents: number;
  presentCount: number;
  absentCount: number;
  lateCount: number;
  unmarkedCount: number;
  attendanceRate: number;
}

interface LastScannedStudent {
  studentId?: number;
  name: string;
  phone: string;
  accessCode: string;
  grade: string;
  center?: string | null;
  appointmentSlot?: string | null;
  enrolledSlot?: string | null;
  enrolledCenter?: string | null;
  isCrossGroup?: boolean;
  checkInTime: string;
  status: "present" | "late";
  paymentStatus?: string | null;
  parentNotified: boolean;
  hasParentAccount?: boolean;
  parentName?: string | null;
  parentPhone?: string | null;
  notes?: string | null;
}

function playScanSound(type: "success" | "warning" | "error" = "success") {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (type === "success") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(1320, ctx.currentTime + 0.1);
      gain.gain.setValueAtTime(0.25, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.15);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.15);
    } else if (type === "warning") {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(440, ctx.currentTime);
      osc.frequency.setValueAtTime(330, ctx.currentTime + 0.1);
      gain.gain.setValueAtTime(0.25, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.2);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.2);
    } else {
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(220, ctx.currentTime);
      gain.gain.setValueAtTime(0.3, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.25);
    }
  } catch {
    // Ignore audio permission or restriction issues
  }
}

function triggerHaptic() {
  try {
    if (typeof navigator !== "undefined" && navigator.vibrate) {
      navigator.vibrate([60, 40, 60]);
    }
  } catch {
    // Ignore haptics issues
  }
}

export function AttendanceScannerTab({ role = "subadmin" }: { role?: "superadmin" | "subadmin" }) {
  const { toast } = useToast();

  // Mode: default directly to "scanner" for fastest door workflow
  const [activeTab, setActiveTab] = useState<"scanner" | "sheet" | "monthly_centers">("scanner");

  // Date Selection (defaults to Africa/Cairo today YYYY-MM-DD)
  const todayStr = useMemo(() => {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Africa/Cairo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  }, []);
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);

  // Camera & Scanner State
  const [isCameraActive, setIsCameraActive] = useState<boolean>(false);
  const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isContinuousMode, setIsContinuousMode] = useState<boolean>(true);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [scanStatus, setScanStatus] = useState<"present" | "late">("present");
  const [isProcessingScan, setIsProcessingScan] = useState<boolean>(false);
  const [undoingScan, setUndoingScan] = useState<boolean>(false);
  const [manualInput, setManualInput] = useState<string>("");
  const [lastScanned, setLastScanned] = useState<LastScannedStudent | null>(null);
  const [recentScans, setRecentScans] = useState<LastScannedStudent[]>([]);

  // Active Session Selection for Scanner (only persisted for the SAME Cairo day so yesterday's center never leaks into today's scans)
  const [selectedCenter, setSelectedCenter] = useState<string>(() => {
    if (typeof window !== "undefined") {
      const savedDate = window.localStorage.getItem("dr_mahmoud_att_session_date");
      if (savedDate === todayStr) {
        return window.localStorage.getItem("dr_mahmoud_att_center") || "all";
      }
    }
    return "all";
  });
  const [selectedSlot, setSelectedSlot] = useState<string>(() => {
    if (typeof window !== "undefined") {
      const savedDate = window.localStorage.getItem("dr_mahmoud_att_session_date");
      if (savedDate === todayStr) {
        return window.localStorage.getItem("dr_mahmoud_att_slot") || "all";
      }
    }
    return "all";
  });

  useEffect(() => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem("dr_mahmoud_att_session_date", todayStr);
      window.localStorage.setItem("dr_mahmoud_att_center", selectedCenter);
    }
  }, [selectedCenter, todayStr]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem("dr_mahmoud_att_session_date", todayStr);
      window.localStorage.setItem("dr_mahmoud_att_slot", selectedSlot);
    }
  }, [selectedSlot, todayStr]);

  // Offline & Synchronization State
  const [isOnline, setIsOnline] = useState<boolean>(typeof navigator !== "undefined" ? navigator.onLine : true);
  const [pendingOfflineCount, setPendingOfflineCount] = useState<number>(0);
  const [isSyncingOffline, setIsSyncingOffline] = useState<boolean>(false);

  // Daily Sheet State
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [groupBreakdown, setGroupBreakdown] = useState<GroupBreakdownItem[]>([]);
  const [stats, setStats] = useState<AttendanceStats>({
    totalStudents: 0,
    presentCount: 0,
    absentCount: 0,
    lateCount: 0,
    unmarkedCount: 0,
    attendanceRate: 0,
  });
  const [isLoadingRecords, setIsLoadingRecords] = useState<boolean>(false);

  // Filter & Search State for Daily Sheet
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [gradeFilter, setGradeFilter] = useState<string>("all");
  const [centerFilter, setCenterFilter] = useState<string>("all");
  const [slotFilter, setSlotFilter] = useState<string>("all");

  // Google Apps Script Webhook Integration State
  const [sheetWebhookUrl, setSheetWebhookUrl] = useState<string>("");
  const [sheetSecretToken, setSheetSecretToken] = useState<string>("");
  const [hasSheetSecret, setHasSheetSecret] = useState<boolean>(false);
  const [sheetAutoSync, setSheetAutoSync] = useState<boolean>(true);
  const [sheetLastSyncedAt, setSheetLastSyncedAt] = useState<string | null>(null);
  const [sheetLastSyncStatus, setSheetLastSyncStatus] = useState<string | null>(null);
  const [appsScriptCode, setAppsScriptCode] = useState<string>("");
  const [showSheetSetupModal, setShowSheetSetupModal] = useState<boolean>(false);
  const [isLoadingSheetConfig, setIsLoadingSheetConfig] = useState<boolean>(false);
  const [isSavingSheetConfig, setIsSavingSheetConfig] = useState<boolean>(false);
  const [isTestingSheetConfig, setIsTestingSheetConfig] = useState<boolean>(false);
  const [isSyncingSheet, setIsSyncingSheet] = useState<boolean>(false);
  const [copiedAppsScript, setCopiedAppsScript] = useState<boolean>(false);

  // Refs for video & canvas loop
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const lastScannedCodeRef = useRef<{ code: string; time: number } | null>(null);

  const loadGoogleSheetConfig = useCallback(async () => {
    setIsLoadingSheetConfig(true);
    try {
      const res = await fetch("/api/admin/attendance/google-sheet-config", {
        credentials: "include",
      });
      if (!res.ok) return;
      const data = await res.json();
      setSheetWebhookUrl(data.webhookUrl || "");
      setHasSheetSecret(Boolean(data.hasSecret));
      setSheetAutoSync(data.autoSyncOnScan !== false);
      setSheetLastSyncedAt(data.lastSyncedAt || null);
      setSheetLastSyncStatus(data.lastSyncStatus || null);
      if (data.appsScriptCode) {
        setAppsScriptCode(data.appsScriptCode);
      }
    } catch {
      // Ignore offline/network errors on initial config load
    } finally {
      setIsLoadingSheetConfig(false);
    }
  }, []);

  useEffect(() => {
    void loadGoogleSheetConfig();
  }, [loadGoogleSheetConfig]);

  const handleSaveSheetConfig = async () => {
    setIsSavingSheetConfig(true);
    try {
      const res = await fetch("/api/admin/attendance/google-sheet-config", {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          webhookUrl: sheetWebhookUrl.trim(),
          ...(sheetSecretToken.trim() ? { secretToken: sheetSecretToken.trim() } : {}),
          autoSyncOnScan: sheetAutoSync,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "تعذر حفظ إعدادات ربط Google Sheet");
      }
      setSheetWebhookUrl(data.webhookUrl || "");
      setSheetAutoSync(data.autoSyncOnScan !== false);
      if (sheetSecretToken.trim()) {
        setHasSheetSecret(true);
        setSheetSecretToken("");
      }
      toast({
        title: "تم حفظ ربط Google Sheet بنجاح ✅",
        description: data.webhookUrl
          ? data.autoSyncOnScan
            ? "سيتم ترحيل كل طالب يتم مسحه بالباركود تلقائياً إلى الشيت فوراً."
            : "تم حفظ الرابط بنجاح (المزامنة التلقائية متوقفة، يمكنك الترحيل يدوياً بالضغط على زر المزامنة)."
          : "تم مسح رابط المزامنة.",
      });
    } catch (err: any) {
      toast({
        variant: "destructive",
        title: "خطأ في حفظ الإعدادات",
        description: err.message,
      });
    } finally {
      setIsSavingSheetConfig(false);
    }
  };

  const handleTestSheetConfig = async () => {
    if (!sheetWebhookUrl.trim()) {
      toast({
        variant: "destructive",
        title: "أدخل رابط Web App أولاً",
        description: "قم بلصق رابط النشر (https://script.google.com/macros/s/.../exec) ثم اضغط اختبار.",
      });
      return;
    }
    setIsTestingSheetConfig(true);
    try {
      const res = await fetch("/api/admin/attendance/google-sheet-test", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ webhookUrl: sheetWebhookUrl.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "فشل اختبار الاتصال مع Google Apps Script");
      }
      toast({
        title: "تم الاتصال بـ Google Sheet بنجاح 🟢",
        description: data.message || "الـ Webhook يعمل بشكل سليم وتم إرسال صف تجريبي.",
      });
    } catch (err: any) {
      toast({
        variant: "destructive",
        title: "تعذر الاتصال بـ Google Sheet",
        description: err.message,
      });
    } finally {
      setIsTestingSheetConfig(false);
    }
  };

  const handleSyncToGoogleSheetWebhook = async (
    targetRecords: Array<Record<string, any>>,
    sheetLabel?: string,
  ) => {
    if (!sheetWebhookUrl.trim()) {
      setShowSheetSetupModal(true);
      toast({
        title: "إعداد ربط Google Sheet مطلوب ⚙️",
        description: "انسخ كود Apps Script وضع رابط النشر لمرة واحدة فقط، وبعدها يتم الترحيل بضغطة زر وتلقائياً مع كل Scan.",
      });
      return;
    }

    setIsSyncingSheet(true);
    try {
      const scopeCenter = sheetLabel && sheetLabel !== "all" ? sheetLabel : selectedDate;
      const sheetTitle = `${selectedDate}${sheetLabel && sheetLabel !== "all" ? ` - ${sheetLabel}` : ""}`;
      const res = await fetch("/api/admin/attendance/sync-google-sheet", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date: selectedDate,
          sheetTitle: scopeCenter === selectedDate ? selectedDate : sheetTitle,
          rows: targetRecords.length > 0 ? targetRecords : undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "فشل إرسال البيانات إلى Google Sheet");
      }
      const nowIso = new Date().toISOString();
      setSheetLastSyncedAt(nowIso);
      setSheetLastSyncStatus(`ok (${data.syncedCount || 0})`);
      toast({
        title: "تم الترحيل إلى Google Sheet بنجاح 📊✅",
        description: `تمت مزامنة ${data.syncedCount || 0} سجل في ورقة (${data.sheetTitle || sheetTitle}) بدون تكرار.`,
      });
    } catch (err: any) {
      toast({
        variant: "destructive",
        title: "تعذر الترحيل إلى Google Sheet",
        description: err.message,
      });
    } finally {
      setIsSyncingSheet(false);
    }
  };

  const handleCopyAppsScriptCode = async () => {
    if (!appsScriptCode) return;
    try {
      await navigator.clipboard.writeText(appsScriptCode);
      setCopiedAppsScript(true);
      setTimeout(() => setCopiedAppsScript(false), 2500);
      toast({
        title: "تم نسخ كود Google Apps Script ✅",
        description: "الصقه الآن في Extensions → Apps Script داخل ملف Google Sheets ثم انشره كـ Web App.",
      });
    } catch {
      toast({
        variant: "destructive",
        title: "تعذر النسخ التلقائي",
        description: "حدد الكود من المربع وانسخه يدوياً.",
      });
    }
  };

  // Available grades for dropdown filters
  const availableGrades = useMemo(() => {
    const set = new Set<string>();
    records.forEach((r) => {
      if (r.grade) set.add(r.grade);
    });
    return Array.from(set);
  }, [records]);

  // Available centers (Official + Registered)
  const availableCenters = useMemo(() => {
    const set = new Set<string>();
    OFFICIAL_CENTERS.forEach((c) => set.add(c.name));
    set.add("سنتر الحناوي - لغات");
    records.forEach((r) => {
      if (r.center) set.add(normalizeCenterName(r.center));
    });
    groupBreakdown.forEach((g) => {
      if (g.centerName && g.centerName !== "بدون سنتر محدد") set.add(normalizeCenterName(g.centerName));
    });
    return Array.from(set);
  }, [records, groupBreakdown]);

  // Available appointment slots dynamically filtered by center
  const availableSlots = useMemo(() => {
    const set = new Set<string>();
    if (selectedCenter !== "all") {
      defaultOfflineCenters
        .filter((c) => c.name.includes(selectedCenter) || selectedCenter.includes(c.name))
        .forEach((c) => set.add(`${c.daysStr} (${c.timeStr})`));
      groupBreakdown
        .filter((g) => g.centerName.includes(selectedCenter) || selectedCenter.includes(g.centerName))
        .forEach((g) => {
          if (g.appointmentSlot && g.appointmentSlot !== "بدون موعد محدد") set.add(g.appointmentSlot);
        });
    } else {
      OFFICIAL_SLOTS.forEach((s) => set.add(s));
      groupBreakdown.forEach((g) => {
        if (g.appointmentSlot && g.appointmentSlot !== "بدون موعد محدد") set.add(g.appointmentSlot);
      });
    }
    records.forEach((r) => {
      if (r.appointmentSlot && r.appointmentSlot !== "غير محدد" && r.appointmentSlot !== "بدون موعد محدد") {
        set.add(r.appointmentSlot);
      }
      if (r.enrolledSlot && r.enrolledSlot !== "غير محدد" && r.enrolledSlot !== "بدون موعد محدد") {
        set.add(r.enrolledSlot);
      }
    });
    return Array.from(set);
  }, [selectedCenter, groupBreakdown, records]);

  // Live Attendance Counters for currently selected active group session
  const activeSessionStats = useMemo(() => {
    if (selectedCenter !== "all" || selectedSlot !== "all") {
      const matchingGroups = groupBreakdown.filter((g) => {
        const matchesCenter =
          selectedCenter === "all" ||
          normalizeCenterName(g.centerName) === normalizeCenterName(selectedCenter) ||
          g.centerName.includes(selectedCenter) ||
          selectedCenter.includes(g.centerName);
        const matchesSlot =
          selectedSlot === "all" ||
          normalizeSlotName(g.appointmentSlot) === normalizeSlotName(selectedSlot);
        return matchesCenter && matchesSlot;
      });

      if (matchingGroups.length > 0) {
        let enrolled = 0;
        let present = 0;
        let absent = 0;
        let late = 0;
        let unmarked = 0;
        let makeup = 0;
        matchingGroups.forEach((g) => {
          enrolled += g.totalEnrolled;
          present += g.presentCount;
          absent += g.absentCount;
          late += g.lateCount;
          unmarked += g.unmarkedCount;
          makeup += g.makeupCount;
        });
        const rate = enrolled > 0 ? Math.round(((present + late) / enrolled) * 100) : (present > 0 ? 100 : 0);
        return { enrolled, present, absent, late, unmarked, makeup, rate, isFiltered: true };
      }
    }

    return {
      enrolled: stats.totalStudents,
      present: stats.presentCount,
      absent: stats.absentCount,
      late: stats.lateCount,
      unmarked: stats.unmarkedCount,
      makeup: 0,
      rate: stats.attendanceRate,
      isFiltered: false,
    };
  }, [selectedCenter, selectedSlot, groupBreakdown, stats]);

  // Live Cairo Time display
  const [currentCairoTime, setCurrentCairoTime] = useState<string>(() => {
    try {
      return new Intl.DateTimeFormat("ar-EG", {
        timeZone: "Africa/Cairo",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
      }).format(new Date());
    } catch {
      return "الآن";
    }
  });

  useEffect(() => {
    const timer = setInterval(() => {
      try {
        setCurrentCairoTime(
          new Intl.DateTimeFormat("ar-EG", {
            timeZone: "Africa/Cairo",
            hour: "2-digit",
            minute: "2-digit",
            hour12: true,
          }).format(new Date())
        );
      } catch {}
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  // Finish Attendance Session & Switch to Center Sheet
  const handleFinishAttendanceSession = () => {
    // 1. Stop camera feed
    stopCamera();

    // 2. Filter sheet by the center that was being scanned and clear stale filters so no scanned student is hidden
    setStatusFilter("all");
    setGradeFilter("all");
    setSearchQuery("");
    if (selectedCenter && selectedCenter !== "all") {
      setCenterFilter(selectedCenter);
    }
    if (selectedSlot && selectedSlot !== "all") {
      setSlotFilter(selectedSlot);
    }

    // 3. Switch view directly to the Center Attendance Sheet
    setActiveTab("sheet");

    // 4. Silently refresh records
    void loadDailySheet(selectedDate);

    // 5. Friendly notification
    toast({
      title: "تم إنهاء جلسة الحضور بنجاح 🏁",
      description: `تم نقلك إلى شيت سنتر (${selectedCenter !== "all" ? selectedCenter : "جميع السناتر"}) ليوم ${selectedDate}. تم تسجيل ${activeSessionStats.present} طالب من إجمالي ${activeSessionStats.enrolled}.`,
    });
  };

  // Update offline pending count
  const updateQueueCount = useCallback(async () => {
    try {
      const count = await getPendingOfflineCount();
      setPendingOfflineCount(count);
    } catch {
      // Ignore
    }
  }, []);

  // Load Daily Attendance Sheet
  const loadDailySheet = useCallback(async (date: string) => {
    setIsLoadingRecords(true);
    try {
      const res = await fetch(`/api/admin/attendance/daily?date=${encodeURIComponent(date)}`, {
        credentials: "include",
      });
      if (!res.ok) {
        throw new Error("فشل في تحميل يومية الحضور والغياب");
      }
      const data = await res.json();
      setRecords(data.records || []);
      setGroupBreakdown(data.groupBreakdown || []);
      setStats(data.stats || data.summary || {
        totalStudents: 0,
        presentCount: 0,
        absentCount: 0,
        lateCount: 0,
        unmarkedCount: 0,
        attendanceRate: 0,
      });

      // Cache student roster locally in IndexedDB / localStorage for offline identification!
      if (data.records && Array.isArray(data.records) && data.records.length > 0) {
        void cacheStudentRoster(data.records);
      }
    } catch (err: any) {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        console.warn("Offline: Using currently cached attendance data.");
      } else {
        toast({
          variant: "destructive",
          title: "خطأ في تحميل البيانات",
          description: err.message,
        });
      }
    } finally {
      setIsLoadingRecords(false);
    }
  }, [toast]);

  // Sync offline queued scans
  const handleManualSync = useCallback(async () => {
    if (isSyncingOffline) return;
    setIsSyncingOffline(true);
    try {
      const res = await syncOfflineAttendance();
      if (res.syncedCount > 0) {
        toast({
          title: "تمت المزامنة بنجاح 🔄",
          description: `تم حفظ ومزامنة ${res.syncedCount} عملية حضور أوفلاين بنجاح مع السيرفر.`,
        });
        void loadDailySheet(selectedDate);
      } else if (res.failedCount > 0) {
        toast({
          variant: "destructive",
          title: "تعذر إكمال بعض عمليات المزامنة",
          description: `فشلت مزامنة ${res.failedCount} عملية. تأكد من استقرار الإنترنت.`,
        });
      } else {
        toast({
          title: "جميع السجلات متزامنة 🟢",
          description: "لا توجد تسجيلات حضور أوفلاين معلقة حالياً.",
        });
      }
    } catch (err: any) {
      toast({
        variant: "destructive",
        title: "خطأ أثناء المزامنة",
        description: err.message,
      });
    } finally {
      setIsSyncingOffline(false);
      void updateQueueCount();
    }
  }, [isSyncingOffline, selectedDate, loadDailySheet, toast, updateQueueCount]);

  // Network & Queue Change Listeners
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      void handleManualSync();
    };
    const handleOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    window.addEventListener(EVENT_ATTENDANCE_QUEUE_CHANGED, updateQueueCount);

    void updateQueueCount();

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener(EVENT_ATTENDANCE_QUEUE_CHANGED, updateQueueCount);
    };
  }, [handleManualSync, updateQueueCount]);

  useEffect(() => {
    void loadDailySheet(selectedDate);
  }, [selectedDate, loadDailySheet]);

  // Offline Attendance Scan Fallback Handler
  const executeOfflineScan = useCallback(async (code: string) => {
    // 1. Look up student from offline cached roster
    const cachedStudent = await findStudentOffline(code);

    const nowCairo = new Intl.DateTimeFormat("ar-EG", {
      timeZone: "Africa/Cairo",
      hour: "numeric",
      minute: "numeric",
      hour12: true,
    }).format(new Date());

    const studentName = cachedStudent?.name || `طالب (كود: ${code})`;
    const studentGrade = cachedStudent?.grade || "";
    const activeCenter = (selectedCenter && selectedCenter !== "all") ? selectedCenter : (cachedStudent?.center || "السنتر الرئيسي");
    const activeSlot = (selectedSlot && selectedSlot !== "all") ? selectedSlot : (cachedStudent?.appointmentSlot || null);

    // 2. Queue the scan offline (preserving selected present/late status)
    await queueOfflineScan({
      qrCode: code,
      date: selectedDate,
      centerName: activeCenter,
      appointmentSlot: activeSlot || undefined,
      status: scanStatus,
      notes: "تسجيل أوفلاين (في انتظار المزامنة)",
      notifyParent: true,
      scannedAt: new Date().toISOString(),
      studentInfo: cachedStudent || undefined,
    });

    // 3. Audio & Haptic feedback
    if (soundEnabled) playScanSound("success");
    triggerHaptic();

    // 4. Toast notification
    toast({
      title: "تم تسجيل الحضور محلياً (أوفلاين) 📴",
      description: cachedStudent
        ? `${studentName} (${studentGrade || "حضور سنتر"}) - سيتم المزامنة تلقائياً عند توفر النت`
        : `تم حفظ الكود [${code}] محلياً - سيتم المزامنة تلقائياً عند توفر النت`,
    });

    // 5. Update last scanned card
    const scannedItem: LastScannedStudent = {
      name: studentName,
      phone: cachedStudent?.phone || "",
      accessCode: cachedStudent?.accessCode || code,
      grade: studentGrade,
      center: activeCenter,
      appointmentSlot: activeSlot,
      enrolledSlot: cachedStudent?.enrolledSlot,
      enrolledCenter: cachedStudent?.enrolledCenter,
      isCrossGroup: false,
      checkInTime: nowCairo,
      status: scanStatus,
      parentNotified: false,
      parentName: cachedStudent?.parentName,
      parentPhone: cachedStudent?.parentPhone,
      notes: "أوفلاين - في انتظار المزامنة",
    };

    setLastScanned(scannedItem);
    setRecentScans((prev) => [
      scannedItem,
      ...prev.filter((p) => p.accessCode !== scannedItem.accessCode).slice(0, 9),
    ]);

    // 6. Update in-memory daily sheet records table immediately (append if not already loaded)
    setRecords((prev) => {
      let found = false;
      const updated = prev.map((r) => {
        const isMatch = cachedStudent?.studentId
          ? r.studentId === cachedStudent.studentId
          : r.accessCode === code || r.phone === code;
        if (isMatch) {
          found = true;
          return {
            ...r,
            status: scanStatus,
            checkInTime: nowCairo,
            notes: "أوفلاين - معلق للمزامنة",
          };
        }
        return r;
      });
      if (!found && cachedStudent?.studentId) {
        return [
          {
            id: cachedStudent.studentId,
            studentId: cachedStudent.studentId,
            name: studentName,
            phone: cachedStudent.phone || "",
            accessCode: cachedStudent.accessCode || code,
            grade: studentGrade,
            center: activeCenter,
            appointmentSlot: activeSlot,
            enrolledCenter: cachedStudent.enrolledCenter || activeCenter,
            enrolledSlot: cachedStudent.enrolledSlot || activeSlot,
            isCrossGroup: false,
            isCrossCenter: false,
            learningMode: "offline",
            parentPhone: cachedStudent.parentPhone || null,
            attendanceId: null,
            date: selectedDate,
            status: scanStatus,
            checkInTime: nowCairo,
            notes: "أوفلاين - معلق للمزامنة",
            parentNotified: false,
            parentName: cachedStudent.parentName || null,
            parentAccountPhone: cachedStudent.parentPhone || null,
            hasParentAccount: Boolean(cachedStudent.parentName || cachedStudent.parentPhone),
          },
          ...updated,
        ];
      }
      return updated;
    });

    // 7. Update active statistics
    setStats((prev) => ({
      ...prev,
      presentCount: prev.presentCount + (scanStatus === "present" ? 1 : 0),
      lateCount: prev.lateCount + (scanStatus === "late" ? 1 : 0),
      unmarkedCount: Math.max(0, prev.unmarkedCount - 1),
      attendanceRate: prev.totalStudents > 0
        ? Math.round(((prev.presentCount + prev.lateCount + 1) / prev.totalStudents) * 100)
        : 100,
    }));
  }, [selectedCenter, selectedSlot, selectedDate, scanStatus, soundEnabled, toast]);

  // Handle Scanning / Submitting QR code or student identifier
  const handleProcessCode = useCallback(async (rawCode: string) => {
    const code = rawCode.trim();
    if (!code) return;

    // Cooldown check for the same code (prevent duplicate trigger within 3.5 seconds)
    const now = Date.now();
    if (
      lastScannedCodeRef.current &&
      lastScannedCodeRef.current.code === code &&
      now - lastScannedCodeRef.current.time < 3500
    ) {
      return;
    }
    lastScannedCodeRef.current = { code, time: now };

    setIsProcessingScan(true);

    try {
      // 1. If device is explicitly offline, proceed directly to offline vault
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        await executeOfflineScan(code);
        return;
      }

      const res = await fetch("/api/admin/attendance/scan", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          qrCode: code,
          date: selectedDate,
          status: scanStatus,
          centerName: selectedCenter !== "all" ? selectedCenter : undefined,
          appointmentSlot: selectedSlot !== "all" ? selectedSlot : undefined,
          notifyParent: true,
        }),
      });

      // If server responded with 5xx bad gateway / service unavailable, fall back to offline queue
      if (!res.ok && res.status >= 500) {
        console.warn("Server temporarily unavailable (status " + res.status + "), saving scan offline...");
        await executeOfflineScan(code);
        return;
      }

      const data = await res.json();

      if (!res.ok) {
        if (soundEnabled) playScanSound("error");
        toast({
          variant: "destructive",
          title: "تعذر تسجيل الحضور",
          description: data.error || "كود الطالب غير صحيح أو غير موجود",
        });
        return;
      }

      if (data.alreadyRecorded || data.alreadyMarked) {
        if (soundEnabled) playScanSound("warning");
        toast({
          title: "تم التسجيل مسبقاً ⚠️",
          description: `الطالب ${data.student?.name} مسجل حضور بالفعل اليوم الساعة ${data.attendance?.checkInTime}`,
        });
      } else if (data.isCrossGroup) {
        if (soundEnabled) playScanSound("warning");
        triggerHaptic();
        toast({
          title: "حصة تعويضية / مجموعة مختلفة 🔄",
          description: `الطالب (${data.student?.name}) موعده الأصلي: [${data.enrolledSlot}] - تم تسجيل حضوره في هذه المجموعة (${data.activeSlot})`,
        });
      } else {
        if (soundEnabled) playScanSound("success");
        triggerHaptic();
        toast({
          title: "تم تسجيل الحضور بنجاح 🟢",
          description: `${data.student?.name} - ${data.student?.grade || ""}`,
        });
      }

      const scannedItem: LastScannedStudent = {
        studentId: data.student.id,
        name: data.student.name,
        phone: data.student.phone,
        accessCode: data.student.accessCode,
        grade: data.student.grade,
        center: data.activeCenter || data.attendance?.centerName || data.student.centerName || data.student.center,
        appointmentSlot: data.activeSlot || data.attendance?.appointmentSlot,
        enrolledSlot: data.enrolledSlot,
        enrolledCenter: data.enrolledCenter,
        isCrossGroup: Boolean(data.isCrossGroup),
        checkInTime: data.attendance?.checkInTime,
        status: data.attendance?.status || scanStatus,
        paymentStatus: data.student.paymentStatus || null,
        parentNotified: Boolean(data.parentNotified),
        hasParentAccount: Boolean(data.hasParentAccount ?? data.parent),
        parentName: data.parent?.name,
        parentPhone: data.parent?.phone,
        notes: data.attendance?.notes,
      };

      setLastScanned(scannedItem);
      setRecentScans((prev) => [scannedItem, ...prev.filter((p) => p.accessCode !== scannedItem.accessCode).slice(0, 9)]);

      // Silently refresh the daily sheet
      void loadDailySheet(selectedDate);
    } catch (err: any) {
      // If network fails (Failed to fetch, connection dropped), safely fall back to offline storage
      console.warn("Network error during attendance scan, saving offline:", err);
      try {
        await executeOfflineScan(code);
      } catch (offlineErr: any) {
        if (soundEnabled) playScanSound("error");
        toast({
          variant: "destructive",
          title: "خطأ في تسجيل الحضور",
          description: offlineErr.message || err.message,
        });
      }
    } finally {
      setIsProcessingScan(false);
      setManualInput("");
    }
  }, [selectedDate, selectedCenter, selectedSlot, scanStatus, soundEnabled, toast, loadDailySheet, executeOfflineScan]);

  // Undo last scanned student (accidental scan)
  const handleUndoLastScan = async () => {
    if (!lastScanned?.studentId || undoingScan) return;
    setUndoingScan(true);
    try {
      const res = await fetch(
        `/api/admin/attendance/${lastScanned.studentId}?date=${encodeURIComponent(selectedDate)}`,
        { method: "DELETE", credentials: "include" }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "تعذر التراجع عن التسجيل");
      toast({
        title: "تم التراجع عن تسجيل الحضور ↩️",
        description: `تم إلغاء حضور (${lastScanned.name}) ليوم ${selectedDate}.`,
      });
      setRecentScans((prev) => prev.filter((p) => p.accessCode !== lastScanned.accessCode));
      setLastScanned(null);
      void loadDailySheet(selectedDate);
    } catch (err: any) {
      toast({ variant: "destructive", title: "خطأ", description: err.message });
    } finally {
      setUndoingScan(false);
    }
  };

  // Instant autocomplete suggestions for manual search (name, phone, last 4 digits, or code)
  const manualSuggestions = useMemo(() => {
    const q = manualInput.trim().toLowerCase();
    if (q.length < 2) return [];
    return records
      .filter(
        (r) =>
          r.name?.toLowerCase().includes(q) ||
          r.phone?.includes(q) ||
          r.accessCode?.toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [manualInput, records]);

  // Start Camera Feed
  const startCamera = useCallback(async () => {
    setCameraError(null);
    try {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }

      const constraints: MediaStreamConstraints = {
        video: {
          facingMode: facingMode,
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      };

      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.setAttribute("playsinline", "true");
        await videoRef.current.play();
        setIsCameraActive(true);
      }
    } catch (err: any) {
      console.error("Camera access error:", err);
      setCameraError(
        err.name === "NotAllowedError" || err.name === "PermissionDeniedError"
          ? "تم رفض إذن الوصول للكاميرا. برجاء السماح بالوصول من إعدادات المتصفح."
          : "تعذر تشغيل الكاميرا. تأكد من عدم استخدامها بواسطة تطبيق آخر."
      );
      setIsCameraActive(false);
    }
  }, [facingMode]);

  // Stop Camera Feed
  const stopCamera = useCallback(() => {
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsCameraActive(false);
  }, []);

  // Frame Processing Loop using Native BarcodeDetector (fastest) with jsQR fallback
  useEffect(() => {
    if (!isCameraActive) return;

    let isScanning = true;
    const hasBarcodeDetector = typeof window !== "undefined" && "BarcodeDetector" in window;
    let barcodeDetector: any = null;

    if (hasBarcodeDetector) {
      try {
        barcodeDetector = new (window as any).BarcodeDetector({ formats: ["qr_code"] });
      } catch (e) {
        barcodeDetector = null;
      }
    }

    const scanLoop = async () => {
      if (!isScanning) return;

      const video = videoRef.current;
      const canvas = canvasRef.current;

      if (video && video.readyState === video.HAVE_ENOUGH_DATA && !isProcessingScan) {
        // Fast path 1: Native BarcodeDetector
        if (barcodeDetector) {
          try {
            const barcodes = await barcodeDetector.detect(video);
            if (barcodes && barcodes.length > 0) {
              const rawValue = barcodes[0].rawValue;
              if (rawValue) {
                void handleProcessCode(rawValue);
              }
            }
          } catch (e) {
            // Fallback to canvas jsQR
          }
        } else if (canvas) {
          // Fast path 2: jsQR Canvas analysis
          const ctx = canvas.getContext("2d", { willReadFrequently: true });
          if (ctx) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

            const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const qrCode = jsQR(imageData.data, imageData.width, imageData.height, {
              inversionAttempts: "dontInvert",
            });

            if (qrCode && qrCode.data) {
              void handleProcessCode(qrCode.data);
            }
          }
        }
      }

      if (isScanning) {
        animationFrameRef.current = requestAnimationFrame(scanLoop);
      }
    };

    animationFrameRef.current = requestAnimationFrame(scanLoop);

    return () => {
      isScanning = false;
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, [isCameraActive, isProcessingScan, handleProcessCode]);

  // Clean up camera on unmount or tab change
  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  // Change student status manually from the sheet
  const handleUpdateStatus = async (
    studentId: number,
    newStatus: "present" | "absent" | "late",
    notify = false
  ) => {
    try {
      const res = await fetch("/api/admin/attendance/manual-status", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentId,
          date: selectedDate,
          status: newStatus,
          notifyParent: notify,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "فشل في تحديث حالة الطالب");
      }

      toast({
        title: "تم تحديث الحالة بنجاح",
        description: `تم تعيين حالة الطالب إلى (${
          newStatus === "present" ? "حاضر" : newStatus === "absent" ? "غائب" : "متأخر"
        })${data.parentNotified ? " وإشعار ولي الأمر 📲" : ""}`,
      });

      void loadDailySheet(selectedDate);
    } catch (err: any) {
      toast({
        variant: "destructive",
        title: "خطأ",
        description: err.message,
      });
    }
  };

  // Bulk mark unmarked students as absent (scoped strictly to the active center/slot!)
  const handleBulkMarkAbsent = async () => {
    const effectiveCenter = activeTab === "scanner" ? selectedCenter : centerFilter;
    const effectiveSlot = activeTab === "scanner" ? selectedSlot : slotFilter;

    if (effectiveCenter === "all" && effectiveSlot === "all") {
      toast({
        variant: "destructive",
        title: "اختر السنتر أو المجموعة أولاً",
        description: "لتفادي تسجيل غياب لسناتر أخرى ليس لها حصة اليوم، اختر السنتر والمجموعة أولاً.",
      });
      return;
    }

    const targetUnmarked = activeTab === "scanner" ? activeSessionStats.unmarked : stats.unmarkedCount;
    if (targetUnmarked === 0) {
      toast({ title: "لا يوجد طلاب متبقين لتسجيل غيابهم في هذه المجموعة" });
      return;
    }

    const scopeDesc =
      effectiveSlot !== "all" && effectiveCenter !== "all"
        ? `لمجموعة [${effectiveSlot}] في [${effectiveCenter}]`
        : effectiveSlot !== "all"
        ? `لمجموعة [${effectiveSlot}]`
        : `لسنتر [${effectiveCenter}]`;

    const confirmMsg = `هل تريد تسجيل الغياب للطلاب المتبقين ${scopeDesc} ليوم ${selectedDate}؟`;
    if (!window.confirm(confirmMsg)) return;

    const notifyParents = window.confirm("هل ترغب في إرسال إشعار غياب فوري لأولياء الأمور المسجلين أيضاً؟");

    try {
      const res = await fetch("/api/admin/attendance/bulk-absent", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date: selectedDate,
          grade: gradeFilter !== "all" ? gradeFilter : undefined,
          center: effectiveCenter !== "all" ? effectiveCenter : undefined,
          slot: effectiveSlot !== "all" ? effectiveSlot : undefined,
          notifyParents,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "فشل في تسجيل الغياب الجماعي");
      }

      toast({
        title: "تم تسجيل الغياب الجماعي بنجاح",
        description: `تم تحويل ${data.markedAbsentCount} طالب إلى غائب${
          data.parentsNotifiedCount ? ` وإشعار ${data.parentsNotifiedCount} ولي أمر` : ""
        }`,
      });

      void loadDailySheet(selectedDate);
    } catch (err: any) {
      toast({
        variant: "destructive",
        title: "خطأ",
        description: err.message,
      });
    }
  };

  // Filtered records for the sheet
  const filteredRecords = useMemo(() => {
    return records.filter((r) => {
      // Search
      const query = searchQuery.trim().toLowerCase();
      if (query) {
        const matchesName = r.name?.toLowerCase().includes(query);
        const matchesPhone = r.phone?.includes(query);
        const matchesCode = r.accessCode?.toLowerCase().includes(query);
        const matchesCenter = r.center?.toLowerCase().includes(query);
        const matchesSlot = r.appointmentSlot?.toLowerCase().includes(query);
        if (!matchesName && !matchesPhone && !matchesCode && !matchesCenter && !matchesSlot) {
          return false;
        }
      }

      // Status
      if (statusFilter !== "all" && r.status !== statusFilter) {
        return false;
      }

      // Grade
      if (gradeFilter !== "all" && r.grade !== gradeFilter) {
        return false;
      }

      // Center
      if (centerFilter !== "all") {
        const normFilter = normalizeCenterName(centerFilter);
        const normActual = normalizeCenterName(r.center);
        const normEnrolled = normalizeCenterName(r.enrolledCenter);
        const matchesCenter =
          r.center === centerFilter ||
          r.enrolledCenter === centerFilter ||
          normActual === normFilter ||
          normEnrolled === normFilter ||
          (r.center && r.center.includes(centerFilter)) ||
          (r.enrolledCenter && r.enrolledCenter.includes(centerFilter));
        if (!matchesCenter) {
          return false;
        }
      }

      // Slot
      if (slotFilter !== "all") {
        const targetSlot = normalizeSlotName(slotFilter);
        const slotMatches = normalizeSlotName(r.appointmentSlot) === targetSlot || normalizeSlotName(r.enrolledSlot) === targetSlot;
        if (!slotMatches) return false;
      }

      return true;
    });
  }, [records, searchQuery, statusFilter, gradeFilter, centerFilter, slotFilter]);

  // Export / Print / Google Sheets
  const handlePrintSheet = () => {
    window.print();
  };

  const getActiveScannerScopeRecords = useCallback(() => {
    return records.filter((r) => {
      if (selectedCenter !== "all") {
        const normFilter = normalizeCenterName(selectedCenter);
        const normActual = normalizeCenterName(r.center);
        const normEnrolled = normalizeCenterName(r.enrolledCenter);
        const centerMatch =
          r.center === selectedCenter ||
          r.enrolledCenter === selectedCenter ||
          normActual === normFilter ||
          normEnrolled === normFilter ||
          (r.center && r.center.includes(selectedCenter)) ||
          (r.enrolledCenter && r.enrolledCenter.includes(selectedCenter));
        if (!centerMatch) return false;
      }
      if (selectedSlot !== "all") {
        const targetSlot = normalizeSlotName(selectedSlot);
        const slotMatch =
          normalizeSlotName(r.appointmentSlot) === targetSlot ||
          normalizeSlotName(r.enrolledSlot) === targetSlot;
        if (!slotMatch) return false;
      }
      // In scanner quick-export, prioritize students who scanned or belong to active center
      return selectedCenter !== "all" || selectedSlot !== "all"
        ? r.status === "present" || r.status === "late" || r.status === "absent" || r.status === "unmarked"
        : r.status === "present" || r.status === "late";
    });
  }, [records, selectedCenter, selectedSlot]);

  const exportAttendanceToGoogleSheets = async (
    rowsToExport: AttendanceRecord[],
    mode: "google_sheets" | "csv" | "copy",
    scopeLabel?: string,
  ) => {
    if (!rowsToExport.length) {
      toast({
        variant: "destructive",
        title: "لا توجد بيانات للتصدير",
        description: "قم بمسح كود طالب واحد على الأقل أو اختر سنتر لعرض السجلات.",
      });
      return;
    }

    const statusOrder: Record<string, number> = { present: 0, late: 1, absent: 2, unmarked: 3 };
    const statusLabelAr: Record<string, string> = {
      present: "حاضر",
      late: "متأخر",
      absent: "غائب",
      unmarked: "لم يُسجل",
    };

    const sortedRows = [...rowsToExport].sort((a, b) => {
      const sa = statusOrder[a.status] ?? 9;
      const sb = statusOrder[b.status] ?? 9;
      if (sa !== sb) return sa - sb;
      return (a.name || "").localeCompare(b.name || "", "ar");
    });

    const headers = [
      "م",
      "اسم الطالب",
      "كود الطالب",
      "رقم الهاتف",
      "هاتف ولي الأمر",
      "المرحلة / الصف",
      "السنتر",
      "الموعد / المجموعة",
      "حالة الحضور",
      "وقت الحضور",
      "ملاحظات",
      "التاريخ",
    ];

    const dataRows = sortedRows.map((r, idx) => {
      const noteParts: string[] = [];
      if (r.isCrossGroup && r.enrolledSlot) noteParts.push(`تعويض (الأصل: ${r.enrolledSlot})`);
      if (r.notes) noteParts.push(r.notes);
      return [
        String(idx + 1),
        r.name || "",
        r.accessCode || "",
        r.phone || "",
        r.parentPhone || "",
        r.grade || "",
        r.center || r.enrolledCenter || "أونلاين",
        r.appointmentSlot || r.enrolledSlot || "",
        statusLabelAr[r.status] || r.status,
        r.checkInTime || "",
        noteParts.join(" | "),
        selectedDate,
      ];
    });

    const toTsvCell = (v: string) => String(v ?? "").replace(/[\t\r\n]+/g, " ").trim();
    const toCsvCell = (v: string) => {
      const s = String(v ?? "");
      return `"${s.replace(/"/g, '""')}"`;
    };

    const tsvContent = [headers, ...dataRows].map((row) => row.map(toTsvCell).join("\t")).join("\n");
    const csvContent =
      "\uFEFF" + [headers, ...dataRows].map((row) => row.map(toCsvCell).join(",")).join("\r\n");

    const triggerCsvDownload = () => {
      const cleanLabel = (scopeLabel || "الحضور")
        .replace(/[^\w\u0600-\u06FF-]+/g, "_")
        .replace(/^_+|_+$/g, "");
      const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `attendance_${cleanLabel}_${selectedDate}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    };

    if (mode === "csv") {
      triggerCsvDownload();
      toast({
        title: "تم تحميل ملف الحضور (CSV / Excel) ✅",
        description: `تم تصدير ${sortedRows.length} سجل متوافق مع Google Sheets و Excel.`,
      });
      return;
    }

    let copied = false;
    try {
      await navigator.clipboard.writeText(tsvContent);
      copied = true;
    } catch {
      copied = false;
    }

    if (mode === "copy") {
      if (copied) {
        toast({
          title: "تم نسخ الجدول لـ Google Sheets 📋",
          description: `تم نسخ ${sortedRows.length} طالب — افتح Google Sheets واضغط Ctrl+V للصق الأعمدة فوراً.`,
        });
      } else {
        triggerCsvDownload();
        toast({
          title: "تم تحميل ملف CSV بدلاً من النسخ",
          description: "يمكنك استيراد الملف مباشرة داخل Google Sheets من File → Import.",
        });
      }
      return;
    }

    // google_sheets mode: copy TSV + download CSV backup + open sheets.new
    triggerCsvDownload();
    window.open("https://sheets.new", "_blank", "noopener,noreferrer");
    toast({
      title: "تم فتح Google Sheets وتجهيز البيانات 📊",
      description: copied
        ? `تم نسخ ${sortedRows.length} طالب — في الصفحة الجديدة اضغط Ctrl+V للصق الكشف فوراً (وتم تحميل نسخة CSV).`
        : `تم تحميل ملف CSV لـ ${sortedRows.length} طالب — في Google Sheets اختر File → Import لرفعه فوراً.`,
    });
  };

  return (
    <div className="attendance-scanner-workspace space-y-6 text-[#0F172A]" dir="rtl">
      {/* 1. Header & Quick Controls */}
      <div className="flex flex-col gap-4 border-b border-[#E2E8F0] pb-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-blue-50 text-blue-600 border border-blue-200/60">
              <QrCode className="h-6 w-6" />
            </span>
            <div>
              <h1 className="text-2xl font-black text-[#0F172A]">
                تسجيل الحضور والغياب (QR Scan)
              </h1>
              <p className="text-xs text-[#64748B] mt-0.5">
                مسح فوري سريع لكود الطالب بالكاميرا، تسجيل الحضور، إشعار ولي الأمر، وكشف الغياب اليومي
              </p>
            </div>
          </div>
        </div>

        {/* Date Selector & Mode Switch (hidden in monthly_centers since it has its own calendar strip) */}
        <div className="flex flex-wrap items-center gap-2.5">
          {activeTab !== "monthly_centers" && (
            <div className="flex items-center gap-1.5 bg-white border border-[#E2E8F0] px-3 py-1.5 rounded-xl shadow-xs">
              <Calendar className="h-4 w-4 text-[#64748B]" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="text-xs font-bold text-slate-800 bg-transparent outline-none cursor-pointer"
              />
              {selectedDate !== todayStr && (
                <button
                  type="button"
                  onClick={() => setSelectedDate(todayStr)}
                  className="text-[11px] font-bold text-blue-600 hover:text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md cursor-pointer"
                >
                  اليوم
                </button>
              )}
            </div>
          )}

          {/* Sound Toggle */}
          <button
            type="button"
            onClick={() => setSoundEnabled((prev) => !prev)}
            title={soundEnabled ? "كتم صوت الـ Beep" : "تشغيل صوت الـ Beep"}
            className={`p-2.5 rounded-xl border transition-colors ${
              soundEnabled
                ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                : "bg-slate-100 border-slate-200 text-slate-500"
            }`}
          >
            {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>

          {/* Online / Offline status badge */}
          {isOnline ? (
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs font-bold shadow-xs">
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>متصل</span>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 text-xs font-bold shadow-xs">
              <WifiOff className="h-3.5 w-3.5 text-amber-700 animate-pulse" />
              <span>أوفلاين 📴</span>
            </div>
          )}

          {/* Refresh */}
          <button
            type="button"
            onClick={() => void loadDailySheet(selectedDate)}
            disabled={isLoadingRecords}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#E2E8F0] bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 transition-all shadow-xs disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoadingRecords ? "animate-spin text-blue-600" : ""}`} />
            <span>تحديث</span>
          </button>
        </div>
      </div>

      {/* Offline & Sync Status Banner */}
      {(!isOnline || pendingOfflineCount > 0) && (
        <div
          className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs ${
            !isOnline
              ? "bg-amber-50/90 border-amber-300 text-amber-900"
              : "bg-blue-50/90 border-blue-200 text-blue-900"
          }`}
        >
          <div className="flex items-center gap-3">
            <div
              className={`p-2.5 rounded-xl shrink-0 ${
                !isOnline ? "bg-amber-200/80 text-amber-800" : "bg-blue-200/80 text-blue-800"
              }`}
            >
              {!isOnline ? (
                <WifiOff className="h-5 w-5 animate-pulse" />
              ) : (
                <RefreshCw className={`h-5 w-5 ${isSyncingOffline ? "animate-spin text-blue-600" : ""}`} />
              )}
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h4 className="font-black text-sm">
                  {!isOnline
                    ? "وضع الحضور بدون إنترنت (أوفلاين) 📴"
                    : "تم الاتصال بالإنترنت - توجد سجلات جاهزة للمزامنة 🔄"}
                </h4>
                {pendingOfflineCount > 0 && (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-amber-200/90 text-amber-900 border border-amber-300">
                    {pendingOfflineCount} تسجيلات معلقة
                  </span>
                )}
              </div>
              <p className="text-xs mt-0.5 opacity-90 leading-relaxed">
                {!isOnline
                  ? "يمكنك الاستمرار في مسح كروت الطلاب بالكاميرا أو إدخال الأكواد. يتم التحقق من بيانات الطلاب وتسجيل الحضور محلياً بنجاح، وستتم المزامنة تلقائياً بمجرد عودة الاتصال."
                  : `لديك ${pendingOfflineCount} عملية حضور تم تسجيلها أثناء انقطاع الشبكة. انقر على زر المزامنة لتحديث السيرفر وإشعار أولياء الأمور.`}
              </p>
            </div>
          </div>

          {pendingOfflineCount > 0 && (
            <button
              type="button"
              onClick={() => void handleManualSync()}
              disabled={isSyncingOffline || !isOnline}
              className="flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-95 text-white font-bold text-xs shadow-md transition-all disabled:opacity-50 cursor-pointer shrink-0"
            >
              <RefreshCw className={`h-4 w-4 ${isSyncingOffline ? "animate-spin" : ""}`} />
              <span>{isSyncingOffline ? "جارِ المزامنة..." : `مزامنة الآن (${pendingOfflineCount})`}</span>
            </button>
          )}
        </div>
      )}

      {/* 2. Top Navigation Tabs - Fully Responsive Segmented Bar */}
      <div className="bg-slate-100/80 p-1.5 rounded-2xl border border-slate-200/90 shadow-xs">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar scroll-smooth">
          <button
            type="button"
            onClick={() => setActiveTab("monthly_centers")}
            className={`flex items-center gap-2 py-2.5 px-3.5 rounded-xl text-xs sm:text-sm font-black transition-all shrink-0 whitespace-nowrap cursor-pointer ${
              activeTab === "monthly_centers"
                ? "bg-white text-indigo-700 shadow-sm border border-slate-200/90"
                : "text-slate-600 hover:text-slate-900 hover:bg-white/60 border border-transparent"
            }`}
          >
            <Calendar className={`h-4 w-4 shrink-0 ${activeTab === "monthly_centers" ? "text-indigo-600" : "text-slate-500"}`} />
            <span>دفتر الحضور والسناتر</span>
            <span
              className={`px-2 py-0.5 text-[10px] rounded-full font-bold tracking-tight shrink-0 ${
                activeTab === "monthly_centers"
                  ? "bg-indigo-100 text-indigo-700"
                  : "bg-slate-200/80 text-slate-600"
              }`}
            >
              جديد وشامل
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("scanner")}
            className={`flex items-center gap-2 py-2.5 px-3.5 rounded-xl text-xs sm:text-sm font-black transition-all shrink-0 whitespace-nowrap cursor-pointer ${
              activeTab === "scanner"
                ? "bg-white text-blue-700 shadow-sm border border-slate-200/90"
                : "text-slate-600 hover:text-slate-900 hover:bg-white/60 border border-transparent"
            }`}
          >
            <Camera className={`h-4 w-4 shrink-0 ${activeTab === "scanner" ? "text-blue-600" : "text-slate-500"}`} />
            <span>الماسح السريع (QR Live)</span>
            <span
              className={`px-2 py-0.5 text-[10px] rounded-full font-bold tracking-tight shrink-0 ${
                activeTab === "scanner"
                  ? "bg-blue-100 text-blue-700"
                  : "bg-slate-200/80 text-slate-600"
              }`}
            >
              مباشر بالكاميرا
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("sheet")}
            className={`flex items-center gap-2 py-2.5 px-3.5 rounded-xl text-xs sm:text-sm font-black transition-all shrink-0 whitespace-nowrap cursor-pointer ${
              activeTab === "sheet"
                ? "bg-white text-emerald-700 shadow-sm border border-slate-200/90"
                : "text-slate-600 hover:text-slate-900 hover:bg-white/60 border border-transparent"
            }`}
          >
            <FileSpreadsheet className={`h-4 w-4 shrink-0 ${activeTab === "sheet" ? "text-emerald-600" : "text-slate-500"}`} />
            <span>يومية الحضور الكاملة</span>
            <span
              className={`px-2 py-0.5 text-[10px] rounded-full font-bold tracking-tight shrink-0 ${
                activeTab === "sheet"
                  ? "bg-emerald-100 text-emerald-700"
                  : "bg-slate-200/80 text-slate-600"
              }`}
            >
              {records.length} طالب
            </span>
          </button>
        </div>
      </div>

      {/* 3. KPI Stats Bar & Quick Actions (Visible for Scanner & Sheet modes) */}
      {activeTab !== "monthly_centers" && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3">
            {/* Total Students */}
            <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs flex flex-col justify-between">
              <div className="flex items-center justify-between text-slate-500 text-xs font-bold mb-1">
                <span>إجمالي الطلاب</span>
                <Users className="h-4 w-4 text-slate-400" />
              </div>
              <div>
                <div className="text-xl sm:text-2xl font-black text-slate-900">{stats.totalStudents}</div>
                <span className="text-[11px] text-slate-400 block mt-0.5">طالب مسجل</span>
              </div>
            </div>

            {/* Present */}
            <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/40 p-3.5 shadow-xs flex flex-col justify-between">
              <div className="flex items-center justify-between text-emerald-700 text-xs font-bold mb-1">
                <span>حاضرون</span>
                <UserCheck className="h-4 w-4 text-emerald-600" />
              </div>
              <div>
                <div className="text-xl sm:text-2xl font-black text-emerald-700">{stats.presentCount}</div>
                <span className="text-[11px] font-bold text-emerald-600 block mt-0.5">مسجل حضور رسمي</span>
              </div>
            </div>

            {/* Absent */}
            <div className="rounded-2xl border border-red-200/80 bg-red-50/40 p-3.5 shadow-xs flex flex-col justify-between">
              <div className="flex items-center justify-between text-red-700 text-xs font-bold mb-1">
                <span>غائبون</span>
                <UserX className="h-4 w-4 text-red-600" />
              </div>
              <div>
                <div className="text-xl sm:text-2xl font-black text-red-700">{stats.absentCount}</div>
                <span className="text-[11px] text-red-600 block mt-0.5">لم يحضروا الحصة</span>
              </div>
            </div>

            {/* Late */}
            <div className="rounded-2xl border border-amber-200/80 bg-amber-50/40 p-3.5 shadow-xs flex flex-col justify-between">
              <div className="flex items-center justify-between text-amber-700 text-xs font-bold mb-1">
                <span>متأخرون</span>
                <Clock className="h-4 w-4 text-amber-600" />
              </div>
              <div>
                <div className="text-xl sm:text-2xl font-black text-amber-700">{stats.lateCount}</div>
                <span className="text-[11px] text-amber-600 block mt-0.5">حضروا بعد الموعد</span>
              </div>
            </div>

            {/* Unmarked */}
            <div className="rounded-2xl border border-blue-200/80 bg-blue-50/40 p-3.5 shadow-xs flex flex-col justify-between">
              <div className="flex items-center justify-between text-blue-700 text-xs font-bold mb-1">
                <span>في انتظار الرصد</span>
                <AlertTriangle className="h-4 w-4 text-blue-600" />
              </div>
              <div>
                <div className="text-xl sm:text-2xl font-black text-blue-700">{stats.unmarkedCount}</div>
                <span className="text-[11px] text-blue-600 block mt-0.5">لم يسجل بعد</span>
              </div>
            </div>

            {/* Attendance Rate */}
            <div className="rounded-2xl border border-indigo-200/80 bg-indigo-50/40 p-3.5 shadow-xs flex flex-col justify-between">
              <div className="flex items-center justify-between text-indigo-700 text-xs font-bold mb-1">
                <span>نسبة الحضور</span>
                <ShieldCheck className="h-4 w-4 text-indigo-600" />
              </div>
              <div>
                <div className="text-xl sm:text-2xl font-black text-indigo-700">{stats.attendanceRate}%</div>
                <span className="text-[11px] font-bold text-indigo-600 block mt-0.5">حاضر + متأخر</span>
              </div>
            </div>
          </div>

          {/* Dedicated Bulk Action Banner — ONLY scoped to the actively selected center/group */}
          {(() => {
            const scopedCenter = activeTab === "scanner" ? selectedCenter : centerFilter;
            const scopedSlot = activeTab === "scanner" ? selectedSlot : slotFilter;
            const hasScope = scopedCenter !== "all" || scopedSlot !== "all";
            const scopedUnmarked =
              activeTab === "scanner"
                ? activeSessionStats.unmarked
                : filteredRecords.filter((r) => r.status === "unmarked").length;

            if (!hasScope || scopedUnmarked <= 0) return null;

            return (
              <div className="bg-purple-50/70 border border-purple-200/90 rounded-2xl p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
                <div className="flex items-center gap-3">
                  <span className="p-2 rounded-xl bg-purple-600 text-white shadow-xs shrink-0">
                    <UserX className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-xs sm:text-sm font-black text-purple-950">
                      يوجد {scopedUnmarked} طالب متبقي في {scopedSlot !== "all" ? scopedSlot : scopedCenter}
                    </p>
                    <p className="text-[11px] text-purple-700/90 font-medium">
                      تسجيل غياب لمتبقي هذه المجموعة فقط (بدون المساس بباقي السناتر)
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleBulkMarkAbsent}
                  className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 active:scale-95 text-white font-black text-xs flex items-center justify-center gap-2 shadow-sm shadow-purple-600/20 transition-all shrink-0 cursor-pointer"
                >
                  <UserX className="h-3.5 w-3.5" />
                  <span>تسجيل متبقي المجموعة غياب ({scopedUnmarked})</span>
                </button>
              </div>
            );
          })()}
        </div>
      )}

      {/* 4. Monthly & Center Tab Content */}
      {activeTab === "monthly_centers" && (
        <MonthlyCenterAttendanceTab />
      )}

      {/* 5. Scanner Tab Content */}
      {activeTab === "scanner" && (
        <div className="space-y-4">
          {/* Active Center & Appointment Slot Selector Bar */}
          <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-indigo-950 text-white rounded-3xl p-4 shadow-xl border border-blue-500/20">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              {/* Selectors */}
              <div className="flex flex-wrap items-center gap-3 flex-1">
                {/* Auto Date & Time Badge */}
                <div className="flex items-center gap-2 bg-white/10 backdrop-blur-md px-3 py-2 rounded-2xl border border-white/10 min-w-[170px]">
                  <span className="p-1.5 rounded-xl bg-emerald-500/30 text-emerald-300 shrink-0">
                    <Calendar className="h-4 w-4" />
                  </span>
                  <div>
                    <span className="text-[10px] font-bold text-emerald-200 flex items-center gap-1">
                      <span>التاريخ والوقت:</span>
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                    </span>
                    <span className="text-xs font-black text-white">
                      {selectedDate} • {currentCairoTime}
                    </span>
                  </div>
                </div>

                {/* Center Selector */}
                <div className="flex items-center gap-2 bg-white/10 backdrop-blur-md px-3 py-2 rounded-2xl border border-white/10 flex-1 min-w-[200px]">
                  <span className="p-1.5 rounded-xl bg-blue-500/30 text-blue-300">
                    <MapPin className="h-4 w-4" />
                  </span>
                  <div className="flex-1">
                    <label className="text-[10px] font-bold text-blue-200 block">سنتر الحصة النشط:</label>
                    <select
                      value={selectedCenter}
                      onChange={(e) => {
                        setSelectedCenter(e.target.value);
                        setSelectedSlot("all");
                      }}
                      className="w-full bg-transparent text-white text-xs font-bold outline-none cursor-pointer mt-0.5"
                    >
                      <option value="all" className="bg-slate-900 text-white">جميع السناتر (تلقائي بحسب قيد الطالب)</option>
                      {availableCenters.map((c) => (
                        <option key={c} value={c} className="bg-slate-900 text-white">{c}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Slot / Group Selector */}
                <div className="flex items-center gap-2 bg-white/10 backdrop-blur-md px-3 py-2 rounded-2xl border border-white/10 flex-1 min-w-[200px]">
                  <span className="p-1.5 rounded-xl bg-purple-500/30 text-purple-300">
                    <Clock className="h-4 w-4" />
                  </span>
                  <div className="flex-1">
                    <label className="text-[10px] font-bold text-purple-200 block">موعد الحصة / المجموعة:</label>
                    <select
                      value={selectedSlot}
                      onChange={(e) => setSelectedSlot(e.target.value)}
                      className="w-full bg-transparent text-white text-xs font-bold outline-none cursor-pointer mt-0.5"
                    >
                      <option value="all" className="bg-slate-900 text-white">جميع المواعيد والمجموعات</option>
                      {availableSlots.map((s) => (
                        <option key={s} value={s} className="bg-slate-900 text-white">{s}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Action Buttons for Session + Present/Late Quick Toggle */}
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <div className="inline-flex items-center rounded-xl bg-white/10 p-1 border border-white/15">
                  <button
                    type="button"
                    onClick={() => setScanStatus("present")}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black transition cursor-pointer ${
                      scanStatus === "present"
                        ? "bg-emerald-500 text-white shadow-xs"
                        : "text-slate-300 hover:text-white"
                    }`}
                  >
                    حاضر 🟢
                  </button>
                  <button
                    type="button"
                    onClick={() => setScanStatus("late")}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black transition cursor-pointer ${
                      scanStatus === "late"
                        ? "bg-amber-500 text-slate-950 shadow-xs"
                        : "text-slate-300 hover:text-white"
                    }`}
                  >
                    متأخر ⏰
                  </button>
                </div>

                {!isCameraActive ? (
                  <button
                    type="button"
                    onClick={startCamera}
                    className="px-4 py-2.5 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-black text-xs shadow-lg shadow-blue-500/30 flex items-center gap-2 transition-all cursor-pointer active:scale-95"
                  >
                    <Camera className="h-4 w-4" />
                    <span>بدء تسجيل الحضور (فتح الكاميرا)</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleFinishAttendanceSession}
                    className="px-4 py-2.5 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-xs shadow-lg shadow-emerald-500/30 flex items-center gap-2 transition-all cursor-pointer active:scale-95"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    <span>الانتهاء وعرض شيت السنتر اليوم 🏁</span>
                  </button>
                )}
              </div>

              {/* Live Group Session Counters */}
              <div className="flex items-center justify-around sm:justify-end gap-2 sm:gap-4 bg-white/10 backdrop-blur-md px-4 py-2.5 rounded-2xl border border-white/10 shrink-0">
                <div className="text-center px-1">
                  <span className="block text-[10px] text-blue-200 font-bold">مسجلو المجموعة</span>
                  <span className="text-sm font-black text-white">{activeSessionStats.enrolled}</span>
                </div>
                <div className="h-6 w-px bg-white/20" />
                <div className="text-center px-1">
                  <span className="block text-[10px] text-emerald-300 font-bold">حضر 🟢</span>
                  <span className="text-sm font-black text-emerald-400">{activeSessionStats.present}</span>
                </div>
                <div className="h-6 w-px bg-white/20" />
                <div className="text-center px-1">
                  <span className="block text-[10px] text-red-300 font-bold">متبقي 🔴</span>
                  <span className="text-sm font-black text-red-400">{activeSessionStats.unmarked + activeSessionStats.absent}</span>
                </div>
                {activeSessionStats.makeup > 0 && (
                  <>
                    <div className="h-6 w-px bg-white/20" />
                    <div className="text-center px-1">
                      <span className="block text-[10px] text-purple-300 font-bold">تعويض 🔄</span>
                      <span className="text-sm font-black text-purple-300">+{activeSessionStats.makeup}</span>
                    </div>
                  </>
                )}
                <div className="h-6 w-px bg-white/20" />
                <div className="text-center px-1">
                  <span className="block text-[10px] text-amber-300 font-bold">نسبة الحضور</span>
                  <span className="text-sm font-black text-amber-300">{activeSessionStats.rate}%</span>
                </div>
              </div>
            </div>

            {/* Active Mode Notice */}
            <div className="mt-2.5 pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">
              <span className="flex items-center gap-1.5 font-medium flex-wrap">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                {selectedCenter !== "all" || selectedSlot !== "all" ? (
                  <>
                    <span>
                      الماسح نشط حالياً لمجموعة: <b className="text-amber-300">{selectedCenter !== "all" ? selectedCenter : "كل السناتر"}</b> — <b className="text-amber-300">{selectedSlot !== "all" ? selectedSlot : "كل المواعيد"}</b>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCenter("all");
                        setSelectedSlot("all");
                      }}
                      className="rounded-lg bg-white/15 hover:bg-white/25 px-2 py-0.5 text-[10px] font-bold text-white cursor-pointer transition"
                    >
                      تحويل لتلقائي حسب قيد كل طالب
                    </button>
                  </>
                ) : (
                  <span>الماسح نشط لكل السناتر: كل طالب يُسجل تلقائياً في سنتره المسجل ومجموعته</span>
                )}
              </span>
              <span className="text-slate-400">
                أي طالب من سنتر أو موعد آخر يتم مسحه يُسجل حسب سنتر وموعد السكان الحالي للمساعد
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left Column: Camera Viewfinder (7 cols) */}
            <div className="lg:col-span-7 space-y-4">
              <div className="relative overflow-hidden rounded-3xl border-2 border-slate-800 bg-black aspect-[4/3] flex flex-col items-center justify-center shadow-xl">
                {/* Hidden Canvas for QR parsing */}
                <canvas ref={canvasRef} className="hidden" />

                {/* Video Feed */}
                <video
                  ref={videoRef}
                  className={`w-full h-full object-cover ${isCameraActive ? "block" : "hidden"}`}
                />

                {/* Camera Inactive Overlay */}
                {!isCameraActive && (
                  <div className="flex flex-col items-center justify-center p-6 text-center text-slate-400 space-y-3">
                    <div className="w-16 h-16 rounded-full bg-slate-900 border border-slate-800 flex items-center justify-center text-slate-500">
                      <CameraOff className="h-8 w-8" />
                    </div>
                    <div className="max-w-xs">
                      <h3 className="text-base font-black text-white">الكاميرا متوقفة</h3>
                      <p className="text-xs text-slate-400 mt-1">
                        اضغط على زر تشغيل الكاميرا لبدء فحص كروت الطلاب وتسجيل الحضور آلياً وبسرعة فائقة.
                      </p>
                    </div>
                    {cameraError && (
                      <div className="p-3 bg-red-900/40 border border-red-700/60 rounded-xl text-xs text-red-300 max-w-sm">
                        {cameraError}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={startCamera}
                      className="px-6 py-3 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-sm shadow-lg shadow-blue-500/30 flex items-center gap-2 transition-all"
                    >
                      <Camera className="h-4 w-4" />
                      <span>تشغيل الكاميرا الآن</span>
                    </button>
                  </div>
                )}

                {/* Active Scanner Frame & Neon Targeting Grid */}
                {isCameraActive && (
                  <>
                    <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                      <div className="relative w-64 h-64 sm:w-72 sm:h-72 border-2 border-emerald-400/80 rounded-3xl shadow-[0_0_20px_rgba(52,211,153,0.3)] flex items-center justify-center overflow-hidden">
                        {/* Corner Accents */}
                        <div className="absolute top-2 right-2 w-6 h-6 border-t-4 border-r-4 border-emerald-400 rounded-tr-lg" />
                        <div className="absolute top-2 left-2 w-6 h-6 border-t-4 border-l-4 border-emerald-400 rounded-tl-lg" />
                        <div className="absolute bottom-2 right-2 w-6 h-6 border-b-4 border-r-4 border-emerald-400 rounded-br-lg" />
                        <div className="absolute bottom-2 left-2 w-6 h-6 border-b-4 border-l-4 border-emerald-400 rounded-bl-lg" />

                        {/* Animated Laser Scanning Line */}
                        <div className="absolute left-0 right-0 h-0.5 bg-gradient-to-r from-transparent via-emerald-400 to-transparent shadow-[0_0_12px_#34d399] animate-pulse" />

                        <div className="text-center bg-black/60 backdrop-blur-xs px-3 py-1 rounded-full border border-emerald-500/40 text-[11px] font-bold text-emerald-300">
                          وجّه الكاميرا نحو كود الطالب
                        </div>
                      </div>
                    </div>

                    {/* Top Bar Floating Controls */}
                    <div className="absolute top-3 left-3 right-3 flex items-center justify-between pointer-events-auto">
                      <span className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/60 backdrop-blur-md border border-white/10 text-emerald-400 text-xs font-bold">
                        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                        ماسح نشط 60fps
                      </span>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleFinishAttendanceSession}
                          className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 border border-emerald-400 text-white font-bold text-xs flex items-center gap-1.5 shadow-lg shadow-emerald-500/30 transition-all cursor-pointer"
                          title="إنهاء التسجيل والانتقال لشيت السنتر"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>إنهاء للشيت 🏁</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setFacingMode((prev) => (prev === "environment" ? "user" : "environment"))}
                          className="p-2 rounded-xl bg-black/60 backdrop-blur-md border border-white/10 text-white hover:bg-black/80 transition-all text-xs flex items-center gap-1"
                          title="تبديل الكاميرا (الأمامية / الخلفية)"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span className="text-[11px] font-medium hidden sm:inline">تبديل</span>
                        </button>

                        <button
                          type="button"
                          onClick={stopCamera}
                          className="p-2 rounded-xl bg-red-600/80 backdrop-blur-md border border-red-500 text-white hover:bg-red-700 transition-all text-xs flex items-center gap-1"
                        >
                          <CameraOff className="h-3.5 w-3.5" />
                          <span className="text-[11px] font-medium hidden sm:inline">إيقاف</span>
                        </button>
                      </div>
                    </div>
                  </>
                )}

                {/* Scanning Processing Spinner */}
                {isProcessingScan && (
                  <div className="absolute inset-0 bg-black/70 backdrop-blur-xs flex flex-col items-center justify-center text-white z-20 space-y-2">
                    <div className="w-10 h-10 border-4 border-emerald-400 border-t-transparent rounded-full animate-spin" />
                    <span className="text-xs font-bold text-emerald-300">جاري تسجيل الحضور وإشعار ولي الأمر...</span>
                  </div>
                )}
              </div>

              {/* Manual QR / Student Name, Phone, or Code Search with Autocomplete */}
              <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-2">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (manualInput.trim()) {
                      if (manualSuggestions.length === 1) {
                        void handleProcessCode(manualSuggestions[0].accessCode || String(manualSuggestions[0].studentId));
                      } else {
                        void handleProcessCode(manualInput.trim());
                      }
                    }
                  }}
                  className="flex items-center gap-2"
                >
                  <div className="relative flex-1">
                    <Search className="absolute right-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      type="text"
                      value={manualInput}
                      onChange={(e) => setManualInput(e.target.value)}
                      placeholder="ابحث بالاسم أو آخر 4 أرقام أو كود الطالب..."
                      className="w-full pr-10 pl-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-xs font-bold text-slate-800 outline-none focus:border-blue-500 transition-colors"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={!manualInput.trim() || isProcessingScan}
                    className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold transition-all flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>{scanStatus === "late" ? "تسجيل متأخر" : "تسجيل"}</span>
                  </button>
                </form>

                {manualSuggestions.length > 0 && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50/80 divide-y divide-slate-200/70 overflow-hidden">
                    {manualSuggestions.map((st) => (
                      <button
                        key={st.studentId}
                        type="button"
                        disabled={isProcessingScan}
                        onClick={() => void handleProcessCode(st.accessCode || String(st.studentId))}
                        className="w-full px-3 py-2 flex items-center justify-between gap-2 text-right hover:bg-blue-50/90 transition cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-black text-slate-900 truncate">{st.name}</div>
                          <div className="text-[10px] font-bold text-slate-500 truncate">
                            {st.phone} · <span className="font-mono text-blue-600">{st.accessCode}</span>
                            {st.center ? ` · ${st.center}` : ""}
                          </div>
                        </div>
                        <span
                          className={`shrink-0 px-2 py-0.5 rounded-md text-[10px] font-black ${
                            st.status === "present"
                              ? "bg-emerald-100 text-emerald-700"
                              : st.status === "late"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-blue-100 text-blue-700"
                          }`}
                        >
                          {st.status === "present"
                            ? "حاضر بالفعل"
                            : st.status === "late"
                            ? "متأخر"
                            : scanStatus === "late"
                            ? "تسجيل متأخر +"
                            : "تسجيل حضور +"}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Right Column: Scanned Result Card & Live History (5 cols) */}
            <div className="lg:col-span-5 space-y-4">
              {/* Last Scanned Student Highlight Card */}
              {lastScanned ? (
                <div className="rounded-3xl border-2 border-emerald-500/40 bg-gradient-to-br from-emerald-500/10 via-white to-white p-5 shadow-lg relative overflow-hidden">
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-12 h-12 rounded-2xl bg-emerald-500 text-white flex items-center justify-center text-lg font-black shadow-md shadow-emerald-500/20">
                        <CheckCircle2 className="h-7 w-7" />
                      </div>
                      <div>
                        <h3 className="text-base font-black text-slate-900 leading-tight">
                          {lastScanned.name}
                        </h3>
                        <span className={`inline-block mt-0.5 px-2 py-0.5 rounded-md text-[11px] font-bold ${
                          lastScanned.status === "late"
                            ? "bg-amber-100 text-amber-800"
                            : "bg-emerald-100 text-emerald-800"
                        }`}>
                          {lastScanned.status === "late" ? "تم التسجيل متأخر ⏰" : "تم تسجيل الحضور اليوم 🟢"}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1.5">
                      <span className="text-xs font-black text-slate-700 bg-slate-100 px-2.5 py-1 rounded-xl">
                        {lastScanned.checkInTime}
                      </span>
                      {lastScanned.studentId && (
                        <button
                          type="button"
                          disabled={undoingScan}
                          onClick={handleUndoLastScan}
                          className="inline-flex items-center gap-1 text-[10px] font-black text-rose-600 hover:bg-rose-50 px-2 py-0.5 rounded-lg border border-rose-200 transition cursor-pointer"
                          title="تراجع عن تسجيل هذا الطالب"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>{undoingScan ? "جارٍ التراجع..." : "تراجع"}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Payment Status Indicator */}
                  {lastScanned.paymentStatus && (
                    <div
                      className={`mb-2 px-3 py-2 rounded-xl border text-xs font-black flex items-center justify-between ${
                        lastScanned.paymentStatus === "paid" || lastScanned.paymentStatus === "active"
                          ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                          : "bg-rose-50 border-rose-200 text-rose-800"
                      }`}
                    >
                      <span>حالة الاشتراك / الدفع:</span>
                      <span>
                        {lastScanned.paymentStatus === "paid" || lastScanned.paymentStatus === "active"
                          ? "دافع ومفعّل 🟢"
                          : "غير مدفوع / يحتاج متابعة 🔴"}
                      </span>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2 text-xs py-2 border-y border-slate-100 my-2">
                    <div>
                      <span className="text-[11px] text-slate-400 block">المرحلة / الصف:</span>
                      <span className="font-bold text-slate-800">{lastScanned.grade || "غير محدد"}</span>
                    </div>
                    <div>
                      <span className="text-[11px] text-slate-400 block">السنتر / الحضور:</span>
                      <span className="font-bold text-slate-800">{lastScanned.center || "أونلاين / عام"}</span>
                    </div>
                    <div>
                      <span className="text-[11px] text-slate-400 block">مجموعة الحضور:</span>
                      <span className="font-bold text-blue-700 truncate block">{lastScanned.appointmentSlot || "غير محدد"}</span>
                    </div>
                    <div>
                      <span className="text-[11px] text-slate-400 block">كود الطالب:</span>
                      <span className="font-bold font-mono text-blue-600">{lastScanned.accessCode}</span>
                    </div>
                  </div>

                  {/* Cross Group Alert Badge if Makeup */}
                  {lastScanned.isCrossGroup && (
                    <div className="my-2 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-900 text-xs font-bold flex items-center gap-2">
                      <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                      <div>
                        <span>حصة تعويضية 🔄: موعد الطالب الأصلي </span>
                        <strong className="underline decoration-amber-500 font-black">
                          [{lastScanned.enrolledSlot || "غير محدد"}]
                        </strong>
                        <span> وتم تسجيل حضوره في هذه المجموعة</span>
                      </div>
                    </div>
                  )}

                  {/* Parent Notification Status */}
                  <div className="mt-3 p-3 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-center gap-3">
                    <div className={`p-2 rounded-xl shrink-0 ${
                      lastScanned.parentNotified
                        ? "bg-emerald-100 text-emerald-700"
                        : "bg-slate-200 text-slate-600"
                    }`}>
                      <Bell className="h-4 w-4" />
                    </div>
                    <div className="text-xs">
                      {lastScanned.hasParentAccount && lastScanned.parentNotified ? (
                        <div>
                          <strong className="text-emerald-700 font-bold block">
                            تم إشعار الطالب وولي الأمر بنجاح 📲
                          </strong>
                          <span className="text-slate-500 text-[11px]">
                            {lastScanned.parentName || "حساب ولي الأمر المسجل"} {lastScanned.parentPhone ? `(${lastScanned.parentPhone})` : ""}
                          </span>
                        </div>
                      ) : (
                        <div>
                          <strong className="text-slate-600 font-bold block">
                            تم إشعار الطالب (لا يوجد حساب ولي أمر مسجل)
                          </strong>
                          <span className="text-slate-400 text-[11px]">
                            يمكن لولي الأمر التسجيل بكود الطالب لتلقي إشعارات الحضور
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center flex flex-col items-center justify-center text-slate-400 min-h-[220px]">
                  <div className="w-14 h-14 rounded-2xl bg-slate-100 flex items-center justify-center text-slate-400 mb-3">
                    <Sparkles className="h-6 w-6" />
                  </div>
                  <h4 className="text-sm font-bold text-slate-700">بانتظار مسح أول طالب</h4>
                  <p className="text-xs text-slate-400 mt-1 max-w-xs">
                    عند توجيه الكاميرا لكود الطالب ستظهر بياناته هنا فورياً وسيتم حفظ الحضور في قاعدة البيانات وإشعار ولي أمره.
                  </p>
                </div>
              )}

            {/* Recent Scans History */}
            <div className="bg-white rounded-3xl border border-slate-200 p-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 mb-2">
                <h4 className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-blue-600" />
                  <span>آخر الطلاب الحاضرين اليوم ({recentScans.length})</span>
                </h4>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isSyncingSheet}
                    onClick={() =>
                      void handleSyncToGoogleSheetWebhook(
                        getActiveScannerScopeRecords(),
                        selectedCenter !== "all" ? selectedCenter : undefined,
                      )
                    }
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-black inline-flex items-center gap-1 shadow-2xs transition cursor-pointer disabled:opacity-60 ${
                      sheetWebhookUrl
                        ? "bg-emerald-700 hover:bg-emerald-800 text-white"
                        : "bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200"
                    }`}
                    title={
                      sheetWebhookUrl
                        ? "ترحيل السجل الحالي مباشرة إلى Google Sheet عبر Webhook"
                        : "إعداد ربط Google Sheet المباشر (Webhook)"
                    }
                  >
                    {isSyncingSheet ? (
                      <RefreshCw className="h-3 w-3 animate-spin" />
                    ) : (
                      <Link2 className="h-3 w-3" />
                    )}
                    <span>{sheetWebhookUrl ? "مزامنة للشيت مباشرة" : "ربط Google Sheet"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowSheetSetupModal(true)}
                    className={`p-1.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 transition cursor-pointer ${
                      sheetWebhookUrl
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                        : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                    }`}
                    title="إعدادات ربط Google Apps Script Webhook"
                  >
                    <Settings className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void exportAttendanceToGoogleSheets(
                        getActiveScannerScopeRecords(),
                        "google_sheets",
                        selectedCenter !== "all" ? selectedCenter : "scanned_today",
                      )
                    }
                    className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black inline-flex items-center gap-1 shadow-2xs transition cursor-pointer"
                    title="نسخ الجدول وتحميل CSV وفتح Google Sheets فوراً"
                  >
                    <FileSpreadsheet className="h-3 w-3" />
                    <span>تصدير يدوي</span>
                    <ExternalLink className="h-2.5 w-2.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void exportAttendanceToGoogleSheets(
                        getActiveScannerScopeRecords(),
                        "csv",
                        selectedCenter !== "all" ? selectedCenter : "scanned_today",
                      )
                    }
                    className="px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-[11px] font-bold inline-flex items-center gap-1 transition cursor-pointer"
                    title="تحميل ملف CSV / Excel"
                  >
                    <Download className="h-3 w-3" />
                    <span>CSV</span>
                  </button>
                </div>
              </div>

              {recentScans.length === 0 ? (
                <div className="text-center py-6 text-xs text-slate-400">
                  لم يتم مسح أي كود حتى الآن اليوم
                </div>
              ) : (
                <div className="divide-y divide-slate-100 max-h-[300px] overflow-y-auto">
                  {recentScans.map((student, idx) => (
                    <div key={`${student.accessCode}-${idx}`} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0 flex-1">
                        <strong className="block text-slate-900 font-bold truncate">
                          {student.name}
                        </strong>
                        <div className="flex items-center gap-2 text-[11px] text-slate-400 mt-0.5">
                          <span>{student.grade}</span>
                          {student.parentNotified && (
                            <span className="text-emerald-600 font-bold flex items-center gap-0.5">
                              • إشعار ولي الأمر 📲
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="text-left shrink-0">
                        <span className="text-[11px] font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md">
                          {student.checkInTime}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    )}

      {/* 5. Daily Attendance Sheet Tab Content */}
      {activeTab === "sheet" && (
        <div className="space-y-4">
          {/* Active Center Sheet Banner with Quick Return to Scanner */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-3xl bg-gradient-to-r from-slate-900 via-blue-950 to-indigo-950 text-white shadow-lg border border-blue-500/20">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-2xl bg-white/10 backdrop-blur-md border border-white/20 text-blue-300 shrink-0">
                <Building2 className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-black text-white">
                    كشف حضور طلاب: {centerFilter !== "all" ? centerFilter : "كافة السناتر والمجموعات"}
                  </h3>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-[10px] font-bold">
                    اليوم {selectedDate}
                  </span>
                </div>
                <p className="text-xs text-slate-300 mt-0.5">
                  عرض كشف الحضور والغياب للسنتر ومواعيد الدخول المسجلة بالـ QR Code.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 self-end sm:self-auto">
              <button
                type="button"
                onClick={() => {
                  setActiveTab("scanner");
                  void startCamera();
                }}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-md shadow-blue-500/30 transition-all cursor-pointer"
              >
                <Camera className="h-4 w-4" />
                <span>العودة لمسح الـ QR Code</span>
              </button>
            </div>
          </div>
          {/* Group Breakdown Cards Grid (حضور المجموعات والسناتر) */}
          {groupBreakdown.length > 0 && (
            <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-xs space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <span className="p-1.5 rounded-xl bg-purple-50 text-purple-700 border border-purple-200">
                    <Layers className="h-4 w-4" />
                  </span>
                  <div>
                    <h3 className="text-sm font-black text-slate-900">
                      حضور المجموعات والسناتر اليوم ({groupBreakdown.length} مجموعة)
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      انقر على أي كارت مجموعة لتصفية الجدول وحصر تسجيل الغياب عليها فوراً
                    </p>
                  </div>
                </div>

                {(centerFilter !== "all" || slotFilter !== "all") && (
                  <button
                    type="button"
                    onClick={() => {
                      setCenterFilter("all");
                      setSlotFilter("all");
                    }}
                    className="text-xs font-bold text-blue-600 hover:text-blue-700 bg-blue-50 hover:bg-blue-100 px-3 py-1 rounded-xl transition-all self-start sm:self-auto"
                  >
                    إلغاء تصفية المجموعة (عرض الكل) ✕
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                {groupBreakdown.map((grp) => {
                  const isSelected = centerFilter === grp.centerName && slotFilter === grp.appointmentSlot;
                  return (
                    <div
                      key={`${grp.centerName}-${grp.appointmentSlot}`}
                      onClick={() => {
                        if (isSelected) {
                          setCenterFilter("all");
                          setSlotFilter("all");
                        } else {
                          setCenterFilter(grp.centerName);
                          setSlotFilter(grp.appointmentSlot);
                        }
                      }}
                      className={`cursor-pointer rounded-2xl p-3.5 transition-all border text-right relative overflow-hidden ${
                        isSelected
                          ? "bg-blue-50/90 border-blue-500 shadow-md ring-2 ring-blue-500/30"
                          : "bg-slate-50/60 border-slate-200 hover:border-blue-300 hover:bg-white hover:shadow-xs"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2 mb-2">
                        <div className="min-w-0 flex-1">
                          <strong className="block text-xs font-black text-slate-900 truncate">
                            {grp.centerName}
                          </strong>
                          <span className="text-[11px] font-bold text-slate-500 flex items-center gap-1 mt-0.5 truncate">
                            <Clock className="h-3 w-3 text-slate-400 shrink-0" />
                            <span className="truncate">{grp.appointmentSlot}</span>
                          </span>
                        </div>
                        {grp.makeupCount > 0 && (
                          <span className="px-1.5 py-0.5 rounded-md bg-purple-100 text-purple-700 text-[10px] font-black shrink-0">
                            +{grp.makeupCount} تعويض
                          </span>
                        )}
                      </div>

                      <div className="flex items-center justify-between text-xs py-1.5 border-t border-slate-200/60 mt-2">
                        <span className="text-slate-500 font-bold text-[11px]">
                          المسجلين: <b className="text-slate-800 font-black">{grp.totalEnrolled}</b>
                        </span>
                        <span className="text-emerald-700 font-black text-[11px]">
                          حضر: {grp.presentCount + grp.lateCount}
                        </span>
                        <span className="text-red-700 font-black text-[11px]">
                          متبقي/غائب: {grp.absentCount + grp.unmarkedCount}
                        </span>
                      </div>

                      {/* Progress Bar */}
                      <div className="w-full bg-slate-200/70 h-1.5 rounded-full overflow-hidden mt-1.5">
                        <div
                          className={`h-full transition-all rounded-full ${
                            grp.attendanceRate >= 80
                              ? "bg-emerald-500"
                              : grp.attendanceRate >= 50
                              ? "bg-amber-500"
                              : "bg-red-500"
                          }`}
                          style={{ width: `${Math.min(100, Math.max(0, grp.attendanceRate))}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between mt-1 text-[10px] text-slate-400 font-bold">
                        <span>نسبة الحضور</span>
                        <span className="text-slate-700 font-black">{grp.attendanceRate}%</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Filters & Action Bar */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              {/* Search Bar */}
              <div className="relative min-w-[180px] flex-1">
                <Search className="absolute right-3.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="بحث بالاسم، الكود، أو الهاتف..."
                  className="w-full pr-9 pl-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-xs font-bold text-slate-800 outline-none focus:border-blue-500 transition-colors"
                />
              </div>

              {/* Status Filter */}
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 outline-none"
              >
                <option value="all">كل الحالات ({records.length})</option>
                <option value="present">حاضر 🟢 ({stats.presentCount})</option>
                <option value="absent">غائب 🔴 ({stats.absentCount})</option>
                <option value="late">متأخر 🟡 ({stats.lateCount})</option>
                <option value="unmarked">لم يسجل ⚪ ({stats.unmarkedCount})</option>
              </select>

              {/* Grade Filter */}
              {availableGrades.length > 0 && (
                <select
                  value={gradeFilter}
                  onChange={(e) => setGradeFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 outline-none"
                >
                  <option value="all">جميع المراحل</option>
                  {availableGrades.map((g) => (
                    <option key={g} value={g}>{g}</option>
                  ))}
                </select>
              )}

              {/* Center Filter */}
              {availableCenters.length > 0 && (
                <select
                  value={centerFilter}
                  onChange={(e) => setCenterFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 outline-none"
                >
                  <option value="all">جميع السناتر</option>
                  {availableCenters.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              )}

              {/* Slot / Group Filter */}
              {availableSlots.length > 0 && (
                <select
                  value={slotFilter}
                  onChange={(e) => setSlotFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 outline-none max-w-[200px]"
                >
                  <option value="all">جميع المواعيد / المجموعات</option>
                  {availableSlots.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              )}
            </div>

            {/* Export, Print & Bulk Actions */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isSyncingSheet}
                onClick={() =>
                  void handleSyncToGoogleSheetWebhook(
                    filteredRecords,
                    centerFilter !== "all" ? centerFilter : undefined,
                  )
                }
                className={`px-3 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 shadow-xs transition-all cursor-pointer disabled:opacity-60 ${
                  sheetWebhookUrl
                    ? "bg-emerald-700 hover:bg-emerald-800 text-white"
                    : "bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200"
                }`}
                title="مزامنة الكشف المعروض مباشرة داخل ملف Google Sheet عبر Webhook"
              >
                {isSyncingSheet ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Link2 className="h-3.5 w-3.5" />
                )}
                <span>{sheetWebhookUrl ? "مزامنة مباشرة لـ Google Sheet" : "ربط Google Sheet التلقائي"}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowSheetSetupModal(true)}
                className={`px-2.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                  sheetWebhookUrl
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
                title="إعدادات كود ورابط Google Apps Script"
              >
                <Settings className="h-3.5 w-3.5" />
                <span>{sheetWebhookUrl ? (sheetAutoSync ? "مفعل تلقائياً" : "إعداد الربط") : "إعداد الربط"}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  void exportAttendanceToGoogleSheets(
                    filteredRecords,
                    "google_sheets",
                    centerFilter !== "all" ? centerFilter : "daily_sheet",
                  )
                }
                className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center gap-1.5 shadow-xs transition-all cursor-pointer"
                title="فتح Google Sheets ونسخ الكشف وتحميل نسخة CSV"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>تصدير يدوي Sheets</span>
                <ExternalLink className="h-3 w-3" />
              </button>

              <button
                type="button"
                onClick={() =>
                  void exportAttendanceToGoogleSheets(
                    filteredRecords,
                    "copy",
                    centerFilter !== "all" ? centerFilter : "daily_sheet",
                  )
                }
                className="px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-xs font-bold text-emerald-800 flex items-center gap-1.5 shadow-xs transition-all cursor-pointer"
                title="نسخ الأعمدة للصق المباشر داخل Google Sheets"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>نسخ للـ Sheet</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  void exportAttendanceToGoogleSheets(
                    filteredRecords,
                    "csv",
                    centerFilter !== "all" ? centerFilter : "daily_sheet",
                  )
                }
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 flex items-center gap-1.5 shadow-xs transition-all cursor-pointer"
              >
                <Download className="h-3.5 w-3.5 text-slate-500" />
                <span>CSV</span>
              </button>

              <button
                type="button"
                onClick={handlePrintSheet}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 flex items-center gap-1.5 shadow-xs transition-all"
              >
                <Printer className="h-3.5 w-3.5 text-slate-500" />
                <span>طباعة الكشف</span>
              </button>

              <button
                type="button"
                onClick={handleBulkMarkAbsent}
                disabled={stats.unmarkedCount === 0}
                className="px-3 py-2 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition-all"
              >
                <UserX className="h-3.5 w-3.5" />
                <span>
                  {slotFilter !== "all" || centerFilter !== "all" ? "تحويل المتبقين بالمجموعة لغياب" : `تحويل المتبقين لغياب (${stats.unmarkedCount})`}
                </span>
              </button>
            </div>
          </div>

          {/* Students Daily Table */}
          <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 border-b border-slate-200 font-black">
                    <th className="py-3 px-4">#</th>
                    <th className="py-3 px-4">الطالب</th>
                    <th className="py-3 px-4">كود الطالب</th>
                    <th className="py-3 px-4">المرحلة / الصف</th>
                    <th className="py-3 px-4">السنتر والمجموعة</th>
                    <th className="py-3 px-4">حالة الحضور</th>
                    <th className="py-3 px-4">وقت الحضور</th>
                    <th className="py-3 px-4">حساب ولي الأمر</th>
                    <th className="py-3 px-4 text-center">إجراءات سريعة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRecords.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-12 text-center text-slate-400 font-bold">
                        {isLoadingRecords ? "جاري تحميل يومية الحضور..." : "لا توجد سجلات مطابقة للبحث أو الفلتر"}
                      </td>
                    </tr>
                  ) : (
                    filteredRecords.map((record, index) => (
                      <tr
                        key={record.studentId}
                        className={`hover:bg-slate-50/80 transition-colors ${
                          record.status === "present"
                            ? "bg-emerald-50/20"
                            : record.status === "absent"
                            ? "bg-red-50/20"
                            : record.status === "late"
                            ? "bg-amber-50/20"
                            : ""
                        }`}
                      >
                        <td className="py-3 px-4 text-slate-400 font-mono">{index + 1}</td>

                        {/* Student Info */}
                        <td className="py-3 px-4">
                          <strong className="block text-slate-900 font-bold">{record.name}</strong>
                          <span className="text-[11px] text-slate-400 font-mono">{record.phone}</span>
                        </td>

                        {/* Access Code */}
                        <td className="py-3 px-4 font-mono font-bold text-blue-600">
                          {record.accessCode}
                        </td>

                        {/* Grade */}
                        <td className="py-3 px-4 text-slate-700 font-medium">
                          {record.grade || "—"}
                        </td>

                        {/* Center & Slot */}
                        <td className="py-3 px-4 text-slate-700 font-medium">
                          {record.center ? (
                            <div className="space-y-0.5">
                              <span className="inline-flex items-center gap-1 text-slate-800 font-bold">
                                <MapPin className="h-3 w-3 text-emerald-600" />
                                {record.center}
                              </span>
                              {record.appointmentSlot && (
                                <span className="block text-[10px] text-slate-500 font-mono truncate max-w-[200px]">
                                  {record.appointmentSlot}
                                </span>
                              )}
                              {record.isCrossCenter && record.enrolledCenter && (
                                <span className="inline-block px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 text-[10px] font-bold">
                                  سنتر مختلف (الأصل: {record.enrolledCenter})
                                </span>
                              )}
                              {record.isCrossGroup && (
                                <span className="inline-block px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                                  تعويض (الأصل: {record.enrolledSlot})
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-400">أونلاين</span>
                          )}
                        </td>

                        {/* Status Badge */}
                        <td className="py-3 px-4">
                          {record.status === "present" && (
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800 font-bold text-[11px]">
                                <CheckCircle2 className="h-3 w-3" /> حاضر
                              </span>
                              {record.notes?.includes("أوفلاين") && (
                                <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-300 font-bold text-[10px]" title="تم تسجيل الحضور بدون إنترنت بانتظار المزامنة">
                                  أوفلاين 📴
                                </span>
                              )}
                            </div>
                          )}
                          {record.status === "absent" && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-100 text-red-800 font-bold text-[11px]">
                              <XCircle className="h-3 w-3" /> غائب
                            </span>
                          )}
                          {record.status === "late" && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-100 text-amber-800 font-bold text-[11px]">
                              <Clock className="h-3 w-3" /> متأخر
                            </span>
                          )}
                          {record.status === "unmarked" && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 font-bold text-[11px]">
                              لم يُسجل بعد
                            </span>
                          )}
                        </td>

                        {/* Check-in Time */}
                        <td className="py-3 px-4 text-slate-600 font-mono font-bold text-[11px]">
                          {record.checkInTime || "—"}
                        </td>

                        {/* Parent Account & Notification */}
                        <td className="py-3 px-4">
                          {record.hasParentAccount ? (
                            <div>
                              <span className="inline-flex items-center gap-1 text-emerald-700 font-bold text-[11px]">
                                <Bell className="h-3 w-3" /> مسجل: {record.parentName}
                              </span>
                              {record.parentNotified && (
                                <span className="block text-[10px] text-slate-400 mt-0.5">
                                  تم إرسال إشعار 📲
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400">غير مسجل</span>
                          )}
                        </td>

                        {/* Actions */}
                        <td className="py-3 px-4 text-center">
                          <div className="inline-flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
                            <button
                              type="button"
                              onClick={() => handleUpdateStatus(record.studentId, "present", true)}
                              title="تسجيل حاضر وإشعار ولي الأمر"
                              className={`px-2 py-1 rounded-lg font-bold text-[11px] transition-all ${
                                record.status === "present"
                                  ? "bg-emerald-600 text-white shadow-xs"
                                  : "text-slate-600 hover:text-emerald-700 hover:bg-white"
                              }`}
                            >
                              حاضر
                            </button>

                            <button
                              type="button"
                              onClick={() => handleUpdateStatus(record.studentId, "late", true)}
                              title="تسجيل متأخر"
                              className={`px-2 py-1 rounded-lg font-bold text-[11px] transition-all ${
                                record.status === "late"
                                  ? "bg-amber-500 text-white shadow-xs"
                                  : "text-slate-600 hover:text-amber-700 hover:bg-white"
                              }`}
                            >
                              متأخر
                            </button>

                            <button
                              type="button"
                              onClick={() => handleUpdateStatus(record.studentId, "absent", true)}
                              title="تسجيل غائب وإشعار ولي الأمر"
                              className={`px-2 py-1 rounded-lg font-bold text-[11px] transition-all ${
                                record.status === "absent"
                                  ? "bg-red-600 text-white shadow-xs"
                                  : "text-slate-600 hover:text-red-700 hover:bg-white"
                              }`}
                            >
                              غائب
                            </button>

                            {(record.parentPhone || record.phone) && (
                              <button
                                type="button"
                                onClick={() => {
                                  const raw = record.parentPhone || record.phone;
                                  const clean = (raw || "").replace(/\D/g, "");
                                  const phoneWithCountry = clean.startsWith("20") ? clean : clean.startsWith("0") ? `20${clean.slice(1)}` : `20${clean}`;
                                  const statusText = record.status === "present" ? "حاضر ✓" : record.status === "absent" ? "غائب ✕" : record.status === "late" ? "متأخر ⏳" : "لم يُسجل بعد";
                                  const msg = `السلام عليكم ورحمة الله، من منصة د. محمود المهدي:\nنحيطكم علماً بحالة حضور الطالب (${record.name}) لحصة اليوم (${selectedDate}): [${statusText}].\nنتمنى له دوام التوفيق والتميز.`;
                                  window.open(`https://wa.me/${phoneWithCountry}?text=${encodeURIComponent(msg)}`, "_blank");
                                }}
                                title="إرسال إشعار مباشر لولي الأمر عبر واتساب"
                                className="px-2 py-1 rounded-lg font-bold text-[11px] text-emerald-700 hover:bg-emerald-50 transition-all flex items-center gap-1"
                              >
                                <Phone className="h-3 w-3 text-emerald-600" />
                                <span>واتساب</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Google Apps Script Webhook Setup Modal */}
      {showSheetSetupModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-4"
          dir="rtl"
          onClick={() => setShowSheetSetupModal(false)}
        >
          <div
            className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="h-10 w-10 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                  <FileSpreadsheet className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">
                    ربط الحضور والغياب المباشر مع Google Sheets
                  </h3>
                  <p className="text-xs text-slate-500 font-medium">
                    ترحيل تلقائي فور مسح الـ QR أو بضغطة زر — دون تكرار وبورقة منظمة لكل تاريخ
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowSheetSetupModal(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
                aria-label="إغلاق"
              >
                <XCircle className="h-5 w-5" />
              </button>
            </div>

            {sheetLastSyncedAt && (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-emerald-800 flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  <span>
                    آخر مزامنة:{" "}
                    {new Intl.DateTimeFormat("ar-EG", {
                      dateStyle: "short",
                      timeStyle: "short",
                    }).format(new Date(sheetLastSyncedAt))}
                  </span>
                </span>
                {sheetLastSyncStatus && (
                  <span className="px-2 py-0.5 rounded-full bg-white text-emerald-700 border border-emerald-200 font-mono text-[11px]">
                    {sheetLastSyncStatus}
                  </span>
                )}
              </div>
            )}

            <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-2.5 text-xs text-slate-700">
              <p className="font-black text-slate-900">خطوات الإعداد (تُعمل مرة واحدة فقط خلال دقيقتين):</p>
              <ol className="list-decimal list-inside space-y-1.5 font-medium leading-relaxed">
                <li>
                  افتح ملف Google Sheet الخاص بالحضور ثم اضغط من القائمة على{" "}
                  <span className="font-bold text-slate-900">Extensions ← Apps Script</span>.
                </li>
                <li>
                  امسح أي كود افتراضي والصق الكود الجاهز بالأسفل ثم اضغط{" "}
                  <span className="font-bold text-slate-900">Save (حفظ)</span>.
                </li>
                <li>
                  اضغط <span className="font-bold text-slate-900">Deploy ← New deployment ← Web app</span>{" "}
                  واجعل <span className="font-bold text-slate-900">Execute as: Me</span> و{" "}
                  <span className="font-bold text-slate-900">Who has access: Anyone</span>.
                </li>
                <li>
                  انسخ رابط <span className="font-mono text-[11px] bg-white px-1.5 py-0.5 rounded border">/exec</span>{" "}
                  والصقه في الحقل التالي ثم اضغط حفظ.
                </li>
              </ol>

              <div className="pt-1 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-black text-slate-600">كود Google Apps Script الجاهز:</span>
                  <button
                    type="button"
                    onClick={() => void handleCopyAppsScriptCode()}
                    disabled={!appsScriptCode || isLoadingSheetConfig}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                  >
                    <Copy className="h-3 w-3" />
                    <span>{copiedAppsScript ? "تم النسخ ✓" : "نسخ كود Apps Script"}</span>
                  </button>
                </div>
                <pre
                  dir="ltr"
                  className="max-h-40 overflow-auto rounded-xl bg-slate-950 text-emerald-300 p-3 text-[11px] font-mono leading-relaxed border border-slate-800"
                >
                  {isLoadingSheetConfig
                    ? "Loading script template..."
                    : appsScriptCode || "// Refresh page to load Apps Script template"}
                </pre>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-black text-slate-800 mb-1">
                  رابط Web App (Google Apps Script URL)
                </label>
                <input
                  type="url"
                  dir="ltr"
                  value={sheetWebhookUrl}
                  onChange={(e) => setSheetWebhookUrl(e.target.value)}
                  placeholder="https://script.google.com/macros/s/AKfycb.../exec"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs font-mono bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-black text-slate-800 mb-1">
                  كلمة مرور Webhook اختيارية (إذا فعلت SECRET_TOKEN في الكود)
                </label>
                <input
                  type="password"
                  dir="ltr"
                  value={sheetSecretToken}
                  onChange={(e) => setSheetSecretToken(e.target.value)}
                  placeholder={hasSheetSecret ? "•••••••• (محفوظ — اتركه فارغاً للإبقاء عليه)" : "اختياري (اتركه فارغاً إذا لم تضعه في الكود)"}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs font-mono bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <label className="flex items-center gap-2.5 p-3 rounded-2xl border border-slate-200 bg-slate-50/70 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sheetAutoSync}
                  onChange={(e) => setSheetAutoSync(e.target.checked)}
                  className="h-4 w-4 accent-emerald-600 rounded"
                />
                <div className="text-xs">
                  <div className="font-black text-slate-900">مزامنة تلقائية فورية عند كل مسح QR أو تسجيل حضور</div>
                  <div className="text-slate-500">يرسل سجل الطالب مباشرة في الخلفية فور تسجيله بدون تأخير على الماسح</div>
                </div>
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isTestingSheetConfig || !sheetWebhookUrl.trim()}
                  onClick={() => void handleTestSheetConfig()}
                  className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                >
                  {isTestingSheetConfig ? (
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                  )}
                  <span>اختبار الاتصال</span>
                </button>
                <button
                  type="button"
                  disabled={isSyncingSheet || !sheetWebhookUrl.trim()}
                  onClick={() =>
                    void handleSyncToGoogleSheetWebhook(
                      activeTab === "scanner" ? getActiveScannerScopeRecords() : filteredRecords,
                      activeTab === "scanner"
                        ? selectedCenter !== "all"
                          ? selectedCenter
                          : undefined
                        : centerFilter !== "all"
                          ? centerFilter
                          : undefined,
                    )
                  }
                  className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                >
                  {isSyncingSheet ? (
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Link2 className="h-3.5 w-3.5" />
                  )}
                  <span>ترحيل السجل الحالي الآن</span>
                </button>
              </div>
              <button
                type="button"
                disabled={isSavingSheetConfig}
                onClick={() => void handleSaveSheetConfig()}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black inline-flex items-center gap-1.5 shadow-sm transition cursor-pointer disabled:opacity-60"
              >
                {isSavingSheetConfig ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                )}
                <span>حفظ الإعدادات</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
