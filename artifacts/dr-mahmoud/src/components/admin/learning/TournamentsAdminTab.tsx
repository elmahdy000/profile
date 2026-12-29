import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Award,
  Bell,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Crown,
  Eye,
  HelpCircle,
  Layers,
  Loader2,
  Medal,
  Play,
  Plus,
  Radio,
  Send,
  ShieldCheck,
  Trophy,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { LiveSpectatorModal } from "@/components/duels/LiveSpectatorModal";
import { AdminTournamentDetailPage } from "./AdminTournamentDetailPage";
import {
  ChampionshipCertificateModal,
  type CertificateData,
} from "@/components/duels/ChampionshipCertificateModal";
import { fireVictoryConfetti, playVictorySound } from "@/components/duels/duelEffects";

interface TournamentsAdminTabProps {
  adminApi: <T = any>(path: string, opts?: RequestInit) => Promise<T>;
}

interface AdminTournamentRow {
  id: number;
  title: string;
  description?: string;
  track: string;
  format: "classic" | "speed" | "accuracy";
  scopeType: string;
  scopeUnit: string | null;
  scopeLesson: string | null;
  bracketSize: number;
  questionsPerRound: number;
  perQuestionSec: number;
  roundWindowHours: number;
  rewardTitle: string;
  allowExternalGuests?: boolean;
  status: string;
  registeredCount: number;
  registrationClosesAt: string;
}

interface ScopeResponse {
  track: string;
  totalCount: number;
  units: Array<{
    unit: string;
    count: number;
    lessons: Array<{ lesson: string; count: number }>;
  }>;
}

interface HofEntry {
  id: number;
  tournamentId: number;
  tournamentTitle: string;
  track: string;
  format: string;
  championTitle: string;
  totalParticipants: number;
  crownedAt: string;
  champion: { id: number; name: string } | null;
  runnerUp: { id: number; name: string } | null;
  thirdPlace: { id: number; name: string } | null;
}

interface MonitorResponse {
  tournament: {
    id: number;
    title: string;
    status: string;
    track: string;
    scopeType: string;
    scopeUnit: string | null;
    scopeLesson: string | null;
    questionsPerRound: number;
    perQuestionSec: number;
  };
  activeRound: {
    roundCode: string;
    roundNameAr: string;
    opensAt: string;
    closesAt: string;
    isBreak?: boolean;
    questionCount: number;
  } | null;
  stats: {
    registeredCount: number;
    startedCount: number;
    completedCount: number;
    notStartedCount: number;
    pendingMatchesCount: number;
  };
  participants: Array<{
    studentId: number;
    name: string;
    isExternalGuest?: boolean;
    phone?: string | null;
    qualifierStarted: boolean;
    qualifierCompleted: boolean;
    qualifierScore: number;
    qualifierCorrectCount: number;
    seed: number | null;
    qualified: boolean;
    eliminatedRound: string | null;
  }>;
  activeMatches: Array<{
    id: number;
    matchOrder: number;
    status: string;
    winReason: string | null;
    player1: { id: number; name: string; played: boolean; score: number } | null;
    player2: { id: number; name: string; played: boolean; score: number } | null;
  }>;
}

type FilterTab = "all" | "active" | "upcoming" | "draft" | "completed" | "hof";
type WizardStep = 1 | 2 | 3 | 4 | 5;

const MODE_CARDS: Array<{
  id: "classic" | "speed" | "accuracy";
  titleAr: string;
  titleEn: string;
  desc: string;
  defaultSec: number;
  img: string;
  imgBg: string;
}> = [
  {
    id: "classic",
    titleAr: "متوازنة",
    titleEn: "Classic",
    desc: "توازن مثالي بين الدقة وسرعة الإجابة",
    defaultSec: 20,
    img: "/images/tournaments/champions-trophy.webp",
    imgBg: "bg-[#0B1533]",
  },
  {
    id: "speed",
    titleAr: "السرعة",
    titleEn: "Speed",
    desc: "أعلى نقاط لأسرع إجابة صحيحة",
    defaultSec: 15,
    img: "/images/games/icon-sprint.webp",
    imgBg: "bg-white",
  },
  {
    id: "accuracy",
    titleAr: "الدقة",
    titleEn: "Accuracy",
    desc: "الأولوية لعدد الإجابات الصحيحة",
    defaultSec: 45,
    img: "/images/tournaments/arena-crest.webp",
    imgBg: "bg-[#0B1533]",
  },
];

const WIZARD_STEPS: Array<{ id: WizardStep; num: string; title: string }> = [
  { id: 1, num: "01", title: "البيانات الأساسية" },
  { id: 2, num: "02", title: "المحتوى الدراسي" },
  { id: 3, num: "03", title: "نظام المنافسة" },
  { id: 4, num: "04", title: "المواعيد والجوائز" },
  { id: 5, num: "05", title: "المراجعة والنشر" },
];

const FORMAT_AR: Record<string, string> = {
  classic: "متوازنة",
  speed: "السرعة",
  accuracy: "الدقة",
};

const STATUS_META: Record<
  string,
  { label: string; cls: string; progress: number }
> = {
  draft: {
    label: "مسودة",
    cls: "bg-slate-100 text-slate-700 border border-slate-200",
    progress: 12,
  },
  registration_open: {
    label: "التسجيل مفتوح",
    cls: "bg-[#10B981]/10 text-[#059669] border border-[#10B981]/25",
    progress: 30,
  },
  registration_closed: {
    label: "بانتظار التصفيات",
    cls: "bg-[#F5B800]/15 text-amber-800 border border-[#F5B800]/35",
    progress: 45,
  },
  qualifiers: {
    label: "جولة التصفيات",
    cls: "bg-[#2563EB]/10 text-[#2563EB] border border-[#2563EB]/25",
    progress: 62,
  },
  knockout: {
    label: "الأدوار النهائية",
    cls: "bg-[#0B1533] text-[#F5B800] border border-[#0B1533]",
    progress: 82,
  },
  completed: {
    label: "مكتملة",
    cls: "bg-[#F5B800]/20 text-amber-900 border border-[#F5B800]/45",
    progress: 100,
  },
  cancelled: {
    label: "ملغاة",
    cls: "bg-red-50 text-red-700 border border-red-200",
    progress: 0,
  },
};

function formatDurationLabel(minutes: number): string {
  if (minutes < 60) return `${minutes} دقيقة`;
  const h = Math.round((minutes / 60) * 10) / 10;
  if (h === 1) return "ساعة واحدة";
  if (h === 2) return "ساعتان";
  if (h === 24) return "يوم واحد (24 س)";
  if (h === 48) return "يومين (48 س)";
  return `${h} ساعة`;
}

function AdminLiveTimer({ targetIso, label }: { targetIso: string; label: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const diff = Math.max(0, new Date(targetIso).getTime() - now);
  const total = Math.floor(diff / 1000);
  const m = Math.floor(total / 60);
  const sec = total % 60;
  const h = Math.floor(m / 60);
  const mm = m % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-black tabular-nums">
      <Clock className="h-3.5 w-3.5 text-[#2563EB]" />
      <span>{label}:</span>
      <span dir="ltr" className="text-[#0B1533]">
        {diff <= 0 ? "00:00" : h > 0 ? `${pad(h)}:${pad(mm)}:${pad(sec)}` : `${pad(mm)}:${pad(sec)}`}
      </span>
    </span>
  );
}

function formatCountdownShort(iso: string): string {
  const diff = new Date(iso).getTime() - Date.now();
  if (diff <= 0) return "انتهى الوقت";
  const hrs = Math.floor(diff / 3_600_000);
  const mins = Math.floor((diff % 3_600_000) / 60_000);
  if (hrs >= 24) {
    const d = Math.floor(hrs / 24);
    return `${d} يوم · ${hrs % 24} س`;
  }
  return `${hrs} س · ${mins} د`;
}

