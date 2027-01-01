import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Award,
  Bell,
  BookOpen,
  CheckCircle2,
  Clock,
  Crown,
  Eye,
  Flame,
  Layers,
  Loader2,
  Maximize2,
  Medal,
  Pencil,
  Play,
  RefreshCw,
  Save,
  Search,
  Send,
  Sparkles,
  Swords,
  Trophy,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { LiveSpectatorModal } from "@/components/duels/LiveSpectatorModal";
import { AdminTournamentBigScreenModal } from "./AdminTournamentBigScreenModal";
import {
  ChampionshipCertificateModal,
  type CertificateData,
} from "@/components/duels/ChampionshipCertificateModal";
import { fireVictoryConfetti, playVictorySound } from "@/components/duels/duelEffects";

interface AdminTournamentDetailPageProps {
  tournamentId: number;
  adminApi: <T = any>(path: string, opts?: RequestInit) => Promise<T>;
  onBack: () => void;
}

interface MatchPlayer {
  id: number;
  name: string;
  played: boolean;
  score: number;
  correctCount?: number;
  answeredCount?: number;
  timeoutCount?: number;
}

interface DetailMatch {
  id: number;
  roundId?: number;
  roundCode?: string;
  roundNameAr?: string;
  matchOrder: number;
  status: string;
  winnerId?: number | null;
  winReason: string | null;
  totalQuestions?: number;
  player1: MatchPlayer | null;
  player2: MatchPlayer | null;
}

interface DetailGroup {
  groupNumber: number;
  students: Array<{
    studentId: number;
    name: string;
    score: number;
    correctCount: number;
    answeredCount: number;
    started: boolean;
    completed: boolean;
    qualified: boolean;
    seed: number | null;
  }>;
}

interface DetailParticipant {
  studentId: number;
  name: string;
  groupNumber?: number | null;
  qualifierStarted: boolean;
  qualifierCompleted: boolean;
  qualifierScore: number;
  qualifierCorrectCount?: number;
  seed: number | null;
  qualified: boolean;
  eliminatedRound: string | null;
}

interface SingleTournamentDetailResponse {
  tournament: {
    id: number;
    title: string;
    description?: string;
    status: string;
    track: string;
    format?: string;
    bracketSize?: number;
    rewardTitle?: string;
    scopeType: string;
    scopeUnit: string | null;
    scopeLesson: string | null;
    questionsPerRound: number;
    perQuestionSec: number;
    startsAt?: string;
  };
  hallOfFame?: {
    champion: { id: number; name: string } | null;
    runnerUp: { id: number; name: string } | null;
    thirdPlace: { id: number; name: string } | null;
    championTitle: string;
    totalParticipants: number;
    crownedAt: string;
  } | null;
  rounds?: Array<{
    id: number;
    roundCode: string;
    roundNameAr: string;
    status: string;
    opensAt: string;
    closesAt: string;
  }>;
  activeRound: {
    roundCode: string;
    roundNameAr: string;
    opensAt: string;
    closesAt: string;
    isBreak: boolean;
    questionCount: number;
  } | null;
  stats: {
    registeredCount: number;
    startedCount: number;
    completedCount: number;
    notStartedCount: number;
    qualifiedCount?: number;
    pendingMatchesCount: number;
  };
  groups?: DetailGroup[];
  participants: DetailParticipant[];
  activeMatches: DetailMatch[];
  allMatches?: DetailMatch[];
}

type DetailSubTab = "podium" | "matches" | "groups" | "participants" | "questions";

interface TournamentQuestionItem {
  questionBankId: number;
  unit: string;
  lesson: string;
  questionType: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string | null;
  wasUsedBefore: boolean;
}

interface TournamentQuestionsResponse {
  tournamentId: number;
  title: string;
  track: string;
  scopeType: string;
  scopeUnit: string | null;
  totalEligible: number;
  freshCount: number;
  previouslyUsedCount: number;
  rounds: Array<{
    id: number;
    roundCode: string;
    roundNameAr: string;
    status: string;
    questions: Array<{
      questionBankId: number;
      prompt: string;
      options: string[];
      correctIndex: number;
      explanation?: string | null;
    }>;
  }>;
  questions: TournamentQuestionItem[];
}

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  draft: { label: "مسودة", cls: "bg-slate-200 text-slate-700" },
  registration_open: { label: "التسجيل مفتوح", cls: "bg-blue-500/20 text-blue-200 border border-blue-400/40" },
  registration_closed: { label: "أُغلق التسجيل", cls: "bg-amber-500/20 text-amber-200 border border-amber-400/40" },
  qualifiers: { label: "دور المجموعات لايف", cls: "bg-orange-500 text-white" },
  knockout: { label: "الأدوار النهائية لايف", cls: "bg-rose-600 text-white" },
  completed: { label: "مكتملة ومتوّجة 🏆", cls: "bg-[#F5B800] text-[#0B1533]" },
  cancelled: { label: "ملغاة", cls: "bg-red-500/20 text-red-200 border border-red-400/40" },
};

const FORMAT_AR: Record<string, string> = {
  classic: "متوازنة (دقة + سرعة)",
  speed: "بطولة السرعة",
  accuracy: "بطولة الدقة",
};

const WIN_REASON_AR: Record<string, string> = {
  score: "حُسمت بالنقاط",
  accuracy: "حُسمت بالدقة",
  response_time: "حُسمت بسرعة الإجابة",
  tie_breaker: "حُسمت بسؤال فاصل",
  qualification_seed: "حُسمت بتصنيف التصفيات",
  walkover: "فوز اعتباري (تغيّب الخصم)",
  bye: "تأهل تلقائي (BYE)",
  double_no_show: "تغيّب الطرفين",
  withdrawal: "انسحاب المنافس",
  void: "مباراة ملغاة",
  admin_override: "بقرار المشرف",
};

