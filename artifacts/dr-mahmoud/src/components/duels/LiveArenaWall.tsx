import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Crown,
  Eye,
  Flame,
  Maximize2,
  Minimize2,
  Radio,
  Swords,
  Trophy,
  Users,
  X,
} from "lucide-react";
import { studentApi } from "@/components/kholasa/kholasa-api";
import { useDuelsSocket } from "./useDuelsSocket";

interface WallPlayer {
  id: number;
  name: string;
  seed: number | null;
  score: number;
  correctCount: number;
  answeredCount: number;
  totalQuestions: number;
  started: boolean;
  finished: boolean;
  dots: Array<"correct" | "wrong" | "pending">;
}

interface WallMatch {
  id: number;
  roundCode: string;
  roundNameAr: string;
  matchPosition: number;
  status: string;
  winnerId: number | null;
  winReason: string | null;
  totalQuestions: number;
  player1: WallPlayer | null;
  player2: WallPlayer | null;
}

interface WallGroup {
  groupNumber: number;
  students: Array<{
    studentId: number;
    name: string;
    score: number;
    correctCount: number;
    answeredCount: number;
    finished: boolean;
  }>;
}

interface LiveWallResponse {
  tournamentId: number;
  title: string;
  status: string;
  activeRoundCode: string | null;
  activeRoundNameAr: string | null;
  totalQuestions: number;
  matches: WallMatch[];
  groups: WallGroup[];
  updatedAt: string;
}

interface PublicLiveDuel {
  id: number;
  mode: string;
  unit: string;
  lesson: string;
  status: string;
  totalQuestions: number;
  winnerId: number | null;
  players: Array<{
    studentId: number;
    name: string;
    score: number;
    correctCount: number;
    currentIndex: number;
    finished: boolean;
  }>;
}

interface LiveArenaWallProps {
  tournamentId: number;
  onSpectateMatch: (matchId: number) => void;
  onSpectateDuel?: (duelId: number) => void;
  onClose?: () => void;
}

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

