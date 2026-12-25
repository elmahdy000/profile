import { useCallback, useEffect, useState } from "react";
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  Crown,
  Loader2,
  Medal,
  Play,
  Shield,
  Target,
  Trophy,
  Users,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { studentApi } from "@/components/kholasa/kholasa-api";

interface TournamentsViewProps {
  onBack: () => void;
}

interface TournamentSummary {
  id: number;
  title: string;
  description: string;
  track: string;
  format: "classic" | "speed" | "accuracy";
  scopeType: string;
  scopeUnit: string | null;
  scopeLesson: string | null;
  bracketSize: number;
  questionsPerRound: number;
  perQuestionSec: number;
  rewardTitle: string;
  registrationOpensAt: string;
  registrationClosesAt: string;
  startsAt: string;
  status: string;
  registeredCount: number;
  maxParticipants: number;
  myRegistration: {
    registeredAt: string;
    qualifierCompleted: boolean;
    qualifierScore: number;
    qualifierCorrectCount: number;
    seed: number | null;
    qualified: boolean;
    eliminatedRound: string | null;
  } | null;
}

interface MatchItem {
  id: number;
  roundId: number;
  roundCode: string;
  roundNameAr: string;
  matchOrder: number;
  status: string;
  winnerId: number | null;
  winReason: string | null;
  closesAt?: string;
  isMyMatch: boolean;
  myPlayed: boolean;
  player1: { id: number; name: string; seed: number | null; played?: boolean; score: number | null; correctCount: number | null; timeMs: number | null } | null;
  player2: { id: number; name: string; seed: number | null; played?: boolean; score: number | null; correctCount: number | null; timeMs: number | null } | null;
}

interface DetailResponse {
  tournament: TournamentSummary;
  myRegistration: {
    studentId: number;
    qualifierCompleted: boolean;
    qualifierScore: number;
    qualifierCorrectCount: number;
    seed: number | null;
    qualified: boolean;
    eliminatedRound: string | null;
  } | null;
  rounds: Array<{ id: number; roundCode: string; roundOrder: number; roundNameAr: string; opensAt: string; closesAt: string; status: string }>;
  qualifiersLeaderboard: Array<{ rank: number; studentId: number; name: string; score: number; correctCount: number; accuracyPercent: number; timeMs: number; seed: number | null; qualified: boolean }>;
  matches: MatchItem[];
  hallOfFame: {
    champion: { id: number; name: string } | null;
    runnerUp: { id: number; name: string } | null;
    thirdPlace: { id: number; name: string } | null;
    championTitle: string;
    crownedAt: string;
  } | null;
}

interface AttemptQuestion {
  displayIndex: number;
  questionType: string;
  prompt: string;
  imageUrl: string | null;
  unit: string;
  lesson: string;
  options: string[];
  answered: boolean;
}