const STAGE_DEFS: Array<{ key: string; label: string; codes: string[] }> = [
  { key: "finals", label: "النهائي والمركز الثالث 🏆", codes: ["final", "third_place"] },
  { key: "sf", label: "نصف النهائي", codes: ["sf"] },
  { key: "qf", label: "ربع النهائي", codes: ["qf"] },
  { key: "r16", label: "دور الـ 16", codes: ["r16"] },
  { key: "r32", label: "دور الـ 32", codes: ["r32"] },
  { key: "r64", label: "دور الـ 64", codes: ["r64"] },
];

function LiveRoundCountdown({ targetIso, label }: { targetIso: string; label: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const diff = Math.max(0, new Date(targetIso).getTime() - now);
  const total = Math.floor(diff / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    <span className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 border border-white/15 px-3 py-1 text-xs font-black text-[#F5B800] tabular-nums">
      <Clock className="h-3.5 w-3.5" />
      <span>{label}:</span>
      <span dir="ltr" className="text-white">
        {pad(m)}:{pad(s)}
      </span>
    </span>
  );
}

export function AdminTournamentDetailPage({
  tournamentId,
  adminApi,
  onBack,
}: AdminTournamentDetailPageProps) {
  const { toast } = useToast();
  const [data, setData] = useState<SingleTournamentDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [subTab, setSubTab] = useState<DetailSubTab | "auto">("auto");
  const [stageKey, setStageKey] = useState<string>("auto");
  const [groupNum, setGroupNum] = useState<number | null>(null);
  const [participantFilter, setParticipantFilter] = useState<
    "all" | "qualified" | "completed" | "not_started"
  >("all");
  const [search, setSearch] = useState("");
  const [watchMatchId, setWatchMatchId] = useState<number | null>(null);
  const [showBigScreen, setShowBigScreen] = useState(false);
  const [certData, setCertData] = useState<CertificateData | null>(null);

  const [questionsData, setQuestionsData] = useState<TournamentQuestionsResponse | null>(null);
  const [questionsLoading, setQuestionsLoading] = useState(false);
  const [qSearch, setQSearch] = useState("");
  const [qFilter, setQFilter] = useState<"all" | "fresh" | "used">("all");
  const [qUnitFilter, setQUnitFilter] = useState<string>("all");
  const [qVisibleCount, setQVisibleCount] = useState(60);
  const [editingQuestion, setEditingQuestion] = useState<TournamentQuestionItem | null>(null);
  const [editPrompt, setEditPrompt] = useState("");
  const [editOptions, setEditOptions] = useState<string[]>([]);
  const [editCorrectIndex, setEditCorrectIndex] = useState(0);
  const [editExplanation, setEditExplanation] = useState("");
  const [savingQuestion, setSavingQuestion] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await adminApi<SingleTournamentDetailResponse>(
        `/api/admin/tournaments/${tournamentId}/monitor`,
      );
      setData(res);
    } catch (err) {
      toast({
        variant: "destructive",
        description: err instanceof Error ? err.message : "تعذّر تحميل بيانات البطولة",
      });
    } finally {
      setLoading(false);
    }
  }, [adminApi, tournamentId, toast]);

  useEffect(() => {
    setLoading(true);
    setSubTab("auto");
    setStageKey("auto");
    setGroupNum(null);
    void load();
  }, [tournamentId, load]);

  useEffect(() => {
    const id = window.setInterval(() => {
      if (!document.hidden) void load();
    }, 3500);
    return () => window.clearInterval(id);
  }, [load]);

  const runAction = async (endpoint: string, label: string, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusyAction(endpoint);
    try {
      await adminApi(`/api/admin/tournaments/${tournamentId}/${endpoint}`, { method: "POST" });
      toast({ title: label });
      await load();
    } catch (err) {
      toast({
        variant: "destructive",
        description: err instanceof Error ? err.message : "تعذّر تنفيذ الإجراء",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleRemind = async () => {
    setBusyAction("remind");
    try {
      const res = await adminApi<{ remindedCount: number }>(
        `/api/admin/tournaments/${tournamentId}/remind`,
        { method: "POST" },
      );
      toast({ title: `تم إرسال تذكير لـ ${res.remindedCount} طالب` });
    } catch (err) {
      toast({
        variant: "destructive",
        description: err instanceof Error ? err.message : "تعذّر إرسال التذكير",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const fetchQuestions = useCallback(async () => {
    setQuestionsLoading(true);
    try {
      const res = await adminApi<TournamentQuestionsResponse>(
        `/api/admin/tournaments/${tournamentId}/questions`,
      );
      setQuestionsData(res);
    } catch (err) {
      toast({
        variant: "destructive",
        description: err instanceof Error ? err.message : "تعذّر تحميل أسئلة البطولة",
      });
    } finally {
      setQuestionsLoading(false);
    }
  }, [adminApi, tournamentId, toast]);

  const openEditQuestion = (q: TournamentQuestionItem) => {
    setEditingQuestion(q);
    setEditPrompt(q.prompt);
    setEditOptions([...q.options]);
    setEditCorrectIndex(q.correctIndex);
    setEditExplanation(q.explanation || "");
  };

  const handleSaveQuestion = async () => {
    if (!editingQuestion) return;
    if (!editPrompt.trim() || editOptions.some((o) => !o.trim())) {
      toast({
        variant: "destructive",
        description: "تأكد من ملء نص السؤال وجميع الاختيارات.",
      });
      return;
    }
    setSavingQuestion(true);
    try {
      await adminApi(
        `/api/admin/tournaments/${tournamentId}/questions/${editingQuestion.questionBankId}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            prompt: editPrompt.trim(),
            options: editOptions.map((o) => o.trim()),
            correctIndex: editCorrectIndex,
            explanation: editExplanation.trim(),
          }),
        },
      );
      setQuestionsData((prev) =>
        prev
          ? {
              ...prev,
              questions: prev.questions.map((item) =>
                item.questionBankId === editingQuestion.questionBankId
                  ? {
                      ...item,
                      prompt: editPrompt.trim(),
                      options: editOptions.map((o) => o.trim()),
                      correctIndex: editCorrectIndex,
                      explanation: editExplanation.trim() || null,
                    }
                  : item,
              ),
            }
          : prev,
      );
      toast({ title: "تم حفظ تعديل السؤال وتحديثه بنجاح ✅" });
      setEditingQuestion(null);
    } catch (err) {
      toast({
        variant: "destructive",
        description: err instanceof Error ? err.message : "تعذّر حفظ تعديل السؤال",
      });
    } finally {
      setSavingQuestion(false);
    }
  };

  const matches = data?.allMatches ?? data?.activeMatches ?? [];
  const groups = data?.groups ?? [];

  // Smart default sub-tab based on this tournament's actual status
  const resolvedSubTab: DetailSubTab = useMemo(() => {
    if (subTab !== "auto") return subTab;
    const st = data?.tournament.status;
    if (st === "completed" && data?.hallOfFame) return "podium";
    if (st === "knockout" || matches.length > 0) return "matches";
    if (st === "qualifiers" || groups.length > 0) return "groups";
    return "participants";
  }, [subTab, data?.tournament.status, data?.hallOfFame, matches.length, groups.length]);

  useEffect(() => {
    if (resolvedSubTab === "questions" && !questionsData && !questionsLoading) {
      void fetchQuestions();
    }
  }, [resolvedSubTab, questionsData, questionsLoading, fetchQuestions]);

  const questionUnits = useMemo(() => {
    if (!questionsData) return [];
    return Array.from(new Set(questionsData.questions.map((q) => q.unit).filter(Boolean)));
  }, [questionsData]);

  const filteredQuestions = useMemo(() => {
    if (!questionsData) return [];
    const term = qSearch.trim().toLowerCase();
    return questionsData.questions.filter((q) => {
      if (qFilter === "fresh" && q.wasUsedBefore) return false;
      if (qFilter === "used" && !q.wasUsedBefore) return false;
      if (qUnitFilter !== "all" && q.unit !== qUnitFilter) return false;
      if (term) {
        const hay = `${q.prompt} ${q.options.join(" ")} ${q.unit} ${q.lesson} ${q.questionBankId}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    });
  }, [questionsData, qFilter, qUnitFilter, qSearch]);

  const availableStages = useMemo(() => {
    const codeSet = new Set(matches.map((m) => m.roundCode || ""));
    return STAGE_DEFS.filter((s) => s.codes.some((c) => codeSet.has(c)));
  }, [matches]);

  const resolvedStageKey = useMemo(() => {
    if (stageKey !== "auto" && (stageKey === "all" || availableStages.some((s) => s.key === stageKey))) {
      return stageKey;
    }
    const liveSt = availableStages.find((s) =>
      matches.some(
        (m) => s.codes.includes(m.roundCode || "") && m.status !== "completed" && m.status !== "void",
      ),
    );
    return liveSt?.key ?? availableStages[0]?.key ?? "all";
  }, [stageKey, availableStages, matches]);

  const visibleMatches = useMemo(() => {
    const stObj = availableStages.find((s) => s.key === resolvedStageKey);
    return matches
      .filter((m) => !stObj || stObj.codes.includes(m.roundCode || ""))
      .sort((a, b) => {
        if (a.roundCode === "final" && b.roundCode !== "final") return -1;
        if (b.roundCode === "final" && a.roundCode !== "final") return 1;
        return a.matchOrder - b.matchOrder;
      });
  }, [matches, availableStages, resolvedStageKey]);

  if (loading && !data) {
    return (
      <div className="rounded-3xl bg-white border border-slate-200 p-16 grid place-items-center">
        <Loader2 className="h-7 w-7 animate-spin text-[#2563EB]" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="rounded-3xl bg-white border border-slate-200 p-10 text-center space-y-3" dir="rtl">
        <p className="text-sm font-black text-slate-700">تعذّر تحميل صفحة البطولة</p>
        <Button variant="outline" onClick={onBack} className="rounded-xl gap-1.5 cursor-pointer">
          <ArrowRight className="h-4 w-4" /> العودة لكل البطولات
        </Button>
      </div>
    );
  }

  const t = data.tournament;
  const stBadge = STATUS_BADGE[t.status] ?? { label: t.status, cls: "bg-white/15 text-white" };
  const scopeDesc =
    t.scopeType === "lesson"
      ? t.scopeLesson || "درس محدد"
      : t.scopeType === "unit"
        ? t.scopeUnit || "وحدة كاملة"
        : "المنهج الدراسي بالكامل";

  const activeGroupNum = groupNum ?? groups[0]?.groupNumber ?? null;
  const activeGroup = groups.find((g) => g.groupNumber === activeGroupNum) ?? null;

  return (
    <div className="space-y-4 font-['Alexandria',sans-serif] text-[#172033]" dir="rtl">
      {/* 1. Top Breadcrumb & Context Actions Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 bg-white border border-slate-200 rounded-2xl px-4 py-3 shadow-2xs">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-black text-[#2563EB] hover:text-[#1d4ed8] cursor-pointer"
        >
          <ArrowRight className="h-4 w-4" />
          <span>العودة لقائمة البطولات</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            onClick={() => setShowBigScreen(true)}
            className="h-9 rounded-xl bg-[#0B1533] hover:bg-[#172541] text-[#FFE09A] border border-[#FFB800]/35 text-xs font-black gap-1.5 cursor-pointer shadow-xs"
          >
            <Maximize2 className="h-3.5 w-3.5 text-[#FFB800]" /> شاشة العرض الكبرى (لايف)
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void load()}
            className="h-9 rounded-xl border-slate-200 text-xs font-black gap-1.5 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" /> تحديث
          </Button>

          {t.status === "draft" && (
            <Button
              size="sm"
              disabled={busyAction !== null}
              onClick={() => void runAction("publish", "تم فتح باب التسجيل وإخطار الطلاب")}
              className="h-9 rounded-xl bg-[#2563EB] hover:bg-[#1d4ed8] text-white text-xs font-black gap-1.5 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" /> نشر البطولة
            </Button>
          )}

          {(t.status === "registration_open" || t.status === "registration_closed") && (
            <Button
              size="sm"
              disabled={busyAction !== null}
              onClick={() =>
                void runAction(
                  "start-qualifiers",
                  "بدأت التصفيات الآن",
                  "هل أنت متأكد من بدء التصفيات فوراً قبل الموعد التلقائي؟",
                )
              }
              className="h-9 rounded-xl bg-[#10B981] hover:bg-[#059669] text-white text-xs font-black gap-1.5 cursor-pointer"
            >
              <Play className="h-3.5 w-3.5" /> بدء التصفيات الآن
            </Button>
          )}

          {(t.status === "qualifiers" || t.status === "knockout") && (
            <>
              <Button
                size="sm"
                variant="outline"
                disabled={busyAction !== null}
                onClick={() => void handleRemind()}
                className="h-9 rounded-xl border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-black gap-1.5 cursor-pointer"
              >
                <Bell className="h-3.5 w-3.5" /> تذكير المتأخرين
              </Button>
              <Button
                size="sm"
                disabled={busyAction !== null}
                onClick={() =>
                  void runAction(
                    "advance-round",
                    "تم إنهاء الجولة الحالية والانتقال للتالية",
                    "تنبيه مهم: الانتقال اليدوي سيُنهي الجولة الحالية فوراً لكل الطلاب الذين لم يُكملوا بعد. هل تريد المتابعة؟",
                  )
                }
                className="h-9 rounded-xl bg-[#0B1533] hover:bg-[#13224f] text-[#F5B800] text-xs font-black gap-1.5 cursor-pointer"
              >
                <Play className="h-3.5 w-3.5" /> إنهاء الجولة والانتقال للتالية
              </Button>
            </>
          )}

          {t.status !== "completed" && t.status !== "cancelled" && (
            <Button
              size="sm"
              variant="outline"
              disabled={busyAction !== null}
              onClick={() =>
                void runAction(
                  "cancel",
                  "تم إلغاء البطولة",
                  "هل أنت متأكد من إلغاء هذه البطولة نهائياً؟",
                )
              }
              className="h-9 rounded-xl text-red-600 border-red-200 hover:bg-red-50 text-xs font-black gap-1 cursor-pointer"
            >
              <XCircle className="h-3.5 w-3.5" /> إلغاء
            </Button>
          )}
        </div>
      </div>

      {/* 2. Dedicated Tournament Hero Card (ONLY This Tournament!) */}
      <div className="rounded-3xl bg-[#0B1533] border border-[#F5B800]/35 text-white p-5 space-y-4 shadow-md">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="h-16 w-16 rounded-2xl bg-[#070E24] border border-[#F5B800]/40 overflow-hidden shrink-0 shadow-md">
              <img
                src="/images/tournaments/champions-trophy.webp"
                alt=""
                className="h-full w-full object-cover"
              />
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-black ${stBadge.cls}`}>
                  {stBadge.label}
                </span>
                <span className="text-[11px] font-bold text-slate-300">
                  {t.track === "en" ? "مسار اللغات" : "المسار العربي"} ·{" "}
                  {FORMAT_AR[t.format || "classic"] ?? "متوازنة"}
                </span>
                {t.rewardTitle && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#F5B800]/15 border border-[#F5B800]/35 px-2.5 py-0.5 text-[11px] font-black text-[#F5B800]">
                    <Crown className="h-3 w-3" /> لقب: {t.rewardTitle}
                  </span>
                )}
              </div>
              <h1 className="text-lg sm:text-xl font-black text-white truncate">{t.title}</h1>
              <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-slate-300">
                <span className="inline-flex items-center gap-1">
                  <BookOpen className="h-3.5 w-3.5 text-[#F5B800]" />
                  {scopeDesc}
                </span>
                <span>· {t.questionsPerRound} سؤال/جولة</span>
                <span>· {t.perQuestionSec} ث/سؤال</span>
              </div>
            </div>
          </div>

          {data.activeRound && (
            <div className="flex flex-col items-end gap-1.5">
              <span className="text-xs font-black text-sky-200">
                {data.activeRound.isBreak
                  ? `استراحة قبل ${data.activeRound.roundNameAr}`
                  : `الجولة النشطة الآن: ${data.activeRound.roundNameAr}`}
              </span>
              <LiveRoundCountdown
                targetIso={
                  data.activeRound.isBreak ? data.activeRound.opensAt : data.activeRound.closesAt
                }
                label={data.activeRound.isBreak ? "تفتح بعد" : "تُغلق بعد"}
              />
            </div>
          )}
        </div>

        {/* 4 Clean KPI Tiles for THIS Tournament */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
          <div className="rounded-2xl bg-white/8 border border-white/10 px-3.5 py-2.5">
            <div className="text-[11px] font-bold text-slate-300">إجمالي المسجلين</div>
            <div className="text-xl font-black text-white tabular-nums mt-0.5">
              {data.stats.registeredCount}
            </div>
          </div>
          <div className="rounded-2xl bg-blue-500/15 border border-blue-400/25 px-3.5 py-2.5">
            <div className="text-[11px] font-bold text-blue-200">بدأوا التصفيات</div>
            <div className="text-xl font-black text-blue-100 tabular-nums mt-0.5">
              {data.stats.startedCount}
            </div>
          </div>
          <div className="rounded-2xl bg-emerald-500/15 border border-emerald-400/25 px-3.5 py-2.5">
            <div className="text-[11px] font-bold text-emerald-200">أتموا التصفيات</div>
            <div className="text-xl font-black text-emerald-100 tabular-nums mt-0.5">
              {data.stats.completedCount}
            </div>
          </div>
          <div className="rounded-2xl bg-[#F5B800]/15 border border-[#F5B800]/35 px-3.5 py-2.5">
            <div className="text-[11px] font-bold text-[#F5B800]">
              {t.status === "knockout" ? "مباريات جارية الآن" : "المتأهلون للأدوار النهائية"}
            </div>
            <div className="text-xl font-black text-[#F5B800] tabular-nums mt-0.5">
              {t.status === "knockout"
                ? data.stats.pendingMatchesCount
                : (data.stats.qualifiedCount ?? t.bracketSize ?? 16)}
            </div>
          </div>
        </div>
      </div>

      {/* 3. Dedicated Sub-Tabs for THIS Tournament (One Section at a Time — Zero Clutter!) */}
      <div className="rounded-2xl bg-white border border-slate-200 p-1.5 flex flex-wrap items-center gap-1.5 shadow-2xs">
        {data.hallOfFame && (
          <button
            type="button"
            onClick={() => setSubTab("podium")}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black transition cursor-pointer ${
              resolvedSubTab === "podium"
                ? "bg-[#0B1533] text-[#F5B800] shadow-xs"
                : "text-slate-600 hover:bg-[#F5F7FB]"
            }`}
          >
            <Crown className="h-3.5 w-3.5" />
            منصة التتويج والشهادات
          </button>
        )}
        <button
          type="button"
          onClick={() => setSubTab("matches")}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black transition cursor-pointer ${
            resolvedSubTab === "matches"
              ? "bg-[#2563EB] text-white shadow-xs"
              : "text-slate-600 hover:bg-[#F5F7FB]"
          }`}
        >
          <Swords className="h-3.5 w-3.5" />
          مواجهات الأدوار النهائية ({matches.length})
        </button>
        {groups.length > 0 && (
          <button
            type="button"
            onClick={() => setSubTab("groups")}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black transition cursor-pointer ${
              resolvedSubTab === "groups"
                ? "bg-[#2563EB] text-white shadow-xs"
                : "text-slate-600 hover:bg-[#F5F7FB]"
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            مجموعات التصفيات ({groups.length})
          </button>
        )}
        <button
          type="button"
          onClick={() => setSubTab("participants")}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black transition cursor-pointer ${
            resolvedSubTab === "participants"
              ? "bg-[#2563EB] text-white shadow-xs"
              : "text-slate-600 hover:bg-[#F5F7FB]"
          }`}
        >
          <Users className="h-3.5 w-3.5" />
          كل المسجلين ({data.participants.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab("questions")}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black transition cursor-pointer ${
            resolvedSubTab === "questions"
              ? "bg-[#2563EB] text-white shadow-xs"
              : "text-slate-600 hover:bg-[#F5F7FB]"
          }`}
        >
          <BookOpen className="h-3.5 w-3.5" />
          مراجعة وتعديل الأسئلة{questionsData ? ` (${questionsData.totalEligible})` : ""}
        </button>
      </div>

      {/* SUB-TAB A: PODIUM & CERTIFICATES */}
      {resolvedSubTab === "podium" && data.hallOfFame && (
        <div className="rounded-3xl bg-[#0B1533] border border-[#F5B800]/45 text-white p-5 sm:p-6 space-y-5 shadow-lg">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-black text-[#F5B800] flex items-center gap-1.5">
                <Sparkles className="h-4 w-4" />
                أبطال {t.title} المتوّجون رسمياً
              </div>
              <p className="text-xs font-semibold text-slate-300 mt-0.5">
                اضغط على أي بطل لفتح وتحميل شهادة التتويج الدولية (English Edition) وتشغيل الزغاريد
              </p>
            </div>
            <Button
              size="sm"
              onClick={() => {
                fireVictoryConfetti();
                playVictorySound(true, "zagharouta");
              }}
              className="rounded-xl bg-[#F5B800] hover:bg-[#e5a800] text-[#0B1533] font-black gap-1.5 cursor-pointer"
            >
              🎉 تشغيل الزغاريد والاحتفال
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 text-center">
            {[
              {
                rank: 2 as const,
                label: "المركز الثاني — الوصيف",
                person: data.hallOfFame.runnerUp,
                icon: Medal,
                iconCls: "text-slate-200",
                cardCls: "bg-white/8 hover:bg-white/15 border-white/15",
                btnLabel: "شهادة المركز الثاني 🏅",
              },
              {
                rank: 1 as const,
                label: "المركز الأول — بطل البطولة",
                person: data.hallOfFame.champion,
                icon: Crown,
                iconCls: "text-[#F5B800]",
                cardCls: "bg-[#F5B800]/20 hover:bg-[#F5B800]/30 border-[#F5B800]/60 shadow-md",
                btnLabel: "تحميل شهادة البطل 🏆",
              },
              {
                rank: 3 as const,
                label: "المركز الثالث",
                person: data.hallOfFame.thirdPlace,
                icon: Award,
                iconCls: "text-amber-400",
                cardCls: "bg-white/8 hover:bg-white/15 border-white/15",
                btnLabel: "شهادة المركز الثالث 🏅",
              },
            ].map((slot) => {
              const Icon = slot.icon;
              return (
                <button
                  key={slot.rank}
                  type="button"
                  disabled={!slot.person}
                  onClick={() =>
                    slot.person &&
                    setCertData({
                      studentName: slot.person.name,
                      rank: slot.rank,
                      tournamentTitle: t.title,
                      rewardTitle: data.hallOfFame!.championTitle,
                      totalParticipants: data.hallOfFame!.totalParticipants,
                      crownedAt: data.hallOfFame!.crownedAt,
                    })
                  }
                  className={`rounded-2xl border p-4 flex flex-col items-center justify-center transition cursor-pointer disabled:opacity-50 ${slot.cardCls}`}
                >
                  <Icon className={`h-7 w-7 ${slot.iconCls}`} />
                  <div className="text-[11px] font-bold text-slate-300 mt-1.5">{slot.label}</div>
                  <div className="text-base font-black text-white truncate max-w-full mt-0.5">
                    {slot.person?.name ?? "—"}
                  </div>
                  {slot.person && (
                    <span
                      className={`mt-3 inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-black ${
                        slot.rank === 1
                          ? "bg-[#F5B800] text-[#0B1533]"
                          : "bg-white/15 text-white"
                      }`}
                    >
                      {slot.btnLabel}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* SUB-TAB B: KNOCKOUT MATCHES BY STAGE (ONLY THIS TOURNAMENT!) */}
      {resolvedSubTab === "matches" && (
        <div className="rounded-2xl bg-white border border-slate-200 p-4 space-y-3.5 shadow-2xs">
          {matches.length === 0 ? (
            <div className="py-10 text-center text-xs font-bold text-slate-500">
              لم تبدأ مواجهات الأدوار النهائية لهذه البطولة بعد.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-100 pb-3">
                {availableStages.map((st) => {
                  const cnt = matches.filter((m) => st.codes.includes(m.roundCode || "")).length;
                  const active = resolvedStageKey === st.key;
                  return (
                    <button
                      key={st.key}
                      type="button"
                      onClick={() => setStageKey(st.key)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-black transition cursor-pointer ${
                        active
                          ? "bg-[#0B1533] text-[#F5B800]"
                          : "bg-[#F5F7FB] text-slate-700 hover:bg-slate-200/70"
                      }`}
                    >
                      {st.label} ({cnt})
                    </button>
                  );
                })}
              </div>

              <div
                className={`grid gap-3 ${
                  visibleMatches.length <= 2
                    ? "grid-cols-1 md:grid-cols-2"
                    : "grid-cols-1 md:grid-cols-2 xl:grid-cols-4"
                }`}
              >
                {visibleMatches.map((m) => {
                  const isDone = m.status === "completed" || m.status === "void";
                  const isFinal = m.roundCode === "final";
                  const totalQ = m.totalQuestions ?? t.questionsPerRound;
                  const hasIssue =
                    (m.player1 && (m.player1.timeoutCount ?? 0) >= 3 && (m.player1.correctCount ?? 0) === 0) ||
                    (m.player2 && (m.player2.timeoutCount ?? 0) >= 3 && (m.player2.correctCount ?? 0) === 0);

                  return (
                    <div
                      key={m.id}
                      onClick={() => setWatchMatchId(m.id)}
                      className={`rounded-2xl border p-3.5 space-y-2.5 cursor-pointer transition hover:shadow-md ${
                        isFinal
                          ? "bg-[#0B1533] text-white border-[#F5B800]"
                          : hasIssue
                            ? "bg-amber-50 border-amber-400"
                            : "bg-white border-slate-200 hover:border-[#2563EB]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] font-black">
                        <span
                          className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 ${
                            isFinal ? "bg-[#F5B800] text-[#0B1533]" : "bg-slate-100 text-slate-700"
                          }`}
                        >
                          {isFinal && <Crown className="h-3 w-3" />}
                          {m.roundNameAr || `مواجهة #${m.matchOrder + 1}`}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] ${
                            isDone
                              ? isFinal
                                ? "bg-emerald-500/20 text-emerald-300"
                                : "bg-emerald-100 text-emerald-700"
                              : "bg-orange-100 text-orange-700"
                          }`}
                        >
                          {isDone ? <CheckCircle2 className="h-3 w-3" /> : <Flame className="h-3 w-3" />}
                          {isDone ? "منتهية" : "شغالة لايف"}
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        {[m.player1, m.player2].map((p, idx) => {
                          const won = isDone && m.winnerId && p?.id === m.winnerId;
                          return (
                            <div
                              key={idx}
                              className={`flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-xs border ${
                                isFinal
                                  ? won
                                    ? "bg-[#F5B800]/20 border-[#F5B800] text-white"
                                    : "bg-white/5 border-white/10 text-slate-200"
                                  : won
                                    ? "bg-emerald-50 border-emerald-400 text-emerald-950"
                                    : "bg-[#F8FAFC] border-slate-200/80 text-slate-700"
                              }`}
                            >
                              <div className="flex items-center gap-1.5 min-w-0">
                                {won && <Crown className="h-3.5 w-3.5 text-[#F5B800] shrink-0" />}
                                <span className={`truncate ${won ? "font-black" : "font-bold"}`}>
                                  {p?.name ?? "BYE"}
                                </span>
                                {p && (p.timeoutCount ?? 0) >= 3 && (p.correctCount ?? 0) === 0 && (
                                  <AlertTriangle className="h-3 w-3 text-amber-500 shrink-0" />
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0 tabular-nums">
                                <span
                                  className={`font-black ${
                                    isFinal
                                      ? won
                                        ? "text-[#F5B800]"
                                        : "text-white"
                                      : won
                                        ? "text-emerald-700"
                                        : "text-[#2563EB]"
                                  }`}
                                >
                                  {p ? `${p.score} ن` : "—"}
                                </span>
                                {p && typeof p.answeredCount === "number" && (
                                  <span
                                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                      isFinal
                                        ? "bg-white/10 text-slate-300"
                                        : "bg-white text-slate-500 border border-slate-200/70"
                                    }`}
                                  >
                                    {p.answeredCount}/{totalQ}
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <div
                        className={`flex items-center justify-between pt-1.5 text-[11px] border-t ${
                          isFinal ? "border-white/10 text-slate-300" : "border-slate-100 text-slate-500"
                        }`}
                      >
                        <span className="font-bold truncate">
                          {isDone ? WIN_REASON_AR[m.winReason || ""] || "انتهت" : "قيد اللعب"}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 font-black shrink-0 ${
                            isFinal ? "text-[#F5B800]" : "text-[#2563EB]"
                          }`}
                        >
                          <Eye className="h-3 w-3" /> متابعة الأسئلة
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* SUB-TAB C: QUALIFIER GROUPS (ONLY THIS TOURNAMENT!) */}
      {resolvedSubTab === "groups" && groups.length > 0 && (
        <div className="rounded-2xl bg-white border border-slate-200 p-4 space-y-3.5 shadow-2xs">
          <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-100 pb-3">
            {groups.map((g) => {
              const doneCnt = g.students.filter((s) => s.completed).length;
              const active = activeGroup?.groupNumber === g.groupNumber;
              return (
                <button
                  key={g.groupNumber}
                  type="button"
                  onClick={() => setGroupNum(g.groupNumber)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-black transition cursor-pointer ${
                    active
                      ? "bg-[#2563EB] text-white"
                      : "bg-[#F5F7FB] text-slate-700 hover:bg-slate-200/70"
                  }`}
                >
                  المجموعة {g.groupNumber} ({doneCnt}/{g.students.length})
                </button>
              );
            })}
          </div>

          {activeGroup && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {activeGroup.students.map((st, idx) => (
                <div
                  key={st.studentId}
                  className={`rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs border ${
                    st.qualified
                      ? "bg-emerald-50 border-emerald-300"
                      : st.completed
                        ? "bg-white border-slate-200"
                        : "bg-[#F8FAFC] border-slate-200/70"
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`h-6 w-6 rounded-lg grid place-items-center text-[11px] font-black shrink-0 tabular-nums ${
                        st.qualified
                          ? "bg-emerald-600 text-white"
                          : "bg-slate-200 text-slate-700"
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <span className="font-bold text-[#172033] truncate">{st.name}</span>
                    {st.qualified && (
                      <span className="rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 text-[10px] font-black shrink-0">
                        متأهل
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0 tabular-nums">
                    {st.completed || st.started ? (
                      <>
                        <span className="font-black text-[#2563EB]">{st.score} ن</span>
                        <span className="text-[10px] font-bold text-slate-500">
                          ({st.correctCount} صح · {st.answeredCount}/{t.questionsPerRound})
                        </span>
                      </>
                    ) : (
                      <span className="text-slate-400 font-bold">لم يبدأ</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB D: REGISTERED PARTICIPANTS (ONLY THIS TOURNAMENT!) */}
      {resolvedSubTab === "participants" && (
        <div className="rounded-2xl bg-white border border-slate-200 p-4 space-y-3 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { key: "all" as const, label: `الكل (${data.participants.length})` },
                {
                  key: "qualified" as const,
                  label: `المتأهلون (${data.participants.filter((p) => p.qualified).length})`,
                },
                {
                  key: "completed" as const,
                  label: `أتموا الحل (${data.participants.filter((p) => p.qualifierCompleted).length})`,
                },
                {
                  key: "not_started" as const,
                  label: `لم يبدأوا (${data.participants.filter((p) => !p.qualifierStarted).length})`,
                },
              ].map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setParticipantFilter(f.key)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-black transition cursor-pointer ${
                    participantFilter === f.key
                      ? "bg-[#2563EB] text-white"
                      : "bg-[#F5F7FB] text-slate-600 hover:bg-slate-200/70"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-56">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ابحث باسم الطالب..."
                className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] pr-8 pl-3 py-1.5 text-xs font-bold text-[#172033] focus:outline-none focus:border-[#2563EB]"
              />
            </div>
          </div>

          {(() => {
            const q = search.trim().toLowerCase();
            const rows = [...data.participants]
              .filter((p) => {
                if (participantFilter === "qualified" && !p.qualified) return false;
                if (participantFilter === "completed" && !p.qualifierCompleted) return false;
                if (participantFilter === "not_started" && p.qualifierStarted) return false;
                if (q && !p.name.toLowerCase().includes(q)) return false;
                return true;
              })
              .sort((a, b) => {
                if (a.qualified !== b.qualified) return a.qualified ? -1 : 1;
                if ((a.seed ?? 999) !== (b.seed ?? 999)) return (a.seed ?? 999) - (b.seed ?? 999);
                if (a.qualifierCompleted !== b.qualifierCompleted)
                  return a.qualifierCompleted ? -1 : 1;
                return (b.qualifierScore ?? 0) - (a.qualifierScore ?? 0);
              });

            if (rows.length === 0) {
              return (
                <div className="py-8 text-center text-xs font-bold text-slate-400">
                  لا يوجد طلاب مطابقون للفلتر الحالي.
                </div>
              );
            }

            return (
              <div className="max-h-72 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {rows.map((p) => (
                  <div
                    key={p.studentId}
                    className={`rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs border ${
                      p.qualified
                        ? "bg-emerald-50/80 border-emerald-300"
                        : p.qualifierCompleted
                          ? "bg-white border-slate-200"
                          : "bg-[#F8FAFC] border-slate-200/70"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      {p.seed && (
                        <span className="px-1.5 py-0.5 rounded bg-[#0B1533] text-[#F5B800] text-[10px] font-black tabular-nums shrink-0">
                          #{p.seed}
                        </span>
                      )}
                      <span className="font-bold text-[#172033] truncate">{p.name}</span>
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
      )}

      {/* SUB-TAB E: TOURNAMENT QUESTIONS REVIEW & EDIT */}
      {resolvedSubTab === "questions" && (
        <div className="rounded-3xl bg-white border border-slate-200/80 p-5 space-y-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-black text-[#172033] flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-[#2563EB]" />
                مراجعة وتعديل أسئلة البطولة
              </h3>
              <p className="text-xs font-semibold text-slate-500 mt-0.5">
                النطاق: {questionsData?.scopeUnit || t.scopeUnit || "المنهج كامل"} — يتم استبعاد الأسئلة المستخدمة في بطولات سابقة تلقائياً ما دامت الأسئلة الجديدة تكفي.
              </p>
            </div>
            <Button
              size="sm"
              variant="outline"
              disabled={questionsLoading}
              onClick={() => void fetchQuestions()}
              className="rounded-xl gap-1.5 text-xs font-bold cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${questionsLoading ? "animate-spin" : ""}`} />
              تحديث القائمة
            </Button>
          </div>

          {questionsLoading && !questionsData ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs font-bold text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-[#2563EB]" />
              جاري تحميل أسئلة البطولة...
            </div>
          ) : questionsData ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="rounded-2xl bg-[#F5F7FB] border border-slate-200/80 p-3">
                  <div className="text-[11px] font-bold text-slate-500">إجمالي الأسئلة المؤهلة</div>
                  <div className="text-xl font-black text-[#172033] tabular-nums mt-0.5">
                    {questionsData.totalEligible}
                  </div>
                </div>
                <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3">
                  <div className="text-[11px] font-bold text-emerald-700">أسئلة جديدة (لم تتكرر)</div>
                  <div className="text-xl font-black text-emerald-800 tabular-nums mt-0.5">
                    {questionsData.freshCount}
                  </div>
                </div>
                <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3">
                  <div className="text-[11px] font-bold text-amber-700">استُخدمت في بطولات سابقة</div>
                  <div className="text-xl font-black text-amber-800 tabular-nums mt-0.5">
                    {questionsData.previouslyUsedCount}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="h-3.5 w-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    value={qSearch}
                    onChange={(e) => {
                      setQSearch(e.target.value);
                      setQVisibleCount(60);
                    }}
                    placeholder="ابحث بنص السؤال أو الدرس أو رقم السؤال..."
                    className="w-full pr-8 pl-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
                  />
                </div>
                <div className="flex items-center gap-1 bg-[#F5F7FB] p-1 rounded-xl">
                  {(
                    [
                      ["all", "الكل"],
                      ["fresh", "جديدة فقط"],
                      ["used", "مستخدمة سابقاً"],
                    ] as const
                  ).map(([k, lbl]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => {
                        setQFilter(k);
                        setQVisibleCount(60);
                      }}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-black cursor-pointer transition ${
                        qFilter === k
                          ? "bg-[#2563EB] text-white"
                          : "text-slate-600 hover:bg-white"
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
                {questionUnits.length > 1 && (
                  <select
                    value={qUnitFilter}
                    onChange={(e) => {
                      setQUnitFilter(e.target.value);
                      setQVisibleCount(60);
                    }}
                    className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold bg-white focus:outline-none"
                  >
                    <option value="all">كل الوحدات ({questionUnits.length})</option>
                    {questionUnits.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {filteredQuestions.length === 0 ? (
                <div className="py-10 text-center text-xs font-bold text-slate-400">
                  لا توجد أسئلة مطابقة للبحث الحالي.
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredQuestions.slice(0, qVisibleCount).map((q, idx) => (
                    <div
                      key={q.questionBankId}
                      className="rounded-2xl border border-slate-200/90 bg-[#FAFBFF] p-4 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                          <span className="px-2 py-0.5 rounded-lg bg-[#0B1533] text-white font-black tabular-nums">
                            #{q.questionBankId}
                          </span>
                          <span className="px-2 py-0.5 rounded-lg bg-blue-50 text-blue-700 border border-blue-200">
                            {q.unit}
                          </span>
                          <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700">
                            {q.lesson}
                          </span>
                          {q.wasUsedBefore ? (
                            <span className="px-2 py-0.5 rounded-lg bg-amber-100 text-amber-800 border border-amber-300">
                              استُخدم سابقاً
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-800 border border-emerald-300">
                              جديد لم يتكرر
                            </span>
                          )}
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openEditQuestion(q)}
                          className="h-8 px-3 rounded-xl text-xs font-black gap-1.5 border-[#2563EB]/30 text-[#2563EB] hover:bg-[#2563EB]/5 cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          تعديل السؤال
                        </Button>
                      </div>

                      <div className="text-sm font-black text-[#172033] leading-relaxed">
                        {idx + 1}. {q.prompt}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {q.options.map((opt, optIdx) => {
                          const isCorrect = optIdx === q.correctIndex;
                          return (
                            <div
                              key={optIdx}
                              className={`px-3 py-2 rounded-xl text-xs font-bold border flex items-center justify-between gap-2 ${
                                isCorrect
                                  ? "bg-emerald-50 border-emerald-300 text-emerald-900"
                                  : "bg-white border-slate-200 text-slate-700"
                              }`}
                            >
                              <span>{opt}</span>
                              {isCorrect && (
                                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {q.explanation && (
                        <div className="text-[11px] font-semibold text-slate-600 bg-slate-100/80 rounded-xl px-3 py-2">
                          <span className="font-black text-[#172033]">التوضيح: </span>
                          {q.explanation}
                        </div>
                      )}
                    </div>
                  ))}

                  {filteredQuestions.length > qVisibleCount && (
                    <div className="pt-2 text-center">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setQVisibleCount((c) => c + 60)}
                        className="rounded-xl text-xs font-black cursor-pointer"
                      >
                        عرض المزيد ({filteredQuestions.length - qVisibleCount} سؤال متبقي)
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </>
          ) : null}
        </div>
      )}

      {editingQuestion && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          dir="rtl"
        >
          <div className="w-full max-w-xl rounded-3xl bg-white border border-slate-200 shadow-2xl p-5 sm:p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-black text-[#172033]">
                  تعديل السؤال #{editingQuestion.questionBankId}
                </h4>
                <p className="text-[11px] font-semibold text-slate-500">
                  {editingQuestion.unit} — {editingQuestion.lesson}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingQuestion(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-black text-[#172033]">نص السؤال</label>
              <textarea
                rows={3}
                value={editPrompt}
                onChange={(e) => setEditPrompt(e.target.value)}
                className="w-full rounded-xl border border-slate-200 p-3 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
              />
            </div>

            <div className="space-y-2">
              <label className="text-xs font-black text-[#172033]">
                الاختيارات (اختر الإجابة الصحيحة)
              </label>
              {editOptions.map((opt, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditCorrectIndex(idx)}
                    className={`px-2.5 py-2 rounded-xl text-[11px] font-black border shrink-0 cursor-pointer transition ${
                      editCorrectIndex === idx
                        ? "bg-emerald-600 text-white border-emerald-600"
                        : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    {editCorrectIndex === idx ? "صحيح ✓" : `اختيار ${idx + 1}`}
                  </button>
                  <input
                    value={opt}
                    onChange={(e) =>
                      setEditOptions((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                    }
                    className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
                  />
                </div>
              ))}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-black text-[#172033]">التوضيح / الشرح (اختياري)</label>
              <textarea
                rows={2}
                value={editExplanation}
                onChange={(e) => setEditExplanation(e.target.value)}
                className="w-full rounded-xl border border-slate-200 p-3 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setEditingQuestion(null)}
                className="rounded-xl text-xs font-bold cursor-pointer"
              >
                إلغاء
              </Button>
              <Button
                size="sm"
                disabled={savingQuestion}
                onClick={() => void handleSaveQuestion()}
                className="rounded-xl bg-[#2563EB] hover:bg-[#1d4ed8] text-white text-xs font-black gap-1.5 cursor-pointer"
              >
                {savingQuestion ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                حفظ التعديل
              </Button>
            </div>
          </div>
        </div>
      )}

      {showBigScreen && (
        <AdminTournamentBigScreenModal
          data={data}
          onWatchMatch={(id) => setWatchMatchId(id)}
          onRefresh={() => void load()}
          onClose={() => setShowBigScreen(false)}
        />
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
