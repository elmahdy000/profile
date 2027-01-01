import { useEffect, useMemo, useRef, useState } from "react";
import {
  Award,
  CheckCircle2,
  Clock,
  Crown,
  Eye,
  Layers,
  Maximize2,
  Medal,
  Minimize2,
  Radio,
  RefreshCw,
  Swords,
  Trophy,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";

export interface BigScreenMatchPlayer {
  id: number;
  name: string;
  played: boolean;
  score: number;
  correctCount?: number;
  answeredCount?: number;
  timeoutCount?: number;
}

export interface BigScreenMatch {
  id: number;
  roundId?: number;
  roundCode?: string;
  roundNameAr?: string;
  matchOrder: number;
  status: string;
  winnerId?: number | null;
  winReason: string | null;
  totalQuestions?: number;
  player1: BigScreenMatchPlayer | null;
  player2: BigScreenMatchPlayer | null;
}

export interface BigScreenGroup {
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

export interface BigScreenParticipant {
  studentId: number;
  name: string;
  groupNumber?: number | null;
  qualifierStarted: boolean;
  qualifierCompleted: boolean;
  qualifierScore: number;
  seed: number | null;
  qualified: boolean;
}

export interface BigScreenData {
  tournament: {
    id: number;
    title: string;
    status: string;
    track: string;
    bracketSize?: number;
    rewardTitle?: string;
    questionsPerRound: number;
    perQuestionSec: number;
  };
  hallOfFame?: {
    champion: { id: number; name: string } | null;
    runnerUp: { id: number; name: string } | null;
    thirdPlace: { id: number; name: string } | null;
    championTitle: string;
  } | null;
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
  groups?: BigScreenGroup[];
  participants: BigScreenParticipant[];
  activeMatches: BigScreenMatch[];
  allMatches?: BigScreenMatch[];
}

interface AdminTournamentBigScreenModalProps {
  data: BigScreenData;
  onWatchMatch: (matchId: number) => void;
  onRefresh: () => void;
  onClose: () => void;
}

const BRACKET_COLUMNS: Array<{ code: string; label: string }> = [
  { code: "r32", label: "دور الـ 32" },
  { code: "r16", label: "دور الـ 16" },
  { code: "qf", label: "ربع النهائي" },
  { code: "sf", label: "نصف النهائي" },
  { code: "final", label: "النهائي 🏆" },
  { code: "third_place", label: "المركز الثالث 🥉" },
];

function BigScreenTimer({ targetIso, label }: { targetIso: string; label: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const diff = Math.max(0, new Date(targetIso).getTime() - now);
  const total = Math.floor(diff / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return (
    <div className="inline-flex items-center gap-2 rounded-xl bg-amber-500/15 border border-[#FFB800]/35 px-3 py-1.5 text-xs font-black text-[#FFE09A]">
      <Clock className="h-3.5 w-3.5 text-[#FFB800]" />
      <span>{label}</span>
      <span className="font-mono tabular-nums text-white" dir="ltr">
        {String(m).padStart(2, "0")}:{String(s).padStart(2, "0")}
      </span>
    </div>
  );
}

export function AdminTournamentBigScreenModal({
  data,
  onWatchMatch,
  onRefresh,
  onClose,
}: AdminTournamentBigScreenModalProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);
  const [viewMode, setViewMode] = useState<"all" | "bracket" | "groups">("all");
  const [search, setSearch] = useState("");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.fullscreenElement) {
        onClose();
      }
    };
    const onFsChange = () => {
      setIsNativeFullscreen(Boolean(document.fullscreenElement));
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", onFsChange);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("fullscreenchange", onFsChange);
    };
  }, [onClose]);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement && containerRef.current?.requestFullscreen) {
        await containerRef.current.requestFullscreen();
      } else if (document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      // ignore fullscreen permission errors
    }
  };

  const t = data.tournament;
  const matches = data.allMatches ?? data.activeMatches ?? [];
  const groups = data.groups ?? [];
  const qTerm = search.trim().toLowerCase();

  const liveMatchesCount = useMemo(
    () =>
      matches.filter(
        (m) =>
          m.status !== "completed" &&
          m.status !== "void" &&
          Boolean(m.player1 && m.player2),
      ).length,
    [matches],
  );

  const populatedColumns = useMemo(() => {
    return BRACKET_COLUMNS.map((col) => {
      const colMatches = matches
        .filter((m) => m.roundCode === col.code)
        .filter((m) => {
          if (!qTerm) return true;
          const p1 = (m.player1?.name || "").toLowerCase();
          const p2 = (m.player2?.name || "").toLowerCase();
          return p1.includes(qTerm) || p2.includes(qTerm);
        })
        .sort((a, b) => a.matchOrder - b.matchOrder);
      return { ...col, matches: colMatches };
    }).filter((c) => c.matches.length > 0);
  }, [matches, qTerm]);

  const filteredGroups = useMemo(() => {
    if (!qTerm) return groups;
    return groups.filter((g) =>
      g.students.some((s) => s.name.toLowerCase().includes(qTerm)),
    );
  }, [groups, qTerm]);

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-[120] bg-[#060D1B] text-[#F8FAFC] flex flex-col overflow-hidden"
      dir="rtl"
    >
      {/* Top Broadcast Bar */}
      <header className="shrink-0 border-b border-white/10 bg-[#0B1529]/95 backdrop-blur-md px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <span className="h-10 w-10 rounded-xl bg-[#FFB800]/15 border border-[#FFB800]/35 text-[#FFB800] grid place-items-center shrink-0">
            <Trophy className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base sm:text-xl font-black text-white truncate">
                {t.title}
              </h2>
              {liveMatchesCount > 0 && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/20 border border-rose-500/40 px-2.5 py-0.5 text-[11px] font-black text-rose-300">
                  <Radio className="h-3 w-3 animate-pulse" />
                  {liveMatchesCount} مواجهة لايف الآن
                </span>
              )}
            </div>
            <p className="text-[11px] sm:text-xs text-[#94A3B8] mt-0.5">
              شاشة العرض الكبرى — اضغط على أي مباراة للدخول والمشاهدة المباشرة (لايف)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {data.activeRound && (
            <BigScreenTimer
              targetIso={data.activeRound.closesAt}
              label={
                data.activeRound.isBreak
                  ? `استراحة قبل ${data.activeRound.roundNameAr}`
                  : data.activeRound.roundNameAr
              }
            />
          )}

          <div className="hidden xl:flex items-center gap-2 rounded-xl bg-[#111D35] border border-white/10 px-3 py-1.5 text-xs font-bold">
            <Users className="h-3.5 w-3.5 text-[#60A5FA]" />
            <span>المسجلون: {data.stats.registeredCount}</span>
            <span className="text-white/20">|</span>
            <span className="text-emerald-400">أتمّوا: {data.stats.completedCount}</span>
          </div>

          <Button
            size="sm"
            variant="outline"
            onClick={onRefresh}
            className="h-9 rounded-xl border-white/15 bg-[#111D35] hover:bg-[#172541] text-white text-xs font-bold gap-1.5 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            تحديث
          </Button>

          <Button
            size="sm"
            variant="outline"
            onClick={() => void toggleFullscreen()}
            className="h-9 rounded-xl border-white/15 bg-[#111D35] hover:bg-[#172541] text-white text-xs font-bold gap-1.5 cursor-pointer"
          >
            {isNativeFullscreen ? (
              <>
                <Minimize2 className="h-3.5 w-3.5" /> تصغير
              </>
            ) : (
              <>
                <Maximize2 className="h-3.5 w-3.5" /> ملء الشاشة
              </>
            )}
          </Button>

          <Button
            size="sm"
            onClick={onClose}
            className="h-9 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black gap-1.5 cursor-pointer"
          >
            <X className="h-4 w-4" />
            إغلاق
          </Button>
        </div>
      </header>

      {/* Filter & View Strip */}
      <div className="shrink-0 border-b border-white/[0.08] bg-[#0B1529]/70 px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-1.5">
          {(
            [
              ["all", "البطولة كاملة من أولها لآخرها"],
              ["bracket", `شجرة الأدوار (${matches.length})`],
              ["groups", `مجموعات التصفيات (${groups.length})`],
            ] as const
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setViewMode(k)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-black transition cursor-pointer ${
                viewMode === k
                  ? "bg-[#2563EB] text-white shadow-sm"
                  : "bg-[#111D35] text-[#94A3B8] hover:text-white border border-white/[0.08]"
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>

        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="ابحث باسم أي طالب أو متنافس..."
          className="h-9 w-full sm:w-64 px-3.5 rounded-xl bg-[#111D35] border border-white/10 text-xs font-semibold text-white placeholder:text-[#94A3B8] focus:outline-none focus:border-[#2563EB]"
        />
      </div>

      {/* Main Panoramic Scroll Area */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
        {/* 1. Podium Banner (if completed) */}
        {data.hallOfFame && (
          <section className="rounded-3xl border border-[#FFB800]/35 bg-gradient-to-l from-[#172541] via-[#111D35] to-[#0B1529] p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-black text-[#FFB800]">
              <Crown className="h-4 w-4" />
              <span>منصة التتويج الرسمية — {data.hallOfFame.championTitle}</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                { label: "المركز الأول 🏆", person: data.hallOfFame.champion, icon: Crown, cls: "border-[#FFB800]/50 bg-[#FFB800]/15 text-[#FFE09A]" },
                { label: "المركز الثاني 🥈", person: data.hallOfFame.runnerUp, icon: Medal, cls: "border-white/15 bg-white/5 text-slate-200" },
                { label: "المركز الثالث 🥉", person: data.hallOfFame.thirdPlace, icon: Award, cls: "border-amber-600/35 bg-amber-900/20 text-amber-200" },
              ].map((p) => {
                if (!p.person) return null;
                const Icon = p.icon;
                return (
                  <div key={p.label} className={`rounded-2xl border p-3.5 flex items-center gap-3 ${p.cls}`}>
                    <Icon className="h-6 w-6 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-[11px] opacity-80 font-bold">{p.label}</div>
                      <div className="text-sm font-black truncate">{p.person.name}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* 2. Full Horizontal Knockout Bracket */}
        {(viewMode === "all" || viewMode === "bracket") && populatedColumns.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm sm:text-base font-black text-white flex items-center gap-2">
                <Swords className="h-4 w-4 text-[#FFB800]" />
                <span>شجرة الأدوار الإقصائية الكاملة (اضغط على أي مباراة للمشاهدة لايف)</span>
              </h3>
            </div>

            <div className="overflow-x-auto pb-2">
              <div className="flex items-start gap-4 min-w-max">
                {populatedColumns.map((col) => (
                  <div key={col.code} className="w-[290px] sm:w-[310px] shrink-0 space-y-2.5">
                    <div className="rounded-xl bg-[#111D35] border border-white/10 px-3.5 py-2 flex items-center justify-between">
                      <span className="text-xs font-black text-[#FFE09A]">{col.label}</span>
                      <span className="text-[11px] font-bold text-[#94A3B8]">
                        {col.matches.length} مواجهة
                      </span>
                    </div>

                    <div className="space-y-2.5">
                      {col.matches.map((m) => {
                        const isLive = m.status !== "completed" && m.status !== "void" && Boolean(m.player1 && m.player2);
                        const isDone = m.status === "completed";
                        const totalQ = m.totalQuestions || t.questionsPerRound;

                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => onWatchMatch(m.id)}
                            className={`w-full text-right rounded-2xl border p-3 space-y-2 transition cursor-pointer group ${
                              isLive
                                ? "bg-[#111D35] border-rose-500/50 hover:border-rose-400 shadow-[0_0_24px_-10px_rgba(244,63,94,0.5)]"
                                : isDone
                                  ? "bg-[#0B1529] border-emerald-500/30 hover:border-emerald-400/60"
                                  : "bg-[#0B1529] border-white/10 hover:border-[#2563EB]/60"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 text-[10px] font-black">
                              <span className="text-[#94A3B8]">مباراة #{m.matchOrder}</span>
                              {isLive ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300">
                                  <span className="h-1.5 w-1.5 rounded-full bg-rose-400 animate-ping" />
                                  شغال لايف — ادخل شاهد
                                </span>
                              ) : isDone ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300">
                                  <CheckCircle2 className="h-3 w-3" /> انتهت
                                </span>
                              ) : (
                                <span className="text-[#94A3B8]">في الانتظار</span>
                              )}
                            </div>

                            {[m.player1, m.player2].map((pl, pIdx) => {
                              const isWinner = Boolean(pl && m.winnerId && m.winnerId === pl.id);
                              return (
                                <div
                                  key={pIdx}
                                  className={`rounded-xl px-2.5 py-2 flex items-center justify-between gap-2 border ${
                                    isWinner
                                      ? "bg-emerald-500/15 border-emerald-400/40 text-white"
                                      : "bg-[#060D1B]/80 border-white/[0.06] text-[#B4C2D9]"
                                  }`}
                                >
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    {isWinner && <Crown className="h-3.5 w-3.5 text-[#FFB800] shrink-0" />}
                                    <span className="text-xs font-bold truncate">
                                      {pl ? pl.name : "تأهل تلقائي (BYE)"}
                                    </span>
                                  </div>
                                  {pl && (
                                    <div className="flex items-center gap-1.5 shrink-0 text-[11px] font-black tabular-nums">
                                      <span className="text-[#FFE09A]">{pl.score} ن</span>
                                      <span className="text-[#94A3B8] text-[10px]">
                                        ({pl.answeredCount ?? (pl.played ? totalQ : 0)}/{totalQ})
                                      </span>
                                    </div>
                                  )}
                                </div>
                              );
                            })}

                            <div className="pt-0.5 flex items-center justify-end text-[11px] font-bold text-[#60A5FA] group-hover:text-white transition">
                              <Eye className="h-3.5 w-3.5 ml-1" />
                              مشاهدة المواجهة لايف
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* 3. Qualifiers Groups Grid */}
        {(viewMode === "all" || viewMode === "groups") && filteredGroups.length > 0 && (
          <section className="space-y-3">
            <h3 className="text-sm sm:text-base font-black text-white flex items-center gap-2">
              <Layers className="h-4 w-4 text-[#60A5FA]" />
              <span>مجموعات التصفيات ({filteredGroups.length})</span>
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5">
              {filteredGroups.map((g) => (
                <div
                  key={g.groupNumber}
                  className="rounded-2xl border border-white/10 bg-[#111D35] p-3.5 space-y-2.5"
                >
                  <div className="flex items-center justify-between border-b border-white/[0.08] pb-2">
                    <span className="text-xs font-black text-[#FFE09A]">
                      المجموعة {g.groupNumber}
                    </span>
                    <span className="text-[11px] font-bold text-[#94A3B8]">
                      {g.students.filter((s) => s.completed).length} / {g.students.length} أتموا
                    </span>
                  </div>

                  <div className="space-y-1.5 max-h-56 overflow-y-auto">
                    {g.students.map((st, idx) => (
                      <div
                        key={st.studentId}
                        className={`rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs border ${
                          st.qualified
                            ? "bg-emerald-500/15 border-emerald-400/35 text-white"
                            : "bg-[#060D1B]/70 border-white/[0.05] text-[#B4C2D9]"
                        }`}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-[10px] font-black text-[#94A3B8] w-4 shrink-0 tabular-nums">
                            {idx + 1}.
                          </span>
                          <span className="truncate font-bold">{st.name}</span>
                        </div>
                        <div className="shrink-0 flex items-center gap-1.5 text-[11px] font-black tabular-nums">
                          {st.completed ? (
                            <span className={st.qualified ? "text-emerald-300" : "text-[#60A5FA]"}>
                              {st.score} ن
                            </span>
                          ) : st.started ? (
                            <span className="text-amber-300">
                              {st.answeredCount}/{t.questionsPerRound}
                            </span>
                          ) : (
                            <span className="text-[#94A3B8]">—</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* 4. Fallback when registration is open and no groups/matches yet */}
        {matches.length === 0 && groups.length === 0 && (
          <section className="rounded-3xl border border-white/10 bg-[#111D35] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-white flex items-center gap-2">
                <Users className="h-4 w-4 text-[#60A5FA]" />
                <span>المسجلون في البطولة ({data.participants.length})</span>
              </h3>
              <span className="text-xs text-[#94A3B8]">ستظهر المجموعات وشجرة المباريات هنا تلقائياً عند بدء البطولة</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
              {data.participants
                .filter((p) => !qTerm || p.name.toLowerCase().includes(qTerm))
                .map((p, idx) => (
                  <div
                    key={p.studentId}
                    className="rounded-xl bg-[#060D1B]/80 border border-white/[0.08] px-3 py-2 text-xs font-bold text-[#F8FAFC] truncate"
                  >
                    <span className="text-[#94A3B8] ml-1.5 tabular-nums">{idx + 1}.</span>
                    {p.name}
                  </div>
                ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