export function LiveArenaWall({
  tournamentId,
  onSpectateMatch,
  onSpectateDuel,
  onClose,
}: LiveArenaWallProps) {
  const [wall, setWall] = useState<LiveWallResponse | null>(null);
  const [publicDuels, setPublicDuels] = useState<PublicLiveDuel[]>([]);
  const [filter, setFilter] = useState<"all" | "live" | "completed" | "duels">("all");
  const [fullscreen, setFullscreen] = useState(false);

  const refreshWall = useCallback(async () => {
    if (document.hidden) return;
    try {
      const ts = Date.now();
      const [wRes, dRes] = await Promise.all([
        studentApi<LiveWallResponse>(`/api/learning/tournaments/${tournamentId}/live-wall?_t=${ts}`),
        studentApi<{ matches?: PublicLiveDuel[] }>(`/api/learning/duels/live-matches?_t=${ts}`).catch(
          () => ({ matches: [] }),
        ),
      ]);
      setWall(wRes);
      setPublicDuels(dRes.matches || []);
    } catch {
      // keep previous snapshot silently
    }
  }, [tournamentId]);

  useEffect(() => {
    void refreshWall();
    const id = window.setInterval(() => void refreshWall(), 3500);
    return () => window.clearInterval(id);
  }, [refreshWall]);

  const { connected: wsConnected } = useDuelsSocket((evt) => {
    if (
      evt.type === "tournament:update" ||
      evt.type === "duel:progress" ||
      evt.type === "duel:started" ||
      evt.type === "duel:finished"
    ) {
      void refreshWall();
    }
  });

  const matches = wall?.matches || [];
  const filteredMatches = matches.filter((m) => {
    if (filter === "duels") return false;
    const isDone = m.status === "completed" || m.status === "void";
    if (filter === "live") return !isDone;
    if (filter === "completed") return isDone;
    return true;
  });

  const liveCount = matches.filter((m) => m.status !== "completed" && m.status !== "void").length;
  const doneCount = matches.filter((m) => m.status === "completed" || m.status === "void").length;

  const containerCls = fullscreen
    ? "fixed inset-0 z-50 bg-[#070E24] text-white p-4 sm:p-6 overflow-y-auto space-y-4"
    : "rounded-3xl bg-[#0B1736] border border-[#F4B740]/35 text-white p-4 sm:p-5 space-y-4 shadow-xl";

  return (
    <div className={containerCls} dir="rtl">
      {/* Broadcast Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3.5">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-10 w-10 rounded-xl bg-[#FF7816]/20 border border-[#FF7816]/50 grid place-items-center shrink-0">
            <Radio className="h-5 w-5 text-[#FF9E57] animate-pulse" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1 rounded-full bg-[#DC3545] px-2 py-0.5 text-[10px] font-black text-white">
                <span className="h-1.5 w-1.5 rounded-full bg-white animate-ping" />
                بث مباشر
              </span>
              {wsConnected && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#16A36A]/20 border border-[#16A36A]/40 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                  تحديث فوري
                </span>
              )}
              {wall?.activeRoundNameAr && (
                <span className="text-[11px] font-black text-[#F4B740]">{wall.activeRoundNameAr}</span>
              )}
            </div>
            <h2 className="text-base sm:text-lg font-black text-white truncate">
              شاشة المتابعة الجماعية — {wall?.title || "ساحة الأبطال"}
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setFullscreen((f) => !f)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 px-3 py-2 text-xs font-black text-white cursor-pointer"
          >
            {fullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            <span>{fullscreen ? "تصغير" : "شاشة كاملة"}</span>
          </button>
          {onClose && !fullscreen && (
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 p-2 text-slate-200 cursor-pointer"
              title="إغلاق"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Filter Pills */}
      <div className="flex flex-wrap items-center gap-2">
        {[
          { key: "all" as const, label: `الكل (${matches.length})` },
          { key: "live" as const, label: `شغال لايف (${liveCount})` },
          { key: "completed" as const, label: `انتهت (${doneCount})` },
          { key: "duels" as const, label: `التحديات العامة (${publicDuels.length})` },
        ].map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setFilter(item.key)}
            className={`px-3 py-1.5 rounded-xl text-xs font-black transition-colors cursor-pointer ${
              filter === item.key
                ? "bg-[#1746E8] text-white shadow-sm"
                : "bg-white/10 text-slate-200 hover:bg-white/15"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Tournament Matches Broadcast Grid */}
      {filter !== "duels" && filteredMatches.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {filteredMatches.map((m) => {
            const isDone = m.status === "completed" || m.status === "void";
            const p1Won = isDone && m.winnerId && m.player1?.id === m.winnerId;
            const p2Won = isDone && m.winnerId && m.player2?.id === m.winnerId;
            return (
              <div
                key={m.id}
                onClick={() => onSpectateMatch(m.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSpectateMatch(m.id);
                  }
                }}
                className={`rounded-2xl border p-3.5 space-y-3 transition-all cursor-pointer hover:border-[#F4B740]/70 ${
                  isDone
                    ? "bg-[#081128]/90 border-emerald-500/35"
                    : "bg-[#0F1E46] border-[#FF7816]/45 shadow-md"
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px] font-black">
                  <span className="text-slate-300">
                    {m.roundNameAr} · مواجهة #{m.matchPosition}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] ${
                      isDone
                        ? "bg-[#16A36A]/20 text-emerald-300 border border-[#16A36A]/40"
                        : "bg-[#FF7816]/20 text-[#FF9E57] border border-[#FF7816]/40"
                    }`}
                  >
                    {isDone ? (
                      <>
                        <CheckCircle2 className="h-3 w-3" /> انتهت
                      </>
                    ) : (
                      <>
                        <Flame className="h-3 w-3 animate-pulse" /> لايف
                      </>
                    )}
                  </span>
                </div>

                {[
                  { p: m.player1, won: p1Won },
                  { p: m.player2, won: p2Won },
                ].map((slot, idx) => (
                  <div
                    key={idx}
                    className={`rounded-xl px-3 py-2 border ${
                      slot.won
                        ? "bg-[#16A36A]/15 border-[#16A36A]/55"
                        : "bg-white/5 border-white/10"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {slot.won && <Crown className="h-3.5 w-3.5 text-[#F4B740] shrink-0" />}
                        <span className="text-xs font-black text-white truncate">
                          {slot.p?.name || "بانتظار المتأهل"}
                        </span>
                        {slot.p?.seed ? (
                          <span className="text-[10px] font-bold text-slate-400">#{slot.p.seed}</span>
                        ) : null}
                      </div>
                      <div className="flex items-center gap-2 shrink-0 tabular-nums">
                        <span className="text-xs font-black text-[#F4B740]">
                          {slot.p ? `${slot.p.score} ن` : "—"}
                        </span>
                        <span className="text-[10px] font-bold text-slate-300">
                          {slot.p ? `${slot.p.answeredCount}/${slot.p.totalQuestions}` : ""}
                        </span>
                      </div>
                    </div>
                    {slot.p && (
                      <div className="flex items-center gap-1 mt-1.5 flex-wrap">
                        {slot.p.dots.slice(0, 20).map((d, di) => (
                          <span
                            key={di}
                            className={`h-1.5 w-1.5 rounded-full ${
                              d === "correct"
                                ? "bg-[#16A36A]"
                                : d === "wrong"
                                  ? "bg-[#DC3545]"
                                  : "bg-white/20"
                            }`}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                ))}

                <div className="flex items-center justify-between gap-2 pt-1 text-[11px]">
                  <span className="font-bold text-[#F4B740] truncate">
                    {isDone
                      ? WIN_REASON_AR[m.winReason || ""] || "انتهت المواجهة"
                      : "اضغط للمشاهدة المباشرة"}
                  </span>
                  <span className="inline-flex items-center gap-1 text-sky-300 font-black shrink-0">
                    <Eye className="h-3 w-3" /> متابعة
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Qualifiers Groups Broadcast Grid (when in qualifiers) */}
      {filter !== "duels" && filteredMatches.length === 0 && (wall?.groups?.length ?? 0) > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {wall!.groups.map((g) => (
            <div
              key={g.groupNumber}
              className="rounded-2xl bg-[#0F1E46] border border-white/15 p-3.5 space-y-2.5"
            >
              <div className="flex items-center justify-between text-xs font-black">
                <span className="inline-flex items-center gap-1.5 text-[#F4B740]">
                  <Users className="h-3.5 w-3.5" /> المجموعة {g.groupNumber}
                </span>
                <span className="text-[10px] text-slate-300">أول 2 يتأهلون</span>
              </div>
              <div className="space-y-1.5">
                {g.students.map((st, idx) => (
                  <div
                    key={st.studentId}
                    className={`flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-xs ${
                      idx < 2 ? "bg-[#16A36A]/15 border border-[#16A36A]/35" : "bg-white/5"
                    }`}
                  >
                    <span className="font-bold text-white truncate">
                      {idx + 1}. {st.name}
                    </span>
                    <span className="tabular-nums font-black text-[#F4B740] shrink-0">
                      {st.score} ن · {st.answeredCount}/{wall?.totalQuestions ?? 20}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Public 1v1 & Group Challenges Grid */}
      {(filter === "all" || filter === "duels") && publicDuels.length > 0 && (
        <div className="space-y-2.5 pt-2 border-t border-white/10">
          <div className="flex items-center gap-2 text-xs font-black text-sky-200">
            <Swords className="h-4 w-4 text-[#FF9E57]" />
            <span>التحديات العامة الشغالة والمنتهية الآن ({publicDuels.length})</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {publicDuels.slice(0, 12).map((d) => {
              const isDone = d.status === "completed";
              return (
                <div
                  key={d.id}
                  onClick={() => onSpectateDuel?.(d.id)}
                  className={`rounded-2xl border p-3 space-y-2 ${
                    onSpectateDuel ? "cursor-pointer hover:border-[#F4B740]/60" : ""
                  } ${isDone ? "bg-[#081128]/90 border-emerald-500/30" : "bg-[#0F1E46] border-sky-400/30"}`}
                >
                  <div className="flex items-center justify-between gap-2 text-[10px] font-black">
                    <span className="text-slate-300 truncate">{d.lesson || d.unit}</span>
                    <span className={isDone ? "text-emerald-300" : "text-[#FF9E57]"}>
                      {isDone ? "انتهى 🏆" : "لايف 🔴"}
                    </span>
                  </div>
                  <div className="space-y-1">
                    {d.players.map((p) => {
                      const won = isDone && d.winnerId === p.studentId;
                      return (
                        <div
                          key={p.studentId}
                          className="flex items-center justify-between gap-2 text-xs rounded-lg bg-white/5 px-2.5 py-1.5"
                        >
                          <span className="font-bold text-white truncate flex items-center gap-1">
                            {won && <Trophy className="h-3 w-3 text-[#F4B740] shrink-0" />}
                            {p.name}
                          </span>
                          <span className="tabular-nums font-black text-[#F4B740] shrink-0">
                            {p.score} ن ({p.currentIndex}/{d.totalQuestions})
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {filter !== "duels" && filteredMatches.length === 0 && (wall?.groups?.length ?? 0) === 0 && (
        <div className="rounded-2xl bg-white/5 border border-white/10 p-6 text-center text-xs font-bold text-slate-300">
          لا توجد مواجهات نشطة حالياً في هذه البطولة — ستظهر هنا لحظياً فور بدايتها.
        </div>
      )}
    </div>
  );
}