interface ActiveAttempt {
  contextType: "qualifier" | "match";
  tournamentId: number;
  matchId?: number;
  title: string;
  roundNameAr: string;
  format: string;
  perQuestionSec: number;
  closesAt: string;
  totalQuestions: number;
  answeredCount: number;
  score: number;
  questions: AttemptQuestion[];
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

const FORMAT_META: Record<string, { label: string; icon: typeof Trophy; color: string }> = {
  classic: { label: "متوازنة", icon: Trophy, color: "bg-[#1746E8]/10 text-[#1746E8] border-[#1746E8]/25" },
  speed: { label: "بطولة السرعة", icon: Zap, color: "bg-[#FF7816]/10 text-[#FF7816] border-[#FF7816]/25" },
  accuracy: { label: "بطولة الدقة", icon: Target, color: "bg-[#16A36A]/10 text-[#16A36A] border-[#16A36A]/25" },
};

const STATUS_LABEL: Record<string, { label: string; cls: string }> = {
  registration_open: { label: "التسجيل مفتوح", cls: "bg-[#16A36A]/15 text-[#16A36A]" },
  registration_closed: { label: "تم إغلاق التسجيل", cls: "bg-slate-500/15 text-slate-600 dark:text-slate-300" },
  qualifiers: { label: "جولة التصفيات", cls: "bg-[#FF7816]/15 text-[#FF7816]" },
  knockout: { label: "أدوار خروج المغلوب", cls: "bg-[#1746E8]/15 text-[#1746E8]" },
  completed: { label: "انتهت البطولة", cls: "bg-[#F4B740]/20 text-amber-800 dark:text-amber-300" },
  cancelled: { label: "ملغاة", cls: "bg-[#DC3545]/15 text-[#DC3545]" },
};

const WIN_REASON_AR: Record<string, string> = {
  score: "بالنقاط",
  accuracy: "بالدقة",
  response_time: "بالأسرع وقتاً",
  qualification_seed: "بتصنيف التصفيات",
  walkover: "انسحاب الخصم",
  bye: "تأهل مباشر (BYE)",
  double_no_show: "غياب الطرفين",
  void: "ملغاة",
  admin_override: "قرار الإدارة",
};

function formatTimeLeft(targetIso: string): string {
  const diff = new Date(targetIso).getTime() - Date.now();
  if (diff <= 0) return "انتهى الوقت";
  const hrs = Math.floor(diff / 3_600_000);
  const mins = Math.floor((diff % 3_600_000) / 60_000);
  if (hrs >= 24) {
    const days = Math.floor(hrs / 24);
    return `${days} ي · ${hrs % 24} س`;
  }
  return `${hrs} س · ${mins} د`;
}

export function TournamentsView({ onBack }: TournamentsViewProps) {
  const { toast } = useToast();
  const [tab, setTab] = useState<"list" | "hof">("list");
  const [loading, setLoading] = useState(true);
  const [tournaments, setTournaments] = useState<TournamentSummary[]>([]);
  const [hof, setHof] = useState<HofEntry[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<DetailResponse | null>(null);
  const [detailRoundTab, setDetailRoundTab] = useState<string>("qualifiers");
  const [busyAction, setBusyAction] = useState(false);

  // Active attempt state
  const [attempt, setAttempt] = useState<ActiveAttempt | null>(null);
  const [cursor, setCursor] = useState(0);
  const [secLeft, setSecLeft] = useState(20);
  const [submitting, setSubmitting] = useState(false);

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const [listRes, hofRes] = await Promise.all([
        studentApi<{ tournaments: TournamentSummary[] }>("/api/learning/tournaments"),
        studentApi<{ entries: HofEntry[] }>("/api/learning/tournaments/hall-of-fame"),
      ]);
      setTournaments(listRes.tournaments || []);
      setHof(hofRes.entries || []);
    } catch (err) {
      toast({
        variant: "destructive",
        title: "تعذّر تحميل البطولات",
        description: err instanceof Error ? err.message : "حاول مرة أخرى",
      });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  const loadDetail = useCallback(async (id: number) => {
    try {
      const res = await studentApi<DetailResponse>(`/api/learning/tournaments/${id}`);
      setDetail(res);
      const activeR = res.rounds.find((r) => r.status === "active") || res.rounds[res.rounds.length - 1];
      if (activeR) setDetailRoundTab(activeR.roundCode);
    } catch (err) {
      toast({
        variant: "destructive",
        description: err instanceof Error ? err.message : "تعذّر تحميل تفاصيل البطولة",
      });
    }
  }, [toast]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  useEffect(() => {
    if (selectedId) void loadDetail(selectedId);
  }, [selectedId, loadDetail]);

  // Question countdown during active attempt
  useEffect(() => {
    if (!attempt) return;
    setSecLeft(attempt.perQuestionSec);
    const t = window.setInterval(() => {
      setSecLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(t);
  }, [attempt, cursor]);

  const handleRegister = async (id: number) => {
    setBusyAction(true);
    try {
      await studentApi(`/api/learning/tournaments/${id}/register`, { method: "POST" });
      toast({ title: "تم تسجيلك بنجاح في البطولة! 🏆" });
      await loadList();
      if (selectedId === id) await loadDetail(id);
    } catch (err) {
      toast({ variant: "destructive", description: err instanceof Error ? err.message : "تعذّر التسجيل" });
    } finally {
      setBusyAction(false);
    }
  };

  const handleStartAttempt = async (mode: "qualifier" | "match", id: number) => {
    setBusyAction(true);
    try {
      const url =
        mode === "qualifier"
          ? `/api/learning/tournaments/${id}/play-qualifier`
          : `/api/learning/tournaments/matches/${id}/play`;
      const res = await studentApi<ActiveAttempt>(url, { method: "POST" });
      const firstUnanswered = res.questions.findIndex((q) => !q.answered);
      setAttempt(res);
      setCursor(firstUnanswered >= 0 ? firstUnanswered : 0);
      setSecLeft(res.perQuestionSec);
    } catch (err) {
      toast({ variant: "destructive", description: err instanceof Error ? err.message : "تعذّر بدء المحاولة" });
    } finally {
      setBusyAction(false);
    }
  };

  const handleAnswer = async (optIdx: number) => {
    if (!attempt || submitting) return;
    const q = attempt.questions[cursor];
    if (!q) return;
    setSubmitting(true);
    try {
      const url =
        attempt.contextType === "qualifier"
          ? `/api/learning/tournaments/${attempt.tournamentId}/answer-qualifier`
          : `/api/learning/tournaments/matches/${attempt.matchId}/answer`;
      const res = await studentApi<{ accepted: boolean; finished: boolean; score: number; answeredCount: number }>(url, {
        method: "POST",
        body: JSON.stringify({ displayIndex: q.displayIndex, selectedOptionIndex: optIdx }),
      });

      if (res.finished) {
        toast({
          title: "تم تسليم إجاباتك بنجاح! 🎉",
          description: `سيتم إعلان النتائج الرسمية بعد انتهاء الجولة.`,
        });
        const tid = attempt.tournamentId;
        setAttempt(null);
        await loadDetail(tid);
        await loadList();
      } else {
        setAttempt((prev) => (prev ? { ...prev, score: res.score, answeredCount: res.answeredCount } : null));
        setCursor((c) => c + 1);
      }
    } catch (err) {
      toast({ variant: "destructive", description: err instanceof Error ? err.message : "تعذّر تسجيل الإجابة" });
    } finally {
      setSubmitting(false);
    }
  };

  // ── ACTIVE ATTEMPT VIEW ───────────────────────────────────────────────────
  if (attempt) {
    const q = attempt.questions[cursor];
    const isEn = /[A-Za-z]{4,}/.test(q?.prompt || "") && !/[\u0600-\u06FF]{3,}/.test(q?.prompt || "");
    const pct = attempt.totalQuestions > 0 ? Math.round(((cursor + 1) / attempt.totalQuestions) * 100) : 0;

    return (
      <div className="max-w-2xl mx-auto p-4 space-y-4" dir="rtl">
        <div className="rounded-2xl bg-[#0B1736] text-white p-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] text-[#F4B740] font-bold">{attempt.roundNameAr}</div>
            <div className="text-sm font-black truncate">{attempt.title}</div>
          </div>
          <div className={`px-3 py-1.5 rounded-xl font-black text-sm tabular-nums flex items-center gap-1.5 ${secLeft <= 5 ? "bg-[#DC3545]" : "bg-[#1746E8]"}`}>
            <Clock className="h-4 w-4" />
            {secLeft}ث
          </div>
        </div>

        <div className="w-full h-2 rounded-full bg-muted overflow-hidden">
          <div className="h-full bg-[#1746E8] transition-all duration-300" style={{ width: `${pct}%` }} />
        </div>

        {q && (
          <div className="rounded-2xl border border-border bg-card p-5 space-y-4 shadow-sm" dir={isEn ? "ltr" : "rtl"}>
            <div className="flex items-center justify-between text-xs font-bold text-muted-foreground">
              <span>{isEn ? `Question ${cursor + 1} of ${attempt.totalQuestions}` : `السؤال ${cursor + 1} من ${attempt.totalQuestions}`}</span>
              <span>{q.lesson}</span>
            </div>
            <p className="text-base sm:text-lg font-extrabold text-foreground leading-relaxed">{q.prompt}</p>
            <div className="space-y-2.5">
              {q.options.map((opt, idx) => (
                <button
                  key={idx}
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleAnswer(idx)}
                  className="w-full text-start rounded-xl border-2 border-border hover:border-[#1746E8] hover:bg-[#1746E8]/5 p-3.5 text-sm font-bold text-foreground transition-all cursor-pointer disabled:opacity-60 flex items-center gap-3"
                >
                  <span className="h-7 w-7 rounded-lg bg-[#1746E8]/10 text-[#1746E8] font-black text-xs grid place-items-center shrink-0">
                    {isEn ? ["A", "B", "C", "D"][idx] ?? idx + 1 : ["أ", "ب", "ج", "د"][idx] ?? idx + 1}
                  </span>
                  <span className="flex-1">{opt}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  // ── TOURNAMENT DETAIL / BRACKET VIEW ──────────────────────────────────────
  if (selectedId && detail) {
    const t = detail.tournament;
    const fmt = FORMAT_META[t.format] || FORMAT_META.classic;
    const st = STATUS_LABEL[t.status] || { label: t.status, cls: "bg-muted text-foreground" };
    const myMatch = detail.matches.find((m) => m.isMyMatch && m.status !== "completed" && m.status !== "void" && !m.myPlayed);
    const roundMatches = detail.matches.filter((m) => m.roundCode === detailRoundTab);

    return (
      <div className="max-w-4xl mx-auto p-3 sm:p-4 space-y-4" dir="rtl">
        <div className="flex items-center justify-between gap-2">
          <Button variant="ghost" size="sm" onClick={() => { setSelectedId(null); setDetail(null); }} className="gap-1 font-extrabold text-[#1746E8] cursor-pointer">
            <ArrowRight className="h-4 w-4" /> كل البطولات
          </Button>
          <span className={`px-3 py-1 rounded-full text-xs font-extrabold ${st.cls}`}>{st.label}</span>
        </div>

        {/* Hero Banner */}
        <div className="rounded-3xl bg-[#0B1736] text-white p-5 sm:p-6 space-y-4 shadow-lg">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full bg-[#F4B740]/20 text-[#F4B740] text-[11px] font-extrabold">{fmt.label}</span>
                <span className="px-2.5 py-0.5 rounded-full bg-white/10 text-white/90 text-[11px] font-bold">{t.bracketSize} متأهل</span>
              </div>
              <h2 className="text-xl sm:text-2xl font-black">{t.title}</h2>
              {t.description && <p className="text-xs sm:text-sm text-white/75">{t.description}</p>}
            </div>
            <div className="h-14 w-14 rounded-2xl bg-[#F4B740]/20 border border-[#F4B740]/40 grid place-items-center shrink-0">
              <Trophy className="h-8 w-8 text-[#F4B740]" />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs font-bold text-white/85">
            <span className="flex items-center gap-1"><Users className="h-3.5 w-3.5 text-[#F4B740]" /> {t.registeredCount} مسجّل</span>
            <span className="flex items-center gap-1"><Clock className="h-3.5 w-3.5 text-[#FF7816]" /> {t.perQuestionSec} ث/سؤال</span>
            <span className="flex items-center gap-1"><Medal className="h-3.5 w-3.5 text-[#F4B740]" /> {t.rewardTitle}</span>
          </div>

          {/* Primary Context Action */}
          <div className="pt-1 flex flex-wrap gap-2">
            {t.status === "registration_open" && !detail.myRegistration && (
              <Button disabled={busyAction} onClick={() => void handleRegister(t.id)} className="bg-[#FF7816] hover:bg-[#e5680f] text-white font-black rounded-xl h-11 px-6 cursor-pointer">
                {busyAction ? <Loader2 className="h-4 w-4 animate-spin" /> : "سجّل الآن في البطولة 🏆"}
              </Button>
            )}
            {t.status === "registration_open" && detail.myRegistration && (
              <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#16A36A] text-white text-xs font-black">
                <CheckCircle2 className="h-4 w-4" /> تم تسجيلك بنجاح · {formatTimeLeft(t.registrationClosesAt)}
              </span>
            )}
            {t.status === "qualifiers" && detail.myRegistration && !detail.myRegistration.qualifierCompleted && (
              <Button disabled={busyAction} onClick={() => void handleStartAttempt("qualifier", t.id)} className="bg-[#1746E8] hover:bg-[#1238c2] text-white font-black rounded-xl h-11 px-6 gap-2 cursor-pointer">
                <Play className="h-4 w-4" /> ابدأ التصفيات الآن
              </Button>
            )}
            {t.status === "qualifiers" && detail.myRegistration?.qualifierCompleted && (
              <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/15 text-white text-xs font-bold">
                <CheckCircle2 className="h-4 w-4 text-[#16A36A]" /> تم تسليم تصفياتك ({detail.myRegistration.qualifierScore} نقطة) — بانتظار الترتيب
              </span>
            )}
            {myMatch && (
              <Button disabled={busyAction} onClick={() => void handleStartAttempt("match", myMatch.id)} className="bg-[#FF7816] hover:bg-[#e5680f] text-white font-black rounded-xl h-11 px-6 gap-2 cursor-pointer">
                <Play className="h-4 w-4" /> ابدأ مواجهتك في {myMatch.roundNameAr}
              </Button>
            )}
          </div>
        </div>

        {/* Podium if Completed */}
        {detail.hallOfFame && (
          <div className="rounded-2xl border border-[#F4B740]/50 bg-[#F4B740]/10 p-4 grid grid-cols-3 gap-2 text-center">
            <div>
              <Medal className="h-6 w-6 mx-auto text-slate-400" />
              <div className="text-[11px] font-bold text-muted-foreground mt-1">الوصيف</div>
              <div className="text-xs font-black truncate">{detail.hallOfFame.runnerUp?.name ?? "—"}</div>
            </div>
            <div>
              <Crown className="h-7 w-7 mx-auto text-[#F4B740]" />
              <div className="text-[11px] font-black text-amber-700 dark:text-amber-300 mt-1">البطل 🥇</div>
              <div className="text-sm font-black truncate">{detail.hallOfFame.champion?.name ?? "—"}</div>
            </div>
            <div>
              <Award className="h-6 w-6 mx-auto text-amber-700" />
              <div className="text-[11px] font-bold text-muted-foreground mt-1">المركز الثالث</div>
              <div className="text-xs font-black truncate">{detail.hallOfFame.thirdPlace?.name ?? "—"}</div>
            </div>
          </div>
        )}

        {/* Stage Tabs */}
        <div className="flex flex-wrap gap-1.5 bg-muted/40 p-1.5 rounded-2xl">
          {detail.rounds.map((r) => (
            <button
              key={r.roundCode}
              type="button"
              onClick={() => setDetailRoundTab(r.roundCode)}
              className={`px-3.5 py-2 rounded-xl text-xs font-black transition cursor-pointer ${
                detailRoundTab === r.roundCode
                  ? "bg-[#1746E8] text-white shadow-xs"
                  : "text-muted-foreground hover:bg-background"
              }`}
            >
              {r.roundNameAr}
            </button>
          ))}
        </div>

        {/* Qualifiers Leaderboard */}
        {detailRoundTab === "qualifiers" && (
          <div className="rounded-2xl border border-border bg-card overflow-hidden">
            {detail.qualifiersLeaderboard.length === 0 ? (
              <div className="p-8 text-center text-sm font-bold text-muted-foreground">لم يُسلّم أي طالب محاولة التصفيات بعد.</div>
            ) : (
              <div className="divide-y divide-border">
                {detail.qualifiersLeaderboard.map((row) => (
                  <div key={row.studentId} className="p-3 flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className={`h-7 w-7 rounded-lg font-black grid place-items-center shrink-0 ${row.qualified ? "bg-[#16A36A]/15 text-[#16A36A]" : "bg-muted text-muted-foreground"}`}>
                        {row.rank}
                      </span>
                      <span className="font-extrabold truncate">{row.name}</span>
                      {row.qualified && <span className="px-2 py-0.5 rounded-full bg-[#16A36A]/15 text-[#16A36A] text-[10px] font-black shrink-0">متأهل</span>}
                    </div>
                    <div className="flex items-center gap-3 shrink-0 font-bold tabular-nums">
                      <span>{row.accuracyPercent}%</span>
                      <span className="text-[#1746E8] font-black">{row.score} ن</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Knockout Matches */}
        {detailRoundTab !== "qualifiers" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {roundMatches.map((m) => (
              <div key={m.id} className={`rounded-2xl border p-3.5 space-y-2.5 bg-card ${m.isMyMatch ? "border-[#1746E8] ring-2 ring-[#1746E8]/15" : "border-border"}`}>
                <div className="flex items-center justify-between text-[11px] font-bold text-muted-foreground">
                  <span>مباراة #{m.matchOrder + 1}</span>
                  {m.winReason && <span className="text-[#16A36A] font-black">{WIN_REASON_AR[m.winReason] ?? m.winReason}</span>}
                </div>
                {[m.player1, m.player2].map((p, idx) => {
                  const isWin = p && m.winnerId === p.id;
                  return (
                    <div key={idx} className={`rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs ${isWin ? "bg-[#16A36A]/10 border border-[#16A36A]/40 font-black" : "bg-muted/40 font-bold"}`}>
                      <div className="flex items-center gap-2 min-w-0">
                        {p?.seed && <span className="text-[10px] text-muted-foreground">#{p.seed}</span>}
                        <span className="truncate">{p?.name ?? "BYE"}</span>
                        {isWin && <CheckCircle2 className="h-3.5 w-3.5 text-[#16A36A] shrink-0" />}
                      </div>
                      <span className="tabular-nums shrink-0">{p?.score ?? "—"}</span>
                    </div>
                  );
                })}
                {m.isMyMatch && m.status !== "completed" && m.status !== "void" && !m.myPlayed && (
                  <Button size="sm" onClick={() => void handleStartAttempt("match", m.id)} className="w-full bg-[#FF7816] hover:bg-[#e5680f] text-white font-black rounded-xl cursor-pointer">
                    العب مباراتك الآن
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // ── MAIN HUB (List + Hall of Fame) ────────────────────────────────────────
  return (
    <div className="max-w-3xl mx-auto p-3 sm:p-4 space-y-4" dir="rtl">
      <div className="flex items-center justify-between gap-2">
        <Button variant="ghost" size="sm" onClick={onBack} className="gap-1 font-extrabold text-[#1746E8] cursor-pointer">
          <ArrowRight className="h-4 w-4" /> الألعاب
        </Button>
        <div className="flex items-center gap-1.5">
          <Trophy className="h-5 w-5 text-[#F4B740]" />
          <h1 className="text-lg font-black text-foreground">ساحة الأبطال</h1>
        </div>
        <span className="w-12" />
      </div>

      {/* Sub-navigation */}
      <div className="grid grid-cols-2 gap-2 bg-muted/40 p-1 rounded-2xl">
        <button
          type="button"
          onClick={() => setTab("list")}
          className={`py-2.5 rounded-xl text-xs font-black transition cursor-pointer ${tab === "list" ? "bg-[#1746E8] text-white shadow-xs" : "text-muted-foreground"}`}
        >
          🏆 البطولات الحالية
        </button>
        <button
          type="button"
          onClick={() => setTab("hof")}
          className={`py-2.5 rounded-xl text-xs font-black transition cursor-pointer ${tab === "hof" ? "bg-[#0B1736] text-[#F4B740] shadow-xs" : "text-muted-foreground"}`}
        >
          👑 قاعة الأبطال (Hall of Fame)
        </button>
      </div>

      {loading && (
        <div className="py-12 grid place-items-center text-muted-foreground">
          <Loader2 className="h-7 w-7 animate-spin text-[#1746E8]" />
        </div>
      )}

      {!loading && tab === "list" && (
        <div className="space-y-3">
          {tournaments.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-border p-10 text-center space-y-2">
              <Shield className="h-10 w-10 mx-auto text-muted-foreground/50" />
              <p className="text-sm font-black text-foreground">لا توجد بطولات مفتوحة الآن</p>
              <p className="text-xs font-semibold text-muted-foreground">أول ما الدكتور يعلن عن بطولة جديدة هيوصلك إشعار فوراً!</p>
            </div>
          ) : (
            tournaments.map((t) => {
              const fmt = FORMAT_META[t.format] || FORMAT_META.classic;
              const st = STATUS_LABEL[t.status] || { label: t.status, cls: "bg-muted text-foreground" };
              return (
                <div
                  key={t.id}
                  onClick={() => setSelectedId(t.id)}
                  className="rounded-2xl border border-border hover:border-[#1746E8] bg-card p-4 space-y-3 shadow-xs transition cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${fmt.color}`}>{fmt.label}</span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${st.cls}`}>{st.label}</span>
                      </div>
                      <h3 className="text-base font-black text-foreground truncate">{t.title}</h3>
                    </div>
                    <div className="h-11 w-11 rounded-xl bg-[#0B1736] text-[#F4B740] grid place-items-center shrink-0">
                      <Trophy className="h-6 w-6" />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-muted-foreground">
                    <span>{t.registeredCount} مسجّل · {t.bracketSize} متأهل</span>
                    <span className="text-[#1746E8] font-black">{t.myRegistration ? "مسجّل ✓ — عرض التفاصيل" : "افتح البطولة ←"}</span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {!loading && tab === "hof" && (
        <div className="space-y-3">
          {hof.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-border p-10 text-center space-y-2">
              <Crown className="h-10 w-10 mx-auto text-[#F4B740]/60" />
              <p className="text-sm font-black text-foreground">قاعة الأبطال في انتظار أول بطل!</p>
            </div>
          ) : (
            hof.map((entry) => (
              <div key={entry.id} className="rounded-3xl bg-[#0B1736] text-white p-5 space-y-3 shadow-md">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-bold text-[#F4B740]">{entry.championTitle}</div>
                    <h3 className="text-base font-black">{entry.tournamentTitle}</h3>
                  </div>
                  <Crown className="h-8 w-8 text-[#F4B740]" />
                </div>
                <div className="grid grid-cols-3 gap-2 text-center pt-1">
                  <div className="rounded-xl bg-white/10 p-2.5">
                    <div className="text-[10px] text-slate-300">الوصيف 🥈</div>
                    <div className="text-xs font-black truncate mt-0.5">{entry.runnerUp?.name ?? "—"}</div>
                  </div>
                  <div className="rounded-xl bg-[#F4B740]/20 border border-[#F4B740]/40 p-2.5">
                    <div className="text-[10px] text-[#F4B740]">البطل 🥇</div>
                    <div className="text-xs font-black truncate mt-0.5">{entry.champion?.name ?? "—"}</div>
                  </div>
                  <div className="rounded-xl bg-white/10 p-2.5">
                    <div className="text-[10px] text-amber-300">الثالث 🥉</div>
                    <div className="text-xs font-black truncate mt-0.5">{entry.thirdPlace?.name ?? "—"}</div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
