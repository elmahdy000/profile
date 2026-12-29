import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Crown,
  Eye,
  Flame,
  Layers,
  Minimize2,
  Radio,
  RefreshCw,
  Search,
  Swords,
  Trophy,
  Tv,
  Users,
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

interface AdminTournamentGroupMember {
  studentId: number;
  name: string;
  score: number;
  correctCount: number;
  answeredCount: number;
  timeoutCount: number;
  timeMs: number;
  started: boolean;
  completed: boolean;
  qualified: boolean;
  seed: number | null;
}

interface AdminTournamentGroupRow {
  tournamentId: number;
  tournamentTitle: string;
  tournamentStatus: string;
  totalQuestions: number;
  groupNumber: number;
  labelAr: string;
  membersCount: number;
  playingNowCount: number;
  completedCount: number;
  members: AdminTournamentGroupMember[];
}

interface LiveControlResponse {
  duels: AdminDuelRow[];
  tournamentMatches: AdminTournamentMatchRow[];
  tournamentGroups?: AdminTournamentGroupRow[];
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

const STAGE_ORDER: Array<{ key: string; label: string; rounds: string[] }> = [
  { key: "finals", label: "النهائي والمركز الثالث 🏆", rounds: ["النهائي", "المركز الثالث"] },
  { key: "sf", label: "نصف النهائي", rounds: ["نصف النهائي"] },
  { key: "qf", label: "ربع النهائي", rounds: ["ربع النهائي"] },
  { key: "r16", label: "دور الـ 16", rounds: ["دور الـ 16"] },
  { key: "r32", label: "دور الـ 32", rounds: ["دور الـ 32"] },
  { key: "r64", label: "دور الـ 64", rounds: ["دور الـ 64"] },
];

const DUELS_PAGE_SIZE = 6;

export function AdminLiveMatchesWall({ adminApi, onClose }: AdminLiveMatchesWallProps) {
  const [data, setData] = useState<LiveControlResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [section, setSection] = useState<"groups" | "tournaments" | "duels">("tournaments");
  const [selectedTournamentId, setSelectedTournamentId] = useState<number | null>(null);
  const [selectedGroupNum, setSelectedGroupNum] = useState<number | null>(null);
  const [selectedStage, setSelectedStage] = useState<string>("auto");
  const [statusFilter, setStatusFilter] = useState<"all" | "live" | "completed">("all");
  const [duelModeFilter, setDuelModeFilter] = useState<"all" | "solo_1v1" | "group">("all");
  const [duelPage, setDuelPage] = useState(0);
  const [search, setSearch] = useState("");
  const [fullscreen, setFullscreen] = useState(false);
  const [wsLive, setWsLive] = useState(false);
  const [spectateEndpoint, setSpectateEndpoint] = useState<string | null>(null);
  const wsRefreshTimerRef = useRef<number | null>(null);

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
    const intervalMs = wsLive ? 8000 : 3000;
    const id = window.setInterval(() => {
      if (!document.hidden) void load();
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [load, wsLive]);

  // Real-Time TV WebSocket stream (/ws/admin-live)
  useEffect(() => {
    let ws: WebSocket | null = null;
    let pingTimer: number | null = null;
    let reconnectTimer: number | null = null;
    let disposed = false;
    let everOpened = false;
    let retries = 0;

    const scheduleReload = () => {
      if (wsRefreshTimerRef.current) return;
      wsRefreshTimerRef.current = window.setTimeout(() => {
        wsRefreshTimerRef.current = null;
        if (!document.hidden) void load();
      }, 200);
    };

    const connect = () => {
      if (disposed || retries >= 8) return;
      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      everOpened = false;
      try {
        ws = new WebSocket(`${protocol}//${window.location.host}/ws/admin-live`);
      } catch {
        return;
      }

      ws.onopen = () => {
        if (disposed) return;
        everOpened = true;
        retries = 0;
        setWsLive(true);
        pingTimer = window.setInterval(() => {
          if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: "ping" }));
          }
        }, 25_000);
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(String(evt.data)) as { type?: string; payload?: unknown };
          if (!msg?.type || msg.type === "pong" || msg.type === "duel:connected") return;
          window.dispatchEvent(new CustomEvent("admin-live:event", { detail: msg }));
          scheduleReload();
        } catch {
          // ignore malformed frames
        }
      };

