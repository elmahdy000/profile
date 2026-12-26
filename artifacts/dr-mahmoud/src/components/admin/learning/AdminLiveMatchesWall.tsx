import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Crown,
  Eye,
  Flame,
  Maximize2,
  Minimize2,
  Radio,
  RefreshCw,
  Search,
  Swords,
  Trophy,
  X,
} from "lucide-react";
import { LiveSpectatorModal } from "@/components/duels/LiveSpectatorModal";

interface AdminDuelRow {
  id: number;
  mode: string;
  track: string;
  unit: string;
  lesson: string;
  status: string;
  totalQuestions: number;
  winnerId: number | null;
  createdAt: string;
  players: Array<{
    studentId: number;
    name: string;
    score: number;
    correctCount: number;
    currentIndex: number;
    finished: boolean;
  }>;
}

interface AdminTournamentMatchRow {
  id: number;
  tournamentId: number;
  tournamentTitle: string;
  roundNameAr: string;
  matchOrder: number;
  status: string;
  winnerId: number | null;
  winReason: string | null;
  totalQuestions: number;
  player1: {
    id: number;
    name: string;
    score: number;
    correctCount: number;
    answeredCount: number;
    timeoutCount: number;
    finished: boolean;
  } | null;
  player2: {
    id: number;
    name: string;
    score: number;
    correctCount: number;
    answeredCount: number;
    timeoutCount: number;
    finished: boolean;
  } | null;
}

interface AdminAlertRow {
  kind: string;
  studentName: string;
  detail: string;
  targetType: "duel" | "tournament";
  targetId: number;
}

interface LiveControlResponse {
  duels: AdminDuelRow[];
  tournamentMatches: AdminTournamentMatchRow[];
  alerts: AdminAlertRow[];
  updatedAt: string;
}