export function TournamentsAdminTab({ adminApi }: TournamentsAdminTabProps) {
  const { toast } = useToast();
  const [list, setList] = useState<AdminTournamentRow[]>([]);
  const [hof, setHof] = useState<HofEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [selectedTournamentId, setSelectedTournamentId] = useState<number | null>(null);
  const [certData, setCertData] = useState<CertificateData | null>(null);
  const [monitorFilter, setMonitorFilter] = useState<"all" | "qualified" | "completed" | "not_started">("all");
  const [monitorSearch, setMonitorSearch] = useState("");
  const [filterTab, setFilterTab] = useState<FilterTab>("all");

  // Wizard Mode (when open, "بطولة جديدة" button hides!)
  const [wizardOpen, setWizardOpen] = useState(false);
  const [step, setStep] = useState<WizardStep>(1);

  // Wizard Form Fields
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [track, setTrack] = useState<"ar" | "en">("ar");
  const [format, setFormat] = useState<"classic" | "speed" | "accuracy">("classic");
  const [scopeType, setScopeType] = useState<"all" | "unit" | "lesson" | "custom">("all");
  const [scopeUnit, setScopeUnit] = useState<string>("");
  const [scopeLesson, setScopeLesson] = useState<string>("");
  const [scopeUnits, setScopeUnits] = useState<string[]>([]);
  const [scopeLessons, setScopeLessons] = useState<Array<{ unit: string; lesson: string }>>([]);
  const [scopes, setScopes] = useState<ScopeResponse | null>(null);
  const [loadingScopes, setLoadingScopes] = useState(false);

  const [bracketSize, setBracketSize] = useState<8 | 16 | 32 | 64>(16);
  const [questionsPerRound, setQuestionsPerRound] = useState(10);
  const [perQuestionSec, setPerQuestionSec] = useState(20);
  const [roundWindowMinutes, setRoundWindowMinutes] = useState(60);
  const [thirdPlaceEnabled, setThirdPlaceEnabled] = useState(true);
  const [allowExternalGuests, setAllowExternalGuests] = useState(false);
  const [rewardTitle, setRewardTitle] = useState("بطل الأسبوع");
  const [regMinutes, setRegMinutes] = useState<number>(60);
  const [customStartIso, setCustomStartIso] = useState<string>("");
  const [creating, setCreating] = useState(false);

  // Live Monitor & Live Match Watch State
  const [monitorData, setMonitorData] = useState<MonitorResponse | null>(null);
  const [monitorLoading, setMonitorLoading] = useState(false);
  const [reminding, setReminding] = useState(false);
  const [watchMatchId, setWatchMatchId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [tRes, hRes] = await Promise.all([
        adminApi<{ tournaments: AdminTournamentRow[] }>("/api/admin/tournaments"),
        adminApi<{ entries: HofEntry[] }>("/api/admin/tournaments/hall-of-fame").catch(() => ({
          entries: [],
        })),
      ]);
      setList(tRes.tournaments || []);
      setHof(hRes.entries || []);
    } catch (err) {
      toast({
        variant: "destructive",
        description: err instanceof Error ? err.message : "فشل تحميل البطولات",
      });
    } finally {
      setLoading(false);
    }
  }, [adminApi, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  // Silent refresh so KPIs and the live monitor never go stale
  const monitorIdRef = useRef<number | null>(null);
  monitorIdRef.current = monitorData?.tournament.id ?? null;
  useEffect(() => {
    if (wizardOpen) return;
    const id = window.setInterval(async () => {
      if (document.hidden) return;
      try {
        const tRes = await adminApi<{ tournaments: AdminTournamentRow[] }>("/api/admin/tournaments");
        setList(tRes.tournaments || []);
        if (monitorIdRef.current) {
          const m = await adminApi<MonitorResponse>(`/api/admin/tournaments/${monitorIdRef.current}/monitor`);
          setMonitorData(m);
        }
      } catch {
        // transient errors ignored
      }
    }, 6000);
    return () => window.clearInterval(id);
  }, [wizardOpen, adminApi]);

  // Fetch real curriculum scopes when wizard opens or track changes
  useEffect(() => {
    if (!wizardOpen) return;
    let cancelled = false;
    setLoadingScopes(true);
    adminApi<ScopeResponse>(`/api/admin/tournaments/scopes?track=${track}`)
      .then((res) => {
        if (cancelled) return;
        setScopes(res);
        setScopeUnit("");
        setScopeLesson("");
        setScopeUnits([]);
        setScopeLessons([]);
      })
      .catch(() => {
        if (!cancelled) setScopes(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingScopes(false);
      });
    return () => {
      cancelled = true;
    };
  }, [wizardOpen, track, adminApi]);

  const selectedUnitObj = scopes?.units.find((u) => u.unit === scopeUnit);
  const customAvailableQuestions = useMemo(() => {
    if (!scopes) return 0;
    let total = 0;
    const uSet = new Set(scopeUnits);
    for (const u of scopes.units) {
      if (uSet.has(u.unit)) {
        total += u.count;
      } else {
        for (const l of u.lessons) {
          if (scopeLessons.some((sl) => sl.unit === u.unit && sl.lesson === l.lesson)) {
            total += l.count;
          }
        }
      }
    }
    return total;
  }, [scopes, scopeUnits, scopeLessons]);

  const availableQuestions =
    scopeType === "all"
      ? (scopes?.totalCount ?? null)
      : scopeType === "unit"
        ? (selectedUnitObj?.count ?? 0)
        : scopeType === "custom"
          ? customAvailableQuestions
          : (selectedUnitObj?.lessons.find((l) => l.lesson === scopeLesson)?.count ?? 0);

  // Executive KPIs computed from real DB rows
  const kpis = useMemo(() => {
    const active = list.filter(
      (t) =>
        t.status === "registration_open" ||
        t.status === "qualifiers" ||
        t.status === "knockout",
    ).length;
    const totalParticipants = list.reduce((sum, t) => sum + (t.registeredCount || 0), 0);
    const liveKnockout = list.filter(
      (t) => t.status === "qualifiers" || t.status === "knockout",
    ).length;
    const awaitingAction = list.filter(
      (t) => t.status === "draft" || t.status === "registration_closed",
    ).length;
    return { active, totalParticipants, liveKnockout, awaitingAction };
  }, [list]);

  // Filtered list by active tab
  const filteredList = useMemo(() => {
    switch (filterTab) {
      case "active":
        return list.filter(
          (t) => t.status === "qualifiers" || t.status === "knockout",
        );
      case "upcoming":
        return list.filter(
          (t) =>
            t.status === "registration_open" || t.status === "registration_closed",
        );
      case "draft":
        return list.filter((t) => t.status === "draft");
      case "completed":
        return list.filter(
          (t) => t.status === "completed" || t.status === "cancelled",
        );
      default:
        return list;
    }
  }, [list, filterTab]);

  const resetWizard = () => {
    setTitle("");
    setDescription("");
    setTrack("ar");
    setFormat("classic");
    setScopeType("all");
    setScopeUnit("");
    setScopeLesson("");
    setScopeUnits([]);
    setScopeLessons([]);
    setBracketSize(16);
    setQuestionsPerRound(10);
    setPerQuestionSec(20);
    setRoundWindowMinutes(60);
    setThirdPlaceEnabled(true);
    setRewardTitle("بطل الأسبوع");
    setRegMinutes(60);
    setCustomStartIso("");
    setStep(1);
    setWizardOpen(false);
  };

  const canAdvanceFromStep = (s: WizardStep): boolean => {
    if (s === 1) return Boolean(title.trim());
    if (s === 2) {
      if (loadingScopes) return false;
      if (scopeType === "unit" && !scopeUnit) return false;
      if (scopeType === "lesson" && (!scopeUnit || !scopeLesson)) return false;
      if (scopeType === "custom" && scopeUnits.length === 0 && scopeLessons.length === 0) return false;
      if (availableQuestions !== null && availableQuestions < questionsPerRound) return false;
      return true;
    }
    return true;
  };

  const handleCreate = async (publishNow: boolean) => {
    if (!title.trim()) {
      toast({ variant: "destructive", description: "أدخل اسم البطولة أولاً." });
      setStep(1);
      return;
    }
    if (availableQuestions !== null && availableQuestions < questionsPerRound) {
      toast({
        variant: "destructive",
        description: `الأسئلة المتاحة (${availableQuestions}) أقل من المطلوب (${questionsPerRound}).`,
      });
      setStep(2);
      return;
    }
    if (publishNow) {
      const ok = window.confirm(
        "سيتم نشر البطولة الآن وإرسال إشعار فوري للطلاب المؤهلين. هل أنت متأكد؟",
      );
      if (!ok) return;
    }
    setCreating(true);
    try {
      const now = Date.now();
      const targetCloseMs = customStartIso
        ? new Date(customStartIso).getTime()
        : now + regMinutes * 60_000;
      if (Number.isNaN(targetCloseMs) || targetCloseMs - now < 5 * 60_000) {
        toast({
          variant: "destructive",
          description: "موعد البداية/غلق التسجيل يجب أن يكون بعد 5 دقائق على الأقل من الآن.",
        });
        setStep(4);
        setCreating(false);
        return;
      }
      const closesIso = new Date(targetCloseMs).toISOString();
      const created = await adminApi<{ id?: number; tournament?: { id: number } }>(
        "/api/admin/tournaments",
        {
          method: "POST",
          body: JSON.stringify({
            title: title.trim(),
            description: description.trim(),
            track,
            format,
            bracketSize,
            scopeType,
            scopeUnit:
              scopeType === "all"
                ? null
                : scopeType === "custom"
                  ? [
                      ...scopeUnits,
                      ...(scopeLessons.length > 0 ? [`${scopeLessons.length} دروس محددة`] : []),
                    ].join(" + ")
                  : scopeUnit,
            scopeLesson: scopeType === "lesson" ? scopeLesson : null,
            scopeUnits: scopeType === "custom" ? scopeUnits : [],
            scopeLessons: scopeType === "custom" ? scopeLessons : [],
            questionsPerRound,
            perQuestionSec,
            roundWindowMinutes,
            roundWindowHours: Math.max(1, Math.ceil(roundWindowMinutes / 60)),
            rewardTitle: rewardTitle.trim() || "بطل البطولة",
            registrationOpensAt: new Date(now).toISOString(),
            registrationClosesAt: closesIso,
            startsAt: closesIso,
            thirdPlaceEnabled,
            allowExternalGuests,
          }),
        },
      );
      const newId = created?.tournament?.id ?? created?.id;
      if (publishNow && newId) {
        await adminApi(`/api/admin/tournaments/${newId}/publish`, { method: "POST" });
        toast({ title: "تم إنشاء البطولة ونشرها للطلاب بنجاح" });
      } else {
        toast({ title: "تم حفظ البطولة كمسودة بنجاح" });
      }
      resetWizard();
      await load();
    } catch (err) {
      toast({
        variant: "destructive",
        description: err instanceof Error ? err.message : "تعذّر حفظ البطولة",
      });
    } finally {
      setCreating(false);
    }
  };

  const runAction = async (
    id: number,
    action: "publish" | "start-qualifiers" | "advance-round" | "cancel",
    okMsg: string,
  ) => {
    if (action === "cancel") {
      if (!window.confirm("هل أنت متأكد من إلغاء هذه البطولة؟ لا يمكن التراجع.")) return;
    }
    if (action === "publish") {
      if (!window.confirm("سيتم فتح التسجيل وإرسال إشعار فوري لجميع الطلاب المؤهلين. متأكد؟"))
        return;
    }
    if (action === "advance-round") {
      if (
        !window.confirm(
          "تحذير: سيتم إغلاق الجولة الحالية فوراً وإقصاء أي طالب/مباراة لم تنتهِ بعد (Walkover / Double No-Show). الأفضل ترك البطولة تتقدم تلقائياً. هل أنت متأكد من الإغلاق المبكر؟",
        )
      )
        return;
    }
    if (action === "start-qualifiers") {
      if (
        !window.confirm(
          "هل أنت متأكد من بدء التصفيات الآن قبل موعدها المحدد؟ (البطولة تبدأ تلقائياً في موعدها.)",
        )
      )
        return;
    }
    setBusyId(id);
    try {
      await adminApi(`/api/admin/tournaments/${id}/${action}`, { method: "POST" });
      toast({ title: okMsg });
      await load();
      if (monitorData?.tournament.id === id) void openMonitor(id);
    } catch (err) {
      toast({
        variant: "destructive",
        description: err instanceof Error ? err.message : "فشل تنفيذ الإجراء",
      });
    } finally {
      setBusyId(null);
    }
  };

  const openMonitor = (id: number) => {
    setSelectedTournamentId(id);
  };

  const handleRemind = async (id: number) => {
    setReminding(true);
    try {
      const res = await adminApi<{ remindedCount: number; message?: string }>(
        `/api/admin/tournaments/${id}/remind`,
        { method: "POST" },
      );
      toast({
        title:
          res.remindedCount > 0
            ? `تم إرسال تذكير إلى ${res.remindedCount} طالب`
            : (res.message ?? "لا يوجد طلاب متأخرون"),
      });
    } catch (err) {
      toast({
        variant: "destructive",
        description: err instanceof Error ? err.message : "تعذّر إرسال التذكير",
      });
    } finally {
      setReminding(false);
    }
  };

  const previewScopeLabel =
    scopeType === "lesson"
      ? scopeLesson || "اختر الدرس"
      : scopeType === "unit"
        ? scopeUnit || "اختر الوحدة"
        : scopeType === "custom"
          ? [...scopeUnits, ...(scopeLessons.length > 0 ? [`${scopeLessons.length} دروس محددة`] : [])].join(" + ") || "اختر الوحدات أو الدروس"
          : "المنهج الكامل";

  const activeModeMeta = MODE_CARDS.find((m) => m.id === format) || MODE_CARDS[0];

  // ── 5-STEP CREATION WIZARD + LIVE PREVIEW (65% / 35%) ───────────────────
  if (wizardOpen) {
    return (
      <div
        className="space-y-5 font-['Alexandria',sans-serif] text-[#172033]"
        dir="rtl"
      >
        {/* Clean Wizard Top Header (NO duplicate "بطولة جديدة" button!) */}
        <div className="rounded-2xl bg-white border border-slate-200 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-11 w-11 rounded-2xl bg-[#0B1533] border border-[#F5B800]/30 overflow-hidden shrink-0">
              <img
                src="/images/tournaments/arena-crest.webp"
                alt=""
                className="h-full w-full object-cover"
              />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-black text-[#172033]">
                إنشاء بطولة جديدة
              </h2>
              <p className="text-xs font-medium text-slate-500">
                اضبط الإعدادات في 5 خطوات واضحة وشاهد شكل البطولة لحظياً عند الطالب
              </p>
            </div>
          </div>
          <Button
            variant="outline"
            onClick={resetWizard}
            className="rounded-xl border-slate-200 text-[#172033] font-bold gap-1.5 cursor-pointer"
          >
            <ArrowRight className="h-4 w-4" /> العودة للبطولات
          </Button>
        </div>

        {/* Stepper Bar */}
        <div className="rounded-2xl bg-white border border-slate-200 p-2 sm:p-2.5 shadow-xs overflow-x-auto">
          <div className="flex items-center gap-1.5 min-w-[540px]">
            {WIZARD_STEPS.map((ws) => {
              const isCurrent = step === ws.id;
              const isDone = step > ws.id;
              return (
                <button
                  key={ws.id}
                  type="button"
                  onClick={() => setStep(ws.id)}
                  className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                    isCurrent
                      ? "bg-[#2563EB] text-white shadow-sm"
                      : isDone
                        ? "bg-[#10B981]/10 text-[#059669]"
                        : "text-slate-500 hover:bg-[#F5F7FB]"
                  }`}
                >
                  <span
                    className={`h-5 w-5 rounded-full text-[10px] font-black grid place-items-center tabular-nums shrink-0 ${
                      isCurrent
                        ? "bg-white/20 text-white"
                        : isDone
                          ? "bg-[#10B981] text-white"
                          : "bg-slate-200 text-slate-600"
                    }`}
                  >
                    {isDone ? <Check className="h-3 w-3" /> : ws.num}
                  </span>
                  <span>{ws.title}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Split Layout: 65% Form / 35% Sticky Live Student Preview */}
        <div className="grid grid-cols-1 xl:grid-cols-[1.85fr_1fr] gap-5 items-start">
          {/* RIGHT: 65% Step Content */}
          <div className="rounded-2xl bg-white border border-slate-200 p-5 sm:p-6 shadow-xs space-y-6">
            {/* STEP 1 — Basic Info & Visual 3D Mode Cards */}
            {step === 1 && (
              <div className="space-y-5">
                <div>
                  <h3 className="text-base font-black text-[#172033]">
                    01 — البيانات الأساسية
                  </h3>
                  <p className="text-xs font-medium text-slate-500 mt-0.5">
                    حدد اسم البطولة والمسار الدراسي ونظام التنافس
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2 space-y-1.5">
                    <label className="text-xs font-extrabold text-[#172033]">
                      اسم البطولة
                    </label>
                    <input
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="مثال: بطولة الوحدة الثانية — أبطال البرمجة"
                      className="w-full h-11 rounded-xl border border-slate-200 bg-[#F5F7FB] px-3.5 text-sm font-bold text-[#172033] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
                    />
                  </div>
                  <div className="sm:col-span-2 space-y-1.5">
                    <label className="text-xs font-extrabold text-[#172033]">
                      وصف مختصر (اختياري)
                    </label>
                    <input
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="جملة تحفيزية تظهر للطلاب داخل بطاقة البطولة"
                      className="w-full h-11 rounded-xl border border-slate-200 bg-[#F5F7FB] px-3.5 text-xs font-bold text-[#172033] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
                    />
                  </div>
                  <div className="sm:col-span-2 space-y-1.5">
                    <label className="text-xs font-extrabold text-[#172033]">
                      المسار الدراسي
                    </label>
                    <div className="grid grid-cols-2 gap-2.5">
                      {(
                        [
                          { id: "ar", label: "مدارس عربي", sub: "بنك الأسئلة العربي" },
                          { id: "en", label: "مدارس لغات (EN)", sub: "بنك الأسئلة الإنجليزي" },
                        ] as const
                      ).map((tr) => (
                        <button
                          key={tr.id}
                          type="button"
                          onClick={() => setTrack(tr.id)}
                          className={`p-3 rounded-xl border-2 text-right transition-all cursor-pointer ${
                            track === tr.id
                              ? "border-[#2563EB] bg-[#2563EB]/5"
                              : "border-slate-200 bg-[#F5F7FB] hover:border-slate-300"
                          }`}
                        >
                          <div className="text-sm font-black text-[#172033]">{tr.label}</div>
                          <div className="text-[11px] font-medium text-slate-500 mt-0.5">
                            {tr.sub}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Visual Mode Selection Cards */}
                <div className="space-y-2.5">
                  <label className="text-xs font-extrabold text-[#172033]">
                    نوع البطولة
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {MODE_CARDS.map((mc) => {
                      const active = format === mc.id;
                      return (
                        <button
                          key={mc.id}
                          type="button"
                          onClick={() => {
                            setFormat(mc.id);
                            setPerQuestionSec(mc.defaultSec);
                          }}
                          className={`rounded-2xl border-2 p-4 text-center space-y-2.5 transition-all cursor-pointer ${
                            active
                              ? "border-[#2563EB] bg-[#2563EB]/5 shadow-sm -translate-y-0.5"
                              : "border-slate-200 bg-white hover:border-slate-300"
                          }`}
                        >
                          <div
                            className={`h-16 w-16 mx-auto rounded-2xl overflow-hidden border ${
                              active ? "border-[#2563EB]/40" : "border-slate-200"
                            } ${mc.imgBg} shadow-xs`}
                          >
                            <img
                              src={mc.img}
                              alt={mc.titleAr}
                              className="h-full w-full object-cover"
                            />
                          </div>
                          <div>
                            <div className="text-sm font-black text-[#172033]">
                              {mc.titleAr}
                            </div>
                            <div className="text-[10px] font-bold text-[#2563EB] uppercase tracking-wider mt-0.5">
                              {mc.titleEn}
                            </div>
                            <p className="text-[11px] font-medium text-slate-500 mt-1 leading-snug">
                              {mc.desc}
                            </p>
                          </div>
                          <div className="text-[11px] font-black text-[#0B1533] bg-[#F5F7FB] rounded-full py-1 px-2.5 inline-block tabular-nums">
                            {mc.defaultSec} ث / سؤال
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* STEP 2 — Curriculum Scope */}
            {step === 2 && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-black text-[#172033]">
                      02 — المحتوى الدراسي
                    </h3>
                    <p className="text-xs font-medium text-slate-500 mt-0.5">
                      اختر هل البطولة على درس محدد أو وحدة كاملة أو المنهج كله
                    </p>
                  </div>
                  <div className="text-xs font-black tabular-nums">
                    {loadingScopes ? (
                      <span className="inline-flex items-center gap-1 text-slate-500">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" /> جاري الفحص...
                      </span>
                    ) : availableQuestions !== null ? (
                      <span
                        className={`px-3 py-1 rounded-full border ${
                          availableQuestions >= questionsPerRound
                            ? "bg-[#10B981]/10 text-[#059669] border-[#10B981]/25"
                            : "bg-red-50 text-red-700 border-red-200"
                        }`}
                      >
                        المتاح: {availableQuestions} سؤال فريد
                      </span>
                    ) : null}
                  </div>
                </div>

                {/* Scope Cards */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {(
                    [
                      { id: "all", label: "المنهج كله", icon: Layers },
                      { id: "unit", label: "وحدة واحدة", icon: BookOpen },
                      { id: "lesson", label: "درس محدد", icon: ShieldCheck },
                      { id: "custom", label: "وحدات / دروس بمزاجك", icon: CheckCircle2 },
                    ] as const
                  ).map((sc) => {
                    const Icon = sc.icon;
                    const active = scopeType === sc.id;
                    return (
                      <button
                        key={sc.id}
                        type="button"
                        onClick={() => {
                          setScopeType(sc.id);
                          if (sc.id === "all") {
                            setScopeUnit("");
                            setScopeLesson("");
                          }
                        }}
                        className={`rounded-2xl border-2 p-3.5 flex flex-col items-center gap-2 transition-all cursor-pointer ${
                          active
                            ? "border-[#2563EB] bg-[#2563EB]/5 text-[#2563EB]"
                            : "border-slate-200 bg-[#F5F7FB] text-slate-600 hover:border-slate-300"
                        }`}
                      >
                        <Icon className="h-5 w-5" />
                        <span className="text-xs font-black">{sc.label}</span>
                      </button>
                    );
                  })}
                </div>

                {(scopeType === "unit" || scopeType === "lesson") && (
                  <div className="space-y-1.5">
                    <label className="text-xs font-extrabold text-[#172033]">
                      اختر الوحدة
                    </label>
                    <select
                      value={scopeUnit}
                      onChange={(e) => {
                        setScopeUnit(e.target.value);
                        setScopeLesson("");
                      }}
                      className="w-full h-11 rounded-xl border border-slate-200 bg-[#F5F7FB] px-3.5 text-sm font-bold text-[#172033]"
                    >
                      <option value="">-- اختر الوحدة --</option>
                      {(scopes?.units || []).map((u) => (
                        <option key={u.unit} value={u.unit}>
                          {u.unit} ({u.count} سؤال فريد)
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {scopeType === "custom" && (
                  <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-[#F5F7FB] p-3 max-h-80 overflow-y-auto">
                    <div className="flex items-center justify-between text-xs font-extrabold text-[#172033]">
                      <span>اختر أكثر من وحدة أو حدد دروساً معينة:</span>
                      <span className="text-[#2563EB]">
                        {scopeUnits.length} وحدة · {scopeLessons.length} درس
                      </span>
                    </div>
                    {(scopes?.units || []).map((u) => {
                      const unitChecked = scopeUnits.includes(u.unit);
                      return (
                        <div key={u.unit} className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
                          <label className="flex items-center justify-between gap-2 cursor-pointer">
                            <span className="flex items-center gap-2 min-w-0">
                              <input
                                type="checkbox"
                                checked={unitChecked}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setScopeUnits((prev) => Array.from(new Set([...prev, u.unit])));
                                    setScopeLessons((prev) => prev.filter((l) => l.unit !== u.unit));
                                  } else {
                                    setScopeUnits((prev) => prev.filter((x) => x !== u.unit));
                                  }
                                }}
                                className="h-4 w-4 accent-[#2563EB] rounded shrink-0"
                              />
                              <span className="text-xs font-black text-[#172033] leading-snug break-words">
                                {u.unit} (الوحدة كاملة)
                              </span>
                            </span>
                            <span className="text-[11px] font-black text-[#2563EB] shrink-0">
                              {u.count} سؤال
                            </span>
                          </label>
                          {!unitChecked && (
                            <div className="grid grid-cols-1 gap-1.5 pr-6 pt-1.5 border-t border-slate-100">
                              {u.lessons.map((l) => {
                                const lChecked = scopeLessons.some(
                                  (sl) => sl.unit === u.unit && sl.lesson === l.lesson,
                                );
                                return (
                                  <label
                                    key={l.lesson}
                                    className="flex items-center justify-between gap-2 text-xs cursor-pointer hover:text-[#2563EB]"
                                  >
                                    <span className="flex items-center gap-2 min-w-0">
                                      <input
                                        type="checkbox"
                                        checked={lChecked}
                                        onChange={(e) => {
                                          if (e.target.checked) {
                                            setScopeLessons((prev) => [
                                              ...prev,
                                              { unit: u.unit, lesson: l.lesson },
                                            ]);
                                          } else {
                                            setScopeLessons((prev) =>
                                              prev.filter(
                                                (x) => !(x.unit === u.unit && x.lesson === l.lesson),
                                              ),
                                            );
                                          }
                                        }}
                                        className="h-3.5 w-3.5 accent-[#2563EB] rounded shrink-0"
                                      />
                                      <span className="font-semibold text-slate-700 leading-snug break-words">
                                        {l.lesson}
                                      </span>
                                    </span>
                                    <span className="text-[10px] text-slate-500 shrink-0">
                                      {l.count} سؤال
                                    </span>
                                  </label>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {scopeType === "lesson" && (
                  <div className="space-y-1.5">
                    <label className="text-xs font-extrabold text-[#172033]">
                      اختر الدرس
                    </label>
                    <select
                      value={scopeLesson}
                      onChange={(e) => setScopeLesson(e.target.value)}
                      disabled={!scopeUnit}
                      className="w-full h-11 rounded-xl border border-slate-200 bg-[#F5F7FB] px-3.5 text-sm font-bold text-[#172033] disabled:opacity-50"
                    >
                      <option value="">-- اختر الدرس --</option>
                      {(selectedUnitObj?.lessons || []).map((l) => (
                        <option key={l.lesson} value={l.lesson}>
                          {l.lesson} ({l.count} سؤال فريد)
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="space-y-2 pt-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-extrabold text-[#172033]">
                      عدد الأسئلة في كل جولة
                    </label>
                    <span className="text-sm font-black text-[#2563EB] tabular-nums">
                      {questionsPerRound} سؤال
                    </span>
                  </div>
                  <div className="grid grid-cols-5 gap-2">
                    {[5, 10, 15, 20, 25].map((cnt) => (
                      <button
                        key={cnt}
                        type="button"
                        onClick={() => setQuestionsPerRound(cnt)}
                        className={`h-10 rounded-xl border font-black text-xs tabular-nums transition-all cursor-pointer ${
                          questionsPerRound === cnt
                            ? "border-[#2563EB] bg-[#2563EB] text-white"
                            : "border-slate-200 bg-[#F5F7FB] text-[#172033] hover:border-slate-300"
                        }`}
                      >
                        {cnt}
                      </button>
                    ))}
                  </div>
                  <p className="text-[11px] font-medium text-slate-500">
                    يتم اختيار الأسئلة تلقائياً بدون تكرار داخل الجولة أو بين الجولات المتتالية.
                  </p>
                </div>
              </div>
            )}

            {/* STEP 3 — Competition Rules */}
            {step === 3 && (
              <div className="space-y-5">
                <div>
                  <h3 className="text-base font-black text-[#172033]">
                    03 — نظام المنافسة
                  </h3>
                  <p className="text-xs font-medium text-slate-500 mt-0.5">
                    حدد حجم الشجرة الإقصائية، زمن كل سؤال، ومدة كل دور
                  </p>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-extrabold text-[#172033]">
                    حجم الشجرة الإقصائية القصوى
                  </label>
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                    {([8, 16, 32, 64] as const).map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => setBracketSize(sz)}
                        className={`rounded-2xl border-2 p-4 text-right transition-all cursor-pointer ${
                          bracketSize === sz
                            ? "border-[#2563EB] bg-[#2563EB]/5"
                            : "border-slate-200 bg-[#F5F7FB] hover:border-slate-300"
                        }`}
                      >
                        <div className="text-lg font-black text-[#172033] tabular-nums">
                          {sz} متأهل
                        </div>
                        <div className="text-[11px] font-medium text-slate-500 mt-0.5">
                          {sz === 8
                            ? "ربع ← نصف ← النهائي"
                            : sz === 16
                              ? "دور 16 ← ربع ← نصف ← النهائي"
                              : sz === 32
                                ? "دور 32 ← 16 ← ربع ← نصف ← النهائي"
                                : "دور 64 ← 32 ← 16 ← ربع ← نصف ← النهائي"}
                        </div>
                      </button>
                    ))}
                  </div>
                  <p className="text-[11px] font-medium text-slate-500">
                    إذا شارك عدد أقل من الطلاب، تتقلص الشجرة تلقائياً لأقرب دور فعلي بدون أدوار وهمية.
                  </p>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-extrabold text-[#172033]">
                    زمن الإجابة لكل سؤال
                  </label>
                  <div className="grid grid-cols-5 gap-2">
                    {[15, 20, 30, 45, 60].map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => setPerQuestionSec(sec)}
                        className={`h-10 rounded-xl border font-black text-xs tabular-nums transition-all cursor-pointer ${
                          perQuestionSec === sec
                            ? "border-[#2563EB] bg-[#2563EB] text-white"
                            : "border-slate-200 bg-[#F5F7FB] text-[#172033] hover:border-slate-300"
                        }`}
                      >
                        {sec} ث
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-extrabold text-[#172033]">
                    مدة كل جولة / دور (مرنة للتجربة والبطولات السريعة)
                  </label>
                  <div className="grid grid-cols-5 gap-2">
                    {[
                      { m: 15, label: "15 دقيقة" },
                      { m: 30, label: "30 دقيقة" },
                      { m: 60, label: "ساعة" },
                      { m: 180, label: "3 ساعات" },
                      { m: 1440, label: "24 ساعة" },
                    ].map((opt) => (
                      <button
                        key={opt.m}
                        type="button"
                        onClick={() => setRoundWindowMinutes(opt.m)}
                        className={`h-10 rounded-xl border font-black text-xs transition-all cursor-pointer ${
                          roundWindowMinutes === opt.m
                            ? "border-[#2563EB] bg-[#2563EB] text-white"
                            : "border-slate-200 bg-[#F5F7FB] text-[#172033] hover:border-slate-300"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-[#F5F7FB] px-4 h-11">
                  <span className="text-xs font-bold text-[#172033]">
                    مباراة تحديد المركز الثالث
                  </span>
                  <button
                    type="button"
                    onClick={() => setThirdPlaceEnabled((v) => !v)}
                    className={`h-6 w-11 rounded-full transition-colors p-0.5 cursor-pointer ${
                      thirdPlaceEnabled ? "bg-[#10B981]" : "bg-slate-300"
                    }`}
                  >
                    <div
                      className={`h-5 w-5 rounded-full bg-white shadow transition-transform ${
                        thirdPlaceEnabled ? "-translate-x-5" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-2.5">
                  <div>
                    <span className="block text-xs font-black text-[#172033]">
                      مفتوحة لطلاب من خارج المنصة (رابط دعوة عام)
                    </span>
                    <span className="block text-[11px] text-slate-500">
                      يولّد رابط تسجيل سريع بالاسم والموبايل ورمز PIN بدون فتح باقي المنصة.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAllowExternalGuests((v) => !v)}
                    className={`h-6 w-11 shrink-0 rounded-full transition-colors p-0.5 cursor-pointer ${
                      allowExternalGuests ? "bg-[#10B981]" : "bg-slate-300"
                    }`}
                  >
                    <div
                      className={`h-5 w-5 rounded-full bg-white shadow transition-transform ${
                        allowExternalGuests ? "-translate-x-5" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>
              </div>
            )}

            {/* STEP 4 — Schedule & Rewards */}
            {step === 4 && (
              <div className="space-y-5">
                <div>
                  <h3 className="text-base font-black text-[#172033]">
                    04 — المواعيد والجوائز
                  </h3>
                  <p className="text-xs font-medium text-slate-500 mt-0.5">
                    اختر بداية بعد دقائق/ساعات للتجربة السريعة أو حدد تاريخاً وساعة بالضبط
                  </p>
                </div>

                <div className="space-y-2.5">
                  <label className="text-xs font-extrabold text-[#172033]">
                    موعد غلق التسجيل وبداية البطولة
                  </label>
                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                    {[
                      { m: 15, label: "بعد 15 د" },
                      { m: 30, label: "بعد 30 د" },
                      { m: 60, label: "بعد ساعة" },
                      { m: 180, label: "بعد 3 س" },
                      { m: 1440, label: "بعد 24 س" },
                    ].map((opt) => (
                      <button
                        key={opt.m}
                        type="button"
                        onClick={() => {
                          setRegMinutes(opt.m);
                          setCustomStartIso("");
                        }}
                        className={`h-10 rounded-xl border text-xs font-black transition-all cursor-pointer ${
                          !customStartIso && regMinutes === opt.m
                            ? "border-[#2563EB] bg-[#2563EB] text-white"
                            : "border-slate-200 bg-[#F5F7FB] text-[#172033]"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <div className="space-y-1 pt-1">
                    <label className="text-[11px] font-bold text-slate-500">
                      أو اختر تاريخاً وساعة محددة للبداية:
                    </label>
                    <input
                      type="datetime-local"
                      value={customStartIso}
                      onChange={(e) => setCustomStartIso(e.target.value)}
                      dir="ltr"
                      className="w-full h-11 rounded-xl border border-slate-200 bg-[#F5F7FB] px-3.5 text-xs font-bold text-[#172033]"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-extrabold text-[#172033]">
                    لقب / جائزة البطل
                  </label>
                  <input
                    value={rewardTitle}
                    onChange={(e) => setRewardTitle(e.target.value)}
                    placeholder="مثال: بطل الأسبوع + شهادة تقدير"
                    className="w-full h-11 rounded-xl border border-slate-200 bg-[#F5F7FB] px-3.5 text-sm font-bold text-[#172033]"
                  />
                </div>

                <div className="rounded-2xl border border-slate-200 bg-[#F5F7FB] p-4 flex items-center gap-3">
                  <Calendar className="h-5 w-5 text-[#2563EB] shrink-0" />
                  <p className="text-xs font-medium text-slate-600 leading-relaxed">
                    يُفتح التسجيل فور النشر ويُغلق{" "}
                    <strong className="text-[#172033]">
                      {customStartIso
                        ? new Date(customStartIso).toLocaleString("ar-EG")
                        : `بعد ${formatDurationLabel(regMinutes)}`}
                    </strong>
                    ، ومدة كل جولة{" "}
                    <strong className="text-[#172033]">
                      {formatDurationLabel(roundWindowMinutes)}
                    </strong>
                    .
                  </p>
                </div>
              </div>
            )}

            {/* STEP 5 — Review & Publish */}
            {step === 5 && (
              <div className="space-y-5">
                <div>
                  <h3 className="text-base font-black text-[#172033]">
                    05 — المراجعة والنشر
                  </h3>
                  <p className="text-xs font-medium text-slate-500 mt-0.5">
                    راجع كل الإعدادات قبل الحفظ كمسودة أو النشر للطلاب
                  </p>
                </div>

                <div className="space-y-2.5">
                  {[
                    {
                      ok: Boolean(title.trim()),
                      label: "اسم البطولة",
                      val: title.trim() || "غير محدد",
                    },
                    {
                      ok: true,
                      label: "المسار والنظام",
                      val: `${track === "en" ? "مدارس لغات (EN)" : "مدارس عربي"} · ${activeModeMeta.titleAr} (${activeModeMeta.titleEn})`,
                    },
                    {
                      ok:
                        availableQuestions === null ||
                        availableQuestions >= questionsPerRound,
                      label: "نطاق الأسئلة وتوفرها",
                      val: `${previewScopeLabel} — ${questionsPerRound} سؤال (متاح ${availableQuestions ?? "..."})`,
                    },
                    {
                      ok: true,
                      label: "الشجرة والوقت",
                      val: `${bracketSize} متأهل · ${perQuestionSec} ث/سؤال · ${formatDurationLabel(roundWindowMinutes)}/دور`,
                    },
                    {
                      ok: true,
                      label: "الجائزة وموعد البداية",
                      val: `${rewardTitle || "بطل البطولة"} · ${
                        customStartIso
                          ? new Date(customStartIso).toLocaleString("ar-EG")
                          : `بعد ${formatDurationLabel(regMinutes)}`
                      }`,
                    },
                  ].map((row, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-slate-200 bg-[#F5F7FB] px-4 py-3 flex items-center justify-between gap-3 text-xs"
                    >
                      <span className="inline-flex items-center gap-2 font-bold text-slate-600">
                        {row.ok ? (
                          <CheckCircle2 className="h-4 w-4 text-[#10B981] shrink-0" />
                        ) : (
                          <AlertCircle className="h-4 w-4 text-red-600 shrink-0" />
                        )}
                        {row.label}
                      </span>
                      <span className="font-black text-[#172033] truncate">{row.val}</span>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                  <Button
                    disabled={creating}
                    variant="outline"
                    onClick={() => void handleCreate(false)}
                    className="h-12 rounded-xl border-slate-300 text-[#172033] font-black cursor-pointer"
                  >
                    {creating ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      "حفظ كمسودة (بدون إعلان)"
                    )}
                  </Button>
                  <Button
                    disabled={creating}
                    onClick={() => void handleCreate(true)}
                    className="h-12 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white font-black gap-2 shadow-sm cursor-pointer"
                  >
                    {creating ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <>
                        <Send className="h-4 w-4" />
                        حفظ ونشر للطلاب الآن
                      </>
                    )}
                  </Button>
                </div>
              </div>
            )}

            {/* Wizard Footer Navigation */}
            <div className="flex items-center justify-between border-t border-slate-100 pt-4">
              <Button
                variant="outline"
                disabled={step === 1}
                onClick={() => setStep((s) => Math.max(1, s - 1) as WizardStep)}
                className="rounded-xl border-slate-200 font-bold gap-1.5 cursor-pointer"
              >
                <ArrowRight className="h-4 w-4" /> السابق
              </Button>
              <span className="text-xs font-bold text-slate-400 tabular-nums">
                خطوة {step} من 5
              </span>
              {step < 5 ? (
                <Button
                  disabled={!canAdvanceFromStep(step)}
                  onClick={() => setStep((s) => Math.min(5, s + 1) as WizardStep)}
                  className="rounded-xl bg-[#2563EB] hover:bg-[#1d4ed8] text-white font-black gap-1.5 px-6 cursor-pointer"
                >
                  التالي <ArrowLeft className="h-4 w-4" />
                </Button>
              ) : (
                <span className="w-20" />
              )}
            </div>
          </div>

          {/* LEFT: 35% Sticky Live Student Preview */}
          <div className="xl:sticky xl:top-6 space-y-3">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-black text-[#172033] dark:text-white">
                معاينة حية عند الطالب
              </span>
              <span className="inline-flex items-center gap-1.5 text-[10px] font-bold text-[#10B981]">
                <span className="h-2 w-2 rounded-full bg-[#10B981] animate-pulse" />
                تتحدث تلقائياً
              </span>
            </div>

            <div className="rounded-2xl bg-[#0B1533] border border-[#F5B800]/30 text-white p-5 space-y-4 shadow-xl">
              {/* Trophy + Badge */}
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1.5 min-w-0">
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#F5B800]/15 border border-[#F5B800]/35 text-[#F5B800] text-[10px] font-black">
                    {activeModeMeta.titleAr} · {activeModeMeta.titleEn}
                  </span>
                  <h4 className="text-base font-black text-white leading-snug break-words">
                    {title.trim() || "اسم البطولة يظهر هنا"}
                  </h4>
                  <p className="text-[11px] text-slate-300 font-medium truncate">
                    {previewScopeLabel}
                  </p>
                </div>
                <div className="h-16 w-16 rounded-2xl bg-[#081028] border border-[#F5B800]/35 overflow-hidden shrink-0 shadow-md">
                  <img
                    src="/images/tournaments/champions-trophy.webp"
                    alt=""
                    className="h-full w-full object-cover"
                  />
                </div>
              </div>

              {/* Countdown */}
              <div className="rounded-xl bg-white/8 border border-white/10 px-3.5 py-2.5 flex items-center justify-between text-xs tabular-nums">
                <span className="text-slate-300 font-bold flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-[#F5B800]" />
                  يُغلق التسجيل
                </span>
                <span className="font-black text-[#F5B800]">
                  {customStartIso
                    ? new Date(customStartIso).toLocaleTimeString("ar-EG", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })
                    : `خلال ${formatDurationLabel(regMinutes)}`}
                </span>
              </div>

              {/* Specs Grid */}
              <div className="grid grid-cols-3 gap-2 text-center tabular-nums">
                <div className="rounded-xl bg-white/6 p-2.5">
                  <div className="text-[10px] text-slate-400 font-bold">المتأهلون</div>
                  <div className="text-sm font-black text-white mt-0.5">
                    {bracketSize}
                  </div>
                </div>
                <div className="rounded-xl bg-white/6 p-2.5">
                  <div className="text-[10px] text-slate-400 font-bold">الأسئلة</div>
                  <div className="text-sm font-black text-white mt-0.5">
                    {questionsPerRound}
                  </div>
                </div>
                <div className="rounded-xl bg-white/6 p-2.5">
                  <div className="text-[10px] text-slate-400 font-bold">الوقت</div>
                  <div className="text-sm font-black text-white mt-0.5">
                    {perQuestionSec}ث
                  </div>
                </div>
              </div>

              {/* Reward Chip */}
              <div className="flex items-center gap-2 text-xs font-bold text-[#F5B800]">
                <Medal className="h-4 w-4 shrink-0" />
                <span className="truncate">{rewardTitle.trim() || "بطل البطولة"}</span>
              </div>

              {/* CTA Preview */}
              <div className="w-full h-10 rounded-xl bg-[#2563EB] text-white text-xs font-black grid place-items-center shadow-sm">
                سجّل الآن في البطولة
              </div>

              {/* Mini Bracket Tree Preview */}
              <div className="border-t border-white/10 pt-3.5 space-y-2">
                <div className="text-[10px] font-bold text-slate-400">
                  معاينة مصغرة لشجرة المواجهات ({bracketSize})
                </div>
                <div className="grid grid-cols-3 gap-2 items-center">
                  <div className="space-y-1.5">
                    {Array.from({ length: bracketSize === 16 ? 4 : 2 }).map((_, i) => (
                      <div
                        key={i}
                        className="h-2.5 rounded-full bg-white/15 border border-white/10"
                      />
                    ))}
                  </div>
                  <div className="space-y-3">
                    {Array.from({ length: bracketSize === 16 ? 2 : 1 }).map((_, i) => (
                      <div
                        key={i}
                        className="h-2.5 rounded-full bg-[#2563EB]/60 border border-[#2563EB]"
                      />
                    ))}
                  </div>
                  <div className="flex items-center justify-center">
                    <div className="h-6 w-full rounded-lg bg-[#F5B800]/25 border border-[#F5B800]/60 grid place-items-center">
                      <Crown className="h-3.5 w-3.5 text-[#F5B800]" />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ── DEDICATED SINGLE-TOURNAMENT FULL PAGE ────────────────────────────────
  if (selectedTournamentId !== null) {
    return (
      <AdminTournamentDetailPage
        tournamentId={selectedTournamentId}
        adminApi={adminApi}
        onBack={() => {
          setSelectedTournamentId(null);
          void load();
        }}
      />
    );
  }

  // ── MAIN EXECUTIVE DASHBOARD ─────────────────────────────────────────────
  return (
    <div className="space-y-5 font-['Alexandria',sans-serif] text-[#172033]" dir="rtl">
      {/* Top Executive Title Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-black text-[#172033] dark:text-white">
            إدارة البطولات — ساحة الأبطال
          </h2>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mt-0.5">
            اضغط على أي بطولة لفتح صفحتها المستقلة (المواجهات، المجموعات، المشاركون، والشهادات)
          </p>
        </div>
        <Button
          onClick={() => setWizardOpen(true)}
          className="h-10 px-5 rounded-xl bg-[#2563EB] hover:bg-[#1d4ed8] text-white font-black gap-2 shadow-sm cursor-pointer"
        >
          <Plus className="h-4 w-4" /> بطولة جديدة
        </Button>
      </div>

      {/* 4 Executive KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        {[
          {
            label: "البطولات النشطة",
            val: kpis.active,
            icon: Trophy,
            accent: "text-[#2563EB] bg-[#2563EB]/10",
          },
          {
            label: "إجمالي المشاركين",
            val: kpis.totalParticipants.toLocaleString("en-US"),
            icon: Users,
            accent: "text-[#10B981] bg-[#10B981]/10",
          },
          {
            label: "المباريات الجارية",
            val: kpis.liveKnockout,
            icon: Activity,
            accent: "text-[#0B1533] bg-[#F5B800]/20",
          },
          {
            label: "بانتظار التدخل",
            val: kpis.awaitingAction,
            icon: AlertCircle,
            accent: "text-amber-700 bg-amber-100",
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-2xl bg-white border border-slate-200 p-4 flex items-center justify-between gap-3 shadow-xs"
            >
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-500 truncate">
                  {card.label}
                </div>
                <div className="text-2xl font-black text-[#172033] tabular-nums mt-1">
                  {card.val}
                </div>
              </div>
              <div
                className={`h-11 w-11 rounded-2xl grid place-items-center shrink-0 ${card.accent}`}
              >
                <Icon className="h-5 w-5" />
              </div>
            </div>
          );
        })}
      </div>

      {/* Clear Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-2xl bg-white border border-slate-200 p-1.5 shadow-xs">
        {(
          [
            { id: "all", label: "جميع البطولات" },
            { id: "active", label: "الجارية" },
            { id: "upcoming", label: "القادمة" },
            { id: "draft", label: "المسودات" },
            { id: "completed", label: "المكتملة" },
            { id: "hof", label: "قاعة الأبطال" },
          ] as Array<{ id: FilterTab; label: string }>
        ).map((ft) => (
          <button
            key={ft.id}
            type="button"
            onClick={() => setFilterTab(ft.id)}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
              filterTab === ft.id
                ? ft.id === "hof"
                  ? "bg-[#0B1533] text-[#F5B800] shadow-xs"
                  : "bg-[#2563EB] text-white shadow-xs"
                : "text-slate-600 hover:bg-[#F5F7FB]"
            }`}
          >
            {ft.label}
          </button>
        ))}
      </div>

      {/* Live Monitor Drawer Panel */}
      {(monitorLoading || monitorData) && (
        <div className="rounded-2xl border border-[#2563EB]/30 bg-white p-5 space-y-4 shadow-md">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2 min-w-0">
              <Activity className="h-4 w-4 text-[#2563EB] shrink-0" />
              <h3 className="text-sm font-black text-[#172033] truncate">
                المتابعة الحية: {monitorData?.tournament.title ?? "..."}
              </h3>
            </div>
            <div className="flex items-center gap-2">
              {monitorData &&
                (monitorData.tournament.status === "qualifiers" ||
                  monitorData.tournament.status === "knockout") && (
                  <Button
                    size="sm"
                    disabled={reminding}
                    onClick={() => void handleRemind(monitorData.tournament.id)}
                    className="bg-[#0B1533] hover:bg-[#13224f] text-[#F5B800] font-black rounded-xl gap-1.5 cursor-pointer"
                  >
                    {reminding ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Bell className="h-3.5 w-3.5" />
                    )}
                    تذكير المتأخرين
                  </Button>
                )}
              <Button
                size="sm"
                variant="outline"
                onClick={() => setMonitorData(null)}
                className="rounded-xl gap-1 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" /> إغلاق
              </Button>
            </div>
          </div>

          {monitorLoading && !monitorData ? (
            <div className="py-8 grid place-items-center">
              <Loader2 className="h-6 w-6 animate-spin text-[#2563EB]" />
            </div>
          ) : monitorData ? (
            <div className="space-y-4">
              {monitorData.activeRound && (
                <div
                  className={`rounded-xl border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 ${
                    new Date(monitorData.activeRound.opensAt).getTime() > Date.now()
                      ? "bg-amber-50 border-amber-200 text-amber-900"
                      : "bg-[#2563EB]/6 border-[#2563EB]/20 text-[#172033]"
                  }`}
                >
                  <span className="text-xs font-black">
                    {new Date(monitorData.activeRound.opensAt).getTime() > Date.now()
                      ? `استراحة قصيرة قبل ${monitorData.activeRound.roundNameAr}`
                      : `الجولة النشطة: ${monitorData.activeRound.roundNameAr} (تقفل تلقائي لو الكل خلص)`}
                  </span>
                  <AdminLiveTimer
                    targetIso={
                      new Date(monitorData.activeRound.opensAt).getTime() > Date.now()
                        ? monitorData.activeRound.opensAt
                        : monitorData.activeRound.closesAt
                    }
                    label={
                      new Date(monitorData.activeRound.opensAt).getTime() > Date.now()
                        ? "بتفتح بعد"
                        : "بتقفل بعد"
                    }
                  />
                </div>
              )}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="rounded-xl bg-[#F5F7FB] border border-slate-200 p-3">
                  <div className="text-[11px] font-bold text-slate-500">المسجلون</div>
                  <div className="text-xl font-black text-[#172033] tabular-nums">
                    {monitorData.stats.registeredCount}
                  </div>
                </div>
                <div className="rounded-xl bg-[#2563EB]/8 border border-[#2563EB]/20 p-3">
                  <div className="text-[11px] font-bold text-[#2563EB]">بدأوا</div>
                  <div className="text-xl font-black text-[#2563EB] tabular-nums">
                    {monitorData.stats.startedCount}
                  </div>
                </div>
                <div className="rounded-xl bg-[#10B981]/8 border border-[#10B981]/20 p-3">
                  <div className="text-[11px] font-bold text-[#059669]">أتموا الحل</div>
                  <div className="text-xl font-black text-[#059669] tabular-nums">
                    {monitorData.stats.completedCount}
                  </div>
                </div>
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3">
                  <div className="text-[11px] font-bold text-amber-800">لم يبدأوا</div>
                  <div className="text-xl font-black text-amber-800 tabular-nums">
                    {monitorData.stats.notStartedCount}
                  </div>
                </div>
              </div>

              {/* Active Matches with Admin Live Watch */}
              {monitorData.activeMatches.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-black text-[#172033]">
                    مواجهات الجولة الحالية — مشاهدة حية بدون تدخل
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {monitorData.activeMatches.map((m) => (
                      <div
                        key={m.id}
                        className="rounded-xl border border-slate-200 bg-[#F5F7FB] p-3 space-y-2 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold text-slate-500">
                            مباراة #{m.matchOrder + 1}
                          </span>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setWatchMatchId(m.id)}
                            className="h-7 px-2.5 rounded-lg bg-[#0B1533] hover:bg-[#13224f] text-[#F5B800] border-[#0B1533] text-[11px] font-black gap-1 cursor-pointer"
                          >
                            <Eye className="h-3 w-3" /> مشاهدة حية
                          </Button>
                        </div>
                        {[m.player1, m.player2].map((p, idx) => (
                          <div key={idx} className="flex items-center justify-between gap-2">
                            <span className="font-bold text-[#172033] truncate">
                              {p?.name ?? "BYE"}
                            </span>
                            {p ? (
                              p.played ? (
                                <span className="text-[#059669] font-black tabular-nums">
                                  {p.score} ن
                                </span>
                              ) : (
                                <span className="text-amber-700 font-bold">قيد اللعب / الانتظار</span>
                              )
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[
                      { key: "all" as const, label: `الكل (${monitorData.participants.length})` },
                      {
                        key: "qualified" as const,
                        label: `المتأهلون (${monitorData.participants.filter((p) => p.qualified).length})`,
                      },
                      {
                        key: "completed" as const,
                        label: `أتموا الحل (${monitorData.participants.filter((p) => p.qualifierCompleted).length})`,
                      },
                      {
                        key: "not_started" as const,
                        label: `لم يبدأوا (${monitorData.participants.filter((p) => !p.qualifierStarted).length})`,
                      },
                    ].map((f) => (
                      <button
                        key={f.key}
                        type="button"
                        onClick={() => setMonitorFilter(f.key)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition cursor-pointer ${
                          monitorFilter === f.key
                            ? "bg-[#2563EB] text-white"
                            : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={monitorSearch}
                    onChange={(e) => setMonitorSearch(e.target.value)}
                    placeholder="ابحث عن طالب..."
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-bold text-[#172033] w-full sm:w-48 focus:outline-none focus:border-[#2563EB]"
                  />
                </div>

                {(() => {
                  const mq = monitorSearch.trim().toLowerCase();
                  const rows = [...monitorData.participants]
                    .filter((p) => {
                      if (monitorFilter === "qualified" && !p.qualified) return false;
                      if (monitorFilter === "completed" && !p.qualifierCompleted) return false;
                      if (monitorFilter === "not_started" && p.qualifierStarted) return false;
                      if (mq && !p.name.toLowerCase().includes(mq)) return false;
                      return true;
                    })
                    .sort((a, b) => {
                      if (a.qualified !== b.qualified) return a.qualified ? -1 : 1;
                      if ((a.seed ?? 999) !== (b.seed ?? 999)) return (a.seed ?? 999) - (b.seed ?? 999);
                      if (a.qualifierCompleted !== b.qualifierCompleted) return a.qualifierCompleted ? -1 : 1;
                      return (b.qualifierScore ?? 0) - (a.qualifierScore ?? 0);
                    });

                  if (rows.length === 0) {
                    return (
                      <div className="p-4 text-center text-xs font-bold text-slate-400">
                        لا يوجد طلاب مطابقون للفلتر الحالي.
                      </div>
                    );
                  }

                  return (
                    <div className="max-h-56 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                      {rows.map((p) => (
                        <div
                          key={p.studentId}
                          className={`rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs border ${
                            p.qualified
                              ? "bg-emerald-50/80 border-emerald-300"
                              : p.qualifierCompleted
                                ? "bg-white border-slate-200"
                                : "bg-white/60 border-slate-200/70"
                          }`}
                        >
                          <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                            {p.seed && (
                              <span className="px-1.5 py-0.5 rounded bg-[#0B1533] text-[#F5B800] text-[10px] font-black tabular-nums shrink-0">
                                #{p.seed}
                              </span>
                            )}
                            <span className="font-bold text-[#172033] truncate">{p.name}</span>
                            {p.isExternalGuest && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-black shrink-0">
                                ضيف{p.phone ? ` · ${p.phone}` : ""}
                              </span>
                            )}
                          </div>
                          <span className="shrink-0 font-black tabular-nums">
                            {p.qualifierCompleted ? (
                              <span className={p.qualified ? "text-emerald-700" : "text-[#2563EB]"}>
                                {p.qualifierScore} ن
                              </span>
                            ) : p.qualifierStarted ? (
                              <span className="text-amber-600">قيد الحل</span>
                            ) : (
                              <span className="text-slate-400">لم يبدأ</span>
                            )}
                          </span>
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </div>
            </div>
          ) : null}
        </div>
      )}

      {/* Hall of Fame Admin View */}
      {filterTab === "hof" ? (
        hof.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center space-y-3">
            <div className="h-20 w-20 mx-auto rounded-2xl bg-[#0B1533] border border-[#F5B800]/35 overflow-hidden shadow-md">
              <img
                src="/images/tournaments/champions-trophy.webp"
                alt=""
                className="h-full w-full object-cover"
              />
            </div>
            <p className="text-sm font-black text-[#172033]">
              قاعة الأبطال في انتظار أول بطل متوّج
            </p>
            <p className="text-xs font-medium text-slate-500">
              عند انتهاء أي بطولة ستظهر أسماء الأبطال الثلاثة هنا تلقائياً
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {hof.map((entry) => (
              <div
                key={entry.id}
                className="rounded-2xl bg-[#0B1533] border border-[#F5B800]/30 text-white p-5 space-y-4 shadow-md"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="inline-flex items-center gap-1 text-[11px] font-bold text-[#F5B800]">
                      <Crown className="h-3.5 w-3.5" /> {entry.championTitle}
                    </div>
                    <h3 className="text-base font-black truncate mt-0.5">
                      {entry.tournamentTitle}
                    </h3>
                  </div>
                  <div className="h-12 w-12 rounded-xl bg-[#081028] border border-[#F5B800]/35 overflow-hidden shrink-0">
                    <img
                      src="/images/tournaments/champions-trophy.webp"
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <button
                    type="button"
                    disabled={!entry.runnerUp}
                    onClick={() =>
                      entry.runnerUp &&
                      setCertData({
                        studentName: entry.runnerUp.name,
                        rank: 2,
                        tournamentTitle: entry.tournamentTitle,
                        rewardTitle: entry.championTitle,
                        totalParticipants: entry.totalParticipants,
                        crownedAt: entry.crownedAt,
                      })
                    }
                    className="rounded-xl bg-white/8 hover:bg-white/15 p-2.5 cursor-pointer disabled:opacity-60"
                  >
                    <Medal className="h-4 w-4 mx-auto text-slate-300 mb-1" />
                    <div className="text-[10px] text-slate-300">الوصيف</div>
                    <div className="text-xs font-black truncate mt-0.5">
                      {entry.runnerUp?.name ?? "—"}
                    </div>
                    {entry.runnerUp && (
                      <div className="text-[9px] font-black text-sky-300 mt-1">عرض الشهادة 🏅</div>
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={!entry.champion}
                    onClick={() =>
                      entry.champion &&
                      setCertData({
                        studentName: entry.champion.name,
                        rank: 1,
                        tournamentTitle: entry.tournamentTitle,
                        rewardTitle: entry.championTitle,
                        totalParticipants: entry.totalParticipants,
                        crownedAt: entry.crownedAt,
                      })
                    }
                    className="rounded-xl bg-[#F5B800]/20 hover:bg-[#F5B800]/30 border border-[#F5B800]/45 p-2.5 cursor-pointer disabled:opacity-60"
                  >
                    <Crown className="h-4 w-4 mx-auto text-[#F5B800] mb-1" />
                    <div className="text-[10px] text-[#F5B800]">البطل</div>
                    <div className="text-xs font-black truncate mt-0.5">
                      {entry.champion?.name ?? "—"}
                    </div>
                    {entry.champion && (
                      <div className="text-[9px] font-black text-[#F5B800] mt-1">شهادة + زغاريد 🏆</div>
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={!entry.thirdPlace}
                    onClick={() =>
                      entry.thirdPlace &&
                      setCertData({
                        studentName: entry.thirdPlace.name,
                        rank: 3,
                        tournamentTitle: entry.tournamentTitle,
                        rewardTitle: entry.championTitle,
                        totalParticipants: entry.totalParticipants,
                        crownedAt: entry.crownedAt,
                      })
                    }
                    className="rounded-xl bg-white/8 hover:bg-white/15 p-2.5 cursor-pointer disabled:opacity-60"
                  >
                    <Award className="h-4 w-4 mx-auto text-amber-400 mb-1" />
                    <div className="text-[10px] text-slate-300">الثالث</div>
                    <div className="text-xs font-black truncate mt-0.5">
                      {entry.thirdPlace?.name ?? "—"}
                    </div>
                    {entry.thirdPlace && (
                      <div className="text-[9px] font-black text-amber-300 mt-1">عرض الشهادة 🏅</div>
                    )}
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      fireVictoryConfetti();
                      playVictorySound(true, "zagharouta");
                    }}
                    className="rounded-xl bg-[#F5B800]/15 hover:bg-[#F5B800]/25 border border-[#F5B800]/40 py-2 text-xs font-black text-[#F5B800] cursor-pointer"
                  >
                    🎉 الزغاريد والاحتفال
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedTournamentId(entry.tournamentId)}
                    className="rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 py-2 text-xs font-black text-white cursor-pointer"
                  >
                    فتح صفحة البطولة ←
                  </button>
                </div>
              </div>
            ))}
          </div>
        )
      ) : loading ? (
        <div className="py-12 grid place-items-center">
          <Loader2 className="h-6 w-6 animate-spin text-[#2563EB]" />
        </div>
      ) : filteredList.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center space-y-3">
          <div className="h-16 w-16 mx-auto rounded-2xl bg-[#0B1533] border border-[#F5B800]/30 overflow-hidden shadow-md">
            <img
              src="/images/tournaments/arena-crest.webp"
              alt=""
              className="h-full w-full object-cover"
            />
          </div>
          <p className="text-sm font-black text-[#172033]">
            لا توجد بطولات في هذا التبويب
          </p>
          <p className="text-xs font-medium text-slate-500">
            اضغط «بطولة جديدة» لإنشاء بطولة احترافية في 5 خطوات
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredList.map((t) => {
            const st = STATUS_META[t.status] || {
              label: t.status,
              cls: "bg-slate-100 text-slate-700",
              progress: 0,
            };
            const isBusy = busyId === t.id;
            const scopeDesc =
              t.scopeType === "lesson"
                ? t.scopeLesson || "درس محدد"
                : t.scopeType === "unit" || t.scopeType === "custom"
                  ? t.scopeUnit || "وحدات/دروس مختارة"
                  : "المنهج كله";

            return (
              <div
                key={t.id}
                className="rounded-2xl bg-white border border-slate-200 hover:border-[#2563EB]/50 p-5 space-y-4 shadow-xs transition-all"
              >
                <div
                  onClick={() => setSelectedTournamentId(t.id)}
                  className="flex items-start justify-between gap-3 cursor-pointer group"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="h-14 w-14 rounded-2xl bg-[#0B1533] border border-[#F5B800]/30 overflow-hidden shrink-0 shadow-xs">
                      <img
                        src="/images/tournaments/champions-trophy.webp"
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-black ${st.cls}`}
                        >
                          {st.label}
                        </span>
                        <span className="text-[11px] font-bold text-slate-500">
                          {t.track === "en" ? "لغات" : "عربي"} ·{" "}
                          {FORMAT_AR[t.format] ?? t.format}
                        </span>
                      </div>
                      <h3 className="text-base font-black text-[#172033] truncate">
                        {t.title}
                      </h3>
                    </div>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 tabular-nums">
                    <span>نسبة التقدم</span>
                    <span>{st.progress}%</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full bg-[#2563EB] transition-all duration-300"
                      style={{ width: `${st.progress}%` }}
                    />
                  </div>
                </div>

                {/* Specs Row */}
                <div className="flex flex-wrap items-center gap-3 text-xs font-bold text-slate-600 tabular-nums">
                  <span className="flex items-center gap-1">
                    <BookOpen className="h-3.5 w-3.5 text-[#2563EB]" /> {scopeDesc}
                  </span>
                  <span className="flex items-center gap-1">
                    <Users className="h-3.5 w-3.5 text-[#10B981]" />{" "}
                    {t.registeredCount} مشارك
                  </span>
                  <span className="flex items-center gap-1">
                    <HelpCircle className="h-3.5 w-3.5 text-slate-400" />{" "}
                    {t.questionsPerRound} سؤال
                  </span>
                  <span className="flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5 text-[#F5B800]" />{" "}
                    {t.status === "registration_open"
                      ? formatCountdownShort(t.registrationClosesAt)
                      : `${t.perQuestionSec} ث`}
                  </span>
                </div>

                {/* Action Buttons */}
                <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                  <Button
                    size="sm"
                    onClick={() => setSelectedTournamentId(t.id)}
                    className="rounded-xl bg-[#0B1533] hover:bg-[#13224f] text-[#F5B800] font-black gap-1.5 cursor-pointer"
                  >
                    فتح صفحة البطولة <ArrowLeft className="h-3.5 w-3.5" />
                  </Button>
                  {t.status !== "completed" && t.status !== "cancelled" && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isBusy}
                      onClick={async () => {
                        try {
                          const r = await adminApi<{ allowExternalGuests: boolean }>(
                            `/api/admin/tournaments/${t.id}/toggle-guests`,
                            { method: "PATCH" },
                          );
                          toast({
                            title: r.allowExternalGuests
                              ? "تم فتح البطولة للضيوف من خارج المنصة"
                              : "تم قصر البطولة على طلاب المنصة فقط",
                          });
                          await load();
                        } catch (err) {
                          toast({
                            variant: "destructive",
                            description: err instanceof Error ? err.message : "تعذر التحديث",
                          });
                        }
                      }}
                      className={`rounded-xl font-black text-xs cursor-pointer ${
                        t.allowExternalGuests
                          ? "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                          : "border-slate-200 text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      {t.allowExternalGuests ? "مفتوحة للضيوف ✓" : "فتح للضيوف"}
                    </Button>
                  )}
                  {t.allowExternalGuests && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const url = `${window.location.origin}/tournament/${t.id}`;
                        navigator.clipboard?.writeText(url).catch(() => undefined);
                        toast({
                          title: "تم نسخ رابط الدعوة العام",
                          description: url,
                        });
                      }}
                      className="rounded-xl border-[#2563EB]/40 bg-blue-50 text-[#2563EB] hover:bg-blue-100 font-black text-xs cursor-pointer"
                    >
                      نسخ رابط الدعوة
                    </Button>
                  )}
                  {t.status === "draft" && (
                    <Button
                      size="sm"
                      disabled={isBusy}
                      onClick={() =>
                        void runAction(
                          t.id,
                          "publish",
                          "تم نشر البطولة وإرسال إشعار للطلاب",
                        )
                      }
                      className="bg-[#10B981] hover:bg-[#059669] text-white font-black rounded-xl gap-1.5 cursor-pointer"
                    >
                      <Send className="h-3.5 w-3.5" /> نشر
                    </Button>
                  )}
                  {(t.status === "registration_open" ||
                    t.status === "registration_closed") && (
                    <Button
                      size="sm"
                      disabled={isBusy}
                      onClick={() =>
                        void runAction(
                          t.id,
                          "start-qualifiers",
                          "بدأت التصفيات وتم إشعار المسجلين",
                        )
                      }
                      className="bg-[#2563EB] hover:bg-[#1d4ed8] text-white font-black rounded-xl gap-1.5 cursor-pointer"
                    >
                      <Play className="h-3.5 w-3.5" /> بدء التصفيات
                    </Button>
                  )}
                  {(t.status === "qualifiers" || t.status === "knockout") && (
                    <Button
                      size="sm"
                      disabled={isBusy}
                      onClick={() =>
                        void runAction(
                          t.id,
                          "advance-round",
                          "تم إغلاق الدور وتوليد المرحلة التالية",
                        )
                      }
                      className="bg-[#0B1533] hover:bg-[#13224f] text-[#F5B800] font-black rounded-xl gap-1.5 cursor-pointer"
                    >
                      <Trophy className="h-3.5 w-3.5" /> إنهاء الجولة الآن
                    </Button>
                  )}
                  {t.status !== "completed" && t.status !== "cancelled" && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isBusy}
                      onClick={() => void runAction(t.id, "cancel", "تم إلغاء البطولة")}
                      className="rounded-xl text-red-600 border-red-200 hover:bg-red-50 gap-1 ms-auto cursor-pointer"
                    >
                      <XCircle className="h-3.5 w-3.5" /> إلغاء
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <LiveSpectatorModal
        endpoint={watchMatchId ? `/api/admin/tournaments/matches/${watchMatchId}/watch` : null}
        fetcher={(url) => adminApi(url)}
        onClose={() => setWatchMatchId(null)}
      />

      <ChampionshipCertificateModal data={certData} allowPdfExport onClose={() => setCertData(null)} />
    </div>
  );
}