      ws.onclose = () => {
        setWsLive(false);
        if (pingTimer) {
          clearInterval(pingTimer);
          pingTimer = null;
        }
        if (disposed || !everOpened) return;
        const delay = Math.min(20_000, 2000 * 2 ** retries);
        retries += 1;
        reconnectTimer = window.setTimeout(connect, delay);
      };

      ws.onerror = () => {
        try {
          ws?.close();
        } catch {
          // ignore
        }
      };
    };

    connect();
    return () => {
      disposed = true;
      setWsLive(false);
      if (wsRefreshTimerRef.current) clearTimeout(wsRefreshTimerRef.current);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pingTimer) clearInterval(pingTimer);
      try {
        ws?.close();
      } catch {
        // ignore
      }
    };
  }, [load]);

  // Distinct tournaments present in matches or groups (newest ID first)
  const tournamentsList = useMemo(() => {
    const map = new Map<number, string>();
    for (const m of data?.tournamentMatches || []) {
      if (!map.has(m.tournamentId)) map.set(m.tournamentId, m.tournamentTitle);
    }
    for (const g of data?.tournamentGroups || []) {
      if (!map.has(g.tournamentId)) map.set(g.tournamentId, g.tournamentTitle);
    }
    return Array.from(map.entries())
      .map(([id, title]) => ({ id, title }))
      .sort((a, b) => b.id - a.id);
  }, [data?.tournamentMatches, data?.tournamentGroups]);

  const activeTournamentId =
    selectedTournamentId && tournamentsList.some((t) => t.id === selectedTournamentId)
      ? selectedTournamentId
      : (tournamentsList[0]?.id ?? null);

  const matchesForTournament = useMemo(
    () =>
      (data?.tournamentMatches || []).filter((m) =>
        activeTournamentId ? m.tournamentId === activeTournamentId : true,
      ),
    [data?.tournamentMatches, activeTournamentId],
  );

  // Available stage tabs for the chosen tournament
  const availableStages = useMemo(() => {
    const roundSet = new Set(matchesForTournament.map((m) => m.roundNameAr));
    return STAGE_ORDER.filter((st) => st.rounds.some((r) => roundSet.has(r)));
  }, [matchesForTournament]);

  // Pick smart default stage: whichever stage has live matches, otherwise the highest stage (Final!)
  const resolvedStageKey = useMemo(() => {
    if (selectedStage !== "auto" && (selectedStage === "all" || availableStages.some((s) => s.key === selectedStage))) {
      return selectedStage;
    }
    const liveStage = availableStages.find((st) =>
      matchesForTournament.some(
        (m) => st.rounds.includes(m.roundNameAr) && m.status !== "completed" && m.status !== "void",
      ),
    );
    return liveStage?.key ?? availableStages[0]?.key ?? "all";
  }, [selectedStage, availableStages, matchesForTournament]);

  const q = search.trim().toLowerCase();

  const visibleTournamentMatches = useMemo(() => {
    const stageObj = availableStages.find((s) => s.key === resolvedStageKey);
    return matchesForTournament
      .filter((m) => {
        const isDone = m.status === "completed" || m.status === "void";
        if (statusFilter === "live" && isDone) return false;
        if (statusFilter === "completed" && !isDone) return false;
        if (!q && stageObj && !stageObj.rounds.includes(m.roundNameAr)) return false;
        if (!q) return true;
        return (
          (m.player1?.name || "").toLowerCase().includes(q) ||
          (m.player2?.name || "").toLowerCase().includes(q) ||
          m.roundNameAr.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.roundNameAr === "النهائي" && b.roundNameAr !== "النهائي") return -1;
        if (b.roundNameAr === "النهائي" && a.roundNameAr !== "النهائي") return 1;
        return a.matchOrder - b.matchOrder;
      });
  }, [matchesForTournament, availableStages, resolvedStageKey, statusFilter, q]);

  const groupsForTournament = useMemo(() => {
    const all = data?.tournamentGroups || [];
    if (!activeTournamentId) return all;
    return all.filter((g) => g.tournamentId === activeTournamentId);
  }, [data?.tournamentGroups, activeTournamentId]);

  const resolvedGroupNum = useMemo(() => {
    if (selectedGroupNum !== null && groupsForTournament.some((g) => g.groupNumber === selectedGroupNum)) {
      return selectedGroupNum;
    }
    const playing = groupsForTournament.find((g) => g.playingNowCount > 0);
    return playing?.groupNumber ?? groupsForTournament[0]?.groupNumber ?? null;
  }, [groupsForTournament, selectedGroupNum]);

  const selectedGroup = useMemo(
    () => groupsForTournament.find((g) => g.groupNumber === resolvedGroupNum) ?? null,
    [groupsForTournament, resolvedGroupNum],
  );

  const selectedGroupStudentIds = useMemo(
    () => new Set((selectedGroup?.members || []).map((m) => m.studentId)),
    [selectedGroup],
  );

  const selectedGroupGames = useMemo(() => {
    if (selectedGroupStudentIds.size === 0) return { matches: [], duels: [] };
    const matches = (data?.tournamentMatches || []).filter(
      (m) =>
        (m.player1 && selectedGroupStudentIds.has(m.player1.id)) ||
        (m.player2 && selectedGroupStudentIds.has(m.player2.id)),
    );
    const duels = (data?.duels || []).filter((d) =>
      d.players.some((p) => selectedGroupStudentIds.has(p.studentId)),
    );
    return { matches, duels };
  }, [selectedGroupStudentIds, data?.tournamentMatches, data?.duels]);

  const filteredDuels = useMemo(() => {
    return (data?.duels || []).filter((d) => {
      if (statusFilter === "live" && d.status !== "active") return false;
      if (statusFilter === "completed" && d.status !== "completed") return false;
      if (duelModeFilter === "group" && d.mode !== "group_battle") return false;
      if (duelModeFilter === "solo_1v1" && d.mode === "group_battle") return false;
      if (!q) return true;
      return (
        d.players.some((p) => p.name.toLowerCase().includes(q)) ||
        (d.lesson || "").toLowerCase().includes(q) ||
        (d.unit || "").toLowerCase().includes(q)
      );
    });
  }, [data?.duels, statusFilter, duelModeFilter, q]);

  const totalDuelPages = Math.max(1, Math.ceil(filteredDuels.length / DUELS_PAGE_SIZE));
  const safeDuelPage = Math.min(duelPage, totalDuelPages - 1);
  const pagedDuels = filteredDuels.slice(
    safeDuelPage * DUELS_PAGE_SIZE,
    (safeDuelPage + 1) * DUELS_PAGE_SIZE,
  );

  const alerts = data?.alerts || [];
  const liveTournamentCnt = (data?.tournamentMatches || []).filter(
    (m) => m.status !== "completed" && m.status !== "void",
  ).length;
  const liveDuelsCnt = (data?.duels || []).filter((d) => d.status === "active").length;
  const liveTotal = liveTournamentCnt + liveDuelsCnt;

  const containerCls = fullscreen
    ? "fixed inset-0 z-50 bg-[#F5F7FB] p-4 sm:p-6 overflow-y-auto space-y-3.5"
    : "rounded-2xl border border-slate-200 bg-white p-4 space-y-3.5 shadow-sm";

  return (
    <div className={containerCls} dir="rtl">
      {/* Compact Single-Row Command Bar */}
      <div className="rounded-xl bg-[#0B1533] text-white px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-9 w-9 rounded-xl bg-[#F5B800]/15 border border-[#F5B800]/40 text-[#F5B800] grid place-items-center shrink-0">
            <Radio className="h-4 w-4 animate-pulse" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs sm:text-sm font-black text-white">غرفة متابعة المباريات</span>
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-black text-white">
                <span className="h-1.5 w-1.5 rounded-full bg-white animate-ping" />
                {liveTotal} لايف
              </span>
              {wsLive && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 px-2 py-0.5 text-[10px] font-black text-emerald-300">
                  بث لحظي ⚡
                </span>
              )}
              {alerts.length > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-400 text-[#0B1533] px-2 py-0.5 text-[10px] font-black">
                  <AlertTriangle className="h-3 w-3" /> {alerts.length} تنبيه
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Mode Switcher Tabs inside Header (Zero Extra Vertical Row!) */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex rounded-xl bg-white/10 p-1 gap-1">
            <button
              type="button"
              onClick={() => setSection("groups")}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-black transition cursor-pointer ${
                section === "groups"
                  ? "bg-[#F5B800] text-[#0B1533]"
                  : "text-slate-200 hover:text-white"
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              المجموعات ({groupsForTournament.length})
            </button>
            <button
              type="button"
              onClick={() => setSection("tournaments")}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-black transition cursor-pointer ${
                section === "tournaments"
                  ? "bg-[#F5B800] text-[#0B1533]"
                  : "text-slate-200 hover:text-white"
              }`}
            >
              <Trophy className="h-3.5 w-3.5" />
              البطولات ({matchesForTournament.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setSection("duels");
                setDuelPage(0);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-black transition cursor-pointer ${
                section === "duels"
                  ? "bg-[#F5B800] text-[#0B1533]"
                  : "text-slate-200 hover:text-white"
              }`}
            >
              <Swords className="h-3.5 w-3.5" />
              الفردية والجماعية ({data?.duels.length ?? 0})
            </button>
          </div>

          <button
            type="button"
            onClick={() => void load()}
            className="rounded-xl bg-white/10 hover:bg-white/20 p-2 text-white cursor-pointer"
            title="تحديث"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setFullscreen((f) => !f)}
            className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-black cursor-pointer transition ${
              fullscreen
                ? "bg-[#F5B800] text-[#0B1533]"
                : "bg-white/10 hover:bg-white/20 text-[#F5B800]"
            }`}
            title={fullscreen ? "تصغير" : "شاشة البث التلفزيوني"}
          >
            {fullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Tv className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{fullscreen ? "إنهاء البث" : "وضع التلفزيون"}</span>
          </button>
          {onClose && !fullscreen && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl bg-white/10 hover:bg-white/20 p-2 text-slate-200 cursor-pointer"
              title="إغلاق"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Anomaly Alerts Strip (only if alerts exist) */}
      {alerts.length > 0 && (
        <div className="rounded-xl bg-amber-50 border border-amber-300 px-3 py-2 flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-[11px] font-black text-amber-900 ml-1">
            <AlertTriangle className="h-3.5 w-3.5 text-amber-600" /> تنبيهات:
          </span>
          {alerts.slice(0, 5).map((a, idx) => (
            <span
              key={idx}
              className="rounded-lg bg-white border border-amber-200 px-2 py-0.5 text-[11px] font-bold text-amber-900"
            >
              <b>{a.studentName}:</b> {a.detail}
            </span>
          ))}
        </div>
      )}

      {/* Sub-Toolbar: Stage Pills (or Tournament Picker) + Status + Search */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#F8FAFC] border border-slate-200/80 rounded-xl p-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {(section === "tournaments" || section === "groups") && tournamentsList.length > 1 && (
            <select
              value={activeTournamentId ?? ""}
              onChange={(e) => {
                setSelectedTournamentId(Number(e.target.value));
                setSelectedStage("auto");
                setSelectedGroupNum(null);
              }}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-black text-[#172033]"
            >
              {tournamentsList.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
          )}

          {section === "tournaments" &&
            availableStages.map((st) => {
              const cnt = matchesForTournament.filter((m) => st.rounds.includes(m.roundNameAr)).length;
              const active = resolvedStageKey === st.key && !q;
              return (
                <button
                  key={st.key}
                  type="button"
                  onClick={() => setSelectedStage(st.key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-black transition cursor-pointer ${
                    active
                      ? "bg-[#2563EB] text-white shadow-2xs"
                      : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {st.label} ({cnt})
                </button>
              );
            })}

          {section === "duels" && (
            <>
              {(["all", "live", "completed"] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => {
                    setStatusFilter(st);
                    setDuelPage(0);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-black transition cursor-pointer ${
                    statusFilter === st
                      ? "bg-[#2563EB] text-white"
                      : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {st === "all" ? "الكل" : st === "live" ? "شغال لايف 🔴" : "منتهية ✅"}
                </button>
              ))}
              {(
                [
                  ["all", "كل الألعاب"],
                  ["solo_1v1", "فردي / 1 ضد 1"],
                  ["group", "غرف جماعية"],
                ] as const
              ).map(([mKey, mLbl]) => (
                <button
                  key={mKey}
                  type="button"
                  onClick={() => {
                    setDuelModeFilter(mKey);
                    setDuelPage(0);
                  }}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-black transition cursor-pointer ${
                    duelModeFilter === mKey
                      ? "bg-[#0B1533] text-[#F5B800]"
                      : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {mLbl}
                </button>
              ))}
            </>
          )}
        </div>

        <div className="relative w-full sm:w-56">
          <Search className="h-3.5 w-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setDuelPage(0);
            }}
            placeholder="بحث سريع باسم الطالب..."
            className="w-full rounded-lg border border-slate-200 bg-white pr-8 pl-2.5 py-1.5 text-xs font-bold text-[#172033] focus:outline-none focus:border-[#2563EB]"
          />
        </div>
      </div>

      {/* Main Content Area — Single-Screen Fitted Grid */}
      {loading && !data ? (
        <div className="py-8 text-center text-xs font-bold text-slate-500">جاري التحميل...</div>
      ) : section === "groups" ? (
        groupsForTournament.length === 0 ? (
          <div className="rounded-xl bg-[#F8FAFC] border border-slate-200 p-6 text-center text-xs font-bold text-slate-500">
            لا توجد مجموعات نشطة في البطولات الحالية.
          </div>
        ) : (
          <div className="space-y-4">
            {/* Clickable Groups Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
              {groupsForTournament.map((g) => {
                const isSelected = selectedGroup?.groupNumber === g.groupNumber;
                const isLive = g.playingNowCount > 0;
                return (
                  <button
                    key={`${g.tournamentId}-${g.groupNumber}`}
                    type="button"
                    onClick={() => setSelectedGroupNum(g.groupNumber)}
                    className={`rounded-xl border p-2.5 text-right transition cursor-pointer space-y-1 ${
                      isSelected
                        ? "bg-[#0B1533] text-white border-[#F5B800] shadow-md"
                        : isLive
                          ? "bg-orange-50/70 border-orange-300 hover:border-[#2563EB]"
                          : "bg-white border-slate-200 hover:border-[#2563EB]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className={`text-xs font-black ${isSelected ? "text-[#F5B800]" : "text-[#172033]"}`}>
                        {g.labelAr}
                      </span>
                      {isLive && (
                        <span className="h-2 w-2 rounded-full bg-rose-500 animate-pulse shrink-0" />
                      )}
                    </div>
                    <div className={`text-[10px] font-bold tabular-nums ${isSelected ? "text-slate-300" : "text-slate-500"}`}>
                      يلعب: {g.playingNowCount} · أنهى: {g.completedCount}/{g.membersCount}
                    </div>
                  </button>
                );
              })}
            </div>

            {selectedGroup && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                {/* Group Live Standings */}
                <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Users className="h-4 w-4 text-[#2563EB]" />
                      <h4 className="text-sm font-black text-[#172033]">
                        {selectedGroup.labelAr} — {selectedGroup.tournamentTitle}
                      </h4>
                    </div>
                    <span className="text-[11px] font-bold text-slate-500">
                      {selectedGroup.completedCount} أنهوا من {selectedGroup.membersCount}
                    </span>
                  </div>

                  <div className="space-y-1.5 max-h-96 overflow-y-auto">
                    {selectedGroup.members
                      .filter((m) => !q || m.name.toLowerCase().includes(q))
                      .map((m, idx) => (
                        <div
                          key={m.studentId}
                          className={`rounded-xl border px-3 py-2 flex items-center justify-between gap-2 text-xs ${
                            m.qualified
                              ? "bg-emerald-50/80 border-emerald-300"
                              : m.started && !m.completed
                                ? "bg-amber-50/70 border-amber-300"
                                : "bg-[#F8FAFC] border-slate-200/80"
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="h-6 w-6 rounded-lg bg-[#0B1533] text-white text-[10px] font-black grid place-items-center shrink-0 tabular-nums">
                              {idx + 1}
                            </span>
                            <div className="min-w-0">
                              <div className="font-black text-[#172033] truncate">{m.name}</div>
                              <div className="text-[10px] text-slate-500 font-bold tabular-nums">
                                {m.completed
                                  ? `أنهى (${m.correctCount}/${selectedGroup.totalQuestions} صح · ${(m.timeMs / 1000).toFixed(1)} ث)`
                                  : m.started
                                    ? `يلعب الآن (${m.answeredCount}/${selectedGroup.totalQuestions})`
                                    : "لم يبدأ بعد"}
                                {m.timeoutCount > 0 ? ` · ⏱ ${m.timeoutCount} انتهى وقته` : ""}
                              </div>
                            </div>
                          </div>
                          <div className="text-left shrink-0">
                            <span className="font-black text-[#2563EB] tabular-nums">{m.score} ن</span>
                            {m.qualified && (
                              <span className="block text-[10px] font-black text-emerald-700">متأهل ✓</span>
                            )}
                          </div>
                        </div>
                      ))}
                  </div>
                </div>

                {/* All Games Played by Students of this Group (Tournament Matches + Individual/Group Duels) */}
                <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-black text-[#172033] flex items-center gap-1.5">
                      <Swords className="h-4 w-4 text-[#2563EB]" />
                      ألعاب طلاب {selectedGroup.labelAr}
                    </h4>
                    <span className="text-[11px] font-bold text-slate-500">
                      {selectedGroupGames.matches.length} بطولة · {selectedGroupGames.duels.length} فردي/جماعي
                    </span>
                  </div>

                  {selectedGroupGames.matches.length === 0 && selectedGroupGames.duels.length === 0 ? (
                    <div className="py-8 text-center text-xs font-bold text-slate-400">
                      لا توجد مباريات إقصائية أو ألعاب فردية مسجلة لطلاب هذه المجموعة حالياً.
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-96 overflow-y-auto">
                      {selectedGroupGames.matches.map((m) => (
                        <div
                          key={`gm-${m.id}`}
                          onClick={() => setSpectateEndpoint(`/api/admin/tournaments/matches/${m.id}/watch`)}
                          className="rounded-xl border border-slate-200 hover:border-[#2563EB] bg-[#F8FAFC] p-2.5 cursor-pointer space-y-1 transition"
                        >
                          <div className="flex items-center justify-between text-[11px] font-black">
                            <span className="text-[#2563EB]">🏆 {m.roundNameAr}</span>
                            <span className={m.status === "completed" ? "text-emerald-700" : "text-orange-600"}>
                              {m.status === "completed" ? "انتهت" : "لايف"}
                            </span>
                          </div>
                          <div className="text-xs font-bold text-[#172033] flex items-center justify-between gap-2">
                            <span className="truncate">{m.player1?.name || "—"}</span>
                            <span className="text-slate-400 text-[10px]">ضد</span>
                            <span className="truncate">{m.player2?.name || "—"}</span>
                          </div>
                        </div>
                      ))}

                      {selectedGroupGames.duels.map((d) => (
                        <div
                          key={`gd-${d.id}`}
                          onClick={() => setSpectateEndpoint(`/api/admin/duels/${d.id}/spectate`)}
                          className="rounded-xl border border-slate-200 hover:border-[#2563EB] bg-[#F8FAFC] p-2.5 cursor-pointer space-y-1 transition"
                        >
                          <div className="flex items-center justify-between text-[11px] font-black">
                            <span className="text-slate-700">{MODE_AR[d.mode] || d.mode}</span>
                            <span className={d.status === "completed" ? "text-emerald-700" : "text-orange-600"}>
                              {d.status === "completed" ? "انتهت" : "لايف"}
                            </span>
                          </div>
                          <div className="text-xs font-bold text-[#172033] truncate">
                            {d.players.map((p) => `${p.name} (${p.score} ن)`).join(" · ")}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )
      ) : section === "tournaments" ? (
        visibleTournamentMatches.length === 0 ? (
          <div className="rounded-xl bg-[#F8FAFC] border border-slate-200 p-6 text-center text-xs font-bold text-slate-500">
            لا توجد مواجهات في هذا الدور حالياً.
          </div>
        ) : (
          <div
            className={`grid gap-3 ${
              visibleTournamentMatches.length <= 2
                ? "grid-cols-1 md:grid-cols-2"
                : visibleTournamentMatches.length <= 4
                  ? "grid-cols-1 md:grid-cols-2 xl:grid-cols-4"
                  : "grid-cols-1 md:grid-cols-2 lg:grid-cols-4"
            }`}
          >
            {visibleTournamentMatches.map((m) => {
              const isDone = m.status === "completed" || m.status === "void";
              const isChampionshipFinal = m.roundNameAr === "النهائي";
              const hasIssue =
                (m.player1 && m.player1.timeoutCount >= 3 && m.player1.correctCount === 0) ||
                (m.player2 && m.player2.timeoutCount >= 3 && m.player2.correctCount === 0);

              return (
                <div
                  key={m.id}
                  onClick={() => setSpectateEndpoint(`/api/admin/tournaments/matches/${m.id}/watch`)}
                  className={`rounded-2xl border p-3.5 space-y-2.5 cursor-pointer transition-all hover:shadow-md ${
                    isChampionshipFinal
                      ? "bg-[#0B1533] text-white border-[#F5B800] shadow-md"
                      : hasIssue
                        ? "bg-amber-50 border-amber-400"
                        : "bg-white border-slate-200 hover:border-[#2563EB]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] font-black">
                    <span
                      className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 ${
                        isChampionshipFinal
                          ? "bg-[#F5B800] text-[#0B1533]"
                          : "bg-slate-100 text-slate-700"
                      }`}
                    >
                      {isChampionshipFinal && <Crown className="h-3 w-3" />}
                      {m.roundNameAr}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] ${
                        isDone
                          ? isChampionshipFinal
                            ? "bg-emerald-500/20 text-emerald-300"
                            : "bg-emerald-100 text-emerald-700"
                          : "bg-orange-100 text-orange-700"
                      }`}
                    >
                      {isDone ? <CheckCircle2 className="h-3 w-3" /> : <Flame className="h-3 w-3" />}
                      {isDone ? "انتهت" : "لايف"}
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    {[m.player1, m.player2].map((p, idx) => {
                      const won = isDone && m.winnerId && p?.id === m.winnerId;
                      return (
                        <div
                          key={idx}
                          className={`flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-xs border ${
                            isChampionshipFinal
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
                              {p?.name || "—"}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0 tabular-nums">
                            <span
                              className={`font-black ${
                                isChampionshipFinal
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
                            {p && (
                              <span
                                className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                  isChampionshipFinal
                                    ? "bg-white/10 text-slate-300"
                                    : "bg-white text-slate-500 border border-slate-200/70"
                                }`}
                              >
                                {p.answeredCount}/{m.totalQuestions}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div
                    className={`flex items-center justify-between pt-1.5 text-[11px] border-t ${
                      isChampionshipFinal ? "border-white/10 text-slate-300" : "border-slate-100 text-slate-500"
                    }`}
                  >
                    <span className="font-bold truncate">
                      {isDone ? WIN_REASON_AR[m.winReason || ""] || "انتهت" : "بانتظار الحسم"}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 font-black shrink-0 ${
                        isChampionshipFinal ? "text-[#F5B800]" : "text-[#2563EB]"
                      }`}
                    >
                      <Eye className="h-3 w-3" /> عرض الأسئلة
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : pagedDuels.length === 0 ? (
        <div className="rounded-xl bg-[#F8FAFC] border border-slate-200 p-6 text-center text-xs font-bold text-slate-500">
          لا توجد تحديات عامة مطابقة.
        </div>
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
            {pagedDuels.map((d) => {
              const isDone = d.status === "completed";
              return (
                <div
                  key={d.id}
                  onClick={() => setSpectateEndpoint(`/api/admin/duels/${d.id}/spectate`)}
                  className="rounded-xl border border-slate-200 bg-white hover:border-[#2563EB] p-3 space-y-2 cursor-pointer transition-all hover:shadow-xs"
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

                  <div className="space-y-1">
                    {d.players.map((p) => {
                      const won = isDone && d.winnerId === p.studentId;
                      return (
                        <div
                          key={p.studentId}
                          className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs border ${
                            won ? "bg-emerald-50 border-emerald-300" : "bg-[#F8FAFC] border-slate-200/70"
                          }`}
                        >
                          <span className="font-bold text-[#172033] truncate flex items-center gap-1">
                            {won && <Crown className="h-3 w-3 text-[#F5B800] shrink-0" />}
                            {p.name}
                          </span>
                          <span className="font-black text-[#2563EB] tabular-nums shrink-0">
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

          {/* Compact Pager (Zero Vertical Page Stretch!) */}
          {totalDuelPages > 1 && (
            <div className="flex items-center justify-between pt-1 text-xs font-bold text-slate-600">
              <span>
                صفحة {safeDuelPage + 1} من {totalDuelPages} (إجمالي {filteredDuels.length} تحدي)
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safeDuelPage === 0}
                  onClick={() => setDuelPage((p) => Math.max(0, p - 1))}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                >
                  <ChevronRight className="h-3.5 w-3.5" /> السابق
                </button>
                <button
                  type="button"
                  disabled={safeDuelPage >= totalDuelPages - 1}
                  onClick={() => setDuelPage((p) => Math.min(totalDuelPages - 1, p + 1))}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                >
                  التالي <ChevronLeft className="h-3.5 w-3.5" />
                </button>
              </div>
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