interface AdminLiveMatchesWallProps {
  adminApi: <T = any>(path: string, opts?: RequestInit) => Promise<T>;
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

const MODE_AR: Record<string, string> = {
  live_1v1: "تحدي 1 ضد 1",
  group_battle: "تحدي جماعي",
  solo_trial: "تجربة فردية",
  survival: "وضع البقاء",
  sprint60: "سباق 60 ثانية",
  millionaire: "المليونير",
  definitions: "المفاهيم والتعريفات",
  daily_challenge: "التحدي اليومي",
  unit_blitz: "تحدي الوحدة السريع",
};

const ROUND_PRIORITY: Record<string, number> = {
  "النهائي": 1,
  "المركز الثالث": 2,
  "نصف النهائي": 3,
  "ربع النهائي": 4,
  "دور الـ 16": 5,
  "دور الـ 32": 6,
};

export function AdminLiveMatchesWall({ adminApi, onClose }: AdminLiveMatchesWallProps) {
  const [data, setData] = useState<LiveControlResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"all" | "live" | "completed" | "tournaments" | "duels">("all");
  const [roundFilter, setRoundFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [fullscreen, setFullscreen] = useState(false);
  const [spectateEndpoint, setSpectateEndpoint] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await adminApi<LiveControlResponse>("/api/admin/tournaments/live-control");
      setData(res);
    } catch {
      // keep previous snapshot silently
    } finally {
      setLoading(false);
    }
  }, [adminApi]);

  useEffect(() => {
    void load();
    const id = window.setInterval(() => {
      if (!document.hidden) void load();
    }, 3000);
    return () => window.clearInterval(id);
  }, [load]);

  const q = search.trim().toLowerCase();
  const duels = (data?.duels || []).filter((d) => {
    if (filter === "tournaments") return false;
    if (filter === "live" && d.status !== "active") return false;
    if (filter === "completed" && d.status !== "completed") return false;
    if (!q) return true;
    return (
      d.players.some((p) => p.name.toLowerCase().includes(q)) ||
      (d.lesson || "").toLowerCase().includes(q) ||
      (d.unit || "").toLowerCase().includes(q)
    );
  });

  const allTournamentMatches = (data?.tournamentMatches || []).filter((m) => {
    if (filter === "duels") return false;
    const isDone = m.status === "completed" || m.status === "void";
    if (filter === "live" && isDone) return false;
    if (filter === "completed" && !isDone) return false;
    if (roundFilter !== "all" && m.roundNameAr !== roundFilter) return false;
    if (!q) return true;
    return (
      (m.player1?.name || "").toLowerCase().includes(q) ||
      (m.player2?.name || "").toLowerCase().includes(q) ||
      m.tournamentTitle.toLowerCase().includes(q) ||
      m.roundNameAr.toLowerCase().includes(q)
    );
  });

  // Group tournament matches cleanly by Tournament + Round (Final first!)
  const groupedSections = (() => {
    const map = new Map<string, { tournamentTitle: string; roundNameAr: string; matches: AdminTournamentMatchRow[] }>();
    for (const m of allTournamentMatches) {
      const key = `${m.tournamentId}|||${m.roundNameAr}`;
      if (!map.has(key)) {
        map.set(key, {
          tournamentTitle: m.tournamentTitle,
          roundNameAr: m.roundNameAr || "جولة",
          matches: [],
        });
      }
      map.get(key)!.matches.push(m);
    }
    return Array.from(map.values()).sort((a, b) => {
      const pa = ROUND_PRIORITY[a.roundNameAr] ?? 99;
      const pb = ROUND_PRIORITY[b.roundNameAr] ?? 99;
      if (pa !== pb) return pa - pb;
      return a.tournamentTitle.localeCompare(b.tournamentTitle, "ar");
    });
  })();

  const availableRounds = Array.from(
    new Set((data?.tournamentMatches || []).map((m) => m.roundNameAr).filter(Boolean)),
  ).sort((a, b) => (ROUND_PRIORITY[a] ?? 99) - (ROUND_PRIORITY[b] ?? 99));

  const alerts = data?.alerts || [];
  const liveTotal =
    (data?.duels || []).filter((d) => d.status === "active").length +
    (data?.tournamentMatches || []).filter((m) => m.status !== "completed" && m.status !== "void").length;

  const containerCls = fullscreen
    ? "fixed inset-0 z-50 bg-[#F5F7FB] p-4 sm:p-6 overflow-y-auto space-y-5"
    : "rounded-2xl border border-slate-200 bg-[#F8FAFC] p-4 sm:p-5 space-y-5 shadow-sm";

  return (
    <div className={containerCls} dir="rtl">
      {/* Header */}
      <div className="rounded-2xl bg-[#0B1533] text-white p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-10 w-10 rounded-xl bg-[#F5B800]/15 border border-[#F5B800]/40 text-[#F5B800] grid place-items-center shrink-0">
            <Radio className="h-5 w-5 animate-pulse" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2.5 py-0.5 text-[10px] font-black text-white">
                <span className="h-1.5 w-1.5 rounded-full bg-white animate-ping" />
                مراقبة حية ({liveTotal} شغالة الآن)
              </span>
              {alerts.length > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-400 text-[#0B1533] px-2.5 py-0.5 text-[10px] font-black">
                  <AlertTriangle className="h-3 w-3" /> {alerts.length} تنبيهات
                </span>
              )}
            </div>
            <h3 className="text-sm sm:text-base font-black text-white truncate mt-0.5">
              غرفة متابعة كل المباريات والتحديات (البطولات + الألعاب العامة)
            </h3>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/20 px-3 py-1.5 text-xs font-black text-white cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" /> تحديث
          </button>
          <button
            type="button"
            onClick={() => setFullscreen((f) => !f)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#F5B800] hover:bg-[#e5a800] px-3 py-1.5 text-xs font-black text-[#0B1533] cursor-pointer"
          >
            {fullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            <span>{fullscreen ? "تصغير" : "شاشة كاملة"}</span>
          </button>
          {onClose && !fullscreen && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl bg-white/10 hover:bg-white/20 p-2 text-slate-200 cursor-pointer"
              title="إغلاق"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Anomaly Alerts Strip */}
      {alerts.length > 0 && (
        <div className="rounded-xl bg-amber-50 border border-amber-300 p-3 space-y-1.5">
          <div className="flex items-center gap-1.5 text-xs font-black text-amber-900">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
            <span>تنبيهات تحتاج انتباهك (تأخير / انتهاء وقت متكرر):</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {alerts.slice(0, 8).map((a, idx) => (
              <span
                key={idx}
                className="inline-flex items-center gap-1 rounded-lg bg-white border border-amber-200 px-2.5 py-1 text-[11px] font-bold text-amber-900"
              >
                <span className="font-black">{a.studentName}:</span> {a.detail}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Filters + Round Selector + Search */}
      <div className="rounded-2xl bg-white border border-slate-200 p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { key: "all" as const, label: "الكل" },
              { key: "live" as const, label: "شغال لايف 🔴" },
              { key: "completed" as const, label: "منتهية ✅" },
              { key: "tournaments" as const, label: `مباريات البطولات (${data?.tournamentMatches.length ?? 0})` },
              { key: "duels" as const, label: `التحديات العامة (${data?.duels.length ?? 0})` },
            ].map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setFilter(item.key)}
                className={`px-3 py-1.5 rounded-xl text-xs font-black transition-colors cursor-pointer ${
                  filter === item.key
                    ? "bg-[#2563EB] text-white shadow-xs"
                    : "bg-[#F5F7FB] text-slate-700 hover:bg-slate-200/70"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ابحث باسم الطالب أو الجولة..."
              className="w-full rounded-xl border border-slate-200 bg-[#F5F7FB] pr-8 pl-3 py-1.5 text-xs font-bold text-[#172033] focus:outline-none focus:border-[#2563EB]"
            />
          </div>
        </div>

        {filter !== "duels" && availableRounds.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
            <span className="text-[11px] font-black text-slate-500 ml-1">تصفية بالجولة:</span>
            <button
              type="button"
              onClick={() => setRoundFilter("all")}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-black cursor-pointer ${
                roundFilter === "all" ? "bg-[#0B1533] text-[#F5B800]" : "bg-slate-100 text-slate-600"
              }`}
            >
              كل الأدوار
            </button>
            {availableRounds.map((rName) => (
              <button
                key={rName}
                type="button"
                onClick={() => setRoundFilter(rName)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-black cursor-pointer ${
                  roundFilter === rName ? "bg-[#0B1533] text-[#F5B800]" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {rName}
              </button>
            ))}
          </div>
        )}
      </div>

      {loading && !data ? (
        <div className="py-10 text-center text-xs font-bold text-slate-500">جاري تحميل كل المباريات...</div>
      ) : (
        <div className="space-y-5">
          {/* Tournament Matches Grouped by Round */}
          {groupedSections.map((sec) => {
            const isFinalStage = sec.roundNameAr === "النهائي" || sec.roundNameAr === "المركز الثالث";
            return (
              <div
                key={`${sec.tournamentTitle}-${sec.roundNameAr}`}
                className={`rounded-2xl border p-4 space-y-3 ${
                  isFinalStage
                    ? "bg-[#0B1533]/[0.03] border-[#F5B800]/60 shadow-xs"
                    : "bg-white border-slate-200"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1 text-xs font-black ${
                        isFinalStage
                          ? "bg-[#0B1533] text-[#F5B800]"
                          : "bg-[#2563EB]/10 text-[#2563EB]"
                      }`}
                    >
                      <Trophy className="h-3.5 w-3.5" />
                      {sec.roundNameAr}
                    </span>
                    <span className="text-xs font-black text-[#172033]">{sec.tournamentTitle}</span>
                  </div>
                  <span className="text-[11px] font-bold text-slate-500 tabular-nums">
                    {sec.matches.length} مواجهات
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                  {sec.matches.map((m) => {
                    const isDone = m.status === "completed" || m.status === "void";
                    const hasIssue =
                      (m.player1 && m.player1.timeoutCount >= 3 && m.player1.correctCount === 0) ||
                      (m.player2 && m.player2.timeoutCount >= 3 && m.player2.correctCount === 0);
                    return (
                      <div
                        key={m.id}
                        onClick={() => setSpectateEndpoint(`/api/admin/tournaments/matches/${m.id}/watch`)}
                        className={`rounded-2xl border p-3.5 space-y-2.5 cursor-pointer transition-all hover:shadow-md ${
                          hasIssue
                            ? "bg-amber-50 border-amber-400"
                            : isDone
                              ? "bg-white border-slate-200 hover:border-emerald-400"
                              : "bg-blue-50/40 border-[#2563EB]/45"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px] font-black">
                          <span className="text-slate-500">مواجهة #{m.matchOrder + 1}</span>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] shrink-0 ${
                              isDone
                                ? "bg-emerald-100 text-emerald-700"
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
                                className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs border ${
                                  won
                                    ? "bg-emerald-50 border-emerald-400 shadow-2xs"
                                    : "bg-[#F8FAFC] border-slate-200/80"
                                }`}
                              >
                                <div className="flex items-center gap-1.5 min-w-0">
                                  {won && <Crown className="h-3.5 w-3.5 text-[#F5B800] shrink-0" />}
                                  <span className={`truncate ${won ? "font-black text-emerald-950" : "font-bold text-slate-700"}`}>
                                    {p?.name || "—"}
                                  </span>
                                  {p && p.timeoutCount >= 3 && p.correctCount === 0 && (
                                    <AlertTriangle className="h-3 w-3 text-amber-600 shrink-0" />
                                  )}
                                </div>
                                <div className="flex items-center gap-2 shrink-0 tabular-nums">
                                  <span className={`font-black ${won ? "text-emerald-700" : "text-[#2563EB]"}`}>
                                    {p ? `${p.score} ن` : "—"}
                                  </span>
                                  {p && (
                                    <span className="text-[10px] font-bold text-slate-400 bg-white px-1.5 py-0.5 rounded-md border border-slate-200/70">
                                      {p.answeredCount}/{m.totalQuestions}
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        <div className="flex items-center justify-between pt-1 text-[11px] border-t border-slate-100">
                          <span className="font-bold text-slate-600 truncate">
                            {isDone
                              ? WIN_REASON_AR[m.winReason || ""] || "انتهت المواجهة"
                              : "بانتظار الحسم"}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[#2563EB] font-black shrink-0">
                            <Eye className="h-3.5 w-3.5" /> التفاصيل
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {/* Regular & Group Duels */}
          {duels.length > 0 && (
            <div className="rounded-2xl bg-white border border-slate-200 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                <div className="flex items-center gap-2 text-xs font-black text-[#172033]">
                  <span className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 px-3 py-1 text-[#172033]">
                    <Swords className="h-3.5 w-3.5 text-[#2563EB]" />
                    الألعاب والتحديات العامة (آخر ساعتين)
                  </span>
                </div>
                <span className="text-[11px] font-bold text-slate-500 tabular-nums">{duels.length} تحدي</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {duels.map((d) => {
                  const isDone = d.status === "completed";
                  return (
                    <div
                      key={d.id}
                      onClick={() => setSpectateEndpoint(`/api/admin/duels/${d.id}/spectate`)}
                      className={`rounded-2xl border p-3.5 space-y-2 cursor-pointer transition-all hover:shadow-md ${
                        isDone ? "bg-white border-slate-200" : "bg-blue-50/40 border-[#2563EB]/40"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] font-black">
                        <span className="text-slate-600 truncate">
                          {MODE_AR[d.mode] || d.mode} · {d.lesson || d.unit}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] shrink-0 ${
                            isDone ? "bg-emerald-100 text-emerald-700" : "bg-orange-100 text-orange-700"
                          }`}
                        >
                          {isDone ? "انتهى" : "لايف"}
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        {d.players.map((p) => {
                          const won = isDone && d.winnerId === p.studentId;
                          return (
                            <div
                              key={p.studentId}
                              className={`flex items-center justify-between gap-2 rounded-xl px-3 py-1.5 text-xs border ${
                                won ? "bg-emerald-50 border-emerald-300" : "bg-[#F8FAFC] border-slate-200/80"
                              }`}
                            >
                              <span className="font-bold text-[#172033] truncate flex items-center gap-1">
                                {won && <Crown className="h-3.5 w-3.5 text-[#F5B800] shrink-0" />}
                                {p.name}
                              </span>
                              <div className="flex items-center gap-2 shrink-0 tabular-nums">
                                <span className="font-black text-[#2563EB]">{p.score} ن</span>
                                <span className="text-[10px] font-bold text-slate-400 bg-white px-1.5 py-0.5 rounded-md border border-slate-200/70">
                                  {p.currentIndex}/{d.totalQuestions}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <div className="flex items-center justify-end text-[11px] font-black text-[#2563EB] gap-1 pt-1 border-t border-slate-100">
                        <Eye className="h-3.5 w-3.5" /> مشاهدة حية
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {groupedSections.length === 0 && duels.length === 0 && (
            <div className="rounded-2xl bg-white border border-slate-200 p-8 text-center text-xs font-bold text-slate-500">
              لا توجد مباريات مطابقة للفلتر الحالي.
            </div>
          )}
        </div>
      )}

      <LiveSpectatorModal
        endpoint={spectateEndpoint}
        fetcher={(url) => adminApi(url)}
        onClose={() => setSpectateEndpoint(null)}
      />
    </div>
  );
}
