import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  Calendar,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  Clock,
  Copy,
  Crown,
  Flame,
  Heart,
  HelpCircle,
  History,
  KeyRound,
  Lightbulb,
  Link2,
  PenLine,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  Scissors,
  Search,
  Share2,
  Shield,
  ShieldCheck,
  SkipForward,
  Snowflake,
  Sparkles,
  Star,
  Swords,
  Timer,
  Trophy,
  Unlock,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  X,
  XCircle,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { studentApi, StudentApiError } from "@/components/kholasa/kholasa-api";

function computeLocalGraceDeadlineMs(
  graceEndsAtIso?: string | null,
  serverNowIso?: string | null,
  graceMs?: number | null,
): number | null {
  if (typeof graceMs === "number" && Number.isFinite(graceMs)) {
    return Date.now() + Math.max(0, graceMs);
  }
  if (!graceEndsAtIso) return null;
  const endMs = new Date(graceEndsAtIso).getTime();
  if (!Number.isFinite(endMs)) return null;
  if (serverNowIso) {
    const serverMs = new Date(serverNowIso).getTime();
    if (Number.isFinite(serverMs)) {
      return Date.now() + Math.max(0, endMs - serverMs);
    }
  }
  return endMs;
}
import { BidiStatement, BilingualTextBlock } from "@/components/kholasa/BidiStatement";
import { FormattedDuelOption, FormattedDuelPrompt } from "./FormattedDuelQuestion";
import { isTrustedUserEvent, useExamAntiCheat } from "@/components/security/ExamAntiCheat";
import { useDuelsSocket, type IncomingDuelEvent } from "./useDuelsSocket";
import { GroupBattleView } from "./GroupBattleView";
import { StudentLevelReportView } from "./StudentLevelReportView";
import { AchievementWallView } from "./AchievementWallView";
import { TugOfWarView } from "./TugOfWarView";
import { FillBlankGameView } from "./FillBlankGameView";
import { MatchingGameView } from "./MatchingGameView";
import { TournamentsView } from "./TournamentsView";
import { ChampionsArenaSpotlight } from "./ChampionsArenaSpotlight";
import { LiveSpectatorModal } from "./LiveSpectatorModal";
import {
  fireVictoryConfetti,
  getComboBadge,
  isGameSoundMuted,
  playCorrectSound,
  playTickSound,
  playVictorySound,
  playWrongSound,
  setGameSoundMuted,
} from "./duelEffects";
import type {
  ActiveDuelResponse,
  DuelAnswerFeedback,
  DuelHistoryResponse,
  DuelLeaderboardResponse,
  DuelLessonCard,
  DuelLobbyResponse,
  DuelOverviewResponse,
  DuelResultResponse,
} from "./types";

type IncomingChallengeInfo = {
  duelId: number;
  challengerName: string;
  unit: string;
  lesson: string;
};

type DuelsView = "map" | "lobby" | "arena" | "result" | "leaderboard" | "history" | "report" | "achievements" | "tug_of_war" | "fill_blank" | "matching_game" | "tournaments";

const ARABIC_OPTION_LETTERS = ["أ", "ب", "ج", "د", "هـ", "و"];
const ENGLISH_OPTION_LETTERS = ["A", "B", "C", "D", "E", "F"];

function isEnglishText(text?: string | null): boolean {
  if (!text) return false;
  const latin = (text.match(/[A-Za-z]/g) ?? []).length;
  const arabic = (text.match(/[\u0600-\u06FF]/g) ?? []).length;
  return latin > 0 && latin >= arabic;
}

const AVATAR_COLORS = [
  "bg-[#2563EB] text-white",
  "bg-emerald-600 text-white",
  "bg-sky-600 text-white",
  "bg-amber-600 text-white",
  "bg-indigo-600 text-white",
  "bg-teal-600 text-white",
];

const MATCH_PAIR_COLORS = [
  "bg-[#2563EB] text-white border-[#2563EB]",
  "bg-emerald-600 text-white border-emerald-600",
  "bg-amber-500 text-white border-amber-500",
  "bg-sky-600 text-white border-sky-600",
  "bg-indigo-600 text-white border-indigo-600",
  "bg-teal-600 text-white border-teal-600",
];

function formatClockMMSS(ms: number): string {
  const totalSec = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function formatFastestSec(ms: number): string {
  if (!ms || ms <= 0) return "—";
  return `${(ms / 1000).toFixed(1)} ث`;
}

function getFirstLetter(name: string): string {
  const trimmed = String(name || "ط").trim();
  return trimmed[0] || "ط";
}

function colorForId(id: number): string {
  return AVATAR_COLORS[Math.abs(id) % AVATAR_COLORS.length];
}

function formatUnitTitleForDisplay(unit: string, isEnTrack: boolean): string {
  const trimmed = String(unit || "").trim();
  if (!isEnTrack) return trimmed;
  const parenMatch = trimmed.match(/\(([^)]*[A-Za-z][^)]*)\)/);
  if (parenMatch && parenMatch[1]?.trim()) {
    return parenMatch[1].trim();
  }
  return trimmed;
}

function PlayerBadgeAvatar({
  name,
  avatarUrl,
  id = 1,
  size = "md",
}: {
  name: string;
  avatarUrl?: string | null;
  id?: number;
  size?: "sm" | "md" | "lg";
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const cls =
    size === "sm"
      ? "h-9 w-9 text-sm rounded-xl"
      : size === "lg"
        ? "h-12 w-12 text-lg rounded-2xl"
        : "h-10 w-10 text-base rounded-xl";

  if (avatarUrl && !imgFailed) {
    return (
      <img
        src={avatarUrl}
        alt={name}
        onError={() => setImgFailed(true)}
        className={`${cls} shrink-0 object-cover border border-border/70`}
      />
    );
  }
  return (
    <div className={`${cls} ${colorForId(id)} shrink-0 font-bold grid place-items-center`}>
      {getFirstLetter(name)}
    </div>
  );
}

const MISTAKE_POSTPONE_KEY = "drelmahdy_mistakes_postpone_v1";

interface MistakePostponeState {
  postponedOnDay: string;
  postponedCount: number;
}

function readMistakePostpone(): MistakePostponeState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(MISTAKE_POSTPONE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<MistakePostponeState>;
    if (typeof parsed.postponedOnDay === "string" && typeof parsed.postponedCount === "number") {
      return { postponedOnDay: parsed.postponedOnDay, postponedCount: parsed.postponedCount };
    }
    return null;
  } catch {
    return null;
  }
}

function writeMistakePostpone(state: MistakePostponeState | null): void {
  if (typeof window === "undefined") return;
  try {
    if (!state) window.localStorage.removeItem(MISTAKE_POSTPONE_KEY);
    else window.localStorage.setItem(MISTAKE_POSTPONE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

export function DuelsTab({
  studentName = "أنت",
  studentAvatar = null,
  isTournamentGuest = false,
  onRequestUpgrade,
  onOpenMistakes,
  onMistakeCountChange,
}: {
  studentName?: string;
  studentAvatar?: string | null;
  isTournamentGuest?: boolean;
  onRequestUpgrade?: () => void;
  onOpenMistakes?: () => void;
  onMistakeCountChange?: (count: number) => void;
}) {
  const { toast } = useToast();
  const [view, setView] = useState<DuelsView>(() => {
    if (isTournamentGuest) return "tournaments";
    try {
      const q = new URLSearchParams(window.location.search).get("tournament");
      const saved = sessionStorage.getItem("open_tournament_id");
      if ((q && Number(q) > 0) || (saved && Number(saved) > 0)) return "tournaments";
    } catch {}
    return "map";
  });
  const [openTournamentId, setOpenTournamentId] = useState<number | null>(() => {
    try {
      const q = new URLSearchParams(window.location.search).get("tournament");
      const saved = sessionStorage.getItem("open_tournament_id");
      if (saved) sessionStorage.removeItem("open_tournament_id");
      const tid = Number(q || saved || 0);
      return tid > 0 ? tid : null;
    } catch {
      return null;
    }
  });
  const [selectedSubject, setSelectedSubject] = useState<string>("");
  const [overview, setOverview] = useState<DuelOverviewResponse | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [myWeeklyRank, setMyWeeklyRank] = useState<number | null>(null);
  const [expandedUnit, setExpandedUnit] = useState<string | null>(null);

  // Lobby state
  const [selectedLesson, setSelectedLesson] = useState<DuelLessonCard | null>(null);
  const [lobby, setLobby] = useState<DuelLobbyResponse | null>(null);
  const [loadingLobby, setLoadingLobby] = useState(false);
  const [queueSecondsLeft, setQueueSecondsLeft] = useState<number>(0);
  const [queueTimedOut, setQueueTimedOut] = useState<boolean>(false);
  const [startingFallback, setStartingFallback] = useState<
    "solo" | "deferred" | "survival" | "sprint60" | "millionaire" | "definitions" | "daily" | null
  >(null);
  // Unified Scope Picker state for all 6 games (lesson / unit / full curriculum)
  type PickableGame = "millionaire" | "sprint60" | "survival" | "definitions" | "matching_game" | "fill_blank";
  type LocalGameInitScope = "all" | { type: "unit"; unit: string } | { type: "lesson"; lesson: string; unit?: string };
  const [scopePickerGame, setScopePickerGame] = useState<PickableGame | null>(null);
  const [scopePickerMode, setScopePickerMode] = useState<"lesson" | "unit" | "all">("lesson");
  const [scopePickerUnit, setScopePickerUnit] = useState<string>("");
  const [scopePickerLesson, setScopePickerLesson] = useState<string>("");
  const [localGameScope, setLocalGameScope] = useState<LocalGameInitScope>("all");
  const [localGameAutoStart, setLocalGameAutoStart] = useState<boolean>(false);
  const [startingBlitzUnit, setStartingBlitzUnit] = useState<string | null>(null);
  const [challengingId, setChallengingId] = useState<number | null>(null);
  const [soundMuted, setSoundMuted] = useState<boolean>(() => isGameSoundMuted());
  const [comboCount, setComboCount] = useState<number>(0);
  const [sprintSecondsLeft, setSprintSecondsLeft] = useState<number>(60);
  const [sprintBonusFlash, setSprintBonusFlash] = useState<boolean>(false);
  const [freezeAvailableCount, setFreezeAvailableCount] = useState<number>(0);
  const [freezeSecondsLeft, setFreezeSecondsLeft] = useState<number>(0);
  const [activatingFreeze, setActivatingFreeze] = useState<boolean>(false);
  const sprintEndsAtLocalMsRef = useRef<number>(0);
  const sprintFreezeEndsAtLocalMsRef = useRef<number>(0);
  const [finishingEarly, setFinishingEarly] = useState<boolean>(false);
  const [heartsLeft, setHeartsLeft] = useState<number>(3);
  const [usedFiftyFifty, setUsedFiftyFifty] = useState<boolean>(false);
  const [usedHint, setUsedHint] = useState<boolean>(false);
  const [usedSkip, setUsedSkip] = useState<boolean>(false);
  const [eliminatedIndices, setEliminatedIndices] = useState<number[]>([]);
  const [activeHintText, setActiveHintText] = useState<string | null>(null);
  const [usingLifeline, setUsingLifeline] = useState<boolean>(false);
  const [postponeState, setPostponeState] = useState<MistakePostponeState | null>(() => readMistakePostpone());
  const [mistakeGateOpen, setMistakeGateOpen] = useState<boolean>(false);
  const [rulesModalOpen, setRulesModalOpen] = useState<boolean>(false);
  const [roomCodeInput, setRoomCodeInput] = useState<string>("");
  const [joiningRoom, setJoiningRoom] = useState<boolean>(false);
  const [activeRoom, setActiveRoom] = useState<{
    duelId: number;
    roomCode: string;
    scheduledTimeLabel?: string;
    scopeLabel?: string;
    scopeItems?: string[];
    questionCount?: number;
  } | null>(null);
  const [creatingRoom, setCreatingRoom] = useState<boolean>(false);
  const [roomBuilderOpen, setRoomBuilderOpen] = useState<boolean>(false);
  const [roomBuilderMode, setRoomBuilderMode] = useState<"1v1" | "group">("1v1");
  const [groupMaxPlayers, setGroupMaxPlayers] = useState<4 | 8 | 16 | 30>(8);
  const [groupPerQuestionSec, setGroupPerQuestionSec] = useState<15 | 20 | 25 | 30 | 45 | 60>(20);
  const [activeGroupDuelId, setActiveGroupDuelId] = useState<number | null>(null);
  const [activeGroupFromHistory, setActiveGroupFromHistory] = useState<boolean>(false);
  const isActivelyInGame = view === "arena" || (activeGroupDuelId !== null && !activeGroupFromHistory);
  const isActivelyInGameRef = useRef<boolean>(isActivelyInGame);
  isActivelyInGameRef.current = isActivelyInGame;
  useEffect(() => {
    (window as any).__drMahmoudInActiveGame = isActivelyInGame;
    return () => {
      if (isActivelyInGame) (window as any).__drMahmoudInActiveGame = false;
    };
  }, [isActivelyInGame]);

  const syncSprintTimers = useCallback((activeRemainingMs: number, freezeRemainingMs: number = 0) => {
    const nowLocal = Date.now();
    const safeActive = Math.max(0, activeRemainingMs);
    const safeFreeze = Math.max(0, freezeRemainingMs);
    sprintFreezeEndsAtLocalMsRef.current = safeFreeze > 0 ? nowLocal + safeFreeze : 0;
    sprintEndsAtLocalMsRef.current = nowLocal + safeActive + safeFreeze;
    setFreezeSecondsLeft(safeFreeze > 0 ? Math.max(1, Math.ceil(safeFreeze / 1000)) : 0);
    setSprintSecondsLeft(safeActive > 0 ? Math.max(1, Math.ceil(safeActive / 1000)) : 0);
  }, []);

  useEffect(() => {
    window.dispatchEvent(new CustomEvent("edu:busy", { detail: { busy: isActivelyInGame } }));
    return () => {
      window.dispatchEvent(new CustomEvent("edu:busy", { detail: { busy: false } }));
    };
  }, [isActivelyInGame]);
  const [groupWsSignal, setGroupWsSignal] = useState<number>(0);
  const [roomSelectedUnits, setRoomSelectedUnits] = useState<string[]>([]);
  const [roomSelectedLessons, setRoomSelectedLessons] = useState<Array<{ unit: string; lesson: string }>>([]);
  const [historyData, setHistoryData] = useState<DuelHistoryResponse | null>(null);
  const [loadingHistory, setLoadingHistory] = useState<boolean>(false);
  const [historyFilter, setHistoryFilter] = useState<"all" | "1v1" | "solo">("all");
  const [selectedScheduleTime, setSelectedScheduleTime] = useState<string>("بعد 15 دقيقة");
  const [schedulingRoom, setSchedulingRoom] = useState<boolean>(false);
  const [selectedQuestionCount, setSelectedQuestionCount] = useState<number>(10);
  const [selectedQuestionFilter, setSelectedQuestionFilter] = useState<"all" | "mcq" | "true_false">("all");
  const [lobbyModeTab, setLobbyModeTab] = useState<"solo" | "friends">("solo");
  const [tappedFeedback, setTappedFeedback] = useState<{ index: number; isCorrect: boolean } | null>(null);
  const [countdownSec, setCountdownSec] = useState<number>(0);
  const [friendQuery, setFriendQuery] = useState<string>("");
  const [friendResults, setFriendResults] = useState<
    Array<{
      studentId: number;
      name: string;
      avatarUrl: string | null;
      wins: number;
      totalPoints?: number;
      isOnline: boolean;
      inActiveChallenge?: boolean;
      activeChallengeLabel?: string | null;
      spectatableDuelId?: number | null;
      waitingUnit?: string | null;
      waitingLesson?: string | null;
    }>
  >([]);
  const [searchingFriends, setSearchingFriends] = useState<boolean>(false);
  const [live1v1Matches, setLive1v1Matches] = useState<
    Array<{
      duelId: number;
      unit: string;
      lesson: string;
      totalQuestions: number;
      winnerId?: number | null;
      spectatorCount: number;
      player1: { id: number; name: string; currentIndex: number; score: number };
      player2: { id: number; name: string; currentIndex: number; score: number };
    }>
  >([]);
  const [recent1v1Matches, setRecent1v1Matches] = useState<
    Array<{
      duelId: number;
      unit: string;
      lesson: string;
      totalQuestions: number;
      winnerId?: number | null;
      spectatorCount: number;
      player1: { id: number; name: string; currentIndex: number; score: number };
      player2: { id: number; name: string; currentIndex: number; score: number };
    }>
  >([]);
  const [spectateDuelId, setSpectateDuelId] = useState<number | null>(null);

  // Instant Top Hub: Available Peers Online Right Now (shown immediately on entering Duels Arena)
  const [hubPeerQuery, setHubPeerQuery] = useState<string>("");
  const [hubPeers, setHubPeers] = useState<
    Array<{
      studentId: number;
      name: string;
      avatarUrl: string | null;
      wins: number;
      totalPoints?: number;
      isOnline: boolean;
      inActiveChallenge?: boolean;
      activeChallengeLabel?: string | null;
      spectatableDuelId?: number | null;
      waitingUnit?: string | null;
      waitingLesson?: string | null;
    }>
  >([]);
  const [hubAvailableCount, setHubAvailableCount] = useState<number>(0);
  const [loadingHubPeers, setLoadingHubPeers] = useState<boolean>(false);
  const [hubChallengeLessonKey, setHubChallengeLessonKey] = useState<string>("");
  const [incomingChallenge, setIncomingChallenge] = useState<IncomingChallengeInfo | null>(null);
  const [queuedChallenges, setQueuedChallenges] = useState<IncomingChallengeInfo[]>([]);
  const incomingChallengeRef = useRef<IncomingChallengeInfo | null>(null);
  incomingChallengeRef.current = incomingChallenge;
  // Promote the next waiting challenge automatically when the current one is gone
  useEffect(() => {
    if (!incomingChallenge && queuedChallenges.length > 0) {
      setIncomingChallenge(queuedChallenges[0]);
      setQueuedChallenges(queuedChallenges.slice(1));
    }
  }, [incomingChallenge, queuedChallenges]);
  const [outgoingChallenges, setOutgoingChallenges] = useState<
    Array<{
      duelId: number;
      opponentId: number;
      opponentName: string;
      unit?: string;
      lesson: string;
      expiresAt: string | null;
    }>
  >([]);
  const outgoingChallengesRef = useRef(outgoingChallenges);
  outgoingChallengesRef.current = outgoingChallenges;

  // Active arena state
  const [activeDuelId, setActiveDuelId] = useState<number | null>(null);
  const activeDuelIdRef = useRef<number | null>(activeDuelId);
  activeDuelIdRef.current = activeDuelId;
  const activeSubjectRef = useRef<string>("");
  const loadingDuelIdRef = useRef<number | null>(null);
  const isWaitingOpponentRef = useRef<boolean>(false);
  const [duel, setDuel] = useState<ActiveDuelResponse | null>(null);
  const [loadingDuel, setLoadingDuel] = useState(false);
  const [submittingAnswer, setSubmittingAnswer] = useState(false);
  const [lastFeedback, setLastFeedback] = useState<DuelAnswerFeedback | null>(null);
  const [questionTimer, setQuestionTimer] = useState<{ key: string; sec: number }>({ key: "", sec: 0 });
  const currentQuestionTimerKey = duel ? `${duel.id}:${duel.me.currentIndex}` : "";
  const questionElapsedSec =
    questionTimer.key === currentQuestionTimerKey ? questionTimer.sec : 0;
  const [liveGraceEndsAtMs, setLiveGraceEndsAtMs] = useState<number | null>(null);
  const [liveGraceFinishedBy, setLiveGraceFinishedBy] = useState<string | null>(null);
  const [graceSecondsLeft, setGraceSecondsLeft] = useState<number | null>(null);
  const graceLastSyncAtRef = useRef<number>(0);
  const timeoutSentKeyRef = useRef<string | null>(null);

  // Matching interactive state
  const [activeLeftIdx, setActiveLeftIdx] = useState<number | null>(null);
  const [matchingMap, setMatchingMap] = useState<Record<number, number>>({});

  // Result state
  const [result, setResult] = useState<DuelResultResponse | null>(null);
  isWaitingOpponentRef.current = view === "result" && result?.outcome === "waiting_opponent";
  const [loadingResult, setLoadingResult] = useState(false);

  // Leaderboard state
  const [leaderboardPeriod, setLeaderboardPeriod] = useState<"weekly" | "last_week" | "all_time">("weekly");
  const [leaderboard, setLeaderboard] = useState<DuelLeaderboardResponse | null>(null);
  const [loadingLeaderboard, setLoadingLeaderboard] = useState(false);
  const celebratedDuelIdRef = useRef<number | null>(null);

  const loadOverview = useCallback(
    async (subj?: string) => {
      setLoadingOverview(true);
      try {
        const qs = subj ? `?subject=${encodeURIComponent(subj)}` : "";
        const data = await studentApi<DuelOverviewResponse>(`/api/learning/duels/overview${qs}`);
        setOverview(data);
        const unresolved = data.unresolvedMistakesCount ?? 0;
        onMistakeCountChange?.(unresolved);
        if (unresolved === 0) {
          writeMistakePostpone(null);
          setPostponeState(null);
        }
        const activeSubj = subj || data.activeSubject;
        if (!subj && data.activeSubject) {
          setSelectedSubject(data.activeSubject);
        }
        // Auto-expand the unit that has the student's current active lesson (progressive disclosure)
        const currentUnit =
          data.units.find((u) => u.lessons.some((l) => l.unlocked && !l.completed))?.unit ??
          data.units[0]?.unit ??
          null;
        setExpandedUnit((prev) => prev ?? currentUnit);

        if (activeSubj) {
          studentApi<DuelLeaderboardResponse>(
            `/api/learning/duels/leaderboard?subject=${encodeURIComponent(activeSubj)}&period=weekly`,
          )
            .then((lb) => setMyWeeklyRank(lb.myRank?.rank ?? null))
            .catch(() => {});
        }
      } catch (err) {
        toast({
          title: "تعذر تحميل ساحة التنافس",
          description: err instanceof Error ? err.message : "حاول مرة أخرى",
          variant: "destructive",
        });
      } finally {
        setLoadingOverview(false);
      }
    },
    [toast],
  );

  const loadLobby = useCallback(
    async (subject: string, unit: string, lesson: string) => {
      setLoadingLobby(true);
      try {
        const qs = new URLSearchParams({ subject, unit, lesson }).toString();
        const data = await studentApi<DuelLobbyResponse>(`/api/learning/duels/lobby?${qs}`);
        setLobby(data);
        if (data.inQueue && data.myQueueExpiresAt) {
          const diff = Math.max(
            0,
            Math.ceil((new Date(data.myQueueExpiresAt).getTime() - Date.now()) / 1000),
          );
          setQueueSecondsLeft(diff);
        } else {
          setQueueSecondsLeft(0);
        }
      } catch (err) {
        toast({
          title: "تعذر تحميل قائمة المنافسين",
          description: err instanceof Error ? err.message : "حاول مرة أخرى",
          variant: "destructive",
        });
      } finally {
        setLoadingLobby(false);
      }
    },
    [toast],
  );

  const loadDuel = useCallback(
    async (duelId: number, options?: { silent?: boolean }) => {
      const silent = Boolean(options?.silent);
      if (!silent) {
        loadingDuelIdRef.current = duelId;
        setLoadingDuel(true);
      }
      try {
        const data = await studentApi<ActiveDuelResponse>(`/api/learning/duels/${duelId}`);
        setDuel(data);
        setActiveDuelId(duelId);
        setQuestionTimer({ key: `${data.id}:${data.me.currentIndex}`, sec: 0 });
        setActiveLeftIdx(null);
        setMatchingMap({});
        setTappedFeedback(null);
        setLastFeedback(null);
        if (!silent) {
          setComboCount(0);
          setFinishingEarly(false);
          setFreezeAvailableCount(0);
          setFreezeSecondsLeft(0);
          setActivatingFreeze(false);
          sprintEndsAtLocalMsRef.current = 0;
          sprintFreezeEndsAtLocalMsRef.current = 0;
        }
        setUsedFiftyFifty(Boolean(data.usedLifelines?.fifty_fifty));
        setUsedHint(Boolean(data.usedLifelines?.hint));
        setUsedSkip(Boolean(data.usedLifelines?.skip));
        setEliminatedIndices([]);
        setActiveHintText(null);
        timeoutSentKeyRef.current = null;
        if (data.graceEndsAt && !data.me.finished) {
          setLiveGraceEndsAtMs(computeLocalGraceDeadlineMs(data.graceEndsAt, data.serverNow));
          setLiveGraceFinishedBy(data.opponent?.name || null);
        } else {
          setLiveGraceEndsAtMs(null);
          setLiveGraceFinishedBy(null);
          graceLastSyncAtRef.current = 0;
        }
        if (data.mode === "survival") {
          setHeartsLeft(data.heartsLeft ?? 3);
        }
        if (data.mode === "sprint60") {
          setFreezeAvailableCount(data.sprintFreezesAvailable ?? 0);
          syncSprintTimers(data.sprintLimitMs ?? 60_000, data.sprintFreezeRemainingMs ?? 0);
        }
        // Synchronized 3..2..1 countdown when a live 1v1 match starts with both players present!
        if (data.mode === "live_1v1" && data.startedAt && !data.me.finished) {
          const serverNowMs = data.serverNow ? new Date(data.serverNow).getTime() : Date.now();
          const startMs = new Date(data.startedAt).getTime();
          const diffSec = Math.ceil((startMs - serverNowMs) / 1000);
          setCountdownSec(diffSec > 0 ? Math.min(5, diffSec) : 0);
        } else {
          setCountdownSec(0);
        }
        if (data.me.finished || data.status === "completed") {
          const resData = await studentApi<DuelResultResponse>(`/api/learning/duels/${duelId}/result`);
          setResult(resData);
          setView("result");
        } else if (data.status !== "active") {
          setDuel(null);
          setActiveDuelId(null);
          setLiveGraceEndsAtMs(null);
          setLiveGraceFinishedBy(null);
          setView("map");
          void loadOverview(activeSubjectRef.current || undefined);
          if (!silent) {
            toast({
              title: "انتهت أو أُلغيت المبارزة",
              description: "هذه المبارزة لم تعد نشطة حاليًا — يمكنك بدء جولة جديدة.",
            });
          }
        } else {
          setResult(null);
          setView("arena");
        }
      } catch (err) {
        if (!silent) {
          toast({
            title: "تعذر تحميل المبارزة",
            description: err instanceof Error ? err.message : "حاول مرة أخرى",
            variant: "destructive",
          });
        }
      } finally {
        if (!silent && loadingDuelIdRef.current === duelId) {
          loadingDuelIdRef.current = null;
        }
        if (!silent) {
          setLoadingDuel(false);
        }
      }
    },
    [toast, syncSprintTimers],
  );

  const loadResult = useCallback(
    async (duelId: number) => {
      setLoadingResult(true);
      try {
        const data = await studentApi<DuelResultResponse>(`/api/learning/duels/${duelId}/result`);
        setResult(data);
        setView("result");
        if (data.outcome === "waiting_opponent" && data.opponentGraceEndsAt) {
          setLiveGraceEndsAtMs(computeLocalGraceDeadlineMs(data.opponentGraceEndsAt, data.serverNow));
        } else if (data.outcome !== "waiting_opponent") {
          setLiveGraceEndsAtMs(null);
          setLiveGraceFinishedBy(null);
          graceLastSyncAtRef.current = 0;
        }
        if (data.outcome !== "waiting_opponent" && celebratedDuelIdRef.current !== data.id) {
          celebratedDuelIdRef.current = data.id;
          const isSoloMode =
            data.mode === "solo_trial" ||
            data.mode === "survival" ||
            data.mode === "sprint60" ||
            data.mode === "millionaire" ||
            data.mode === "definitions" ||
            data.mode === "daily_challenge" ||
            data.mode === "unit_blitz";
          const shouldZagharouta =
            data.outcome === "win" || data.accuracyPercent >= 80 || (isSoloMode && data.me.correctCount > 0);
          let playedCelebration: "zagharouta" | "siuuu" = "zagharouta";
          if (shouldZagharouta) {
            playedCelebration = playVictorySound();
            fireVictoryConfetti();
          }
          const isStrong = data.outcome === "win" || data.accuracyPercent >= 70;
          window.dispatchEvent(
            new CustomEvent("edu:celebrate", {
              detail: shouldZagharouta
                ? playedCelebration === "siuuu"
                  ? {
                      title: "SIUUU! مبروك يا بطل ⚽",
                      message: `دقة ${data.accuracyPercent}% في الجولة دي — إيدو بيحتفل معاك!`,
                      tone: "siuuu",
                    }
                  : {
                      title: "لولولولولوي! مبروك يا بطل 🎉",
                      message: `دقة ${data.accuracyPercent}% في الجولة دي — إيدو بيزغرّطلك!`,
                      tone: "zagharouta",
                    }
                : isStrong
                  ? {
                      title: "جامد جداً! 🔥",
                      message: `دقة ${data.accuracyPercent}% في الجولة دي — إيدو فخور بيك!`,
                      tone: "happy",
                    }
                  : {
                      title: "بداية حلوة! 💪",
                      message: `جبت ${data.accuracyPercent}% — راجع غلطاتك وهتكسّر الدنيا في الجولة الجاية!`,
                      tone: "motivate",
                    },
            }),
          );
        }
      } catch (err) {
        toast({
          title: "تعذر تحميل النتيجة",
          description: err instanceof Error ? err.message : "حاول مرة أخرى",
          variant: "destructive",
        });
      } finally {
        setLoadingResult(false);
      }
    },
    [toast],
  );

  const loadLeaderboard = useCallback(
    async (subject: string, period: "weekly" | "last_week" | "all_time") => {
      setLoadingLeaderboard(true);
      try {
        const qs = new URLSearchParams({ subject, period }).toString();
        const data = await studentApi<DuelLeaderboardResponse>(
          `/api/learning/duels/leaderboard?${qs}`,
        );
        setLeaderboard(data);
        if (period === "weekly") setMyWeeklyRank(data.myRank?.rank ?? null);
      } catch (err) {
        toast({
          title: "تعذر تحميل لوحة الصدارة",
          description: err instanceof Error ? err.message : "حاول مرة أخرى",
          variant: "destructive",
        });
      } finally {
        setLoadingLeaderboard(false);
      }
    },
    [toast],
  );

  // Poll active + recent 24h 1v1 challenges (NEVER group_battle!) on both Map & Lobby screens
  const fetchLive1v1Matches = useCallback(async () => {
    try {
      const res = await studentApi<{
        matches: Array<{
          duelId: number;
          unit: string;
          lesson: string;
          totalQuestions: number;
          winnerId?: number | null;
          spectatorCount: number;
          player1: { id: number; name: string; currentIndex: number; score: number };
          player2: { id: number; name: string; currentIndex: number; score: number };
        }>;
        recentMatches?: Array<{
          duelId: number;
          unit: string;
          lesson: string;
          totalQuestions: number;
          winnerId?: number | null;
          spectatorCount: number;
          player1: { id: number; name: string; currentIndex: number; score: number };
          player2: { id: number; name: string; currentIndex: number; score: number };
        }>;
      }>("/api/learning/duels/live-matches");
      setLive1v1Matches(res.matches || []);
      setRecent1v1Matches(res.recentMatches || []);
    } catch {
      // silent background poll
    }
  }, []);

  useEffect(() => {
    if (view !== "map" && view !== "lobby") return;
    void fetchLive1v1Matches();
    const timer = window.setInterval(() => void fetchLive1v1Matches(), 6_000);
    return () => {
      window.clearInterval(timer);
    };
  }, [view, fetchLive1v1Matches]);

  const handleWsEvent = useCallback(
    (evt: IncomingDuelEvent) => {
      if (evt.type === "duel:challenge" && evt.payload) {
        // Do not distract or pop up challenge alerts while the student is actively playing a challenge
        if (isActivelyInGameRef.current) {
          return;
        }
        const incoming: IncomingChallengeInfo = {
          duelId: Number(evt.payload.duelId),
          challengerName: String(evt.payload.challengerName || "منافس"),
          unit: String(evt.payload.unit || ""),
          lesson: String(evt.payload.lesson || ""),
        };
        const current = incomingChallengeRef.current;
        if (current && current.duelId !== incoming.duelId) {
          // Never overwrite the challenge the student is looking at: queue the new one quietly
          setQueuedChallenges((prev) =>
            prev.some((c) => c.duelId === incoming.duelId) ? prev : [...prev, incoming],
          );
        } else {
          setIncomingChallenge(incoming);
        }
      } else if (evt.payload?.isGroupBattle) {
        if (evt.type === "duel:declined") {
          toast({ title: "تم إلغاء البطولة الجماعية من صاحب الغرفة" });
        }
        setGroupWsSignal((s) => s + 1);
        return;
      } else if (evt.type === "duel:started" && evt.payload?.duelId) {
        const dId = Number(evt.payload.duelId);
        const isOurPendingInvite = outgoingChallengesRef.current.some((c) => c.duelId === dId);
        // CRITICAL: Never yank a student out of an active match (or loading match) if a second pending invite is accepted!
        if (
          (isActivelyInGameRef.current && activeDuelIdRef.current !== dId) ||
          (isWaitingOpponentRef.current && !isOurPendingInvite) ||
          (loadingDuelIdRef.current !== null && loadingDuelIdRef.current !== dId)
        ) {
          toast({
            title: "وصل قبول تحدي آخر",
            description: "مبارزتك الحالية ثابتة — مش هنطلعك منها إلا لما تخلّصها!",
          });
          return;
        }
        setIncomingChallenge(null);
        setOutgoingChallenges([]);
        setActiveRoom(null);
        void loadDuel(dId);
      } else if (evt.type === "duel:progress" && evt.payload?.duelId) {
        const dId = Number(evt.payload.duelId);
        const actorId = Number(evt.payload.studentId);
        setDuel((prev) => {
          if (!prev || prev.id !== dId) return prev;
          if (prev.opponent && prev.opponent.studentId === actorId) {
            return {
              ...prev,
              opponent: {
                ...prev.opponent,
                currentIndex: Number(evt.payload?.currentIndex ?? prev.opponent.currentIndex),
                correctCount: Number(evt.payload?.correctCount ?? prev.opponent.correctCount),
                score: Number(evt.payload?.score ?? prev.opponent.score),
                totalTimeMs: Number(evt.payload?.totalTimeMs ?? prev.opponent.totalTimeMs),
                finished: Boolean(evt.payload?.finished ?? prev.opponent.finished),
              },
            };
          }
          return prev;
        });
        setResult((prev) => {
          if (!prev || prev.id !== dId || !prev.opponent || prev.opponent.studentId !== actorId) return prev;
          return {
            ...prev,
            opponent: {
              ...prev.opponent,
              currentIndex: Number(evt.payload?.currentIndex ?? prev.opponent.currentIndex ?? 0),
              correctCount: Number(evt.payload?.correctCount ?? prev.opponent.correctCount),
              score: Number(evt.payload?.score ?? prev.opponent.score),
              totalTimeMs: Number(evt.payload?.totalTimeMs ?? prev.opponent.totalTimeMs),
              finished: Boolean(evt.payload?.finished ?? prev.opponent.finished),
            },
          };
        });
      } else if (evt.type === "duel:grace_countdown" && evt.payload?.duelId) {
        const dId = Number(evt.payload.duelId);
        const endIso = String(evt.payload?.graceEndsAt || "");
        const serverNowIso = typeof evt.payload?.serverNow === "string" ? evt.payload.serverNow : null;
        const graceMsVal = typeof evt.payload?.graceMs === "number" ? evt.payload.graceMs : null;
        const graceSec = Math.max(1, Number(evt.payload?.graceSeconds || 40));
        const finisherName = String(evt.payload?.finishedByName || "منافسك");
        const localEndMs = computeLocalGraceDeadlineMs(endIso, serverNowIso, graceMsVal);
        if (localEndMs !== null && (activeDuelId === dId || result?.id === dId)) {
          graceLastSyncAtRef.current = 0;
          setLiveGraceEndsAtMs(localEndMs);
          setLiveGraceFinishedBy(finisherName);
          if (view === "arena" && duel && !duel.me.finished) {
            toast({
              title: `⚡ ${finisherName.split(" ")[0]} خلّص الجولة!`,
              description: `باقيلك ${graceSec} ثانية وتتحسم النتيجة أوتوماتيك — أسرع!`,
            });
          }
        }
      } else if (evt.type === "duel:finished" && evt.payload?.duelId) {
        const dId = Number(evt.payload.duelId);
        if (activeDuelId === dId || result?.id === dId) {
          void loadResult(dId);
          void loadOverview(selectedSubject || undefined);
        }
      } else if (evt.type === "duel:declined") {
        const declinedId = Number(evt.payload?.duelId || 0);
        const reason = String(evt.payload?.reason || "");
        if (declinedId > 0) {
          setOutgoingChallenges((prev) => prev.filter((c) => c.duelId !== declinedId));
          setIncomingChallenge((prev) => (prev && prev.duelId === declinedId ? null : prev));
          setQueuedChallenges((prev) => prev.filter((c) => c.duelId !== declinedId));
        } else {
          setOutgoingChallenges([]);
        }
        toast({
          title:
            reason === "challenger_matched"
              ? "زميلك بدأ التحدي مع منافس تاني"
              : "تم إلغاء التحدي من قبل المنافس",
        });
      } else if (evt.type === "duel:presence" || evt.type === "duel:connected") {
        setHubPresenceTick((t) => t + 1);
      }
    },
    [activeDuelId, loadDuel, loadOverview, loadResult, result?.id, selectedSubject, toast],
  );

  const [hubPresenceTick, setHubPresenceTick] = useState<number>(0);

  useDuelsSocket(handleWsEvent);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  // Respond immediately to notification clicks (even when already inside DuelsTab or lazy-mounted)
  useEffect(() => {
    if (typeof window !== "undefined" && (window as any).__pendingDuelsSubview === "tournaments") {
      (window as any).__pendingDuelsSubview = null;
      setView("tournaments");
    }
    const onNav = (evt: Event) => {
      const detail = (evt as CustomEvent<{ subview?: string; tournamentId?: number | null }>).detail;
      if (detail?.subview === "tournaments") {
        if (detail.tournamentId !== undefined) {
          setOpenTournamentId(detail.tournamentId ?? null);
        }
        setView("tournaments");
      } else {
        setView("map");
        void loadOverview(selectedSubject || undefined);
      }
    };
    window.addEventListener("duels:navigate", onNav);
    return () => window.removeEventListener("duels:navigate", onNav);
  }, [loadOverview, selectedSubject]);

  const loadHubPeers = useCallback(
    async (queryText = hubPeerQuery, subj = selectedSubject || overview?.activeSubject || "") => {
      const trimmed = queryText.trim();
      if (trimmed.length === 1) return;
      setLoadingHubPeers(true);
      try {
        const qs = new URLSearchParams({
          q: trimmed,
          subject: subj,
        }).toString();
        const res = await studentApi<{
          onlineCount: number;
          availableCount?: number;
          friends: Array<{
            studentId: number;
            name: string;
            avatarUrl: string | null;
            wins: number;
            totalPoints?: number;
            isOnline: boolean;
            inActiveChallenge?: boolean;
            activeChallengeLabel?: string | null;
            waitingUnit?: string | null;
            waitingLesson?: string | null;
          }>;
        }>(`/api/learning/duels/friends?${qs}`);
        setHubPeers(res.friends || []);
        setHubAvailableCount(
          typeof res.availableCount === "number"
            ? res.availableCount
            : (res.friends || []).filter((f) => f.isOnline && !f.inActiveChallenge).length,
        );
      } catch {
        setHubPeers([]);
        setHubAvailableCount(0);
      } finally {
        setLoadingHubPeers(false);
      }
    },
    [hubPeerQuery, overview?.activeSubject, selectedSubject],
  );

  useEffect(() => {
    if (view !== "map") return;
    const t = window.setTimeout(() => {
      void loadHubPeers(hubPeerQuery, selectedSubject || overview?.activeSubject || "");
    }, hubPeerQuery.trim().length >= 2 ? 250 : 0);
    return () => window.clearTimeout(t);
  }, [view, hubPeerQuery, selectedSubject, overview?.activeSubject, hubPresenceTick, loadHubPeers]);

  // Keep available opponents list fresh every 20s while sitting on Games Arena hub
  useEffect(() => {
    if (view !== "map") return;
    const iv = window.setInterval(() => {
      if (hubPeerQuery.trim().length < 2) {
        void loadHubPeers("", selectedSubject || overview?.activeSubject || "");
      }
    }, 20_000);
    return () => window.clearInterval(iv);
  }, [view, hubPeerQuery, selectedSubject, overview?.activeSubject, loadHubPeers]);

  // Auto-join WhatsApp challenge invite link (/platform/duels?joinDuel=123 or ?room=4821&rid=12)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const roomParam = params.get("room") || params.get("roomCode");
    const ridParam = Number(params.get("rid"));
    if ((roomParam && roomParam.replace(/\D/g, "").length === 4) || (Number.isInteger(ridParam) && ridParam > 0)) {
      params.delete("room");
      params.delete("roomCode");
      params.delete("rid");
      const nextUrl =
        window.location.pathname + (params.toString() ? `?${params.toString()}` : "");
      window.history.replaceState({}, "", nextUrl);
      void studentApi<{ duelId: number; isGroupBattle?: boolean }>("/api/learning/duels/room/join", {
        method: "POST",
        body: JSON.stringify({
          roomCode: roomParam || undefined,
          roomId: Number.isInteger(ridParam) && ridParam > 0 ? ridParam : undefined,
        }),
      })
        .then((res) => {
          if (res.isGroupBattle) {
            setActiveGroupDuelId(res.duelId);
            return;
          }
          void loadDuel(res.duelId);
        })
        .catch((err) => {
          toast({
            title: "تعذر دخول الغرفة الخاصة",
            description: err instanceof Error ? err.message : "ربما انتهت مدة الغرفة أو بدأت بالفعل.",
            variant: "destructive",
          });
        });
      return;
    }

    const joinId = Number(params.get("joinDuel"));
    if (Number.isInteger(joinId) && joinId > 0) {
      params.delete("joinDuel");
      const nextUrl =
        window.location.pathname + (params.toString() ? `?${params.toString()}` : "");
      window.history.replaceState({}, "", nextUrl);
      void studentApi(`/api/learning/duels/${joinId}/join-deferred`, { method: "POST" })
        .then(() => loadDuel(joinId))
        .catch(() => {
          toast({
            title: "تعذر فتح التحدي",
            description: "ربما انتهت مدة هذا التحدي أو تم قبوله من طالب آخر.",
          });
        });
    }
  }, [loadDuel, toast]);

  // Backup 3s poll while waiting in a Private Live Room (works on BOTH Hub and Lobby screens!)
  useEffect(() => {
    if (!activeRoom || (view !== "lobby" && view !== "map")) return;
    const t = window.setInterval(() => {
      void studentApi<ActiveDuelResponse>(`/api/learning/duels/${activeRoom.duelId}`)
        .then((d) => {
          if (d.status === "active") {
            setActiveRoom(null);
            void loadDuel(d.id);
          }
        })
        .catch(() => {});
    }, 3000);
    return () => clearInterval(t);
  }, [activeRoom, view, loadDuel]);

  // Online Classmates Now + Debounced Friend Search by Name
  useEffect(() => {
    if (!selectedLesson || view !== "lobby" || lobbyModeTab !== "friends") {
      return;
    }
    const trimmed = friendQuery.trim();
    if (trimmed.length === 1) {
      setSearchingFriends(false);
      return;
    }
    setSearchingFriends(true);
    const t = window.setTimeout(() => {
      const qs = new URLSearchParams({
        q: trimmed,
        subject: selectedSubject || overview?.activeSubject || "",
      }).toString();
      void studentApi<{
        friends: Array<{
          studentId: number;
          name: string;
          avatarUrl: string | null;
          wins: number;
          totalPoints?: number;
          isOnline: boolean;
          inActiveChallenge?: boolean;
          activeChallengeLabel?: string | null;
          waitingUnit?: string | null;
          waitingLesson?: string | null;
        }>;
      }>(`/api/learning/duels/friends?${qs}`)
        .then((res) => setFriendResults(res.friends || []))
        .catch(() => setFriendResults([]))
        .finally(() => setSearchingFriends(false));
    }, trimmed.length === 0 ? 0 : 280);
    return () => clearTimeout(t);
  }, [friendQuery, selectedLesson, view, lobbyModeTab, selectedSubject, overview?.activeSubject]);

  useEffect(() => {
    if (queueSecondsLeft <= 0) return;
    const t = window.setInterval(() => {
      setQueueSecondsLeft((s) => {
        if (s <= 1) {
          setQueueTimedOut(true);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [queueSecondsLeft]);

  // Synchronized 3..2..1 Live Match Countdown Effect
  useEffect(() => {
    if (view !== "arena" || countdownSec <= 0) return;
    playTickSound();
    const t = window.setTimeout(() => {
      setCountdownSec((prev) => {
        if (prev <= 1) {
          playCorrectSound(4);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearTimeout(t);
  }, [view, countdownSec]);

  // 60-Second Sprint Deadline-Synced Ticker (never drifts or resets when freeze ticks!)
  useEffect(() => {
    if (view !== "arena" || !duel || duel.mode !== "sprint60" || duel.me.finished || finishingEarly) {
      return;
    }
    if (sprintEndsAtLocalMsRef.current <= 0) {
      syncSprintTimers(duel.sprintLimitMs ?? 60_000, duel.sprintFreezeRemainingMs ?? 0);
    }

    let lastTickSec = -1;
    const t = window.setInterval(() => {
      const nowLocal = Date.now();
      const freezeEnds = sprintFreezeEndsAtLocalMsRef.current;
      const sprintEnds = sprintEndsAtLocalMsRef.current;
      if (freezeEnds > nowLocal) {
        const fSec = Math.max(1, Math.ceil((freezeEnds - nowLocal) / 1000));
        setFreezeSecondsLeft(fSec);
        const lockedSec = Math.max(1, Math.ceil((sprintEnds - freezeEnds) / 1000));
        setSprintSecondsLeft(lockedSec);
        return;
      }
      if (freezeEnds > 0 && freezeEnds <= nowLocal) {
        sprintFreezeEndsAtLocalMsRef.current = 0;
        setFreezeSecondsLeft(0);
      }

      const remMs = Math.max(0, sprintEnds - nowLocal);
      const remSec = Math.ceil(remMs / 1000);
      setSprintSecondsLeft(remSec);
      if (remSec <= 6 && remSec > 0 && remSec !== lastTickSec) {
        lastTickSec = remSec;
        playTickSound();
      }
      if (remMs <= 0) {
        window.clearInterval(t);
        setFinishingEarly(true);
        void studentApi(`/api/learning/duels/${duel.id}/finish-early`, { method: "POST" })
          .then(() => loadResult(duel.id))
          .then(() => loadOverview(selectedSubject || undefined))
          .catch(() => setFinishingEarly(false));
      }
    }, 250);
    return () => clearInterval(t);
  }, [view, duel?.id, duel?.mode, duel?.me.finished, finishingEarly, loadResult, loadOverview, selectedSubject, syncSprintTimers]);

  const handleToggleSound = () => {
    const next = !soundMuted;
    setSoundMuted(next);
    setGameSoundMuted(next);
  };

  // Auto-dismiss brief answer feedback after 1.6s so it never distracts on the next question
  useEffect(() => {
    if (!lastFeedback) return;
    const t = window.setTimeout(() => setLastFeedback(null), 1600);
    return () => clearTimeout(t);
  }, [lastFeedback]);

  // Fallback polling for outgoing 1v1 challenge invites:
  // If WebSocket drops/sleeps right as the opponent clicks Accept, detect the active duel
  // within ~2s and enter the match automatically WITHOUT requiring a manual page refresh.
  useEffect(() => {
    if (outgoingChallenges.length === 0 || isActivelyInGame) return;
    let cancelled = false;
    let inFlight = false;

    const checkAccepted = async () => {
      if (cancelled || inFlight || isActivelyInGameRef.current) return;
      const pendingIds = outgoingChallengesRef.current.map((c) => c.duelId);
      if (pendingIds.length === 0) return;
      inFlight = true;
      try {
        const subj = activeSubjectRef.current;
        const qs = subj ? `?subject=${encodeURIComponent(subj)}` : "";
        const data = await studentApi<DuelOverviewResponse>(`/api/learning/duels/overview${qs}`);
        if (cancelled || isActivelyInGameRef.current) return;
        const rows = data?.activeDuels || [];
        const matchedActive = rows.find(
          (d) =>
            pendingIds.includes(d.id) &&
            (d.status === "active" || d.status === "in_progress" || d.status === "countdown"),
        );
        if (matchedActive) {
          setIncomingChallenge(null);
          setOutgoingChallenges([]);
          setActiveRoom(null);
          void loadDuel(matchedActive.id);
          return;
        }
        // NOTE: overview.activeDuels only lists pending invites for the OPPONENT,
        // not the challenger's outgoing pending invites, so we never prune pending invites here.
        // They clear immediately on duel:started, duel:declined, or manual cancel.
      } catch {
        // Silent retry on next tick
      } finally {
        inFlight = false;
      }
    };

    const timer = window.setInterval(() => void checkAccepted(), 2000);
    const onVisible = () => {
      if (document.visibilityState === "visible") void checkAccepted();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [outgoingChallenges.length, isActivelyInGame, loadDuel]);

  useEffect(() => {
    if (view !== "arena" || !duel || duel.me.finished || countdownSec > 0) return;
    const tKey = `${duel.id}:${duel.me.currentIndex}`;
    setQuestionTimer({ key: tKey, sec: 0 });
    const t = window.setInterval(() => {
      setQuestionTimer((prev) =>
        prev.key === tKey ? { key: tKey, sec: prev.sec + 1 } : { key: tKey, sec: 1 },
      );
    }, 1000);
    return () => clearInterval(t);
  }, [view, duel?.id, duel?.me.currentIndex, duel?.me.finished, countdownSec > 0]);

  // 25-second Anti-AFK auto-advance per question in live_1v1
  useEffect(() => {
    if (view !== "arena" || !duel || duel.mode !== "live_1v1" || duel.me.finished || countdownSec > 0) return;
    const limitSec = duel.liveQuestionTimeSec ?? 25;
    const timerKey = `${duel.id}:${duel.me.currentIndex}`;
    if (questionTimer.key !== timerKey || questionTimer.sec < limitSec || submittingAnswer) return;
    const qKey = `${duel.id}-${duel.me.currentIndex}`;
    if (timeoutSentKeyRef.current === qKey) return;
    timeoutSentKeyRef.current = qKey;

    const duelIdSnap = duel.id;
    const displayIndexSnap = duel.me.currentIndex;

    void studentApi<{
      timedOut: boolean;
      currentIndex: number;
      totalQuestions: number;
      score: number;
      correctCount: number;
      finished: boolean;
      duelCompleted: boolean;
    }>(`/api/learning/duels/${duelIdSnap}/timeout-question`, {
      method: "POST",
      body: JSON.stringify({ displayIndex: displayIndexSnap }),
    })
      .then((res) => {
        playWrongSound();
        setComboCount(0);
        setActiveLeftIdx(null);
        setMatchingMap({});
        setEliminatedIndices([]);
        setActiveHintText(null);
        setTappedFeedback(null);
        setQuestionTimer({ key: `${duelIdSnap}:${res.currentIndex}`, sec: 0 });
        setDuel((prev) =>
          prev && prev.id === duelIdSnap
            ? {
                ...prev,
                me: {
                  ...prev.me,
                  currentIndex: res.currentIndex,
                  correctCount: res.correctCount,
                  score: res.score,
                  finished: res.finished,
                },
              }
            : prev,
        );
        if (res.finished) {
          void loadResult(duelIdSnap);
          void loadOverview(activeSubject || undefined);
        } else {
          toast({
            title: "⏱️ خلص وقت السؤال (25 ثانية)",
            description: "انتقلنا للسؤال اللي بعده عشان الجولة ما تقفش!",
          });
        }
      })
      .catch((err) => {
        if (err instanceof StudentApiError) {
          if (err.code === "DUEL_NOT_ACTIVE" || err.status === 400) {
            setDuel(null);
            setActiveDuelId(null);
            setLiveGraceEndsAtMs(null);
            setLiveGraceFinishedBy(null);
            setView("map");
            void loadOverview(activeSubjectRef.current || undefined);
            return;
          }
          if (err.status === 409 || err.code === "DUEL_GRACE_EXPIRED") {
            void loadDuel(duelIdSnap, { silent: true });
            return;
          }
          if (err.status === 425) {
            window.setTimeout(() => {
              if (timeoutSentKeyRef.current === qKey) timeoutSentKeyRef.current = null;
            }, 1500);
            return;
          }
        }
        window.setTimeout(() => {
          if (timeoutSentKeyRef.current === qKey) timeoutSentKeyRef.current = null;
        }, 2000);
      });
  }, [
    view,
    duel,
    countdownSec,
    questionTimer,
    submittingAnswer,
    loadDuel,
    loadResult,
    loadOverview,
    selectedSubject,
    overview?.activeSubject,
    toast,
  ]);

  // Live Decisive Grace Countdown ticker (immune to client clock skew, throttled expiry sync)
  useEffect(() => {
    const activeInWaiting = view === "result" && result?.outcome === "waiting_opponent";
    const activeInArena = view === "arena" && duel?.mode === "live_1v1" && !duel.me.finished;
    const waitingResultId = activeInWaiting ? result?.id ?? null : null;
    const arenaDuelId = activeInArena ? duel?.id ?? null : null;
    if (!liveGraceEndsAtMs || (!waitingResultId && !arenaDuelId)) {
      setGraceSecondsLeft(null);
      return;
    }
    const updateTick = () => {
      const nowMs = Date.now();
      const rem = Math.max(0, Math.ceil((liveGraceEndsAtMs - nowMs) / 1000));
      setGraceSecondsLeft(rem);
      if (rem === 0 && nowMs - graceLastSyncAtRef.current >= 2500) {
        graceLastSyncAtRef.current = nowMs;
        if (waitingResultId) {
          void loadResult(waitingResultId);
        } else if (arenaDuelId) {
          void loadDuel(arenaDuelId, { silent: true });
        }
      }
    };
    updateTick();
    const t = window.setInterval(updateTick, 500);
    return () => clearInterval(t);
  }, [liveGraceEndsAtMs, view, result?.id, result?.outcome, duel?.id, duel?.mode, duel?.me.finished, loadResult, loadDuel]);

  useEffect(() => {
    if (view !== "result" || !result || result.outcome !== "waiting_opponent") return;
    const t = window.setInterval(() => {
      void loadResult(result.id);
    }, 1500);
    return () => clearInterval(t);
  }, [view, result, loadResult]);

  const activeSubject = selectedSubject || overview?.activeSubject || "";
  activeSubjectRef.current = activeSubject;
  const unresolvedMistakesCount = overview?.unresolvedMistakesCount ?? 0;
  const todayKey = overview?.todayKey || new Date().toISOString().slice(0, 10);
  // Non-blocking: students can always keep playing; open mistakes are shown as a friendly reminder banner.
  const isMistakeGateActive = false;
  const canPostponeMistakes = false;

  const handlePostponeMistakes = () => {
    if (!canPostponeMistakes) return;
    const next: MistakePostponeState = {
      postponedOnDay: todayKey,
      postponedCount: (postponeState?.postponedCount ?? 0) + 1,
    };
    writeMistakePostpone(next);
    setPostponeState(next);
    setMistakeGateOpen(false);
    toast({
      title: "تم تأجيل مراجعة الغلطات ليوم تاني",
      description: "هتظهر لك تاني بكرة في ركن غلطاتي ولازم تقفلها وقتها.",
    });
  };

  const handleGoToMistakeHub = () => {
    setMistakeGateOpen(false);
    if (onOpenMistakes) {
      onOpenMistakes();
    } else {
      window.dispatchEvent(new CustomEvent("platform:navigate", { detail: { tab: "mistakes" } }));
    }
  };

  const nextActiveLesson = useMemo(() => {
    if (!overview) return null;
    for (const u of overview.units) {
      for (const l of u.lessons) {
        if (l.unlocked && !l.completed) return l;
      }
    }
    return overview.units[0]?.lessons[0] ?? null;
  }, [overview]);

  const handleOpenLessonLobby = (lessonCard: DuelLessonCard) => {
    if (isMistakeGateActive) {
      setMistakeGateOpen(true);
      return;
    }
    setSelectedLesson(lessonCard);
    setQueueTimedOut(false);
    setActiveRoom(null);
    setLobbyModeTab("solo");
    setFriendQuery("");
    setFriendResults([]);
    setView("lobby");
    void loadLobby(activeSubject, lessonCard.unit, lessonCard.lesson);
  };

  const handleCreatePrivateRoom = async (lessonOverride?: DuelLessonCard) => {
    const target = lessonOverride ?? selectedLesson;
    if (!target || !activeSubject || creatingRoom) return;
    if (isMistakeGateActive) {
      setMistakeGateOpen(true);
      return;
    }
    setCreatingRoom(true);
    try {
      if (lessonOverride) {
        setSelectedLesson(lessonOverride);
        setLobbyModeTab("friends");
        setView("lobby");
        void loadLobby(activeSubject, lessonOverride.unit, lessonOverride.lesson);
      }
      const res = await studentApi<{ duelId: number; roomCode: string }>("/api/learning/duels/room/create", {
        method: "POST",
        body: JSON.stringify({
          subject: activeSubject,
          unit: target.unit,
          lesson: target.lesson,
          questionCount: selectedQuestionCount,
          questionFilter: selectedQuestionFilter,
          perQuestionSec: groupPerQuestionSec,
        }),
      });
      setActiveRoom({ duelId: res.duelId, roomCode: res.roomCode });
    } catch (err) {
      toast({
        title: "تعذر إنشاء الغرفة الخاصة",
        description: err instanceof Error ? err.message : "حاول مرة تانية",
        variant: "destructive",
      });
    } finally {
      setCreatingRoom(false);
    }
  };

  const handleCancelPrivateRoom = async () => {
    if (!activeRoom) return;
    const idToCancel = activeRoom.duelId;
    setActiveRoom(null);
    try {
      await studentApi(`/api/learning/duels/${idToCancel}/decline`, { method: "POST" });
    } catch {
      // non-fatal
    }
  };

  const handleJoinPrivateRoomByCode = async () => {
    if (isMistakeGateActive) {
      setMistakeGateOpen(true);
      return;
    }
    const clean = roomCodeInput.replace(/\D/g, "").trim();
    if (clean.length !== 4 || joiningRoom) {
      toast({ title: "اكتب كود الغرفة المكون من 4 أرقام" });
      return;
    }
    setJoiningRoom(true);
    try {
      const res = await studentApi<{ duelId: number; isGroupBattle?: boolean }>("/api/learning/duels/room/join", {
        method: "POST",
        body: JSON.stringify({ roomCode: clean }),
      });
      setRoomCodeInput("");
      if (res.isGroupBattle) {
        setActiveGroupDuelId(res.duelId);
      } else {
        await loadDuel(res.duelId);
      }
    } catch (err) {
      toast({
        title: "تعذر دخول الغرفة",
        description: err instanceof Error ? err.message : "تأكد من الكود وحاول تاني",
        variant: "destructive",
      });
    } finally {
      setJoiningRoom(false);
    }
  };

  const handleScheduleMatch = async (friendStudentId?: number) => {
    if (!selectedLesson || !activeSubject || schedulingRoom) return;
    if (isMistakeGateActive) {
      setMistakeGateOpen(true);
      return;
    }
    setSchedulingRoom(true);
    try {
      const res = await studentApi<{
        duelId: number;
        roomCode: string;
        scheduledTimeLabel: string;
        notifiedFriendName?: string | null;
      }>("/api/learning/duels/room/schedule", {
        method: "POST",
        body: JSON.stringify({
          subject: activeSubject,
          unit: selectedLesson.unit,
          lesson: selectedLesson.lesson,
          questionCount: selectedQuestionCount,
          questionFilter: selectedQuestionFilter,
          scheduledTimeLabel: selectedScheduleTime,
          friendStudentId: friendStudentId || undefined,
        }),
      });
      setActiveRoom({
        duelId: res.duelId,
        roomCode: res.roomCode,
        scheduledTimeLabel: res.scheduledTimeLabel,
      });
      toast({
        title: res.notifiedFriendName
          ? `بعتنا دعوة الميعاد لـ ${res.notifiedFriendName}`
          : "تم تجهيز غرفة الميعاد!",
        description: `كود الغرفة: ${res.roomCode} (${res.scheduledTimeLabel}) — ابعتله الرابط على واتساب كمان!`,
      });
    } catch (err) {
      toast({
        title: "تعذر تحديد الميعاد",
        description: err instanceof Error ? err.message : "حاول مرة تانية",
        variant: "destructive",
      });
    } finally {
      setSchedulingRoom(false);
    }
  };

  const loadHistory = useCallback(
    async (filterVal: "all" | "1v1" | "solo" = "all") => {
      setLoadingHistory(true);
      try {
        const res = await studentApi<DuelHistoryResponse>(
          `/api/learning/duels/history?filter=${encodeURIComponent(filterVal)}`,
        );
        setHistoryData(res);
      } catch (err) {
        toast({
          title: "تعذر تحميل سجل التنافسات",
          description: err instanceof Error ? err.message : "حاول مرة تانية",
          variant: "destructive",
        });
      } finally {
        setLoadingHistory(false);
      }
    },
    [toast],
  );

  const handleOpenHistory = () => {
    setView("history");
    void loadHistory(historyFilter);
  };

  const handleOpenRoomBuilder = (mode: "1v1" | "group" = "1v1") => {
    if (isMistakeGateActive) {
      setMistakeGateOpen(true);
      return;
    }
    setRoomBuilderMode(mode);
    if (roomSelectedUnits.length === 0 && roomSelectedLessons.length === 0 && nextActiveLesson) {
      setRoomSelectedLessons([{ unit: nextActiveLesson.unit, lesson: nextActiveLesson.lesson }]);
    }
    setRoomBuilderOpen(true);
  };

  const handleCreateCustomScopeRoom = async () => {
    if (!activeSubject || creatingRoom) return;
    if (roomSelectedUnits.length === 0 && roomSelectedLessons.length === 0) {
      toast({ title: "اختار وحدة أو درس واحد على الأقل" });
      return;
    }
    setCreatingRoom(true);
    try {
      if (roomBuilderMode === "group") {
        const res = await studentApi<{ duelId: number; roomCode: string; scopeLabel?: string }>(
          "/api/learning/duels/group/create",
          {
            method: "POST",
            body: JSON.stringify({
              subject: activeSubject,
              selectedUnits: roomSelectedUnits,
              selectedLessons: roomSelectedLessons,
              questionCount: selectedQuestionCount,
              questionFilter: selectedQuestionFilter,
              perQuestionSec: groupPerQuestionSec,
              maxPlayers: groupMaxPlayers,
            }),
          },
        );
        setRoomBuilderOpen(false);
        setActiveGroupDuelId(res.duelId);
      } else {
        const res = await studentApi<{ duelId: number; roomCode: string; scopeLabel?: string }>(
          "/api/learning/duels/room/create",
          {
            method: "POST",
            body: JSON.stringify({
              subject: activeSubject,
              selectedUnits: roomSelectedUnits,
              selectedLessons: roomSelectedLessons,
              questionCount: selectedQuestionCount,
              questionFilter: selectedQuestionFilter,
              perQuestionSec: groupPerQuestionSec,
              maxPlayers: groupMaxPlayers,
            }),
          },
        );
        setRoomBuilderOpen(false);
        const pickedItems = [
          ...roomSelectedUnits.map((u) => `الوحدة كاملة: ${u}`),
          ...roomSelectedLessons.map((l) => l.lesson),
        ];
        setActiveRoom({
          duelId: res.duelId,
          roomCode: res.roomCode,
          scopeLabel: res.scopeLabel,
          scopeItems: pickedItems,
          questionCount: selectedQuestionCount,
        });
      }
    } catch (err) {
      toast({
        title: roomBuilderMode === "group" ? "تعذر إنشاء البطولة الجماعية" : "تعذر إنشاء الغرفة الخاصة",
        description: err instanceof Error ? err.message : "حاول مرة تانية",
        variant: "destructive",
      });
    } finally {
      setCreatingRoom(false);
    }
  };

  const handleSharePrivateRoomWhatsApp = () => {
    if (!activeRoom) return;
    const items =
      activeRoom.scopeItems && activeRoom.scopeItems.length > 0
        ? activeRoom.scopeItems
        : [activeRoom.scopeLabel || selectedLesson?.lesson || "مراجعة المنهج"];
    const scopeBullets = items.map((item) => `• ${item}`).join("\n");
    const qCount = activeRoom.questionCount || selectedQuestionCount || 10;
    const guestUrl = `${window.location.origin}/play/${activeRoom.roomCode}`;
    const header = activeRoom.scheduledTimeLabel
      ? `*تحدّي لايف في البرمجة والذكاء الاصطناعي — الميعاد: ${activeRoom.scheduledTimeLabel}*`
      : `*تحدّي لايف 1 ضد 1 — قدّ التحدّي؟*`;
    const msg = [
      header,
      "",
      `بتحداك نلعب قصاد بعض في نفس اللحظة على:`,
      scopeBullets,
      "",
      `- عدد الأسئلة: *${qCount} أسئلة*`,
      `- كود الغرفة: *${activeRoom.roomCode}*`,
      `- لو مش مشترك في منصة د. محمود المهدي ليك *3 تجارب مجانية*!`,
      "",
      `ادخل التحدّي دلوقتي من الرابط:`,
      guestUrl,
    ].join("\n");
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, "_blank", "noopener,noreferrer");
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(msg).catch(() => {});
    }
  };

  const handleToggleQueue = async () => {
    if (!selectedLesson || !activeSubject) return;
    try {
      if (lobby?.inQueue) {
        await studentApi("/api/learning/duels/queue/leave", { method: "POST" });
        setQueueSecondsLeft(0);
        setQueueTimedOut(false);
      } else {
        await studentApi("/api/learning/duels/queue/join", {
          method: "POST",
          body: JSON.stringify({
            subject: activeSubject,
            unit: selectedLesson.unit,
            lesson: selectedLesson.lesson,
          }),
        });
        setQueueTimedOut(false);
        setQueueSecondsLeft(60);
      }
      await loadLobby(activeSubject, selectedLesson.unit, selectedLesson.lesson);
    } catch (err) {
      toast({
        title: "تعذر تحديث قائمة الانتظار",
        description: err instanceof Error ? err.message : "حاول مرة أخرى",
        variant: "destructive",
      });
    }
  };

  const handleChallengeOpponent = async (opponentId: number, lessonOverride?: DuelLessonCard | null) => {
    const targetLesson = lessonOverride || selectedLesson || nextActiveLesson;
    if (!targetLesson || !activeSubject) return;
    const existingInvite = outgoingChallenges.find((c) => c.opponentId === opponentId);
    if (existingInvite) {
      toast({
        title: "دعوتك وصلت بالفعل!",
        description: `مستنيين ${existingInvite.opponentName.split(" ")[0]} يقبل التحدي عشان تبدأوا فورًا.`,
      });
      return;
    }
    setChallengingId(opponentId);
    try {
      const res = await studentApi<{
        duelId: number;
        status: string;
        autoStarted: boolean;
        alreadyPending?: boolean;
        opponentName?: string;
        lesson?: string;
        expiresAt?: string | null;
      }>("/api/learning/duels/challenge", {
        method: "POST",
        body: JSON.stringify({
          subject: activeSubject,
          unit: targetLesson.unit,
          lesson: targetLesson.lesson,
          opponentId,
          questionCount: selectedQuestionCount,
          questionFilter: selectedQuestionFilter,
        }),
      });
      if (res.autoStarted || res.status === "active") {
        setOutgoingChallenges([]);
        await loadDuel(res.duelId);
      } else {
        const oppName = res.opponentName || "زميلك";
        setOutgoingChallenges((prev) => {
          const filtered = prev.filter((c) => c.opponentId !== opponentId && c.duelId !== res.duelId);
          return [
            ...filtered,
            {
              duelId: res.duelId,
              opponentId,
              opponentName: oppName,
              unit: targetLesson.unit,
              lesson: res.lesson || targetLesson.lesson,
              expiresAt: res.expiresAt ?? null,
            },
          ];
        });
        toast({
          title: res.alreadyPending ? "دعوتك وصلت بالفعل!" : `تم إرسال التحدي لـ ${oppName.split(" ")[0]}`,
          description: "أول ما يضغط قبول هتبدأ المبارزة عندكم تلقائيًا بالعد التنازلي.",
        });
      }
    } catch (err) {
      toast({
        title: "تعذر بدء التحدي",
        description: err instanceof Error ? err.message : "حاول مرة أخرى",
        variant: "destructive",
      });
    } finally {
      setChallengingId(null);
    }
  };

  const handleContinueLessonCoverage = async (res: DuelResultResponse) => {
    if (!res.lessonCoverage || res.lessonCoverage.remainingQuestions <= 0 || startingFallback) return;
    if (isMistakeGateActive) {
      setMistakeGateOpen(true);
      return;
    }
    setStartingFallback("solo");
    try {
      const nextRes = await studentApi<{ duelId: number }>("/api/learning/duels/solo-trial", {
        method: "POST",
        body: JSON.stringify({
          subject: res.subject,
          unit: res.unit,
          lesson: res.lesson,
          questionCount: res.lessonCoverage.nextBatchCount,
          unseenOnly: true,
        }),
      });
      await loadDuel(nextRes.duelId);
    } catch (err) {
      toast({
        title: "تعذر بدء باقي أسئلة الدرس",
        description: err instanceof Error ? err.message : "حاول مرة تانية",
        variant: "destructive",
      });
    } finally {
      setStartingFallback(null);
    }
  };

  const handleStartSurvival = async (
    lessonOverride?: DuelLessonCard,
    scopeOverride?: { scope: "lesson" | "unit" | "all"; unit?: string; lesson?: string },
  ) => {
    if (isMistakeGateActive) {
      setMistakeGateOpen(true);
      return;
    }
    const scope = scopeOverride?.scope ?? "lesson";
    const target = lessonOverride ?? selectedLesson;
    const targetUnit = scopeOverride?.unit ?? target?.unit ?? "";
    const targetLesson = scopeOverride?.lesson ?? target?.lesson ?? "";
    if (!activeSubject || startingFallback) return;
    if (scope === "lesson" && (!targetUnit || !targetLesson)) return;
    if (scope === "unit" && !targetUnit) return;
    if (lessonOverride) setSelectedLesson(lessonOverride);
    setStartingFallback("survival");
    try {
      const res = await studentApi<{ duelId: number }>("/api/learning/duels/survival", {
        method: "POST",
        body: JSON.stringify({
          subject: activeSubject,
          scope,
          unit: scope === "all" ? "" : targetUnit,
          lesson: scope === "lesson" ? targetLesson : "",
          questionFilter: selectedQuestionFilter,
        }),
      });
      await loadDuel(res.duelId);
    } catch (err) {
      toast({
        title: "تعذر بدء تحدّي الـ 3 قلوب",
        description: err instanceof Error ? err.message : "حاول مرة أخرى",
        variant: "destructive",
      });
    } finally {
      setStartingFallback(null);
    }
  };

  const handleStartSprint60 = async (
    lessonOverride?: DuelLessonCard,
    scopeOverride?: { scope: "lesson" | "unit" | "all"; unit?: string; lesson?: string },
  ) => {
    if (isMistakeGateActive) {
      setMistakeGateOpen(true);
      return;
    }
    const scope = scopeOverride?.scope ?? "lesson";
    const target = lessonOverride ?? selectedLesson;
    const targetUnit = scopeOverride?.unit ?? target?.unit ?? "";
    const targetLesson = scopeOverride?.lesson ?? target?.lesson ?? "";
    if (!activeSubject || startingFallback) return;
    if (scope === "lesson" && (!targetUnit || !targetLesson)) return;
    if (scope === "unit" && !targetUnit) return;
    if (lessonOverride) setSelectedLesson(lessonOverride);
    setStartingFallback("sprint60");
    try {
      const res = await studentApi<{ duelId: number }>("/api/learning/duels/sprint60", {
        method: "POST",
        body: JSON.stringify({
          subject: activeSubject,
          scope,
          unit: scope === "all" ? "" : targetUnit,
          lesson: scope === "lesson" ? targetLesson : "",
          questionFilter: selectedQuestionFilter,
        }),
      });
      await loadDuel(res.duelId);
    } catch (err) {
      toast({
        title: "تعذر بدء سباق الـ 60 ثانية",
        description: err instanceof Error ? err.message : "حاول مرة أخرى",
        variant: "destructive",
      });
    } finally {
      setStartingFallback(null);
    }
  };

  const handleShareWhatsApp = (res: DuelResultResponse) => {
    const shareUrl =
      res.mode === "deferred" && res.outcome === "deferred_waiting"
        ? `${window.location.origin}/platform/duels?joinDuel=${res.id}`
        : `${window.location.origin}/platform/duels`;
    const dailyLine =
      res.mode === "daily_challenge" && res.review.length > 0
        ? `تحدّي النهارده (${res.lesson}): جبت ${res.me.correctCount}/${res.totalQuestions} في ${formatClockMMSS(res.me.totalTimeMs)}!\nجرّب نفس الأسئلة النهارده على منصة د. محمود المهدي:\n${shareUrl}`
        : null;
    const text =
      dailyLine ??
      (res.mode === "deferred" && res.outcome === "deferred_waiting"
        ? `اتحداك تغلبني في درس "${res.lesson}"! جبت ${res.me.correctCount} صح (${res.me.score} نقطة)\nادخل اقبل التحدي من هنا:\n${shareUrl}`
        : `جبت ${res.me.correctCount} إجابة صح (${res.accuracyPercent}%) في درس "${res.lesson}"\nتقدر تجيب أكتر مني؟ جرّب على منصة د. محمود المهدي:\n${shareUrl}`);
    const waUrl = `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(waUrl, "_blank", "noopener,noreferrer");
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text).catch(() => {});
    }
  };

  const handleStartMillionaire = async (
    lessonOverride?: DuelLessonCard,
    scopeOverride?: { scope: "lesson" | "unit" | "all"; unit?: string; lesson?: string },
  ) => {
    if (isMistakeGateActive) {
      setMistakeGateOpen(true);
      return;
    }
    const scope = scopeOverride?.scope ?? "lesson";
    const target = lessonOverride ?? selectedLesson;
    const targetUnit = scopeOverride?.unit ?? target?.unit ?? "";
    const targetLesson = scopeOverride?.lesson ?? target?.lesson ?? "";
    if (!activeSubject || startingFallback) return;
    if (scope === "lesson" && (!targetUnit || !targetLesson)) return;
    if (scope === "unit" && !targetUnit) return;
    if (lessonOverride) setSelectedLesson(lessonOverride);
    setStartingFallback("millionaire");
    try {
      const res = await studentApi<{ duelId: number }>("/api/learning/duels/millionaire", {
        method: "POST",
        body: JSON.stringify({
          subject: activeSubject,
          scope,
          unit: scope === "all" ? "" : targetUnit,
          lesson: scope === "lesson" ? targetLesson : "",
        }),
      });
      await loadDuel(res.duelId);
    } catch (err) {
      toast({
        title: "تعذر بدء سُلّم المليون",
        description: err instanceof Error ? err.message : "حاول مرة تانية",
        variant: "destructive",
      });
    } finally {
      setStartingFallback(null);
    }
  };

  const handleStartDefinitions = async (
    lessonOverride?: DuelLessonCard,
    scopeOverride?: { scope: "lesson" | "unit" | "all"; unit?: string; lesson?: string },
  ) => {
    if (isMistakeGateActive) {
      setMistakeGateOpen(true);
      return;
    }
    const scope = scopeOverride?.scope ?? "lesson";
    const target = lessonOverride ?? selectedLesson;
    const targetUnit = scopeOverride?.unit ?? target?.unit ?? "";
    const targetLesson = scopeOverride?.lesson ?? target?.lesson ?? "";
    if (!activeSubject || startingFallback) return;
    if (scope === "lesson" && (!targetUnit || !targetLesson)) return;
    if (scope === "unit" && !targetUnit) return;
    if (lessonOverride) setSelectedLesson(lessonOverride);
    setStartingFallback("definitions");
    try {
      const res = await studentApi<{ duelId: number }>("/api/learning/duels/definitions", {
        method: "POST",
        body: JSON.stringify({
          subject: activeSubject,
          scope,
          unit: scope === "all" ? "" : targetUnit,
          lesson: scope === "lesson" ? targetLesson : "",
          questionCount: selectedQuestionCount,
        }),
      });
      await loadDuel(res.duelId);
    } catch (err) {
      toast({
        title: "تعذر بدء لعبة التعريفات",
        description: err instanceof Error ? err.message : "حاول مرة تانية",
        variant: "destructive",
      });
    } finally {
      setStartingFallback(null);
    }
  };

  const openGameScopePicker = (game: PickableGame) => {
    if (isMistakeGateActive) {
      setMistakeGateOpen(true);
      return;
    }
    const defaultUnit = nextActiveLesson?.unit || overview?.units[0]?.unit || "";
    const defaultLesson = nextActiveLesson?.lesson || overview?.units[0]?.lessons[0]?.lesson || "";
    setScopePickerUnit(defaultUnit);
    setScopePickerLesson(defaultLesson);
    setScopePickerMode("lesson");
    setScopePickerGame(game);
  };

  const confirmGameScopeStart = () => {
    const game = scopePickerGame;
    if (!game) return;
    const chosenUnit = scopePickerUnit || overview?.units[0]?.unit || "";
    const unitObj = overview?.units.find((u) => u.unit === chosenUnit) || overview?.units[0];
    const chosenLesson = scopePickerLesson || unitObj?.lessons[0]?.lesson || "";
    setScopePickerGame(null);

    if (game === "matching_game" || game === "fill_blank") {
      if (scopePickerMode === "all") {
        setLocalGameScope("all");
      } else if (scopePickerMode === "unit") {
        setLocalGameScope({ type: "unit", unit: chosenUnit });
      } else {
        setLocalGameScope({ type: "lesson", unit: chosenUnit, lesson: chosenLesson });
      }
      setLocalGameAutoStart(true);
      setView(game);
      return;
    }

    const scopeArg = {
      scope: scopePickerMode,
      unit: chosenUnit,
      lesson: chosenLesson,
    };
    const lessonCard = unitObj?.lessons.find((l) => l.lesson === chosenLesson) || nextActiveLesson || undefined;
    if (game === "millionaire") void handleStartMillionaire(lessonCard, scopeArg);
    else if (game === "sprint60") void handleStartSprint60(lessonCard, scopeArg);
    else if (game === "survival") void handleStartSurvival(lessonCard, scopeArg);
    else if (game === "definitions") void handleStartDefinitions(lessonCard, scopeArg);
  };

  const handleStartDailyChallenge = async () => {
    if (isMistakeGateActive) {
      setMistakeGateOpen(true);
      return;
    }
    if (!activeSubject || startingFallback) return;
    setStartingFallback("daily");
    try {
      const res = await studentApi<{ duelId: number; alreadyCompleted: boolean }>(
        "/api/learning/duels/daily/start",
        {
          method: "POST",
          body: JSON.stringify({ subject: activeSubject }),
        },
      );
      if (res.alreadyCompleted) {
        await loadResult(res.duelId);
      } else {
        await loadDuel(res.duelId);
      }
    } catch (err) {
      toast({
        title: "تعذر فتح تحدّي النهارده",
        description: err instanceof Error ? err.message : "حاول مرة تانية",
        variant: "destructive",
      });
    } finally {
      setStartingFallback(null);
    }
  };

  const handleUseLifeline = async (type: "fifty_fifty" | "hint" | "skip") => {
    if (!duel || !currentQuestion || usingLifeline) return;
    if (type === "fifty_fifty" && usedFiftyFifty) return;
    if (type === "hint" && usedHint) return;
    if (type === "skip" && usedSkip) return;
    setUsingLifeline(true);
    try {
      const res = await studentApi<{
        type: string;
        eliminatedIndices?: number[];
        hintText?: string;
        currentIndex?: number;
        finished?: boolean;
      }>(`/api/learning/duels/${duel.id}/lifeline`, {
        method: "POST",
        body: JSON.stringify({ type, displayIndex: currentQuestion.displayIndex }),
      });
      if (type === "fifty_fifty") {
        setUsedFiftyFifty(true);
        setEliminatedIndices(res.eliminatedIndices ?? []);
      } else if (type === "hint") {
        setUsedHint(true);
        setActiveHintText(res.hintText ?? null);
      } else if (type === "skip") {
        setUsedSkip(true);
        setEliminatedIndices([]);
        setActiveHintText(null);
        timeoutSentKeyRef.current = null;
        setDuel((prev) =>
          prev
            ? {
                ...prev,
                me: {
                  ...prev.me,
                  currentIndex: res.currentIndex ?? prev.me.currentIndex + 1,
                  finished: Boolean(res.finished),
                },
              }
            : prev,
        );
        if (res.finished) {
          await loadResult(duel.id);
          void loadOverview(activeSubject || undefined);
        }
      }
    } catch (err) {
      toast({
        title: "تعذر استخدام وسيلة المساعدة",
        description: err instanceof Error ? err.message : "حاول مرة تانية",
        variant: "destructive",
      });
    } finally {
      setUsingLifeline(false);
    }
  };

  const handleWalkAwayMillionaire = async () => {
    if (!duel || finishingEarly) return;
    setFinishingEarly(true);
    try {
      await studentApi(`/api/learning/duels/${duel.id}/finish-early`, { method: "POST" });
      await loadResult(duel.id);
      void loadOverview(activeSubject || undefined);
    } catch {
      setFinishingEarly(false);
    }
  };

  const handleRematchOpponent = async (res: DuelResultResponse) => {
    if (isMistakeGateActive) {
      setMistakeGateOpen(true);
      return;
    }
    if (!res.opponent) return;
    try {
      const rematchRes = await studentApi<{ duelId: number; status: string }>(
        `/api/learning/duels/${res.id}/rematch`,
        { method: "POST" },
      );
      toast({
        title: "فتحنا جولة تانية بأسئلة جديدة!",
        description: `هتبدأ فورًا مع ${res.opponent.name.split(" ")[0]} بالعد التنازلي!`,
      });
      await loadDuel(rematchRes.duelId);
    } catch (err) {
      toast({
        title: "تعذر فتح جولة تانية",
        description: err instanceof Error ? err.message : "حاول مرة تانية",
        variant: "destructive",
      });
    }
  };

  const handleStartSoloTrial = async () => {
    if (!selectedLesson || !activeSubject || startingFallback) return;
    setStartingFallback("solo");
    try {
      const res = await studentApi<{ duelId: number }>("/api/learning/duels/solo-trial", {
        method: "POST",
        body: JSON.stringify({
          subject: activeSubject,
          unit: selectedLesson.unit,
          lesson: selectedLesson.lesson,
          questionCount: selectedQuestionCount,
          questionFilter: selectedQuestionFilter,
        }),
      });
      setQueueTimedOut(false);
      await loadDuel(res.duelId);
    } catch (err) {
      toast({
        title: "تعذر بدء المحاولة الفردية",
        description: err instanceof Error ? err.message : "حاول مرة أخرى",
        variant: "destructive",
      });
    } finally {
      setStartingFallback(null);
    }
  };

  const handleStartDeferred = async () => {
    if (!selectedLesson || !activeSubject || startingFallback) return;
    setStartingFallback("deferred");
    try {
      const res = await studentApi<{ duelId: number }>("/api/learning/duels/deferred", {
        method: "POST",
        body: JSON.stringify({
          subject: activeSubject,
          unit: selectedLesson.unit,
          lesson: selectedLesson.lesson,
          questionCount: selectedQuestionCount,
          questionFilter: selectedQuestionFilter,
        }),
      });
      setQueueTimedOut(false);
      await loadDuel(res.duelId);
    } catch (err) {
      toast({
        title: "تعذر إنشاء التحدي المؤجل",
        description: err instanceof Error ? err.message : "حاول مرة أخرى",
        variant: "destructive",
      });
    } finally {
      setStartingFallback(null);
    }
  };

  const handleJoinDeferred = async (duelId: number) => {
    try {
      await studentApi(`/api/learning/duels/${duelId}/join-deferred`, { method: "POST" });
      await loadDuel(duelId);
    } catch (err) {
      toast({
        title: "تعذر قبول التحدي المؤجل",
        description: err instanceof Error ? err.message : "حاول مرة أخرى",
        variant: "destructive",
      });
    }
  };

  const handleStartUnitBlitz = async (unitName: string) => {
    if (isMistakeGateActive) {
      setMistakeGateOpen(true);
      return;
    }
    if (!activeSubject || startingBlitzUnit) return;
    setStartingBlitzUnit(unitName);
    try {
      const res = await studentApi<{ duelId: number }>("/api/learning/duels/unit-blitz/start", {
        method: "POST",
        body: JSON.stringify({
          subject: activeSubject,
          unit: unitName,
        }),
      });
      await loadDuel(res.duelId);
    } catch (err) {
      toast({
        title: "تعذر بدء جولة لمّ الوحدة",
        description: err instanceof Error ? err.message : "حاول مرة أخرى",
        variant: "destructive",
      });
    } finally {
      setStartingBlitzUnit(null);
    }
  };

  const handleAcceptChallenge = async (duelId: number) => {
    if (isMistakeGateActive) {
      setMistakeGateOpen(true);
      return;
    }
    if (isActivelyInGameRef.current) {
      toast({
        title: "خلّص مبارزتك الحالية الأول",
        description: "ما ينفعش تدخل مبارزة جديدة قبل ما تخلّص اللي إنت فيها!",
      });
      return;
    }
    try {
      const acceptRes = await studentApi<{ duelId: number; status?: string }>(
        `/api/learning/duels/${duelId}/accept`,
        { method: "POST" },
      );
      setIncomingChallenge(null);
      setQueuedChallenges([]);
      if (acceptRes?.status && acceptRes.status !== "active") {
        void loadOverview(activeSubject || undefined);
        toast({
          title: "تعذر قبول التحدي",
          description: "تم إلغاء هذا التحدي بالفعل — لم يعد متاحًا.",
          variant: "destructive",
        });
        return;
      }
      await loadDuel(duelId);
    } catch (err) {
      setIncomingChallenge(null);
      void loadOverview(activeSubject || undefined);
      toast({
        title: "تعذر قبول التحدي",
        description: err instanceof Error ? err.message : "حاول مرة أخرى",
        variant: "destructive",
      });
    }
  };

  const handleDeclineChallenge = async (duelId: number) => {
    try {
      await studentApi(`/api/learning/duels/${duelId}/decline`, { method: "POST" });
      setIncomingChallenge(null);
      void loadOverview(activeSubject || undefined);
    } catch {
      setIncomingChallenge(null);
    }
  };

  const currentQuestion = useMemo(() => {
    if (!duel || duel.me.finished) return null;
    return duel.questions[duel.me.currentIndex] ?? null;
  }, [duel?.id, duel?.me.finished, duel?.me.currentIndex, duel?.questions]);

  useExamAntiCheat({
    enabled: Boolean(currentQuestion && countdownSec <= 0),
    allowInputTyping: false,
    onViolation: (kind) => {
      if (kind === "copy_attempt" || kind === "devtools_shortcut") {
        toast({
          variant: "destructive",
          title: "تنبيه حماية المنافسة",
          description: "ممنوع النسخ أو فتح أدوات المطورين أثناء اللعب المباشر.",
        });
      }
    },
  });

  const submitAnswer = async (payload: { selectedOptionIndex?: number; matchingSelection?: number[] }) => {
    if (!duel || !currentQuestion || submittingAnswer || countdownSec > 0) return;
    setSubmittingAnswer(true);
    try {
      const fb = await studentApi<DuelAnswerFeedback>(`/api/learning/duels/${duel.id}/answer`, {
        method: "POST",
        body: JSON.stringify({
          displayIndex: currentQuestion.displayIndex,
          ...payload,
        }),
      });
      setLastFeedback(fb);
      setActiveLeftIdx(null);
      setMatchingMap({});
      setEliminatedIndices([]);
      setActiveHintText(null);

      if (fb.isCorrect) {
        const nextCombo = comboCount + 1;
        setComboCount(nextCombo);
        playCorrectSound(nextCombo);
        if (duel.mode === "sprint60") {
          if ((fb.sprintSpeedBonusSec && fb.sprintSpeedBonusSec > 0) || fb.timeMs <= 8000) {
            setSprintBonusFlash(true);
            window.setTimeout(() => setSprintBonusFlash(false), 1100);
          }
          if (typeof fb.sprintRemainingMs === "number") {
            syncSprintTimers(fb.sprintRemainingMs, fb.sprintFreezeRemainingMs ?? 0);
          } else if (fb.timeMs <= 8000) {
            sprintEndsAtLocalMsRef.current += 3000;
            setSprintSecondsLeft((s) => s + 3);
          }
        }
        if (typeof fb.sprintFreezesAvailable === "number") {
          setFreezeAvailableCount(fb.sprintFreezesAvailable);
        } else if (fb.freezeEarned) {
          setFreezeAvailableCount((c) => c + 1);
        }
      } else {
        setComboCount(0);
        playWrongSound();
        if (duel.mode === "sprint60" && typeof fb.sprintRemainingMs === "number") {
          syncSprintTimers(fb.sprintRemainingMs, fb.sprintFreezeRemainingMs ?? 0);
        }
      }

      if (typeof fb.heartsLeft === "number") {
        setHeartsLeft(fb.heartsLeft);
      }

      // Brief visual feedback highlight right on the tapped option (instant in sprint60)
      if (typeof payload.selectedOptionIndex === "number" && duel.mode !== "sprint60") {
        setTappedFeedback({ index: payload.selectedOptionIndex, isCorrect: fb.isCorrect });
        await new Promise((r) => window.setTimeout(r, 150));
        setTappedFeedback(null);
      }

      setQuestionTimer({ key: `${duel.id}:${fb.currentIndex}`, sec: 0 });
      setDuel((prev) => {
        if (!prev || prev.id !== duel.id) return prev;
        return {
          ...prev,
          me: {
            ...prev.me,
            currentIndex: fb.currentIndex,
            correctCount: fb.correctCount,
            score: fb.score,
            finished: fb.finished,
          },
        };
      });

      if (fb.finished) {
        await loadResult(duel.id);
        void loadOverview(activeSubject || undefined);
      }
    } catch (err) {
      if (err instanceof StudentApiError && err.code === "DUEL_NOT_ACTIVE") {
        setDuel(null);
        setActiveDuelId(null);
        setLiveGraceEndsAtMs(null);
        setLiveGraceFinishedBy(null);
        setView("map");
        void loadOverview(activeSubjectRef.current || undefined);
      } else if (err instanceof StudentApiError && (err.status === 409 || err.code === "DUEL_GRACE_EXPIRED")) {
        void loadDuel(duel.id, { silent: true });
      }
      toast({
        title: "تعذر تسجيل الإجابة",
        description: err instanceof Error ? err.message : "حاول مرة أخرى",
        variant: "destructive",
      });
    } finally {
      setTappedFeedback(null);
      setSubmittingAnswer(false);
    }
  };

  const handleActivateSprintFreeze = async () => {
    if (!duel || duel.mode !== "sprint60" || freezeAvailableCount <= 0 || activatingFreeze) return;
    setActivatingFreeze(true);
    // Snapshot refs so we can rollback cleanly if the server rejects
    const prevFreezeEnd = sprintFreezeEndsAtLocalMsRef.current;
    const prevSprintEnd = sprintEndsAtLocalMsRef.current;
    const prevCount = freezeAvailableCount;
    const prevFreezeSec = freezeSecondsLeft;
    // Instant local optimistic freeze (+8s) so player gets 0ms delay before server confirms
    const nowLocal = Date.now();
    const curFreezeEnd = Math.max(nowLocal, prevFreezeEnd);
    sprintFreezeEndsAtLocalMsRef.current = curFreezeEnd + 8000;
    sprintEndsAtLocalMsRef.current = Math.max(prevSprintEnd, sprintFreezeEndsAtLocalMsRef.current) + 8000;
    setFreezeAvailableCount((c) => Math.max(0, c - 1));
    setFreezeSecondsLeft(Math.ceil((sprintFreezeEndsAtLocalMsRef.current - nowLocal) / 1000));
    try {
      const res = await studentApi<{
        ok: boolean;
        sprintRemainingMs: number;
        sprintFreezeRemainingMs: number;
        freezesAvailable: number;
      }>(`/api/learning/duels/${duel.id}/sprint-freeze`, {
        method: "POST",
      });
      syncSprintTimers(res.sprintRemainingMs, res.sprintFreezeRemainingMs);
      setFreezeAvailableCount(res.freezesAvailable);
    } catch (err) {
      sprintFreezeEndsAtLocalMsRef.current = prevFreezeEnd;
      sprintEndsAtLocalMsRef.current = prevSprintEnd;
      setFreezeAvailableCount(prevCount);
      setFreezeSecondsLeft(prevFreezeSec);
      toast({
        title: "تعذر تجميد الوقت",
        description: err instanceof Error ? err.message : "حاول مرة أخرى",
        variant: "destructive",
      });
    } finally {
      setActivatingFreeze(false);
    }
  };

  const handlePairRightItem = (rightIdx: number) => {
    if (activeLeftIdx === null) {
      toast({ title: "اختر عنصرًا من القائمة (أ) أولًا" });
      return;
    }
    setMatchingMap((prev) => {
      const next = { ...prev };
      for (const [k, v] of Object.entries(next)) {
        if (v === rightIdx) delete next[Number(k)];
      }
      next[activeLeftIdx] = rightIdx;
      return next;
    });
    setActiveLeftIdx(null);
  };

  const handleOpenLeaderboard = () => {
    setView("leaderboard");
    if (activeSubject) {
      void loadLeaderboard(activeSubject, leaderboardPeriod);
    }
  };

  const roomBuilderModal = roomBuilderOpen && overview ? (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs overflow-y-auto flex items-center justify-center p-2.5 sm:p-4"
      dir="rtl"
      onClick={() => setRoomBuilderOpen(false)}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-border bg-card p-4 sm:p-5 shadow-xl space-y-3 my-auto max-h-[90dvh] overflow-y-auto flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 shrink-0">
          <div>
            <h2 className="text-base font-extrabold text-foreground flex items-center gap-2">
              {roomBuilderMode === "group" ? (
                <Users className="h-5 w-5 text-violet-600" />
              ) : (
                <KeyRound className="h-5 w-5 text-[#2563EB]" />
              )}
              {roomBuilderMode === "group"
                ? "اعمل بطولة جماعية لايف (3 – 30 طالب)"
                : "اختار الوحدات أو الدروس للغرفة الخاصة"}
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              {roomBuilderMode === "group"
                ? "الكل يدخل بكود 4 أرقام، ويشوف ترتيبه بيتحرك لايف بعد كل سؤال!"
                : "تقدر تختار وحدة كاملة، أكتر من وحدة، أو دروس محددة تتنافسوا عليها"}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setRoomBuilderOpen(false)}
            aria-label="إغلاق"
            className="h-8 w-8 rounded-lg border border-border grid place-items-center text-muted-foreground hover:text-foreground shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Switcher: 1v1 vs Group Battle Royale */}
        <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-muted/60 p-1 shrink-0">
          <button
            type="button"
            onClick={() => setRoomBuilderMode("1v1")}
            className={`h-9 rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all ${
              roomBuilderMode === "1v1"
                ? "bg-[#2563EB] text-white shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Swords className="h-3.5 w-3.5" />
            تحدّي 1 ضد 1
          </button>
          <button
            type="button"
            onClick={() => setRoomBuilderMode("group")}
            className={`h-9 rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all ${
              roomBuilderMode === "group"
                ? "bg-violet-600 text-white shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            بطولة جماعية (3–30)
          </button>
        </div>

        {/* Scrollable Units & Lessons Multi-Select */}
        <div className="space-y-2.5 overflow-y-auto flex-1 min-h-[160px] max-h-[42dvh] pr-1">
          {overview.units.map((u, uIdx) => {
            const unitSelected = roomSelectedUnits.includes(u.unit);
            return (
              <div key={u.unit} className="rounded-xl border border-border/70 bg-muted/25 p-3 space-y-2">
                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span className="flex items-center gap-2 min-w-0">
                    <input
                      type="checkbox"
                      checked={unitSelected}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setRoomSelectedUnits((prev) => Array.from(new Set([...prev, u.unit])));
                          setRoomSelectedLessons((prev) => prev.filter((l) => l.unit !== u.unit));
                        } else {
                          setRoomSelectedUnits((prev) => prev.filter((x) => x !== u.unit));
                        }
                      }}
                      className="h-4 w-4 accent-[#2563EB] rounded"
                    />
                    <span className="text-xs font-extrabold text-foreground leading-snug break-words">
                      الوحدة {uIdx + 1}: {u.unit} (كل الدروس)
                    </span>
                  </span>
                  <span className="text-[11px] font-bold text-[#2563EB] shrink-0">
                    {u.totalQuestionsCount ?? u.lessons.reduce((s, l) => s + l.questionCount, 0)} سؤال
                  </span>
                </label>

                {!unitSelected && (
                  <div className="grid grid-cols-1 gap-1.5 pr-6 pt-1 border-t border-border/40">
                    {u.lessons.map((l) => {
                      const isLessonPicked = roomSelectedLessons.some(
                        (x) => x.unit === u.unit && x.lesson === l.lesson,
                      );
                      return (
                        <label
                          key={l.lesson}
                          className="flex items-center justify-between gap-2 text-xs cursor-pointer hover:text-[#2563EB]"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={isLessonPicked}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setRoomSelectedLessons((prev) => [
                                    ...prev,
                                    { unit: u.unit, lesson: l.lesson },
                                  ]);
                                } else {
                                  setRoomSelectedLessons((prev) =>
                                    prev.filter((x) => !(x.unit === u.unit && x.lesson === l.lesson)),
                                  );
                                }
                              }}
                              className="h-3.5 w-3.5 accent-[#2563EB] rounded"
                            />
                            <span className="font-semibold leading-snug break-words">{l.lesson}</span>
                          </span>
                          <span className="text-[10px] text-muted-foreground shrink-0">{l.questionCount} سؤال</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Question Count + Type inside Modal */}
        <div className="rounded-xl bg-muted/40 p-3 space-y-2 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-extrabold">عدد الأسئلة:</span>
            <div className="flex items-center gap-1.5">
              {[5, 10, 15, 20, 25].map((cnt) => (
                <button
                  key={cnt}
                  type="button"
                  onClick={() => setSelectedQuestionCount(cnt)}
                  className={`h-7 min-w-[34px] px-2 rounded-lg text-xs font-extrabold tabular-nums ${
                    selectedQuestionCount === cnt
                      ? "bg-[#2563EB] text-white"
                      : "bg-card border border-border/70 text-muted-foreground"
                  }`}
                >
                  {cnt}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-extrabold">النوع:</span>
            <div className="flex items-center gap-1.5">
              {(
                [
                  ["all", "الكل"],
                  ["mcq", "اختياري بس"],
                  ["true_false", "صح وغلط بس"],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setSelectedQuestionFilter(val)}
                  className={`h-7 px-2.5 rounded-lg text-xs font-bold ${
                    selectedQuestionFilter === val
                      ? "bg-[#2563EB] text-white"
                      : "bg-card border border-border/70 text-muted-foreground"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-border/50">
            <span className="text-xs font-extrabold flex items-center gap-1">
              <Timer className="h-3.5 w-3.5 text-violet-600" />
              وقت كل سؤال:
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {([15, 20, 25, 30, 45, 60] as const).map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setGroupPerQuestionSec(sec)}
                  className={`h-7 px-2.5 rounded-lg text-xs font-extrabold tabular-nums cursor-pointer ${
                    groupPerQuestionSec === sec
                      ? "bg-violet-600 text-white"
                      : "bg-card border border-border/70 text-muted-foreground hover:border-violet-300"
                  }`}
                >
                  {sec} ث
                </button>
              ))}
            </div>
          </div>
          {roomBuilderMode === "group" && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-border/50">
              <span className="text-xs font-extrabold flex items-center gap-1">
                <Users className="h-3.5 w-3.5 text-violet-600" />
                سعة الغرفة (عدد الطلاب):
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {([4, 8, 16, 30] as const).map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => setGroupMaxPlayers(cnt)}
                    className={`h-7 px-2.5 rounded-lg text-xs font-extrabold tabular-nums cursor-pointer ${
                      groupMaxPlayers === cnt
                        ? "bg-violet-600 text-white"
                        : "bg-card border border-border/70 text-muted-foreground hover:border-violet-300"
                    }`}
                  >
                    {cnt} طلاب
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <Button
          disabled={creatingRoom || (roomSelectedUnits.length === 0 && roomSelectedLessons.length === 0)}
          onClick={() => void handleCreateCustomScopeRoom()}
          className={`w-full h-11 rounded-xl text-white font-bold text-sm gap-2 shrink-0 ${
            roomBuilderMode === "group"
              ? "bg-violet-600 hover:bg-violet-700"
              : "bg-[#2563EB] hover:bg-[#1D4ED8]"
          }`}
        >
          {creatingRoom ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : roomBuilderMode === "group" ? (
            <Users className="h-4 w-4" />
          ) : (
            <KeyRound className="h-4 w-4" />
          )}
          {roomBuilderMode === "group" ? "افتح البطولة الجماعية وطلّع الكود (" : "اعمل الغرفة وطلّع الكود ("}
          {roomSelectedUnits.length > 0 && `${roomSelectedUnits.length} وحدة`}
          {roomSelectedUnits.length > 0 && roomSelectedLessons.length > 0 && " + "}
          {roomSelectedLessons.length > 0 && `${roomSelectedLessons.length} درس`}
          {roomSelectedUnits.length === 0 && roomSelectedLessons.length === 0 && "اختار أولًا"})
        </Button>
      </div>
    </div>
  ) : null;

  const rulesModal = rulesModalOpen ? (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs grid place-items-center p-4"
      dir="rtl"
      onClick={() => setRulesModalOpen(false)}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-border bg-card p-5 shadow-xl space-y-4 max-h-[85vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-extrabold text-foreground flex items-center gap-2">
            <HelpCircle className="h-5 w-5 text-[#2563EB]" />
            إزاي بتتحسب النقط والنجوم؟
          </h2>
          <button
            type="button"
            onClick={() => setRulesModalOpen(false)}
            aria-label="إغلاق"
            className="h-8 w-8 rounded-lg border border-border grid place-items-center text-muted-foreground hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3 text-xs leading-relaxed">
          {/* 1. Base Points */}
          <div className="rounded-xl bg-muted/50 p-3 space-y-1.5">
            <p className="font-extrabold text-foreground">1. نقط كل إجابة صح</p>
            <ul className="space-y-1 text-muted-foreground">
              <li>• <strong className="text-foreground">15 نقطة:</strong> أول مرة تحل السؤال ده صح على المنصة.</li>
              <li>• <strong className="text-foreground">10 نقط:</strong> لو بتراجع سؤال حليته صح قبل كده.</li>
              <li>• <strong className="text-foreground">مفيش خصم نقط</strong> لو غلطت — بس السؤال بيتحفظ في «ركن غلطاتي» عشان تعرف الصح وليه.</li>
            </ul>
          </div>

          {/* 2. Speed Bonus */}
          <div className="rounded-xl bg-[#EFF6FF]/70 dark:bg-[#2563EB]/10 p-3 space-y-1.5">
            <p className="font-extrabold text-[#1D4ED8] dark:text-blue-300 flex items-center gap-1.5">
              <Zap className="h-3.5 w-3.5" />
              2. بونص السرعة (لحد +5 نقط على كل سؤال)
            </p>
            <div className="grid grid-cols-2 gap-1.5 text-[11px] font-semibold text-foreground/90 pt-0.5">
              <span className="rounded-lg bg-card px-2 py-1 border border-border/60">6 ثواني أو أقل: <strong>+5 نقط</strong></span>
              <span className="rounded-lg bg-card px-2 py-1 border border-border/60">7 إلى 12 ثانية: <strong>+4 نقط</strong></span>
              <span className="rounded-lg bg-card px-2 py-1 border border-border/60">13 إلى 18 ثانية: <strong>+3 نقط</strong></span>
              <span className="rounded-lg bg-card px-2 py-1 border border-border/60">19 إلى 25 ثانية: <strong>+2 نقطتين</strong></span>
              <span className="rounded-lg bg-card px-2 py-1 border border-border/60 col-span-2">26 إلى 35 ثانية: <strong>+1 نقطة</strong> (أكتر من كده: النقط الأساسية بس)</span>
            </div>
          </div>

          {/* 3. Stars */}
          <div className="rounded-xl bg-amber-50/70 dark:bg-amber-500/10 p-3 space-y-1">
            <p className="font-extrabold text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
              <Star className="h-3.5 w-3.5 fill-current" />
              3. نجوم الدرس (3 نجوم)
            </p>
            <p className="text-muted-foreground">
              نجمة واحدة عند <strong className="text-foreground">60%+</strong> · نجمتين عند <strong className="text-foreground">80%+</strong> · 3 نجوم لما تقفّل <strong className="text-foreground">95%+</strong> (أو تحل 12+ سؤال صح في 3 قلوب / 60 ثانية).
            </p>
          </div>

          {/* 4. Champion & 1v1 */}
          <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-500/10 p-3 space-y-1">
            <p className="font-extrabold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
              <Crown className="h-3.5 w-3.5" />
              4. بطل الدرس والفوز في 1 ضد 1
            </p>
            <p className="text-muted-foreground">
              <strong className="text-foreground">بطل الدرس</strong> هو صاحب أعلى مجموع نقط في جولة واحدة على الدرس ده. وفي <strong className="text-foreground">1 ضد 1</strong> بيكسب اللي جاب إجابات صح أكتر (ولو اتعادلتم → الأسرع في الوقت).
            </p>
          </div>
        </div>

        <Button
          onClick={() => setRulesModalOpen(false)}
          className="w-full h-10 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-xs"
        >
          تمام، فهمت!
        </Button>
      </div>
    </div>
  ) : null;

  const mistakeGateModal = mistakeGateOpen ? (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs grid place-items-center p-4" dir="rtl">
      <div className="w-full max-w-md rounded-2xl border border-amber-300/70 bg-card p-5 shadow-xl space-y-4">
        <div className="flex items-start gap-3">
          <div className="h-11 w-11 rounded-xl bg-amber-100 dark:bg-amber-500/20 text-amber-600 dark:text-amber-300 grid place-items-center shrink-0">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <div className="min-w-0 space-y-1">
            <h2 className="text-base font-extrabold text-foreground">
              لازم تقفل غلطاتك في «ركن غلطاتي» الأول!
            </h2>
            <p className="text-xs text-muted-foreground leading-relaxed">
              عندك <strong className="text-foreground">{Math.max(unresolvedMistakesCount, result?.mistakesCount ?? 0)}</strong> غلطات محفوظة في ركن غلطاتي.
              راجعها واعرف الإجابة الصح وليه عشان متقعش فيها تاني في الامتحان.
            </p>
          </div>
        </div>

        <div className="space-y-2">
          <Button
            onClick={handleGoToMistakeHub}
            className="w-full h-11 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-sm gap-2"
          >
            افتح «ركن غلطاتي» وقفلها الآن
          </Button>

          {canPostponeMistakes ? (
            <Button
              variant="outline"
              onClick={handlePostponeMistakes}
              className="w-full h-10 rounded-xl font-bold text-xs gap-1.5"
            >
              <CalendarClock className="h-4 w-4 text-amber-600" />
              أجّل المراجعة ليوم تاني (مرة واحدة فقط)
            </Button>
          ) : (
            <p className="text-center text-[11px] font-bold text-rose-600 dark:text-rose-400 pt-1">
              لقد أجّلت المراجعة من قبل — لازم تقفل غلطاتك في «ركن غلطاتي» الأول قبل ما تلعب تاني.
            </p>
          )}

          <button
            type="button"
            onClick={() => setMistakeGateOpen(false)}
            className="w-full py-1.5 text-center text-xs font-semibold text-muted-foreground hover:text-foreground"
          >
            إغلاق
          </button>
        </div>
      </div>
    </div>
  ) : null;

  const incomingBanner = (
    <>
      {incomingChallenge && !isActivelyInGame && (
        <div className="rounded-2xl border border-[#2563EB]/40 bg-[#EFF6FF] dark:bg-[#2563EB]/15 p-4 flex flex-col gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-10 w-10 rounded-xl bg-[#2563EB] text-white grid place-items-center shrink-0">
              <Swords className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold truncate">
                تحدي مباشر من {incomingChallenge.challengerName}
              </p>
              <p className="text-xs text-muted-foreground leading-relaxed mt-0.5 break-words">
                {incomingChallenge.unit ? `${incomingChallenge.unit} · ` : ""}
                {incomingChallenge.lesson}
              </p>
              {queuedChallenges.length > 0 && (
                <p className="text-[11px] font-bold text-[#2563EB] mt-1">
                  + {queuedChallenges.length} تحديات تانية مستنية بعد القرار ده
                </p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              className="flex-1 bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold rounded-xl"
              onClick={() => void handleAcceptChallenge(incomingChallenge.duelId)}
            >
              اقبل التحدي وابدأ فورًا!
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="rounded-xl font-semibold"
              onClick={() => void handleDeclineChallenge(incomingChallenge.duelId)}
            >
              رفض
            </Button>
          </div>
        </div>
      )}
      {outgoingChallenges.length > 0 && (
        <div className="rounded-2xl border border-amber-300/80 dark:border-amber-500/40 bg-amber-50/90 dark:bg-amber-500/15 p-4 space-y-2.5 shadow-xs">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div className="h-10 w-10 rounded-xl bg-amber-500 text-white grid place-items-center shrink-0">
                <Loader2 className="h-5 w-5 animate-spin" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-extrabold text-foreground leading-snug">
                  {outgoingChallenges.length === 1
                    ? `دعوتك وصلت لـ ${outgoingChallenges[0].opponentName} — بانتظار قبوله...`
                    : `بعتّ تحدي لـ ${outgoingChallenges.length} طلاب — أول واحد يقبل هيبدأ معاك فورًا!`}
                </p>
                <p className="text-xs text-muted-foreground leading-relaxed mt-0.5 break-words">
                  {outgoingChallenges[0].unit ? `${outgoingChallenges[0].unit} · ` : ""}
                  {outgoingChallenges[0].lesson} · أول ما حد يضغط قبول هتبدأ الجولة تلقائيًا وتتغيّر الحالة فورًا!
                </p>
              </div>
            </div>
            <Button
              size="sm"
              variant="outline"
              className="shrink-0 rounded-xl font-bold text-xs border-amber-400/70"
              onClick={() => {
                const ids = outgoingChallenges.map((c) => c.duelId);
                setOutgoingChallenges([]);
                for (const idToCancel of ids) {
                  void handleDeclineChallenge(idToCancel);
                }
              }}
            >
              {outgoingChallenges.length === 1 ? "إلغاء الدعوة" : "إلغاء الكل"}
            </Button>
          </div>
          {outgoingChallenges.length > 1 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {outgoingChallenges.map((c) => (
                <span
                  key={c.duelId}
                  className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/60 bg-background/80 px-2.5 py-1 text-[11px] font-bold"
                >
                  <bdi>{c.opponentName.split(" ")[0]}</bdi>
                  <button
                    type="button"
                    onClick={() => {
                      setOutgoingChallenges((prev) => prev.filter((x) => x.duelId !== c.duelId));
                      void handleDeclineChallenge(c.duelId);
                    }}
                    className="text-amber-700 dark:text-amber-300 hover:text-rose-600 cursor-pointer"
                    aria-label={`إلغاء تحدي ${c.opponentName}`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );

  if (loadingOverview && !overview) {
    return (
      <div className="grid place-items-center py-20" dir="rtl">
        <div className="flex flex-col items-center gap-3 text-muted-foreground">
          <Loader2 className="h-7 w-7 animate-spin text-[#2563EB]" />
          <span className="text-sm font-semibold">بنجهزلك ساحة اللعب...</span>
        </div>
      </div>
    );
  }

  if (view === "tug_of_war") {
    return (
      <TugOfWarView
        subject={activeSubject}
        track={overview?.track === "en" ? "en" : "ar"}
        studentName={studentName}
        studentAvatar={studentAvatar}
        units={overview?.units || []}
        onBack={() => setView("map")}
        onFinished={() => void loadOverview(activeSubject || undefined)}
      />
    );
  }

  if (view === "fill_blank") {
    return (
      <FillBlankGameView
        track={overview?.track === "en" ? "en" : "ar"}
        initialScope={localGameScope}
        autoStart={localGameAutoStart}
        onBack={() => {
          setLocalGameAutoStart(false);
          setView("map");
        }}
      />
    );
  }

  if (view === "matching_game") {
    return (
      <MatchingGameView
        track={overview?.track === "en" ? "en" : "ar"}
        initialScope={localGameScope}
        autoStart={localGameAutoStart}
        onBack={() => {
          setLocalGameAutoStart(false);
          setView("map");
        }}
      />
    );
  }

  if (view === "tournaments" || isTournamentGuest) {
    return (
      <div className="space-y-3">
        {isTournamentGuest && (
          <div className="rounded-2xl border border-[#F4B740]/40 bg-[#0B1736] text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs" dir="rtl">
            <span className="font-bold text-slate-200">
              أنت مسجل حالياً كضيف في <strong className="text-[#F4B740]">البطولات المفتوحة فقط</strong> — اشترك في المنصة لفتح باقي الدروس والألعاب.
            </span>
            {onRequestUpgrade && (
              <button
                type="button"
                onClick={onRequestUpgrade}
                className="rounded-xl bg-[#F4B740] hover:bg-amber-400 text-[#0B1736] px-3 py-1 font-black text-xs cursor-pointer"
              >
                اشترك في المنصة
              </button>
            )}
          </div>
        )}
        <TournamentsView
          initialTournamentId={openTournamentId}
          onBack={() => {
            if (isTournamentGuest) return;
            setOpenTournamentId(null);
            setView("map");
          }}
        />
      </div>
    );
  }

  if (view === "achievements") {
    const solvedTotal =
      overview?.levelProgress.solvedCurriculumQuestions ??
      (overview?.units || []).reduce(
        (s, u) =>
          s +
          (u.solvedQuestionsCount ??
            u.lessons.reduce((ls, l) => ls + (l.solvedQuestionsCount || 0), 0)),
        0,
      );
    const gradeLabel =
      overview?.track === "en"
        ? "تانية بكالوريا · مدارس لغات"
        : "تانية بكالوريا · مدارس عربي";
    return (
      <AchievementWallView
        studentName={studentName}
        studentGrade={gradeLabel}
        avatarUrl={studentAvatar}
        totalPoints={overview?.profile.totalPoints || 0}
        solvedQuestions={solvedTotal}
        units={overview?.units || []}
        onBack={() => setView("map")}
      />
    );
  }

  if (view === "report") {
    return (
      <StudentLevelReportView
        subject={activeSubject}
        onBack={() => setView("map")}
        onOpenMistakes={handleGoToMistakeHub}
        onStartTargetedLesson={(unit, lesson) => {
          const matched = overview?.units
            .flatMap((u) => u.lessons)
            .find((l) => l.unit === unit && l.lesson === lesson);
          if (matched) {
            setSelectedLesson(matched);
            setView("lobby");
            void loadLobby(activeSubject, matched.unit, matched.lesson);
          } else {
            setView("map");
          }
        }}
      />
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // VIEW 0: GROUP BATTLE ROYALE / KAHOOT LIVE (3-30 PLAYERS)
  // ═══════════════════════════════════════════════════════════════════════════
  if (activeGroupDuelId !== null) {
    return (
      <GroupBattleView
        duelId={activeGroupDuelId}
        wsSignal={groupWsSignal}
        readOnlyHistory={activeGroupFromHistory}
        onSwitchDuel={(newId) => {
          setActiveGroupFromHistory(false);
          setActiveGroupDuelId(newId);
        }}
        onExit={() => {
          setActiveGroupFromHistory(false);
          setActiveGroupDuelId(null);
          void loadOverview(activeSubject || undefined);
        }}
      />
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // VIEW 3: CALM, FOCUSED ARENA (شاشة المبارزة)
  // ═══════════════════════════════════════════════════════════════════════════
  if (view === "arena" && duel) {
    const totalLeft = currentQuestion?.leftItems?.length ?? 0;
    const allMatched = totalLeft > 0 && Object.keys(matchingMap).length === totalLeft;
    const progressPct = Math.round((duel.me.currentIndex / Math.max(1, duel.totalQuestions)) * 100);

    return (
      <div className="max-w-xl mx-auto space-y-5 pb-10 relative" dir="rtl">
        {/* Synchronized 3..2..1 Live Match Start Countdown Overlay */}
        {countdownSec > 0 && duel.opponent && (
          <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm grid place-items-center p-4" dir="rtl">
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              className="w-full max-w-sm rounded-3xl bg-card border border-border p-6 text-center space-y-5 shadow-2xl"
            >
              <p className="text-xs font-extrabold text-emerald-600 dark:text-emerald-400">
                الاتنين موجودين دلوقتي — استعد!
              </p>

              <div className="flex items-center justify-center gap-5">
                <div className="flex flex-col items-center gap-1.5 min-w-0 flex-1">
                  <PlayerBadgeAvatar name={duel.me.name} avatarUrl={duel.me.avatarUrl} id={duel.me.studentId} size="lg" />
                  <span className="text-xs font-extrabold truncate max-w-[110px]">{duel.me.name.split(" ")[0]}</span>
                </div>
                <span className="text-sm font-black text-[#2563EB] bg-[#EFF6FF] dark:bg-[#2563EB]/20 px-3 py-1 rounded-full">
                  VS
                </span>
                <div className="flex flex-col items-center gap-1.5 min-w-0 flex-1">
                  <PlayerBadgeAvatar name={duel.opponent.name} avatarUrl={duel.opponent.avatarUrl} id={duel.opponent.studentId + 2} size="lg" />
                  <span className="text-xs font-extrabold truncate max-w-[110px]">{duel.opponent.name.split(" ")[0]}</span>
                </div>
              </div>

              <motion.div
                key={countdownSec}
                initial={{ scale: 0.5, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: "spring", stiffness: 360, damping: 18 }}
                className="mx-auto h-24 w-24 rounded-full bg-gradient-to-br from-[#2563EB] to-indigo-600 text-white grid place-items-center text-5xl font-black tabular-nums shadow-lg"
              >
                {countdownSec}
              </motion.div>

              <p className="text-xs font-semibold text-muted-foreground">
                التحدي هيبدأ عندكم الاتنين في نفس الثانية — استعد!
              </p>
            </motion.div>
          </div>
        )}

        {/* Clean Minimal Top Bar */}
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-bold text-muted-foreground truncate">{duel.lesson}</p>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleToggleSound}
              aria-label={soundMuted ? "تشغيل الصوت" : "كتم الصوت"}
              className="h-9 w-9 shrink-0 rounded-xl bg-card border border-border/70 grid place-items-center text-muted-foreground hover:text-foreground"
            >
              {soundMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4 text-[#2563EB]" />}
            </button>
            <button
              type="button"
              onClick={() => setView("map")}
              aria-label="خروج"
              className="h-9 w-9 shrink-0 rounded-xl bg-card border border-border/70 grid place-items-center text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Stitch Esports-Lite Unified HUD Card (Scores + Timer/Hearts + Progress) */}
        <div className="rounded-2xl border border-border/80 bg-card p-3.5 space-y-3 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            {/* Player 1 Pill */}
            <div className="flex items-center gap-2 rounded-full bg-[#EFF6FF] dark:bg-[#2563EB]/20 border border-blue-200/80 dark:border-blue-500/30 pl-3 pr-1.5 py-1 min-w-0">
              <PlayerBadgeAvatar
                name={duel.me.name}
                avatarUrl={duel.me.avatarUrl}
                id={duel.me.studentId}
                size="sm"
              />
              <div className="leading-none">
                <p className="text-[10px] font-bold text-[#1D4ED8] dark:text-blue-300">أنت</p>
                <p className="text-sm font-black text-[#2563EB] dark:text-blue-200 tabular-nums mt-0.5">
                  {duel.me.score}
                </p>
              </div>
            </div>

            {/* Center Timer Pill */}
            {duel.mode === "sprint60" ? (
              <div
                className={`shrink-0 px-3 py-1.5 rounded-full text-center transition-colors relative ${
                  freezeSecondsLeft > 0
                    ? "bg-sky-500 text-white"
                    : sprintSecondsLeft <= 10
                      ? "bg-rose-500 text-white animate-pulse"
                      : "bg-[#FFF7ED] dark:bg-orange-500/15 border border-orange-200 dark:border-orange-500/30 text-[#C2410C] dark:text-orange-300"
                }`}
              >
                <span className="text-sm font-black tabular-nums flex items-center gap-1">
                  {freezeSecondsLeft > 0 ? <Snowflake className="h-3.5 w-3.5" /> : <Timer className="h-3.5 w-3.5" />}
                  {formatClockMMSS(sprintSecondsLeft * 1000)}
                </span>
                {sprintBonusFlash && (
                  <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-emerald-500 text-white text-[10px] font-black px-2 py-0.5 shadow">
                    +3 ث!
                  </span>
                )}
              </div>
            ) : duel.mode === "live_1v1" ? (
              (() => {
                const limitSec = duel.liveQuestionTimeSec ?? 25;
                const qRem = Math.max(0, limitSec - questionElapsedSec);
                return (
                  <div
                    className={`shrink-0 px-3 py-1.5 rounded-full flex items-center gap-1 border transition-colors ${
                      qRem <= 6
                        ? "bg-rose-500 text-white border-rose-600 animate-pulse"
                        : "bg-[#FFF7ED] dark:bg-orange-500/15 border-orange-200/80 dark:border-orange-500/30 text-[#C2410C] dark:text-orange-300"
                    }`}
                    title="سقف السؤال 25 ثانية عشان التحدي يفضل سريع وحماسي"
                  >
                    <Timer className="h-3.5 w-3.5" />
                    <span className="text-xs font-black tabular-nums">{formatClockMMSS(qRem * 1000)}</span>
                  </div>
                );
              })()
            ) : (
              <div className="shrink-0 px-3 py-1.5 rounded-full bg-[#FFF7ED] dark:bg-orange-500/15 border border-orange-200/80 dark:border-orange-500/30 text-[#C2410C] dark:text-orange-300 flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" />
                <span className="text-xs font-black tabular-nums">
                  {formatClockMMSS(questionElapsedSec * 1000)}
                </span>
              </div>
            )}

            {/* Right: Opponent Pill OR Hearts OR Mode Badge */}
            {duel.opponent ? (
              <div className="flex items-center gap-2 rounded-full bg-muted/70 border border-border/70 pr-3 pl-1.5 py-1 min-w-0">
                <div className="leading-none text-left min-w-0">
                  <p className="text-[10px] font-bold text-muted-foreground truncate max-w-[64px]">
                    {duel.opponent.name.split(" ")[0]}
                  </p>
                  <p className="text-sm font-black text-foreground tabular-nums mt-0.5">
                    {duel.opponent.score}
                  </p>
                </div>
                <PlayerBadgeAvatar
                  name={duel.opponent.name}
                  avatarUrl={duel.opponent.avatarUrl}
                  id={duel.opponent.studentId + 2}
                  size="sm"
                />
              </div>
            ) : duel.mode === "survival" ? (
              <div className="flex items-center justify-end gap-1" aria-label={`متبقي ${heartsLeft} قلوب`}>
                {[0, 1, 2].map((h) => (
                  <Heart
                    key={h}
                    className={`h-5 w-5 transition-all duration-300 ${
                      h < heartsLeft
                        ? "text-rose-500 fill-rose-500 scale-100"
                        : "text-muted-foreground/30 scale-90"
                    }`}
                  />
                ))}
              </div>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#EFF6FF] dark:bg-[#2563EB]/15 text-[#2563EB] dark:text-blue-300 px-3 py-1.5 text-[11px] font-extrabold shrink-0">
                {duel.mode === "unit_blitz"
                  ? "لمّ الوحدة"
                  : duel.mode === "sprint60"
                    ? "سباق 60 ث"
                    : duel.mode === "millionaire"
                      ? "سُلّم المليون"
                      : duel.mode === "definitions"
                        ? "التعريفات"
                        : duel.mode === "daily_challenge"
                          ? "تحدّي اليوم"
                          : duel.mode === "solo_trial"
                            ? "3 نجوم"
                            : "تحدّي"}
              </span>
            )}
          </div>

          {/* Progress Meta & Bar */}
          <div className="space-y-1.5 pt-1 border-t border-border/50">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="text-foreground tabular-nums">
                سؤال {Math.min(duel.me.currentIndex + 1, duel.totalQuestions)} من {duel.totalQuestions}
              </span>
              {currentQuestion && (
                <span className="rounded-full bg-[#EFF6FF] dark:bg-[#2563EB]/15 text-[#1D4ED8] dark:text-blue-300 px-2.5 py-0.5 text-[10px] font-extrabold">
                  {currentQuestion.questionType === "mcq"
                    ? "اختيار من متعدد"
                    : currentQuestion.questionType === "true_false"
                      ? "صح أو خطأ"
                      : "توصيل"}
                </span>
              )}
            </div>
            <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
              <div
                className="h-full rounded-full bg-[#2563EB] transition-all duration-300"
                style={{ width: `${Math.max(5, progressPct)}%` }}
              />
            </div>

            {/* Live 1v1 Opponent Progress Strip + 40s Decisive Countdown Urgent Alert */}
            {duel.mode === "live_1v1" && duel.opponent && (
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between text-[11px] font-bold text-muted-foreground">
                  <span className="truncate">
                    تقدّم {duel.opponent.name.split(" ")[0]}: سؤال{" "}
                    {Math.min(duel.opponent.currentIndex, duel.totalQuestions)} من {duel.totalQuestions}
                  </span>
                  <span className="tabular-nums">{duel.opponent.score} نقطة</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                  <div
                    className="h-full rounded-full bg-amber-500 transition-all duration-300"
                    style={{
                      width: `${Math.max(
                        4,
                        duel.totalQuestions > 0
                          ? Math.round((Math.min(duel.opponent.currentIndex, duel.totalQuestions) / duel.totalQuestions) * 100)
                          : 0,
                      )}%`,
                    }}
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {duel.mode === "live_1v1" && graceSecondsLeft !== null && !duel.me.finished && (
          <div className="rounded-2xl border-2 border-rose-400 bg-rose-50 dark:bg-rose-500/15 px-4 py-2.5 flex items-center justify-between gap-2 animate-pulse">
            <span className="text-xs font-black text-rose-700 dark:text-rose-200 flex items-center gap-1.5">
              <Zap className="h-4 w-4 text-rose-600 shrink-0" />
              {liveGraceFinishedBy ? `${liveGraceFinishedBy.split(" ")[0]} خلّص قبلك!` : "صاحبك خلّص الجولة!"} أسرع قبل ما النتيجة تتحسم أوتوماتيك!
            </span>
            <span className="shrink-0 rounded-full bg-rose-600 text-white px-2.5 py-0.5 text-xs font-black tabular-nums">
              {graceSecondsLeft} ث
            </span>
          </div>
        )}

        {/* Live Combo Streak Pill */}
        {(() => {
          const combo = getComboBadge(comboCount);
          if (!combo) return null;
          return (
            <div className="flex justify-center">
              <span className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1 text-xs font-extrabold shadow-sm ${combo.tone}`}>
                {combo.label}
              </span>
            </div>
          );
        })()}

        {/* Millionaire Ladder + 3 Lifelines Bar */}
        {duel.mode === "millionaire" && (
          <div className="rounded-2xl border border-amber-200/80 dark:border-amber-500/30 bg-amber-50/50 dark:bg-amber-500/10 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2 text-xs font-bold">
              <span className="flex items-center gap-1.5 text-amber-700 dark:text-amber-300">
                <Award className="h-4 w-4" />
                الخطوة {Math.min(duel.me.currentIndex + 1, duel.totalQuestions)} من {duel.totalQuestions}
              </span>
              {duel.me.correctCount >= 1 && (
                <button
                  type="button"
                  disabled={finishingEarly}
                  onClick={() => void handleWalkAwayMillionaire()}
                  className="rounded-lg border border-amber-300 dark:border-amber-500/40 bg-card px-2.5 py-1 text-[11px] font-bold text-foreground hover:bg-muted"
                >
                  انسحب بنقاطك ({duel.me.score})
                </button>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={usedFiftyFifty || usingLifeline || currentQuestion?.questionType !== "mcq"}
                onClick={() => void handleUseLifeline("fifty_fifty")}
                className="rounded-xl text-xs font-bold gap-1.5 h-9"
              >
                <Scissors className="h-3.5 w-3.5 text-[#2563EB]" />
                حذف إجابتين
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={usedHint || usingLifeline}
                onClick={() => void handleUseLifeline("hint")}
                className="rounded-xl text-xs font-bold gap-1.5 h-9"
              >
                <Lightbulb className="h-3.5 w-3.5 text-amber-500" />
                تلميح
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={usedSkip || usingLifeline}
                onClick={() => void handleUseLifeline("skip")}
                className="rounded-xl text-xs font-bold gap-1.5 h-9"
              >
                <SkipForward className="h-3.5 w-3.5 text-emerald-600" />
                تخطي السؤال
              </Button>
            </div>
            {activeHintText && (
              <div
                dir={isEnglishText(activeHintText) ? "ltr" : "rtl"}
                className={`rounded-xl bg-card border border-[#2563EB]/25 p-2.5 text-xs font-semibold text-foreground flex items-start gap-2 ${
                  isEnglishText(activeHintText) ? "text-left" : "text-right"
                }`}
              >
                <Lightbulb className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />
                <span className="leading-relaxed">{activeHintText}</span>
              </div>
            )}
          </div>
        )}

        {/* Sprint 60s Freeze Power-Up Button (Unlocked every 5 correct in a row, synced server-side) */}
        {duel.mode === "sprint60" && (freezeAvailableCount > 0 || freezeSecondsLeft > 0) && (
          <div className="flex flex-wrap items-center justify-center gap-2">
            {freezeSecondsLeft > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 text-white px-4 py-1.5 text-xs font-extrabold shadow-xs">
                <Snowflake className="h-3.5 w-3.5 animate-spin" />
                الوقت متجمّد ({freezeSecondsLeft} ث)
              </span>
            )}
            {freezeAvailableCount > 0 && (
              <Button
                size="sm"
                disabled={activatingFreeze}
                onClick={() => void handleActivateSprintFreeze()}
                className="rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs gap-1.5 h-9 cursor-pointer"
              >
                <Snowflake className="h-4 w-4" />
                {freezeSecondsLeft > 0 ? "مدّ التجميد +8 ثواني" : "جمّد الوقت 8 ثواني"}
                {freezeAvailableCount > 1 ? ` (متاح ×${freezeAvailableCount})` : " (مكافأة 5 صح ورا بعض)"}
              </Button>
            )}
          </div>
        )}

        {/* Replay Notice when all unique questions in this lesson are already mastered */}
        {(() => {
          const playingCard = overview?.units
            .flatMap((u) => u.lessons)
            .find((l) => l.unit === duel.unit && l.lesson === duel.lesson);
          const isFullyMasteredReplay = Boolean(
            playingCard &&
              playingCard.questionCount > 0 &&
              (playingCard.remainingQuestionsCount ?? 1) === 0,
          );
          if (!isFullyMasteredReplay) return null;
          return (
            <div className="rounded-xl border border-amber-300/80 dark:border-amber-500/40 bg-amber-50/90 dark:bg-amber-500/10 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-amber-800 dark:text-amber-200 flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>أنت بتعيد أسئلة جاوبتها صح قبل كده — تقدر تكمّل للمراجعة أو تنتقل لدرس وتحدي جديد.</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  setView("map");
                  void loadOverview(activeSubject || undefined);
                }}
                className="shrink-0 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 px-2.5 py-1 font-extrabold text-amber-900 dark:text-amber-100 cursor-pointer"
              >
                اختر درس تاني
              </button>
            </div>
          );
        })()}

        {/* Reserved Feedback Slot — prevents layout shift / sudden scroll jump when answering */}
        <div className="min-h-[44px] flex items-center">
          {lastFeedback && (
            <div
              className={`w-full rounded-xl px-4 py-2.5 text-xs font-bold flex flex-wrap items-center justify-between gap-2 ${
                lastFeedback.isCorrect
                  ? "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                  : "bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300"
              }`}
            >
              <span className="flex items-center gap-2">
                {lastFeedback.isCorrect ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                ) : (
                  <XCircle className="h-4 w-4 shrink-0" />
                )}
                {lastFeedback.isCorrect
                  ? lastFeedback.heartRecovered
                    ? `عاش! 5 إجابات صح ورا بعض — رجعلك قلب تاني (+${lastFeedback.pointsAwarded} نقطة)`
                    : duel.mode === "sprint60" && lastFeedback.timeMs <= 8000
                      ? `عاش! إجابة سريعة (+${lastFeedback.pointsAwarded} نقطة · +3 ثواني)`
                      : `عاش! إجابة صح (+${lastFeedback.pointsAwarded} نقطة)`
                  : duel.mode === "survival"
                    ? `مش صح — متبقي لك ${lastFeedback.heartsLeft ?? heartsLeft} قلوب`
                    : "مش صح — هتظهر لك بالشرح في النهاية"}
              </span>
              {lastFeedback.isCorrect && (lastFeedback.answeredBefore ?? !lastFeedback.isFirstTimeCorrect) && (
                <span className="shrink-0 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[10.5px] font-extrabold text-amber-700 dark:text-amber-300 border border-amber-500/30">
                  جاوبت السؤال قبل كده
                </span>
              )}
            </div>
          )}
        </div>

        {/* Question Card + Generous Spacing (Auto RTL/LTR for Arabic & Languages) */}
        {loadingDuel || !currentQuestion ? (
          <div className="rounded-2xl border border-border/70 bg-card p-12 grid place-items-center">
            <Loader2 className="h-7 w-7 animate-spin text-[#2563EB]" />
          </div>
        ) : (() => {
          const isQuestionEn = duel.track === "en" || isEnglishText(currentQuestion.prompt);
          const qDir = isQuestionEn ? "ltr" : "rtl";
          const qAlign = isQuestionEn ? "text-left" : "text-right";
          const optionLetters = isQuestionEn ? ENGLISH_OPTION_LETTERS : ARABIC_OPTION_LETTERS;

          return (
            <motion.div
              key={`${duel.id}-q-${currentQuestion.displayIndex}`}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.12, ease: "easeOut" }}
              className="space-y-4"
            >
              <div
                dir={qDir}
                className={`rounded-2xl border border-border/70 bg-card p-5 sm:p-6 space-y-3.5 shadow-sm ${qAlign}`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-muted-foreground border-b border-border/50 pb-2.5">
                  <span className="inline-flex items-center gap-1.5 text-[#2563EB]">
                    {isQuestionEn
                      ? `Question ${Math.min(duel.me.currentIndex + 1, duel.totalQuestions)} of ${duel.totalQuestions}`
                      : `السؤال ${Math.min(duel.me.currentIndex + 1, duel.totalQuestions)} من ${duel.totalQuestions}`}
                  </span>
                  <span className="rounded-full bg-muted px-2.5 py-0.5">
                    {currentQuestion.questionType === "mcq"
                      ? isQuestionEn
                        ? "Multiple Choice"
                        : "اختيار من متعدد"
                      : currentQuestion.questionType === "true_false"
                        ? isQuestionEn
                          ? "True / False"
                          : "صح أو خطأ"
                        : isQuestionEn
                          ? "Matching"
                          : "توصيل"}
                  </span>
                </div>
                <FormattedDuelPrompt text={currentQuestion.prompt} isEn={isQuestionEn} className={qAlign} />
                {currentQuestion.imageUrl && (
                  <img
                    src={currentQuestion.imageUrl}
                    alt={isQuestionEn ? "Question illustration" : "صورة السؤال"}
                    className="w-full max-h-56 object-contain rounded-xl border border-border/70 bg-muted/30"
                  />
                )}
              </div>

              {/* MCQ Options — Properly Aligned (LTR A/B/C/D for English, RTL أ/ب/ج/د for Arabic) */}
              {currentQuestion.questionType === "mcq" && (
                <div className="space-y-3" dir={qDir}>
                  {(currentQuestion.options ?? []).map((opt, idx) => {
                    const isEliminated = eliminatedIndices.includes(idx);
                    const isTapped = tappedFeedback?.index === idx;
                    const tappedCls = isTapped
                      ? tappedFeedback.isCorrect
                        ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-200 ring-2 ring-emerald-500/30"
                        : "border-rose-400 bg-rose-50 dark:bg-rose-500/20 text-rose-800 dark:text-rose-200 ring-2 ring-rose-400/30"
                      : "";
                    return (
                      <button
                        key={`${currentQuestion.displayIndex}-${idx}`}
                        type="button"
                        disabled={submittingAnswer || isEliminated}
                        onClick={(e) => {
                          if (!isTrustedUserEvent(e)) return;
                          void submitAnswer({ selectedOptionIndex: idx });
                        }}
                        className={`w-full min-h-[56px] ${qAlign} rounded-2xl border transition-all duration-200 px-4 py-3.5 font-semibold text-sm sm:text-[15px] flex items-center gap-3.5 ${
                          isTapped
                            ? tappedCls
                            : isEliminated
                              ? "border-border/40 bg-muted/40 text-muted-foreground/40 line-through opacity-45 cursor-not-allowed"
                              : "border-border bg-card hover:border-[#2563EB] hover:bg-[#EFF6FF]/50 dark:hover:bg-[#2563EB]/10 active:scale-[0.99] disabled:opacity-50"
                        }`}
                      >
                        <span
                          className={`h-8 w-8 shrink-0 rounded-xl grid place-items-center text-xs font-extrabold ${
                            isTapped
                              ? tappedFeedback.isCorrect
                                ? "bg-emerald-600 text-white"
                                : "bg-rose-500 text-white"
                              : "bg-muted text-foreground"
                          }`}
                        >
                          {optionLetters[idx] ?? idx + 1}
                        </span>
                        <FormattedDuelOption text={opt} isEn={isQuestionEn} />
                      </button>
                    );
                  })}
                </div>
              )}

              {/* True / False Options — Strictly Colored by Text */}
              {currentQuestion.questionType === "true_false" && (
                <div className="grid grid-cols-2 gap-3.5" dir={qDir}>
                  {(currentQuestion.options ?? []).map((opt, idx) => {
                    const norm = String(opt || "").trim().toLowerCase();
                    const isTrueOpt =
                      norm === "صح" ||
                      norm === "صواب" ||
                      norm === "true" ||
                      norm.startsWith("صح") ||
                      norm.startsWith("صواب") ||
                      norm.startsWith("true");
                    const isFalseOpt =
                      norm === "خطأ" ||
                      norm === "غلط" ||
                      norm === "false" ||
                      norm.startsWith("خطأ") ||
                      norm.startsWith("غلط") ||
                      norm.startsWith("false");
                    return (
                      <button
                        key={`${currentQuestion.displayIndex}-${idx}`}
                        type="button"
                        disabled={submittingAnswer}
                        onClick={(e) => {
                          if (!isTrustedUserEvent(e)) return;
                          void submitAnswer({ selectedOptionIndex: idx });
                        }}
                        className={`min-h-[60px] rounded-2xl border-2 px-4 py-4 font-bold text-base transition-all active:scale-[0.98] disabled:opacity-50 ${
                          isTrueOpt
                            ? "border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/60 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:border-emerald-500"
                            : isFalseOpt
                              ? "border-rose-200 dark:border-rose-500/30 bg-rose-50/60 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 hover:border-rose-500"
                              : "border-border bg-card text-foreground hover:border-[#2563EB]"
                        }`}
                      >
                        <BidiStatement text={opt} />
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Matching Interactive UI — Auto RTL/LTR */}
              {currentQuestion.questionType === "matching" && (
                <div className="rounded-2xl border border-border/70 bg-card p-4 space-y-4" dir={qDir}>
                  <p className={`text-xs text-muted-foreground font-semibold ${qAlign}`}>
                    {isQuestionEn
                      ? "Tap an item from Column A, then match it with Column B:"
                      : "اضغط على عنصر من القائمة (أ) ثم اختر ما يناسبه في القائمة (ب):"}
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-2.5">
                      <div className={`text-xs font-bold text-[#2563EB] px-1 ${qAlign}`}>
                        {isQuestionEn ? "Column A" : "القائمة (أ)"}
                      </div>
                      {(currentQuestion.leftItems ?? []).map((leftText, lIdx) => {
                        const pairedRight = matchingMap[lIdx];
                        const isSelected = activeLeftIdx === lIdx;
                        const colorCls =
                          pairedRight !== undefined
                            ? MATCH_PAIR_COLORS[lIdx % MATCH_PAIR_COLORS.length]
                            : isSelected
                              ? "border-[#2563EB] bg-[#EFF6FF] dark:bg-[#2563EB]/15"
                              : "border-border bg-background";
                        return (
                          <button
                            key={lIdx}
                            type="button"
                            onClick={() => setActiveLeftIdx(isSelected ? null : lIdx)}
                            className={`w-full ${qAlign} rounded-xl border-2 p-3 text-xs sm:text-sm font-semibold transition-all min-h-[54px] flex items-center justify-between gap-2 ${colorCls}`}
                          >
                            <span className="leading-snug whitespace-normal break-words">{leftText}</span>
                            <span className="shrink-0 h-5 w-5 rounded-full bg-black/15 grid place-items-center text-[11px] font-bold">
                              {lIdx + 1}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="space-y-2.5">
                      <div className={`text-xs font-bold text-muted-foreground px-1 ${qAlign}`}>
                        {isQuestionEn ? "Column B" : "القائمة (ب)"}
                      </div>
                      {(currentQuestion.rightItems ?? []).map((rightText, rIdx) => {
                        const matchedLeftEntry = Object.entries(matchingMap).find(
                          ([, v]) => v === rIdx,
                        );
                        const matchedLeftIdx = matchedLeftEntry ? Number(matchedLeftEntry[0]) : null;
                        const colorCls =
                          matchedLeftIdx !== null
                            ? MATCH_PAIR_COLORS[matchedLeftIdx % MATCH_PAIR_COLORS.length]
                            : activeLeftIdx !== null
                              ? "border-dashed border-[#2563EB]/60 bg-[#EFF6FF]/40 dark:bg-[#2563EB]/10"
                              : "border-border bg-background";
                        return (
                          <button
                            key={rIdx}
                            type="button"
                            onClick={() => handlePairRightItem(rIdx)}
                            className={`w-full ${qAlign} rounded-xl border-2 p-3 text-xs sm:text-sm font-semibold transition-all min-h-[54px] flex items-center justify-between gap-2 ${colorCls}`}
                          >
                            <span className="leading-snug whitespace-normal break-words">{rightText}</span>
                            {matchedLeftIdx !== null && (
                              <span className="shrink-0 h-5 w-5 rounded-full bg-black/20 grid place-items-center text-[11px] font-bold">
                                {matchedLeftIdx + 1}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <Button
                    className="w-full h-12 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold gap-2"
                    disabled={!allMatched || submittingAnswer}
                    onClick={() => {
                      const arr = Array.from({ length: totalLeft }, (_, i) => matchingMap[i]);
                      void submitAnswer({ matchingSelection: arr });
                    }}
                  >
                    {submittingAnswer ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Link2 className="h-4 w-4" />
                    )}
                    {isQuestionEn
                      ? `Confirm Matches (${Object.keys(matchingMap).length} / ${totalLeft})`
                      : `تأكيد التوصيل (${Object.keys(matchingMap).length} / ${totalLeft})`}
                  </Button>
                </div>
              )}
            </motion.div>
          );
        })()}
      </div>
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // VIEW 4: RESULT & MISTAKE REVIEW (النتيجة ومراجعة الأخطاء)
  // ═══════════════════════════════════════════════════════════════════════════
  if (view === "result" && result) {
    const isWin = result.outcome === "win";
    const isLoss = result.outcome === "loss";
    const isWaiting = result.outcome === "waiting_opponent";
    const isDeferredWaiting = result.outcome === "deferred_waiting";
    const mistakesOnly = result.review.filter((r) => !r.isCorrect);

    return (
      <div className="max-w-xl mx-auto space-y-5 pb-10" dir="rtl">
        {/* Clean Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-lg font-extrabold">نتيجة الجولة</h1>
            <p className="text-xs text-muted-foreground truncate mt-0.5">{result.lesson}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              setView("map");
              void loadOverview(activeSubject || undefined);
            }}
            className="h-9 w-9 shrink-0 rounded-xl bg-card border border-border/70 grid place-items-center text-muted-foreground hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Hero Outcome Card — Always Warm & Encouraging (Never Gloomy) */}
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ type: "spring", stiffness: 320, damping: 24 }}
          className={`rounded-2xl p-5 text-white space-y-4 shadow-md ${
            isWin
              ? "bg-gradient-to-bl from-[#2563EB] to-[#1D4ED8]"
              : isLoss
                ? "bg-gradient-to-bl from-indigo-600 to-blue-700"
                : "bg-gradient-to-bl from-amber-500 to-amber-600"
          }`}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="h-11 w-11 rounded-xl bg-white/15 grid place-items-center shrink-0">
                {isWin ? (
                  <Trophy className="h-6 w-6 text-amber-300" />
                ) : isLoss ? (
                  result.opponent ? (
                    <Swords className="h-5 w-5 text-white" />
                  ) : result.mode === "survival" ? (
                    <Heart className="h-5 w-5 text-rose-300" />
                  ) : (
                    <Sparkles className="h-5 w-5 text-amber-200" />
                  )
                ) : (
                  <Clock className="h-5 w-5 text-white" />
                )}
              </div>
              <div>
                <h2 className="text-lg font-extrabold">
                  {result.mode === "unit_blitz"
                    ? "خلصت جولة لمّ الوحدة!"
                    : result.mode === "millionaire"
                      ? result.me.correctCount >= result.totalQuestions
                        ? "مبروك! وصلت لقمة سُلّم المليون"
                        : isWin
                          ? "شغل عالي جدًا في سُلّم المليون"
                          : "محاولة حلوة — جرّب تطلع أعلى!"
                      : result.mode === "daily_challenge"
                        ? "خلصت تحدّي النهارده!"
                        : result.mode === "definitions"
                          ? isWin
                            ? "مظبّط التعريفات صح!"
                            : "قرّبت تقفّل التعريفات — جرّب تاني"
                          : result.mode === "survival"
                            ? isWin
                              ? "أداء جامد في تحدّي الـ 3 قلوب"
                              : "انتهت القلوب — جرّب تكسر رقمك!"
                            : result.mode === "sprint60"
                              ? isWin
                                ? "سرعة ممتازة في سباق الـ 60 ثانية"
                                : "انتهى الوقت — جرّب أسرع المرة الجاية!"
                              : isWin
                                ? result.mode === "solo_trial"
                                  ? "ممتاز! عدّيت تحدّي الدرس"
                                  : "مبروك، كسبت الجولة!"
                                : isLoss
                                  ? "محاولة حلوة، جرّب تاني!"
                                  : isDeferredWaiting
                                    ? "التحدي جاهز — ابعته لصاحبك!"
                                    : isWaiting
                                      ? "في انتظار خصمك يخلّص..."
                                      : "تعادل"}
                </h2>
                <p className="text-xs text-white/85 mt-0.5">
                  {result.unitBlitzEvaluation
                    ? result.unitBlitzEvaluation.tierLabel
                    : isDeferredWaiting
                      ? "أول ما صاحبك يخلّص هيبعتلك إشعار بالنتيجة!"
                      : `كسبت ${result.me.score} نقطة!`}
                </p>
              </div>
            </div>
            <span className="rounded-xl bg-white text-[#1D4ED8] px-3 py-1.5 text-sm font-extrabold shrink-0">
              +{result.me.score} نقطة
            </span>
          </div>

          <div className="grid grid-cols-3 items-center text-center pt-1">
            <div>
              <p className="text-xs text-white/80">{result.opponent ? "أنت" : "إجاباتك الصح"}</p>
              <p className="text-3xl font-extrabold tabular-nums mt-0.5">{result.me.correctCount}</p>
              <p className="text-xs text-white/80 mt-0.5">{formatClockMMSS(result.me.totalTimeMs)}</p>
            </div>
            <div className="text-xl font-bold text-white/40">{result.opponent ? "—" : "/"}</div>
            <div>
              <p className="text-xs text-white/80 truncate">
                {result.opponent
                  ? result.opponent.name.split(" ")[0]
                  : result.mode === "survival" || result.mode === "sprint60"
                    ? "أسئلة جاوبتها"
                    : "من أصل"}
              </p>
              <p className="text-3xl font-extrabold tabular-nums mt-0.5">
                {result.opponent
                  ? result.opponent.finished
                    ? result.opponent.correctCount
                    : "…"
                  : result.mode === "survival" || result.mode === "sprint60"
                    ? result.review.length
                    : result.totalQuestions}
              </p>
              <p className="text-xs text-white/80 mt-0.5">
                {result.opponent
                  ? result.opponent.finished
                    ? formatClockMMSS(result.opponent.totalTimeMs)
                    : "لسه بيلعب"
                  : "سؤال"}
              </p>
            </div>
          </div>

          {/* Daily Challenge 5-Square Visual Summary */}
          {result.mode === "daily_challenge" && result.review.length > 0 && (
            <div className="flex items-center justify-center gap-2 pt-1">
              {result.review.map((item) => (
                <span
                  key={item.displayIndex}
                  className={`h-8 w-8 rounded-lg grid place-items-center text-xs font-extrabold ${
                    item.isCorrect
                      ? "bg-emerald-400 text-emerald-950"
                      : "bg-rose-400/90 text-white"
                  }`}
                >
                  {item.isCorrect ? <Check className="h-4 w-4 stroke-[3]" /> : <X className="h-4 w-4 stroke-[3]" />}
                </span>
              ))}
            </div>
          )}

          {/* Earned Stars Showcase */}
          {(() => {
            const earnedStars =
              result.mode === "survival" || result.mode === "sprint60"
                ? result.me.correctCount >= 12
                  ? 3
                  : result.me.correctCount >= 8
                    ? 2
                    : result.me.correctCount >= 5
                      ? 1
                      : 0
                : result.accuracyPercent >= 95
                  ? 3
                  : result.accuracyPercent >= 80
                    ? 2
                    : result.accuracyPercent >= 60
                      ? 1
                      : 0;
            return (
              <div className="flex items-center justify-center gap-2 pt-1">
                {[1, 2, 3].map((s) => (
                  <Star
                    key={s}
                    className={`h-7 w-7 transition-all ${
                      s <= earnedStars
                        ? "text-amber-300 fill-amber-300 drop-shadow"
                        : "text-white/25"
                    }`}
                  />
                ))}
              </div>
            );
          })()}

          {/* Positive Personal Takeaway — Ensures Every Student Leaves Feeling Motivated */}
          {(() => {
            let takeaway = "شغل حلو جدًا! كل جولة بتقرّبك من التقفيل.";
            if (result.accuracyPercent === 100 && result.me.correctCount > 0) {
              takeaway = "ممتاز! قفّلت كل الأسئلة صح 100% — عاش!";
            } else if (selectedLesson && selectedLesson.bestScore > 0 && result.me.score > selectedLesson.bestScore) {
              takeaway = "رقم قياسي جديد ليك في الدرس ده — مستواك بيعلى!";
            } else if (result.mistakesCount > 0) {
              takeaway = `كويس إنك اكتشفت ${result.mistakesCount} ${result.mistakesCount === 1 ? "نقطة" : "نقط"} قبل الامتحان — كده كسبت!`;
            } else if (result.fastestAnswerMs > 0 && result.fastestAnswerMs <= 5000) {
              takeaway = `أسرع إجابة ليك كانت في ${(result.fastestAnswerMs / 1000).toFixed(1)} ثانية — سرعة ممتازة!`;
            }
            return (
              <div className="rounded-xl bg-white/15 px-3.5 py-2 text-center text-xs font-bold text-white">
                {takeaway}
              </div>
            );
          })()}

          {result.unlockedNextLesson && (
            <div className="rounded-xl bg-emerald-500/25 border border-emerald-300/40 px-3 py-2 text-center text-xs font-bold flex items-center justify-center gap-1.5">
              <Unlock className="h-4 w-4 text-emerald-200" />
              ممتاز! سجّلت إنجاز جديد في هذا الدرس
            </div>
          )}
        </motion.div>

        {/* Stitch Head-to-Head Scoreboard Card (for 1v1 Matches) + Anti-Boredom Live Tracker */}
        {result.opponent && (
          <div className="rounded-2xl border border-border/80 bg-card p-4 space-y-3 shadow-xs">
            {isWaiting && (
              <div className="rounded-xl border border-blue-200/80 dark:border-blue-500/30 bg-[#EFF6FF]/80 dark:bg-blue-500/10 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-black text-[#1D4ED8] dark:text-blue-300 flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                    تقدّم {result.opponent.name.split(" ")[0]} لايف: سؤال{" "}
                    {Math.min(result.opponent.currentIndex ?? 0, result.totalQuestions)} من {result.totalQuestions} (
                    {result.opponent.score} نقطة)
                  </span>
                  {graceSecondsLeft !== null && (
                    <span className="rounded-full bg-amber-500 text-white px-2.5 py-0.5 text-[11px] font-black tabular-nums">
                      حسم النتيجة أوتوماتيك خلال {graceSecondsLeft} ث
                    </span>
                  )}
                </div>
                <div className="h-2 w-full rounded-full bg-blue-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-l from-amber-500 to-[#2563EB] transition-all duration-300"
                    style={{
                      width: `${Math.max(
                        6,
                        result.totalQuestions > 0
                          ? Math.round(
                              (Math.min(result.opponent.currentIndex ?? 0, result.totalQuestions) /
                                result.totalQuestions) *
                                100,
                            )
                          : 0,
                      )}%`,
                    }}
                  />
                </div>
                <p className="text-[11px] font-semibold text-muted-foreground">
                  ما تستناش على الفاضي! راجع إجاباتك الصح وغلطاتك تحت 👇 وأول ما يخلّص (أو العداد يخلص) الكأس هيظهر هنا فوراً!
                </p>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div
                className={`rounded-2xl p-3.5 text-center space-y-1.5 ${
                  isWin
                    ? "bg-[#EFF6FF] dark:bg-[#2563EB]/15 border-2 border-[#2563EB]"
                    : "bg-muted/40 border border-border/70"
                }`}
              >
                <div className="flex justify-center">
                  <PlayerBadgeAvatar name={result.me.name} avatarUrl={result.me.avatarUrl} id={result.me.studentId} size="sm" />
                </div>
                <p className="text-xs font-extrabold text-foreground truncate">أنت ({result.me.name.split(" ")[0]})</p>
                <p className="text-2xl font-black text-[#2563EB] tabular-nums">{result.me.score}</p>
                <p className="text-[11px] font-bold text-muted-foreground">
                  {isWin ? `${result.me.correctCount} صح · الفائز` : `${result.me.correctCount} صح · نقطة`}
                </p>
              </div>
              <div
                className={`rounded-2xl p-3.5 text-center space-y-1.5 ${
                  isLoss
                    ? "bg-[#EFF6FF] dark:bg-[#2563EB]/15 border-2 border-[#2563EB]"
                    : "bg-muted/40 border border-border/70"
                }`}
              >
                <div className="flex justify-center">
                  <PlayerBadgeAvatar
                    name={result.opponent.name}
                    avatarUrl={result.opponent.avatarUrl}
                    id={result.opponent.studentId + 2}
                    size="sm"
                  />
                </div>
                <p className="text-xs font-extrabold text-foreground truncate">{result.opponent.name}</p>
                <p className="text-2xl font-black text-foreground tabular-nums">
                  {result.opponent.finished ? result.opponent.score : "…"}
                </p>
                <p className="text-[11px] font-bold text-muted-foreground">
                  {result.opponent.finished
                    ? isLoss
                      ? `${result.opponent.correctCount} صح · الفائز`
                      : `${result.opponent.correctCount} صح · نقطة`
                    : "لسه بيلعب..."}
                </p>
              </div>
            </div>
            <p className="text-[11px] font-semibold text-muted-foreground text-center bg-muted/40 rounded-xl px-3 py-1.5">
              الفايز بيتحسب بـ <span className="font-bold text-foreground">عدد الإجابات الصح</span> أولاً، ولو تعادلتوا يبقى <span className="font-bold text-foreground">الأسرع في الوقت</span> (مش بنقاط الخبرة عشان المنافسة تفضل عادلة).
            </p>
          </div>
        )}

        {/* 3 Clean Metrics */}
        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-2xl border border-border/70 bg-card p-3.5 text-center">
            <p className="text-lg font-extrabold text-foreground tabular-nums">{result.accuracyPercent}%</p>
            <p className="text-xs text-muted-foreground mt-0.5">نسبة الصح</p>
          </div>
          <div className="rounded-2xl border border-border/70 bg-card p-3.5 text-center">
            <p className="text-lg font-extrabold text-[#2563EB] tabular-nums">
              {formatFastestSec(result.fastestAnswerMs)}
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">أسرع إجابة</p>
          </div>
          <div className="rounded-2xl border border-border/70 bg-card p-3.5 text-center">
            <p className="text-lg font-extrabold text-foreground tabular-nums">
              {result.mode === "survival" || result.mode === "sprint60"
                ? result.review.length
                : result.totalQuestions}
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">
              {result.mode === "survival" || result.mode === "sprint60" ? "أسئلة جاوبتها" : "عدد الأسئلة"}
            </p>
          </div>
        </div>

        {/* Continue Covering Unseen Lesson Questions Card (Zero Repeated Questions!) */}
        {result.lessonCoverage && (
          result.lessonCoverage.remainingQuestions > 0 ? (
            <div className="rounded-2xl border-2 border-[#2563EB]/30 bg-gradient-to-bl from-[#EFF6FF] to-white dark:from-[#2563EB]/15 dark:to-card p-4 space-y-3 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="h-9 w-9 rounded-xl bg-[#2563EB] text-white grid place-items-center shrink-0">
                    <Sparkles className="h-4.5 w-4.5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-black text-foreground">
                      لسه فاضل {result.lessonCoverage.remainingQuestions} سؤال جديد في الدرس ده!
                    </p>
                    <p className="text-xs text-muted-foreground font-semibold">
                      غطّيت {result.lessonCoverage.solvedQuestions} من {result.lessonCoverage.totalQuestions} سؤال ({result.lessonCoverage.coveragePercent}%) — بدون أي سؤال مكرر
                    </p>
                  </div>
                </div>
                <span className="shrink-0 rounded-full bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 px-2.5 py-1 text-[11px] font-black tabular-nums">
                  +{result.lessonCoverage.estimatedBonusPoints} نقطة
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-l from-emerald-500 to-[#2563EB] transition-all duration-500"
                  style={{ width: `${Math.max(4, result.lessonCoverage.coveragePercent)}%` }}
                />
              </div>
              <Button
                disabled={startingFallback === "solo"}
                onClick={() => void handleContinueLessonCoverage(result)}
                className="w-full h-11 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] border-b-2 border-[#1E40AF] text-white font-extrabold text-xs sm:text-sm gap-2 shadow-xs"
              >
                {startingFallback === "solo" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Play className="h-4 w-4 fill-white" />
                )}
                كمّل {result.lessonCoverage.nextBatchCount} أسئلة جديدة (تغطية الدرس واكسب نقط تاني)
              </Button>
            </div>
          ) : (
            (() => {
              const allLessons = overview?.units.flatMap((u) => u.lessons) || [];
              const nextRecLesson = allLessons.find(
                (l) =>
                  l.unlocked &&
                  !(l.unit === result.unit && l.lesson === result.lesson) &&
                  (l.remainingQuestionsCount ?? 1) > 0,
              );
              return (
                <div className="rounded-2xl border border-emerald-200 dark:border-emerald-500/30 bg-[#ECFDF5] dark:bg-emerald-500/15 p-4 space-y-2.5">
                  <div className="flex items-start gap-2.5">
                    <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <div className="min-w-0 space-y-1">
                      <p className="text-xs sm:text-sm font-extrabold text-emerald-800 dark:text-emerald-200">
                        عاش يا بطل! جاوبت 100% من أسئلة الدرس ده ({result.lessonCoverage.totalQuestions} سؤال) صح!
                      </p>
                      <p className="text-[11px] sm:text-xs font-semibold text-emerald-700/90 dark:text-emerald-300/90 leading-relaxed">
                        {nextRecLesson
                          ? `نوصي بالانتقال لتحدي جديد في: ${nextRecLesson.unit} · ${nextRecLesson.lesson}. ولو حابب تعيد الدرس ده للمراجعة، تقدر عادي وهنعرفك إنك بتعيد أسئلة جاوبتها قبل كده.`
                          : "ولو حابب تعيد الدرس ده للمراجعة، تقدر عادي وهنعرفك إنك بتعيد أسئلة جاوبتها قبل كده."}
                      </p>
                    </div>
                  </div>
                  {nextRecLesson && (
                    <Button
                      size="sm"
                      onClick={() => {
                        setSelectedLesson(nextRecLesson);
                        setView("lobby");
                      }}
                      className="w-full sm:w-auto rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs gap-1.5"
                    >
                      <Swords className="h-3.5 w-3.5" />
                      <span>انتقل لتحدي: {nextRecLesson.lesson}</span>
                    </Button>
                  )}
                </div>
              );
            })()
          )
        )}

        {/* Unit Blitz Lesson Breakdown */}
        {result.unitBlitzEvaluation && result.unitBlitzEvaluation.lessonBreakdown.length > 0 && (
          <div className="rounded-2xl border border-border/70 bg-card p-4 space-y-3">
            <h3 className="text-sm font-bold">تقييمك في دروس الوحدة</h3>
            <div className="space-y-3">
              {result.unitBlitzEvaluation.lessonBreakdown.map((lb) => (
                <div key={lb.lesson} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                    <span className="truncate">{lb.lesson}</span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">
                      {lb.correct}/{lb.total} ({lb.accuracy}%)
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        lb.accuracy >= 80
                          ? "bg-emerald-500"
                          : lb.accuracy >= 50
                            ? "bg-amber-500"
                            : "bg-rose-500"
                      }`}
                      style={{ width: `${Math.max(4, lb.accuracy)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Friendly Notice when 4th+ match today vs same friend has points capped */}
        {result.pairPointsCapped && (
          <div className="rounded-2xl border border-blue-200/80 dark:border-blue-500/30 bg-[#EFF6FF] dark:bg-[#2563EB]/15 p-3.5 text-xs font-bold text-[#1D4ED8] dark:text-blue-200 leading-relaxed">
            لعبتوا أكتر من 3 جولات مع بعض النهارده! تقدروا تكملوا لعب وتحدّي بأسئلة جديدة براحتكم، لكن نقط لوحة الأبطال بتتحسب لأول 3 جولات بس ضد نفس الصاحب عشان التنافس يفضل عادل للجميع.
          </div>
        )}

        {/* Mistake Review */}
        <div className="space-y-3">
          {mistakesOnly.length > 0 && (
            <div className="rounded-2xl border border-amber-300/70 bg-amber-50/80 dark:bg-amber-500/10 p-4 space-y-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-300 shrink-0 mt-0.5" />
                <div className="min-w-0 space-y-0.5">
                  <p className="text-sm font-extrabold text-foreground">
                    تم حفظ {mistakesOnly.length} غلطات تلقائيًا في «ركن غلطاتي»
                  </p>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    راجع الإجابة الصح والشرح تحت — وتقدر تكمل لعب عادي أو تفتح «ركن غلطاتي» تراجعهم في أي وقت عشان متغلطش فيهم تاني.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  onClick={handleGoToMistakeHub}
                  className="rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-xs"
                >
                  افتح ركن غلطاتي
                </Button>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold">مراجعة الأخطاء (اعرف الصح وليه)</h3>
            <span className="text-xs font-semibold text-muted-foreground">
              {mistakesOnly.length > 0 ? `${mistakesOnly.length} أخطاء` : "إجاباتك كلها صح"}
            </span>
          </div>

          {loadingResult ? (
            <div className="py-6 grid place-items-center">
              <Loader2 className="h-6 w-6 animate-spin text-[#2563EB]" />
            </div>
          ) : (
            <div className="space-y-3">
              {(mistakesOnly.length > 0 ? mistakesOnly : result.review).map((item, idx) => {
                const isItemEn = result.track === "en" || isEnglishText(item.prompt);
                const itemDir = isItemEn ? "ltr" : "rtl";
                const itemAlign = isItemEn ? "text-left" : "text-right";
                const isExpEn = isEnglishText(item.explanation);

                return (
                  <div
                    key={item.displayIndex}
                    className="rounded-2xl border border-border/70 bg-card p-4 space-y-3 shadow-sm"
                  >
                    <div
                      dir={itemDir}
                      className={`flex items-start gap-2.5 ${itemAlign}`}
                    >
                      <span
                        className={`shrink-0 h-6 w-6 rounded-lg grid place-items-center text-xs font-extrabold ${
                          item.isCorrect
                            ? "bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300"
                            : "bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300"
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <p className="text-sm font-bold leading-relaxed flex-1">
                        <BidiStatement text={item.prompt} />
                      </p>
                    </div>

                    <div dir={itemDir} className={`space-y-2 ${itemAlign}`}>
                      {!item.isCorrect && (
                        <div className="flex items-start gap-2 rounded-xl bg-rose-50/80 dark:bg-rose-500/10 border border-rose-200/60 dark:border-rose-500/20 p-2.5 text-xs">
                          <span className="shrink-0 rounded-md bg-rose-600 text-white px-2 py-0.5 font-bold">
                            {isItemEn ? "Your Answer" : "إجابتك"}
                          </span>
                          <span className="font-semibold text-rose-700 dark:text-rose-300 leading-relaxed flex-1">
                            <BidiStatement text={item.yourAnswerText} />
                          </span>
                        </div>
                      )}

                      <div className="flex items-start gap-2 rounded-xl bg-emerald-50/80 dark:bg-emerald-500/10 border border-emerald-200/60 dark:border-emerald-500/20 p-2.5 text-xs">
                        <span className="shrink-0 rounded-md bg-emerald-600 text-white px-2 py-0.5 font-bold">
                          {isItemEn ? "Correct" : "الإجابة الصحيحة"}
                        </span>
                        <span className="font-semibold text-emerald-700 dark:text-emerald-300 leading-relaxed flex-1">
                          <BidiStatement text={item.correctAnswerText} />
                        </span>
                      </div>
                    </div>

                    {item.explanation && (
                      <div className="rounded-xl bg-[#EFF6FF]/80 dark:bg-[#2563EB]/10 border border-[#2563EB]/20 p-3 space-y-1.5">
                        <p
                          dir={isExpEn ? "ltr" : "rtl"}
                          className={`text-[11px] font-extrabold text-[#2563EB] dark:text-blue-300 flex items-center gap-1.5 ${
                            isExpEn ? "text-left" : "text-right"
                          }`}
                        >
                          <Lightbulb className="h-3.5 w-3.5 shrink-0" />
                          {isExpEn ? "Explanation" : "الشرح والتوضيح"}
                        </p>
                        <BilingualTextBlock
                          text={item.explanation}
                          className="text-xs text-foreground/90"
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Primary Actions: Rematch (if 1v1) + WhatsApp Challenge Share + Play Again */}
        <div className="space-y-2.5 pt-2">
          {result.opponent && (
            <Button
              variant="outline"
              className="w-full h-11 rounded-2xl border-[#2563EB]/40 text-[#2563EB] hover:bg-[#EFF6FF] dark:hover:bg-[#2563EB]/15 font-bold text-sm gap-2"
              onClick={() => void handleRematchOpponent(result)}
            >
              <Swords className="h-4 w-4" />
              العب جولة تانية مع {result.opponent.name.split(" ")[0]}
            </Button>
          )}
          <Button
            variant="outline"
            className="w-full h-11 rounded-2xl border-emerald-300/80 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-500/10 font-bold text-sm gap-2"
            onClick={() => setView("report")}
          >
            <BarChart3 className="h-4 w-4" />
            شوف تقرير مستواك وتحليل المفاهيم
          </Button>
          <Button
            className="w-full h-12 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-base gap-2"
            onClick={() => handleShareWhatsApp(result)}
          >
            <Share2 className="h-4 w-4" />
            {result.mode === "deferred" && result.outcome === "deferred_waiting"
              ? "ابعت رابط التحدي لصاحبك على واتساب"
              : "شارك نتيجتك وتحدّى صاحبك على واتساب"}
          </Button>
          {result.mode !== "daily_challenge" && (
            <Button
              className="w-full h-12 rounded-2xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-base gap-2"
              onClick={() => {
                if (isMistakeGateActive) {
                  setMistakeGateOpen(true);
                  return;
                }
                if (result.mode === "unit_blitz") {
                  void handleStartUnitBlitz(result.unit);
                  return;
                }
                const matchedLesson =
                  overview?.units
                    .flatMap((u) => u.lessons)
                    .find((l) => l.unit === result.unit && l.lesson === result.lesson) ?? selectedLesson;
                if (matchedLesson) {
                  setSelectedLesson(matchedLesson);
                  setView("lobby");
                  void loadLobby(activeSubject, matchedLesson.unit, matchedLesson.lesson);
                } else {
                  setView("map");
                  void loadOverview(activeSubject || undefined);
                }
              }}
            >
              <RotateCcw className="h-4 w-4" />
              العب جولة تانية
            </Button>
          )}
          {mistakeGateModal}
          <button
            type="button"
            onClick={() => {
              setView("map");
              void loadOverview(activeSubject || undefined);
            }}
            className="w-full py-2.5 text-center text-sm font-semibold text-muted-foreground hover:text-foreground"
          >
            العودة إلى ساحة الألعاب
          </button>
        </div>
      </div>
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // VIEW 2: INSTANT 4-CARD GAME PICKER (اختر لعبتك — بدون انتظار!)
  // ═══════════════════════════════════════════════════════════════════════════
  if (view === "lobby" && selectedLesson) {
    const hasOpponents = (lobby?.opponents.length ?? 0) > 0;

    return (
      <div className="max-w-xl mx-auto space-y-5 pb-10" dir="rtl">
        {incomingBanner}

        {/* Clean Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => {
                setView("map");
                void loadOverview(activeSubject || undefined);
              }}
              aria-label="رجوع"
              className="h-9 w-9 shrink-0 rounded-xl bg-card border border-border/70 grid place-items-center text-foreground hover:bg-muted"
            >
              <ArrowRight className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h1 className="text-lg font-extrabold leading-tight">اختر لعبتك</h1>
              <p className="text-xs text-muted-foreground truncate mt-0.5">
                {selectedLesson.lesson}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleToggleSound}
              aria-label={soundMuted ? "تشغيل الصوت" : "كتم الصوت"}
              className="h-9 w-9 shrink-0 rounded-xl bg-card border border-border/70 grid place-items-center text-muted-foreground hover:text-foreground"
            >
              {soundMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4 text-[#2563EB]" />}
            </button>
            <button
              type="button"
              onClick={() => void loadLobby(activeSubject, selectedLesson.unit, selectedLesson.lesson)}
              aria-label="تحديث"
              className="h-9 w-9 shrink-0 rounded-xl bg-card border border-border/70 grid place-items-center text-muted-foreground hover:text-foreground"
            >
              <RefreshCw className={`h-4 w-4 ${loadingLobby ? "animate-spin text-[#2563EB]" : ""}`} />
            </button>
          </div>
        </div>

        {/* Active Private Room Waiting Card — Shown Immediately at Top */}
        {activeRoom && (
          <div className="rounded-2xl border-2 border-dashed border-[#2563EB]/60 bg-[#EFF6FF]/80 dark:bg-[#2563EB]/15 p-4 space-y-3 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-muted-foreground">
                  {activeRoom.scheduledTimeLabel
                    ? `غرفة ميعاد (${activeRoom.scheduledTimeLabel}) — كود الغرفة:`
                    : "كود الغرفة الخاصة (4 أرقام):"}
                </p>
                <p className="text-3xl font-black tracking-[0.22em] text-[#2563EB] tabular-nums mt-0.5">
                  {activeRoom.roomCode}
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#2563EB]">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                في انتظار صاحبك...
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                onClick={handleSharePrivateRoomWhatsApp}
                className="flex-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs gap-1.5 h-9"
              >
                <Share2 className="h-3.5 w-3.5" />
                ابعت الرابط على واتساب
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  void navigator.clipboard?.writeText(activeRoom.roomCode).catch(() => {});
                  toast({ title: `تم نسخ الكود: ${activeRoom.roomCode}` });
                }}
                className="rounded-xl font-bold text-xs gap-1.5 h-9"
              >
                <Copy className="h-3.5 w-3.5" />
                نسخ الكود
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => void handleCancelPrivateRoom()}
                className="rounded-xl font-bold text-xs h-9 text-muted-foreground"
              >
                إلغاء
              </Button>
            </div>
            <p className="text-[11px] text-muted-foreground">
              أول ما صاحبك يكتب الكود أو يفتح الرابط هيبدأ التحدي اللايف بينكم فورًا!
            </p>
          </div>
        )}

        {/* Lesson Question Bank Coverage Indicator (Live-synced with latest overview!) */}
        {(() => {
          const freshCard =
            overview?.units
              .flatMap((u) => u.lessons)
              .find((l) => l.unit === selectedLesson.unit && l.lesson === selectedLesson.lesson) ??
            selectedLesson;
          const solved = freshCard.solvedQuestionsCount ?? 0;
          const total = Math.max(1, freshCard.questionCount);
          const remaining = freshCard.remainingQuestionsCount ?? Math.max(0, total - solved);
          const pct = freshCard.coveragePercent ?? Math.round((solved / total) * 100);
          return (
            <div className="rounded-2xl border border-border/70 bg-card p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs font-bold">
                <span className="text-foreground">
                  خلصت {solved} من {total} سؤال في الدرس ده
                </span>
                <span className={remaining === 0 ? "text-emerald-600 dark:text-emerald-400" : "text-[#2563EB]"}>
                  {remaining === 0 ? "مقفّل البنك 100%" : `فاضلك ${remaining} سؤال جديد`}
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    remaining === 0 ? "bg-emerald-500" : "bg-[#2563EB]"
                  }`}
                  style={{ width: `${Math.max(4, pct)}%` }}
                />
              </div>
              <p className="text-[11px] text-muted-foreground">
                {remaining > 0
                  ? "كل مرة تلعب تاني بنجيبلك أسئلة جديدة لسه محلتهاش الأول."
                  : "ممتاز! حلّيت كل أسئلة الدرس ده — تقدر تلعب تاني للتثبيت والمراجعة."}
              </p>
            </div>
          );
        })()}

        {/* Clean 2-Tab Switcher (Solo vs. With Friends — Zero Visual Clutter!) */}
        <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-muted p-1">
          <button
            type="button"
            onClick={() => setLobbyModeTab("solo")}
            className={`rounded-xl py-2.5 text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all ${
              lobbyModeTab === "solo"
                ? "bg-card text-[#2563EB] shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Play className="h-3.5 w-3.5" />
            العب لوحدك
          </button>
          <button
            type="button"
            onClick={() => setLobbyModeTab("friends")}
            className={`rounded-xl py-2.5 text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all ${
              lobbyModeTab === "friends"
                ? "bg-card text-[#2563EB] shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            العب مع صاحبك
            {hasOpponents && (
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
            )}
          </button>
        </div>

        {/* Question Count + Question Type Filter (All / MCQ Only / True-False Only) */}
        <div className="rounded-2xl border border-border/70 bg-card p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-foreground">عدد الأسئلة في الجولة:</span>
            <div className="flex items-center gap-1.5">
              {[5, 10, 15, 20, 25].map((cnt) => (
                <button
                  key={cnt}
                  type="button"
                  onClick={() => setSelectedQuestionCount(cnt)}
                  className={`h-8 min-w-[40px] px-2.5 rounded-xl text-xs font-extrabold tabular-nums transition-all ${
                    selectedQuestionCount === cnt
                      ? "bg-[#2563EB] text-white shadow-xs"
                      : "bg-muted text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {cnt}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/50">
            <span className="text-xs font-extrabold text-foreground">نوع الأسئلة:</span>
            <div className="flex items-center gap-1.5">
              {(
                [
                  ["all", "الكل (شامل)"],
                  ["mcq", "اختياري بس"],
                  ["true_false", "صح وغلط بس"],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setSelectedQuestionFilter(val)}
                  className={`h-8 px-3 rounded-xl text-xs font-bold transition-all ${
                    selectedQuestionFilter === val
                      ? "bg-[#2563EB] text-white shadow-xs"
                      : "bg-muted text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* TAB 1: SOLO GAMES (Calm, Focused Grid with Smooth Spring Motion) */}
        {lobbyModeTab === "solo" && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22 }}
          className="grid grid-cols-1 sm:grid-cols-2 gap-3"
        >
          {/* Mode 1: 3 Hearts Survival */}
          <button
            type="button"
            disabled={startingFallback !== null}
            onClick={() => void handleStartSurvival()}
            className="text-right rounded-2xl border-2 border-rose-200 dark:border-rose-500/30 bg-gradient-to-bl from-rose-50 to-white dark:from-rose-500/15 dark:to-card p-4 space-y-2 hover:border-rose-500 hover:shadow-md transition-all active:scale-[0.98] disabled:opacity-60"
          >
            <div className="flex items-center justify-between">
              <div className="h-10 w-10 rounded-xl bg-rose-500 text-white grid place-items-center">
                {startingFallback === "survival" ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <Heart className="h-5 w-5 fill-white" />
                )}
              </div>
              <span className="text-[11px] font-extrabold text-rose-600 dark:text-rose-300 bg-rose-100 dark:bg-rose-500/20 px-2.5 py-0.5 rounded-full">
                قلب هدية كل 5 صح
              </span>
            </div>
            <div>
              <h2 className="text-base font-extrabold text-foreground">تحدّي الـ 3 قلوب</h2>
              <p className="text-xs text-muted-foreground leading-relaxed mt-0.5">
                لا تغلط 3 مرات! وكل 5 إجابات صح ورا بعض يرجّعلك قلب تاني.
              </p>
            </div>
          </button>

          {/* Mode 2: 60-Second Speed Sprint */}
          <button
            type="button"
            disabled={startingFallback !== null}
            onClick={() => void handleStartSprint60()}
            className="text-right rounded-2xl border-2 border-amber-200 dark:border-amber-500/30 bg-gradient-to-bl from-amber-50 to-white dark:from-amber-500/15 dark:to-card p-4 space-y-2 hover:border-amber-500 hover:shadow-md transition-all active:scale-[0.98] disabled:opacity-60"
          >
            <div className="flex items-center justify-between">
              <div className="h-10 w-10 rounded-xl bg-amber-500 text-white grid place-items-center">
                {startingFallback === "sprint60" ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <Zap className="h-5 w-5 fill-white" />
                )}
              </div>
              <span className="text-[11px] font-extrabold text-amber-700 dark:text-amber-300 bg-amber-100 dark:bg-amber-500/20 px-2.5 py-0.5 rounded-full">
                +3 ثواني وتجميد وقت
              </span>
            </div>
            <div>
              <h2 className="text-base font-extrabold text-foreground">سباق الـ 60 ثانية</h2>
              <p className="text-xs text-muted-foreground leading-relaxed mt-0.5">
                حل أكبر عدد أسئلة في دقيقة! السريع يكسب +3 ثواني وتجميد للوقت.
              </p>
            </div>
          </button>

          {/* Mode 3: Millionaire Ladder */}
          <button
            type="button"
            disabled={startingFallback !== null}
            onClick={() => void handleStartMillionaire()}
            className="text-right rounded-2xl border-2 border-indigo-200 dark:border-indigo-500/30 bg-gradient-to-bl from-indigo-50 to-white dark:from-indigo-500/15 dark:to-card p-4 space-y-2 hover:border-indigo-500 hover:shadow-md transition-all active:scale-[0.98] disabled:opacity-60"
          >
            <div className="flex items-center justify-between">
              <div className="h-10 w-10 rounded-xl bg-indigo-600 text-white grid place-items-center">
                {startingFallback === "millionaire" ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <Award className="h-5 w-5" />
                )}
              </div>
              <span className="text-[11px] font-extrabold text-indigo-700 dark:text-indigo-300 bg-indigo-100 dark:bg-indigo-500/20 px-2.5 py-0.5 rounded-full">
                3 وسائل مساعدة
              </span>
            </div>
            <div>
              <h2 className="text-base font-extrabold text-foreground">سُلّم المليون</h2>
              <p className="text-xs text-muted-foreground leading-relaxed mt-0.5">
                10 أسئلة ورا بعض ومعاك حذف إجابتين، تلميح، وتخطي السؤال!
              </p>
            </div>
          </button>

          {/* Mode 4: Official Definitions Game */}
          <button
            type="button"
            disabled={startingFallback !== null}
            onClick={() => void handleStartDefinitions()}
            className="text-right rounded-2xl border-2 border-teal-200 dark:border-teal-500/30 bg-gradient-to-bl from-teal-50 to-white dark:from-teal-500/15 dark:to-card p-4 space-y-2 hover:border-teal-500 hover:shadow-md transition-all active:scale-[0.98] disabled:opacity-60"
          >
            <div className="flex items-center justify-between">
              <div className="h-10 w-10 rounded-xl bg-teal-600 text-white grid place-items-center">
                {startingFallback === "definitions" ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <BookOpen className="h-5 w-5" />
                )}
              </div>
              <span className="text-[11px] font-extrabold text-teal-700 dark:text-teal-300 bg-teal-100 dark:bg-teal-500/20 px-2.5 py-0.5 rounded-full">
                من الكتاب الرسمي
              </span>
            </div>
            <div>
              <h2 className="text-base font-extrabold text-foreground">لعبة التعريفات</h2>
              <p className="text-xs text-muted-foreground leading-relaxed mt-0.5">
                اقرأ التعريف الرسمي وخَمّن المصطلح الصح في ثواني!
              </p>
            </div>
          </button>

          {/* Mode 6: Classic 3-Star Lesson Challenge */}
          <button
            type="button"
            disabled={startingFallback !== null}
            onClick={() => void handleStartSoloTrial()}
            className="text-right rounded-2xl border-2 border-blue-200 dark:border-blue-500/30 bg-gradient-to-bl from-blue-50 to-white dark:from-blue-500/15 dark:to-card p-4 space-y-2 hover:border-[#2563EB] hover:shadow-md transition-all active:scale-[0.98] disabled:opacity-60 sm:col-span-2"
          >
            <div className="flex items-center justify-between">
              <div className="h-10 w-10 rounded-xl bg-[#2563EB] text-white grid place-items-center">
                {startingFallback === "solo" ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <Star className="h-5 w-5 fill-white" />
                )}
              </div>
              <span className="text-[11px] font-extrabold text-[#2563EB] dark:text-blue-300 bg-blue-100 dark:bg-blue-500/20 px-2.5 py-0.5 rounded-full">
                جمع 3 نجوم
              </span>
            </div>
            <div>
              <h2 className="text-base font-extrabold text-foreground">تحدّي الـ 3 نجوم</h2>
              <p className="text-xs text-muted-foreground leading-relaxed mt-0.5">
                {selectedQuestionCount} أسئلة شاملة على الدرس عشان تقفّله وتاخد الـ 3 نجوم الذهبية!
              </p>
            </div>
          </button>
        </motion.div>
        )}

        {/* TAB 2: PLAY WITH FRIENDS (100% Logical: Online Live Now OR Agreed Schedule!) */}
        {lobbyModeTab === "friends" && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22 }}
          className="space-y-4"
        >
        {/* 1. Private Live Room Now OR Schedule an Agreed Time */}
        <div className="rounded-2xl border border-border/70 bg-card p-4 space-y-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="min-w-0">
              <h2 className="text-sm font-extrabold flex items-center gap-1.5 text-foreground">
                <KeyRound className="h-4 w-4 text-[#2563EB] shrink-0" />
                العب مع صاحبك لايف (دلوقتي أو بميعاد)
              </h2>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                التحدي بيبدأ لما الاتنين يدخلوا سوا — يا إما دلوقتي فورًا أو في ميعاد تتفقوا عليه
              </p>
            </div>
            {activeRoom ? (
              <span className="rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 px-3 py-1.5 text-xs font-extrabold">
                غرفتك مفتوحة فوق ({activeRoom.roomCode})
              </span>
            ) : (
              <Button
                size="sm"
                disabled={creatingRoom}
                onClick={() => void handleCreatePrivateRoom()}
                className="rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-xs h-9 px-3.5 gap-1.5 shadow-xs"
              >
                {creatingRoom ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <KeyRound className="h-3.5 w-3.5" />}
                اعمل غرفة لايف دلوقتي
              </Button>
            )}
          </div>

          {/* Schedule a Match at an Agreed Time */}
          {!activeRoom && (
            <div className="rounded-xl bg-muted/40 border border-border/60 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-foreground flex items-center gap-1.5">
                  <CalendarClock className="h-3.5 w-3.5 text-[#2563EB]" />
                  اتفقوا على ميعاد التحدي:
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={schedulingRoom}
                  onClick={() => void handleScheduleMatch()}
                  className="rounded-xl font-bold text-xs h-8 gap-1.5 border-[#2563EB]/40 text-[#2563EB] hover:bg-[#EFF6FF]"
                >
                  {schedulingRoom ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Calendar className="h-3.5 w-3.5" />}
                  جهّز غرفة بالميعاد
                </Button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {["بعد 15 دقيقة", "بعد 30 دقيقة", "بعد ساعة", "الساعة 8 مساءً", "الساعة 10 مساءً"].map((slot) => (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => setSelectedScheduleTime(slot)}
                    className={`h-7 px-2.5 rounded-lg text-[11px] font-bold transition-all ${
                      selectedScheduleTime === slot
                        ? "bg-[#2563EB] text-white"
                        : "bg-card border border-border/70 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {slot}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Online Classmates Now + Name Search (Strict Online-Only Live Challenge!) */}
          <div className="space-y-2.5 pt-3 border-t border-border/60">
            <label className="text-xs font-bold text-foreground/85 flex items-center gap-1.5">
              <UserPlus className="h-3.5 w-3.5 text-[#2563EB]" />
              زمايلك الأونلاين دلوقتي (أو ابحث عن زميلك بالاسم):
            </label>
            <div className="relative">
              <Search className="h-4 w-4 text-muted-foreground absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={friendQuery}
                onChange={(e) => setFriendQuery(e.target.value)}
                placeholder="اكتب أول حرفين من اسم زميلك..."
                className="w-full h-11 rounded-xl border border-border/80 bg-muted/35 focus:bg-background pr-10 pl-3.5 text-xs font-semibold outline-none ring-0 focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20 transition-all"
              />
            </div>
            {searchingFriends && (
              <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                جاري التحقق من الأونلاين...
              </p>
            )}
            {!searchingFriends && friendResults.length === 0 && (
              <p className="text-xs text-muted-foreground">
                {friendQuery.trim().length >= 2
                  ? "مفيش طالب بالاسم ده في نفس المسار."
                  : "مفيش زمايل أونلاين في ساحة الألعاب في اللحظة دي — اعمل غرفة بكود أو حدّد ميعاد وابعته على واتساب!"}
              </p>
            )}
            {friendResults.length > 0 && (
              <div className="space-y-2">
                {friendResults.map((fr) => (
                  <div
                    key={fr.studentId}
                    className="rounded-xl border border-border/60 bg-background p-2.5 flex items-center justify-between gap-2.5"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <PlayerBadgeAvatar
                        name={fr.name}
                        avatarUrl={fr.avatarUrl}
                        id={fr.studentId}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-bold truncate">{fr.name}</p>
                        <p className="text-[11px] font-semibold flex items-center gap-1.5 mt-0.5">
                          {fr.isOnline ? (
                            <span className="text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                              <span className="h-2 w-2 rounded-full bg-emerald-500 inline-block" />
                              أونلاين دلوقتي
                            </span>
                          ) : (
                            <span className="text-muted-foreground">مش أونلاين دلوقتي</span>
                          )}
                          <span className="text-muted-foreground">· {fr.wins} فوز</span>
                        </p>
                        {selectedLesson && (
                          <p className="text-[10.5px] font-semibold text-muted-foreground leading-snug mt-1 break-words">
                            التحدي على: <span className="text-foreground/85">{selectedLesson.unit}</span> · {selectedLesson.lesson}
                          </p>
                        )}
                      </div>
                    </div>
                    {fr.isOnline && fr.inActiveChallenge ? (
                      <span className="shrink-0 rounded-xl bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 px-2.5 py-1 text-[10px] font-black">
                        {fr.activeChallengeLabel || "في تحدي الآن"}
                      </span>
                    ) : fr.isOnline ? (
                      <Button
                        size="sm"
                        disabled={challengingId === fr.studentId || outgoingChallenges.some((c) => c.opponentId === fr.studentId)}
                        onClick={() => void handleChallengeOpponent(fr.studentId)}
                        className={`shrink-0 rounded-xl text-white font-bold text-xs px-3 h-8 ${
                          outgoingChallenges.some((c) => c.opponentId === fr.studentId)
                            ? "bg-amber-500 hover:bg-amber-500"
                            : "bg-emerald-600 hover:bg-emerald-700"
                        }`}
                      >
                        {challengingId === fr.studentId ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : outgoingChallenges.some((c) => c.opponentId === fr.studentId) ? (
                          "تم الإرسال ✓"
                        ) : (
                          "تحدّ لايف الآن"
                        )}
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={schedulingRoom}
                        onClick={() => void handleScheduleMatch(fr.studentId)}
                        className="shrink-0 rounded-xl font-bold text-xs px-3 h-8 gap-1 border-[#2563EB]/40 text-[#2563EB]"
                      >
                        <CalendarClock className="h-3.5 w-3.5" />
                        حدّد ميعاد
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Live 1v1 Opponents Section (Compact & Optional — Never Blocks Instant Play) */}
        <div className="rounded-2xl border border-border/70 bg-card p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold flex items-center gap-1.5">
              <Users className="h-4 w-4 text-[#2563EB]" />
              تحدّي لايف (1 ضد 1)
            </h2>
            {lobby?.inQueue ? (
              <Button size="sm" variant="outline" className="rounded-xl text-xs font-bold h-8" onClick={() => void handleToggleQueue()}>
                إلغاء الانتظار (0:{String(queueSecondsLeft).padStart(2, "0")})
              </Button>
            ) : (
              <Button size="sm" variant="outline" className="rounded-xl text-xs font-bold h-8 gap-1" onClick={() => void handleToggleQueue()}>
                <Search className="h-3.5 w-3.5" />
                ابحث عن منافس لايف
              </Button>
            )}
          </div>

          {queueTimedOut && !hasOpponents && (
            <p className="text-xs text-muted-foreground">
              مفيش حد أونلاين على نفس الدرس دلوقتي — اختار أي لعبة من فوق وابدأ فورًا!
            </p>
          )}

          {hasOpponents && (
            <div className="space-y-2">
              {lobby!.opponents.map((opp) => (
                <div
                  key={opp.studentId}
                  className="rounded-xl border border-border/60 bg-background p-3 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <PlayerBadgeAvatar
                      name={opp.name}
                      avatarUrl={opp.avatarUrl}
                      id={opp.studentId}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-bold truncate">{opp.name}</p>
                      <p className={`text-xs ${opp.inActiveChallenge ? "text-amber-600 dark:text-amber-300 font-semibold" : "text-muted-foreground"}`}>
                        {opp.inActiveChallenge
                          ? `في ${opp.activeChallengeLabel || "تحدي"} دلوقتي`
                          : `${opp.wins} فوز · جاهز الآن`}
                      </p>
                      {!opp.inActiveChallenge && selectedLesson && (
                        <p className="text-[10.5px] font-semibold text-muted-foreground leading-snug mt-1 break-words">
                          التحدي على: <span className="text-foreground/85">{selectedLesson.unit}</span> · {selectedLesson.lesson}
                        </p>
                      )}
                    </div>
                  </div>
                  {opp.inActiveChallenge && opp.spectatableDuelId ? (
                    <Button
                      size="sm"
                      onClick={() => setSpectateDuelId(opp.spectatableDuelId!)}
                      className="shrink-0 rounded-xl bg-[#0B1533] hover:bg-[#13224f] text-[#F5B800] font-black px-3.5 cursor-pointer"
                    >
                      اتفرج لايف
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      disabled={
                        !opp.canChallenge ||
                        opp.inActiveChallenge ||
                        challengingId === opp.studentId ||
                        outgoingChallenges.some((c) => c.opponentId === opp.studentId)
                      }
                      onClick={() => void handleChallengeOpponent(opp.studentId)}
                      className={`shrink-0 rounded-xl font-bold px-3.5 ${
                        opp.inActiveChallenge
                          ? "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200 border border-amber-300/70"
                          : outgoingChallenges.some((c) => c.opponentId === opp.studentId)
                            ? "bg-amber-500 hover:bg-amber-500 text-white"
                            : "bg-[#2563EB] hover:bg-[#1D4ED8] text-white"
                      }`}
                    >
                      {challengingId === opp.studentId ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : opp.inActiveChallenge ? (
                        "في تحدي الآن"
                      ) : outgoingChallenges.some((c) => c.opponentId === opp.studentId) ? (
                        "تم الإرسال ✓"
                      ) : opp.canChallenge ? (
                        "تحدّ الآن"
                      ) : (
                        "غير متاح"
                      )}
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
        </motion.div>
        )}
        <LiveSpectatorModal
          endpoint={spectateDuelId ? `/api/learning/duels/${spectateDuelId}/spectate` : null}
          fetcher={(url) => studentApi(url)}
          onClose={() => setSpectateDuelId(null)}
        />
      </div>
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // VIEW 5: UPGRADED FRIENDLY LEADERBOARD (لوحة الأبطال)
  // ═══════════════════════════════════════════════════════════════════════════
  if (view === "leaderboard") {
    const podium1 = leaderboard?.top10[0] ?? null;
    const podium2 = leaderboard?.top10[1] ?? null;
    const podium3 = leaderboard?.top10[2] ?? null;
    const restRows = leaderboard?.top10.slice(3) ?? [];

    return (
      <div className="max-w-xl mx-auto space-y-5 pb-10" dir="rtl">
        {rulesModal}
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-extrabold flex items-center gap-2">
              <Trophy className="h-5 w-5 text-amber-500" />
              لوحة الأبطال
            </h1>
            <p className="text-xs text-muted-foreground mt-0.5 font-semibold">
              أقوى 50 بطل · {overview?.track === "en" ? "مسار اللغات" : "مسار العربي"}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              className="rounded-xl font-bold gap-1 text-xs"
              onClick={() => setRulesModalOpen(true)}
            >
              <HelpCircle className="h-3.5 w-3.5 text-[#2563EB]" />
              حساب النقط
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="rounded-xl font-bold gap-1.5 text-xs"
              onClick={() => setView("map")}
            >
              <ArrowRight className="h-4 w-4" />
              الألعاب
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1 rounded-2xl bg-card border border-border/80 p-1 shadow-xs">
          <button
            type="button"
            onClick={() => {
              setLeaderboardPeriod("weekly");
              if (activeSubject) void loadLeaderboard(activeSubject, "weekly");
            }}
            className={`rounded-xl py-2.5 px-1 text-[11px] sm:text-xs font-extrabold transition-all cursor-pointer ${
              leaderboardPeriod === "weekly"
                ? "bg-[#2563EB] text-white shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            الأسبوع ده
          </button>
          <button
            type="button"
            onClick={() => {
              setLeaderboardPeriod("last_week");
              if (activeSubject) void loadLeaderboard(activeSubject, "last_week");
            }}
            className={`rounded-xl py-2.5 px-1 text-[11px] sm:text-xs font-extrabold transition-all cursor-pointer ${
              leaderboardPeriod === "last_week"
                ? "bg-amber-500 text-white shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            أبطال الأسبوع اللي فات
          </button>
          <button
            type="button"
            onClick={() => {
              setLeaderboardPeriod("all_time");
              if (activeSubject) void loadLeaderboard(activeSubject, "all_time");
            }}
            className={`rounded-xl py-2.5 px-1 text-[11px] sm:text-xs font-extrabold transition-all cursor-pointer ${
              leaderboardPeriod === "all_time"
                ? "bg-[#2563EB] text-white shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            كل الأوقات
          </button>
        </div>

        {/* New Week Reassurance Banner */}
        {leaderboardPeriod === "weekly" && (
          <div className="rounded-2xl border border-amber-300/70 dark:border-amber-500/35 bg-gradient-to-l from-amber-50 to-orange-50/60 dark:from-amber-500/15 dark:to-orange-500/10 p-3.5 flex flex-wrap items-center justify-between gap-2.5">
            <div className="min-w-0 space-y-0.5">
              <p className="text-xs sm:text-sm font-black text-foreground flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-amber-500 shrink-0" />
                بدأنا أسبوع جديد وتحدّي جديد!
              </p>
              <p className="text-[11px] text-muted-foreground font-semibold leading-relaxed">
                نقاطكم الكلية محفوظة 100% في تبويب «كل الأوقات» — يلا نبدأ المنافسة من جديد!
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setLeaderboardPeriod("last_week");
                if (activeSubject) void loadLeaderboard(activeSubject, "last_week");
              }}
              className="shrink-0 rounded-xl bg-amber-500 hover:bg-amber-600 text-white px-3 py-1.5 text-[11px] font-black cursor-pointer"
            >
              شوف أبطال الأسبوع اللي فات
            </button>
          </div>
        )}

        {/* Standout Last Week Champions Hero */}
        {leaderboardPeriod === "last_week" && (
          <div className="rounded-2xl border border-amber-300/80 dark:border-amber-500/40 bg-gradient-to-bl from-amber-500 via-amber-500 to-orange-500 text-white p-5 space-y-3 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-black">
                  <Crown className="h-3.5 w-3.5" />
                  تكريم رسمي · كل أبطال الأسبوع اللي فات
                </span>
                <h2 className="text-lg sm:text-xl font-black">
                  عاش يا وحوش الأسبوع اللي فات!
                </h2>
                <p className="text-xs sm:text-[13px] text-white/95 leading-relaxed font-semibold">
                  مجهودكم محفوظ بالكامل في رصيدكم الكلي 100%! بدأنا أسبوع جديد وتحدّي جديد للكل — الكل يبدأ من أول السطر في ترتيب الأسبوع عشان المنافسة تفضل مولّعة والكل عنده فرصة يتصدّر!
                </p>
              </div>
              <Trophy className="h-10 w-10 text-amber-100 shrink-0 hidden sm:block" />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-[11px] font-extrabold bg-black/15 rounded-xl px-3 py-1.5">
                {leaderboard?.totalParticipants ?? 0} بطل شارك الأسبوع اللي فات
              </span>
              <button
                type="button"
                onClick={() => setView("map")}
                className="rounded-xl bg-white text-amber-700 hover:bg-amber-50 px-3.5 py-1.5 text-xs font-black cursor-pointer shadow-xs"
              >
                ابدأ تحدّي الأسبوع الجديد
              </button>
            </div>
          </div>
        )}

        {loadingLeaderboard ? (
          <div className="py-16 grid place-items-center">
            <Loader2 className="h-7 w-7 animate-spin text-[#2563EB]" />
          </div>
        ) : !leaderboard || leaderboard.top10.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-card p-8 text-center space-y-2">
            <Trophy className="h-7 w-7 mx-auto text-muted-foreground/50" />
            <p className="text-sm font-bold text-foreground">لسه محدش بدأ الأسبوع ده!</p>
            <p className="text-xs text-muted-foreground">ابدأ أول جولة وخذ المركز الأول دلوقتي.</p>
          </div>
        ) : (
          <>
            {/* Friendly Weekly Highlights (Fastest, Mistake Closer, Star Collector) */}
            {leaderboard.weeklyAwards &&
              (leaderboard.weeklyAwards.fastest ||
                leaderboard.weeklyAwards.mistakeCloser ||
                leaderboard.weeklyAwards.starCollector) && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {leaderboard.weeklyAwards.fastest && (
                    <motion.div
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: 0.05 }}
                      className="rounded-2xl border border-amber-200/80 dark:border-amber-500/30 bg-gradient-to-bl from-amber-50 to-white dark:from-amber-500/15 dark:to-card p-3 space-y-1 shadow-xs"
                    >
                      <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-amber-700 dark:text-amber-300">
                        <Zap className="h-3.5 w-3.5" />
                        أسرع واحد الأسبوع ده
                      </span>
                      <p className="text-sm font-bold truncate">{leaderboard.weeklyAwards.fastest.name}</p>
                      <p className="text-[11px] text-muted-foreground font-semibold">
                        {leaderboard.weeklyAwards.fastest.valueLabel}
                      </p>
                    </motion.div>
                  )}
                  {leaderboard.weeklyAwards.mistakeCloser && (
                    <motion.div
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: 0.1 }}
                      className="rounded-2xl border border-emerald-200/80 dark:border-emerald-500/30 bg-gradient-to-bl from-emerald-50 to-white dark:from-emerald-500/15 dark:to-card p-3 space-y-1 shadow-xs"
                    >
                      <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-emerald-700 dark:text-emerald-300">
                        <ShieldCheck className="h-3.5 w-3.5" />
                        مظبّط غلطاته
                      </span>
                      <p className="text-sm font-bold truncate">{leaderboard.weeklyAwards.mistakeCloser.name}</p>
                      <p className="text-[11px] text-muted-foreground font-semibold">
                        {leaderboard.weeklyAwards.mistakeCloser.valueLabel}
                      </p>
                    </motion.div>
                  )}
                  {leaderboard.weeklyAwards.starCollector && (
                    <motion.div
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: 0.15 }}
                      className="rounded-2xl border border-blue-200/80 dark:border-blue-500/30 bg-gradient-to-bl from-blue-50 to-white dark:from-blue-500/15 dark:to-card p-3 space-y-1 shadow-xs"
                    >
                      <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[#2563EB] dark:text-blue-300">
                        <Star className="h-3.5 w-3.5 fill-current" />
                        مقفّل النجوم
                      </span>
                      <p className="text-sm font-bold truncate">{leaderboard.weeklyAwards.starCollector.name}</p>
                      <p className="text-[11px] text-muted-foreground font-semibold">
                        {leaderboard.weeklyAwards.starCollector.valueLabel}
                      </p>
                    </motion.div>
                  )}
                </div>
              )}

            {/* Animated Top 3 Podium */}
            <div className="grid grid-cols-3 items-end gap-2.5 pt-5">
              {podium2 ? (
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ type: "spring", stiffness: 280, damping: 22, delay: 0.12 }}
                  className="relative rounded-2xl border-2 border-slate-200 dark:border-slate-700 bg-card p-3 pt-6 text-center space-y-1.5 shadow-sm"
                >
                  <span className="absolute -top-3.5 left-1/2 -translate-x-1/2 h-7 w-7 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-white text-xs font-black grid place-items-center shadow-xs">
                    2
                  </span>
                  <div className="flex justify-center">
                    <PlayerBadgeAvatar name={podium2.name} avatarUrl={podium2.avatarUrl} id={podium2.studentId} size="md" />
                  </div>
                  <p className="text-xs font-extrabold truncate">{podium2.name}</p>
                  <p className="text-sm font-black text-[#2563EB] tabular-nums">
                    {podium2.points.toLocaleString("en-US")} نقطة
                  </p>
                </motion.div>
              ) : <div />}

              {podium1 ? (
                <motion.div
                  initial={{ opacity: 0, y: 26, scale: 0.94 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ type: "spring", stiffness: 300, damping: 20, delay: 0.04 }}
                  className="relative rounded-2xl bg-gradient-to-b from-[#2563EB] via-[#1D4ED8] to-indigo-700 text-white p-3.5 pt-7 text-center space-y-1.5 -mt-4 shadow-lg ring-2 ring-amber-400/50"
                >
                  <span className="absolute -top-4 left-1/2 -translate-x-1/2 h-8 w-8 rounded-full bg-amber-400 text-amber-950 grid place-items-center shadow-md">
                    <Crown className="h-4 w-4" />
                  </span>
                  <div className="flex justify-center">
                    <PlayerBadgeAvatar name={podium1.name} avatarUrl={podium1.avatarUrl} id={podium1.studentId + 3} size="lg" />
                  </div>
                  <p className="text-xs font-extrabold truncate">{podium1.name}</p>
                  <p className="text-base font-black tabular-nums">
                    {podium1.points.toLocaleString("en-US")} نقطة
                  </p>
                  <span className="inline-block rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-bold">
                    المركز الأول
                  </span>
                </motion.div>
              ) : <div />}

              {podium3 ? (
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ type: "spring", stiffness: 280, damping: 22, delay: 0.18 }}
                  className="relative rounded-2xl border-2 border-amber-200/80 dark:border-amber-800/60 bg-card p-3 pt-6 text-center space-y-1.5 shadow-sm"
                >
                  <span className="absolute -top-3.5 left-1/2 -translate-x-1/2 h-7 w-7 rounded-full bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-300 text-xs font-black grid place-items-center shadow-xs">
                    3
                  </span>
                  <div className="flex justify-center">
                    <PlayerBadgeAvatar name={podium3.name} avatarUrl={podium3.avatarUrl} id={podium3.studentId + 1} size="md" />
                  </div>
                  <p className="text-xs font-extrabold truncate">{podium3.name}</p>
                  <p className="text-sm font-black text-[#2563EB] tabular-nums">
                    {podium3.points.toLocaleString("en-US")} نقطة
                  </p>
                </motion.div>
              ) : <div />}
            </div>

            {/* Ranks #4 - #50 (Staggered Entrance) */}
            <div className="space-y-2">
              {restRows.map((entry, idx) => {
                const isMe = entry.studentId === leaderboard.myRank?.studentId;
                return (
                  <motion.div
                    key={entry.studentId}
                    initial={{ opacity: 0, x: 10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: Math.min(0.025 * idx, 0.35), duration: 0.2 }}
                    className={`rounded-2xl border p-3 flex items-center justify-between gap-3 transition-colors ${
                      isMe
                        ? "border-[#2563EB] bg-[#EFF6FF] dark:bg-[#2563EB]/15 shadow-xs"
                        : "border-border/70 bg-card hover:border-border"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="h-7 w-7 shrink-0 rounded-lg bg-muted text-foreground/80 grid place-items-center text-xs font-extrabold tabular-nums">
                        {entry.rank}
                      </span>
                      <PlayerBadgeAvatar name={entry.name} avatarUrl={entry.avatarUrl} id={entry.studentId} size="sm" />
                      <div className="min-w-0">
                        <p className="text-sm font-bold truncate flex items-center gap-1.5">
                          <span className="truncate">{entry.name}</span>
                          {isMe && (
                            <span className="shrink-0 rounded-md bg-[#2563EB] text-white px-1.5 py-0.5 text-[10px] font-bold">
                              أنت
                            </span>
                          )}
                        </p>
                        {entry.currentStreak > 0 && (
                          <p className="text-[11px] text-muted-foreground font-semibold">
                            حماس {entry.currentStreak} أيام متتالية
                          </p>
                        )}
                      </div>
                    </div>
                    <span className="text-xs font-extrabold text-[#2563EB] tabular-nums shrink-0 rounded-xl bg-[#EFF6FF] dark:bg-[#2563EB]/20 px-2.5 py-1">
                      {entry.points.toLocaleString("en-US")} نقطة
                    </span>
                  </motion.div>
                );
              })}
            </div>

            {/* Friendly My Rank Summary Card (Sticky Bottom like Stitch Screen 4) */}
            {leaderboard.myRank && (
              <div className="sticky bottom-3 z-20 rounded-2xl border-2 border-[#2563EB]/40 bg-card/95 backdrop-blur-xs p-4 flex items-center justify-between gap-3 shadow-lg">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="h-11 w-11 shrink-0 rounded-xl bg-[#2563EB] text-white font-black text-base grid place-items-center shadow-xs">
                    #{leaderboard.myRank.rank}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold truncate">ترتيبك دلوقتي</p>
                    <p className="text-xs font-bold text-[#1D4ED8] dark:text-blue-300 mt-0.5">
                      {leaderboard.myRank.rank === 1
                        ? "أنت في المركز الأول — عاش يا بطل!"
                        : leaderboard.nextRankNumber
                          ? `فاضلك ${leaderboard.pointsToNextRank} نقطة بس وتطلع للمركز ${leaderboard.nextRankNumber}!`
                          : `من وسط ${leaderboard.totalParticipants} طالب`}
                    </p>
                  </div>
                </div>
                <span className="text-sm font-black text-[#2563EB] tabular-nums shrink-0">
                  {leaderboard.myRank.points.toLocaleString("en-US")} نقطة
                </span>
              </div>
            )}
          </>
        )}
      </div>
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // VIEW 6: STUDENT PAST COMPETITIONS HISTORY (تاريخ تنافساتك السابقة)
  // ═══════════════════════════════════════════════════════════════════════════
  if (view === "history") {
    const modeTitle = (mode: string) => {
      switch (mode) {
        case "live_1v1":
          return "تحدّي 1 ضد 1 لايف";
        case "deferred":
          return "تحدّي 1 ضد 1";
        case "survival":
          return "تحدّي الـ 3 قلوب";
        case "sprint60":
          return "سباق 60 ثانية";
        case "millionaire":
          return "سُلّم المليون";
        case "definitions":
          return "لعبة التعريفات";
        case "daily_challenge":
          return "تحدّي النهارده";
        case "unit_blitz":
          return "لمّ الوحدة";
        case "group_battle":
          return "بطولة جماعية لايف";
        default:
          return "تحدّي الـ 3 نجوم";
      }
    };

    return (
      <div className="max-w-xl mx-auto space-y-5 pb-10" dir="rtl">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-extrabold flex items-center gap-2">
              <History className="h-5 w-5 text-[#2563EB]" />
              سجل جولاتك وتحدياتك
            </h1>
            <p className="text-xs text-muted-foreground mt-0.5">
              كل الجولات والمبارزات اللي لعبتها وتقدر تراجع أي واحدة منها
            </p>
          </div>
          <Button
            size="sm"
            variant="outline"
            className="rounded-xl font-bold gap-1.5 text-xs"
            onClick={() => setView("map")}
          >
            <ArrowRight className="h-4 w-4" />
            الألعاب
          </Button>
        </div>

        {/* Summary Strip */}
        {historyData && (
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-2xl border border-border/70 bg-card p-3 text-center">
              <p className="text-lg font-black text-foreground tabular-nums">{historyData.summary.totalPlayed}</p>
              <p className="text-[11px] text-muted-foreground font-semibold">جولاتك</p>
            </div>
            <div className="rounded-2xl border border-border/70 bg-card p-3 text-center">
              <p className="text-lg font-black text-emerald-600 tabular-nums">{historyData.summary.totalWins}</p>
              <p className="text-[11px] text-muted-foreground font-semibold">انتصارات 1 ضد 1</p>
            </div>
            <div className="rounded-2xl border border-border/70 bg-card p-3 text-center">
              <p className="text-lg font-black text-[#2563EB] tabular-nums">{historyData.summary.avgAccuracy}%</p>
              <p className="text-[11px] text-muted-foreground font-semibold">متوسط الصح</p>
            </div>
          </div>
        )}

        {/* Filter Tabs */}
        <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-muted p-1">
          {(
            [
              ["all", "الكل"],
              ["1v1", "1 ضد 1"],
              ["solo", "فردي"],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => {
                setHistoryFilter(val);
                void loadHistory(val);
              }}
              className={`rounded-xl py-2 text-xs font-extrabold transition-all ${
                historyFilter === val
                  ? "bg-card text-[#2563EB] shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {loadingHistory ? (
          <div className="py-16 grid place-items-center">
            <Loader2 className="h-7 w-7 animate-spin text-[#2563EB]" />
          </div>
        ) : !historyData || historyData.items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-card p-8 text-center space-y-2">
            <History className="h-7 w-7 mx-auto text-muted-foreground/50" />
            <p className="text-sm font-bold">مفيش تنافسات مسجلة في القسم ده لسه</p>
            <p className="text-xs text-muted-foreground">ابدأ أول جولة وهتتسجل هنا تلقائيًا!</p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {historyData.items.map((item) => (
              <div
                key={item.duelId}
                className="rounded-2xl border border-border/70 bg-card p-3.5 space-y-2.5 shadow-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-lg bg-[#EFF6FF] dark:bg-[#2563EB]/20 text-[#2563EB] dark:text-blue-300 px-2 py-0.5 text-[10px] font-extrabold">
                        {modeTitle(item.mode)}
                      </span>
                      <span
                        className={`rounded-lg px-2 py-0.5 text-[10px] font-extrabold ${
                          item.outcome === "win"
                            ? "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                            : item.outcome === "loss"
                              ? "bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300"
                              : item.outcome === "draw"
                                ? "bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300"
                                : "bg-muted text-muted-foreground"
                        }`}
                      >
                        {item.outcome === "win"
                          ? item.isHeadToHead
                            ? "كسبت"
                            : "ناجح"
                          : item.outcome === "loss"
                            ? "خسارة"
                            : item.outcome === "draw"
                              ? "تعادل"
                              : "مكتملة"}
                      </span>
                      <span className="text-[10px] text-muted-foreground font-semibold">
                        {new Date(item.playedAt).toLocaleDateString("ar-EG", {
                          day: "numeric",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>
                    <p className="text-sm font-bold text-foreground truncate">{item.lesson}</p>
                    {item.isGroupBattle ? (
                      <p className="text-xs text-violet-600 dark:text-violet-300 font-bold">
                        بطولة جماعية لايف ({item.playerCount ?? 2} لاعبين)
                      </p>
                    ) : item.opponent ? (
                      <p className="text-xs text-muted-foreground font-semibold">
                        ضد <strong className="text-foreground">{item.opponent.name}</strong> ({item.myCorrect} - {item.opponent.correctCount})
                      </p>
                    ) : null}
                  </div>
                  <div className="shrink-0 text-left">
                    <p className="text-sm font-black text-[#2563EB] tabular-nums">+{item.myScore} نقطة</p>
                    <p className="text-[11px] text-muted-foreground font-semibold tabular-nums">
                      {item.myCorrect}/{item.totalQuestions} ({item.accuracyPercent}%)
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-border/50 text-xs">
                  <span className="text-muted-foreground font-semibold">
                    الوقت: {formatClockMMSS(item.myTimeMs)}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (item.isGroupBattle || item.mode === "group_battle") {
                        setActiveGroupFromHistory(true);
                        setActiveGroupDuelId(item.duelId);
                      } else {
                        void loadResult(item.duelId);
                      }
                    }}
                    className="font-extrabold text-[#2563EB] hover:underline flex items-center gap-1"
                  >
                    شوف نتيجتك وغلطاتك
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // VIEW 1: CALM, SCANNABLE LEVELS MAP (المستويات)
  // ═══════════════════════════════════════════════════════════════════════════
  const lp = overview?.levelProgress;
  const prof = overview?.profile;

  return (
    <div className="max-w-xl mx-auto space-y-5 pb-10" dir="rtl">
      {roomBuilderModal}
      {rulesModal}
      {mistakeGateModal}
      {incomingBanner}

      {/* Active Custom-Scope Private Room Card right on Home Screen */}
      {activeRoom && (
        <div className="rounded-2xl border-2 border-dashed border-[#2563EB]/60 bg-[#EFF6FF]/85 dark:bg-[#2563EB]/15 p-4 space-y-3 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-bold text-muted-foreground truncate">
                {activeRoom.scopeLabel ? `غرفة على: ${activeRoom.scopeLabel}` : "غرفتك الخاصة جاهزة!"}
              </p>
              <p className="text-3xl font-black tracking-[0.22em] text-[#2563EB] tabular-nums mt-0.5">
                {activeRoom.roomCode}
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#2563EB] shrink-0">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              في انتظار صاحبك...
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              onClick={handleSharePrivateRoomWhatsApp}
              className="flex-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs gap-1.5 h-9"
            >
              <Share2 className="h-3.5 w-3.5" />
              ابعت الرابط على واتساب
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                void navigator.clipboard?.writeText(activeRoom.roomCode).catch(() => {});
                toast({ title: `تم نسخ الكود: ${activeRoom.roomCode}` });
              }}
              className="rounded-xl font-bold text-xs gap-1.5 h-9"
            >
              <Copy className="h-3.5 w-3.5" />
              نسخ الكود
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => void handleCancelPrivateRoom()}
              className="rounded-xl font-bold text-xs h-9 text-muted-foreground"
            >
              إلغاء
            </Button>
          </div>
        </div>
      )}

      {/* Friendly Non-Blocking Mistake Hub Reminder Banner */}
      {unresolvedMistakesCount > 0 && (
        <div className="rounded-2xl border border-amber-200 dark:border-amber-500/30 bg-amber-50/80 dark:bg-amber-500/10 p-3.5 shadow-xs">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-9 w-9 rounded-xl bg-white dark:bg-amber-500/20 text-amber-600 dark:text-amber-300 grid place-items-center shrink-0 shadow-xs">
                <ShieldCheck className="h-4.5 w-4.5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-black text-amber-900 dark:text-amber-200">
                  عندك {unresolvedMistakesCount} {unresolvedMistakesCount === 1 ? "غلطة" : "غلطات"} في «ركن غلطاتي»
                </p>
                <p className="text-xs font-medium text-amber-800/85 dark:text-amber-200/80">
                  تقدر تلعب براحتك دلوقتي، وراجعهم في أي وقت عشان متغلطش فيهم تاني.
                </p>
              </div>
            </div>
            <Button
              size="sm"
              onClick={handleGoToMistakeHub}
              className="shrink-0 rounded-full bg-white hover:bg-amber-50 dark:bg-amber-950/60 dark:hover:bg-amber-950 text-amber-800 dark:text-amber-200 border border-amber-300/80 dark:border-amber-500/30 font-extrabold text-xs px-3.5 h-8 shadow-xs"
            >
              راجع غلطاتك
            </Button>
          </div>
        </div>
      )}

      {/* Recovery Banner if student has an unfinished duel or pending invite */}
      {!incomingChallenge && overview?.activeDuels && overview.activeDuels.length > 0 && (
        <div className="relative overflow-hidden rounded-2xl border border-blue-400/40 bg-gradient-to-l from-[#0a2472] via-[#10369c] to-[#0d2d8a] p-4 text-white flex items-center justify-between gap-3 shadow-md">
          <div className="min-w-0 z-10 flex-1 space-y-1">
            <p className="text-[11px] font-extrabold text-blue-100/90">
              {overview.activeDuels[0].mode === "group_battle"
                ? "عندك بطولة جماعية شغالة دلوقتي"
                : overview.activeDuels[0].status === "active"
                  ? "جولة غير مكتملة"
                  : "عندك تحدي مستني ردك"}
            </p>
            <p className="text-sm sm:text-base font-black text-white leading-snug break-words">
              {/^\d{4}-\d{2}-\d{2}$/.test(overview.activeDuels[0].lesson)
                ? `تحدّي النهارده (${overview.activeDuels[0].lesson})`
                : overview.activeDuels[0].lesson}
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1.5">
              {overview.activeDuels[0].mode === "group_battle" ? (
                <Button
                  size="sm"
                  className="rounded-xl bg-amber-400 hover:bg-amber-300 text-[#0b1224] font-black text-xs shadow-sm"
                  onClick={() => setActiveGroupDuelId(overview.activeDuels[0].id)}
                >
                  ارجع للبطولة
                </Button>
              ) : overview.activeDuels[0].status === "active" ? (
                <Button
                  size="sm"
                  className="rounded-xl bg-amber-400 hover:bg-amber-300 text-[#0b1224] font-black text-xs shadow-sm"
                  onClick={() => void loadDuel(overview.activeDuels[0].id)}
                >
                  كمّل الجولة
                </Button>
              ) : (
                <>
                  <Button
                    size="sm"
                    className="rounded-xl bg-amber-400 hover:bg-amber-300 text-[#0b1224] font-black text-xs shadow-sm"
                    onClick={() => void handleAcceptChallenge(overview.activeDuels[0].id)}
                  >
                    اقبل التحدي
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="rounded-xl border-white/30 bg-white/10 hover:bg-white/20 text-white font-bold text-xs"
                    onClick={() => void handleDeclineChallenge(overview.activeDuels[0].id)}
                  >
                    إلغاء
                  </Button>
                </>
              )}
            </div>
          </div>
          <img
            src="/images/games/banner-gamepad.webp"
            decoding="async"
            alt="جولة غير مكتملة"
            className="hidden sm:block h-24 w-36 rounded-xl object-cover object-center shrink-0 shadow-lg ring-1 ring-white/15"
          />
        </div>
      )}

      {/* Champions Arena — Live/Upcoming Announced Tournaments & Completed Winners (TOP OF ALL GAMES!) */}
      <ChampionsArenaSpotlight
        onOpenArena={(tid) => {
          setOpenTournamentId(tid ?? null);
          setView("tournaments");
        }}
      />

      {/* Stitch Top Profile & Navigation Card */}
      <div className="rounded-2xl border border-border/80 bg-card p-4 space-y-3 shadow-xs">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <PlayerBadgeAvatar name={studentName} avatarUrl={studentAvatar} id={1} size="md" />
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-black text-foreground truncate">ساحة الألعاب والتحدي</h1>
              <p className="text-xs font-semibold text-muted-foreground truncate">
                {studentName} · {overview?.track === "en" ? "مسار لغات" : "مسار عربي"}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleToggleSound}
              aria-label={soundMuted ? "تشغيل الصوت" : "كتم الصوت"}
              className="h-9 w-9 rounded-full bg-muted/70 hover:bg-muted border border-border/60 grid place-items-center text-muted-foreground hover:text-foreground transition-colors"
            >
              {soundMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4 text-[#2563EB]" />}
            </button>
            <button
              type="button"
              onClick={() => setRulesModalOpen(true)}
              aria-label="قواعد النقط والنجوم"
              title="قواعد النقط"
              className="h-9 w-9 rounded-full bg-muted/70 hover:bg-muted border border-border/60 grid place-items-center text-muted-foreground hover:text-foreground transition-colors"
            >
              <HelpCircle className="h-4 w-4 text-[#2563EB]" />
            </button>
          </div>
        </div>

        {/* Stat Pills Row */}
        {prof && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFFBEB] dark:bg-amber-500/15 border border-amber-200/80 dark:border-amber-500/30 text-[#B45309] dark:text-amber-300 px-3 py-1 text-xs font-extrabold tabular-nums">
              <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
              {prof.totalPoints.toLocaleString("en-US")} نقطة
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF7ED] dark:bg-orange-500/15 border border-orange-200/80 dark:border-orange-500/30 text-[#C2410C] dark:text-orange-300 px-3 py-1 text-xs font-extrabold tabular-nums">
              <Flame className="h-3.5 w-3.5 text-orange-500" />
              {prof.currentStreak} أيام حماس
            </span>
            {myWeeklyRank && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#EFF6FF] dark:bg-blue-500/15 border border-blue-200/80 dark:border-blue-500/30 text-[#1D4ED8] dark:text-blue-300 px-2.5 py-1 text-xs font-extrabold tabular-nums">
                #{myWeeklyRank} أسبوعياً
              </span>
            )}
          </div>
        )}

        {/* Quick Nav Pills Row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-0.5">
          <button
            type="button"
            onClick={() => setView("achievements")}
            className="h-10 rounded-xl bg-amber-50 hover:bg-amber-100/90 dark:bg-amber-500/15 dark:hover:bg-amber-500/25 border border-amber-300/80 dark:border-amber-400/40 text-amber-800 dark:text-amber-200 font-extrabold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Shield className="h-4 w-4 text-amber-500 shrink-0" />
            <span className="truncate">حائط الإنجازات</span>
          </button>
          <button
            type="button"
            onClick={handleOpenLeaderboard}
            className="h-10 rounded-xl bg-[#EFF6FF] hover:bg-blue-100/80 dark:bg-[#2563EB]/15 dark:hover:bg-[#2563EB]/25 border border-blue-200/80 dark:border-blue-500/30 text-[#1D4ED8] dark:text-blue-300 font-extrabold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Trophy className="h-4 w-4 text-amber-500 shrink-0" />
            <span className="truncate">لوحة الأبطال</span>
          </button>
          <button
            type="button"
            onClick={() => setView("report")}
            className="h-10 rounded-xl bg-emerald-50 hover:bg-emerald-100/80 dark:bg-emerald-500/15 dark:hover:bg-emerald-500/25 border border-emerald-200/80 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-extrabold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <BarChart3 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span className="truncate">تقرير مستواي</span>
          </button>
          <button
            type="button"
            onClick={handleOpenHistory}
            className="h-10 rounded-xl bg-muted/60 hover:bg-muted border border-border/70 text-foreground font-extrabold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <History className="h-4 w-4 text-[#2563EB] shrink-0" />
            <span className="truncate">سجلي</span>
          </button>
        </div>

        {/* Featured New Game Banner: Tug of War */}
        <button
          type="button"
          onClick={() => setView("tug_of_war")}
          className="w-full rounded-2xl border border-amber-400/45 bg-gradient-to-l from-[#0b1630] via-[#142a5c] to-[#23143c] p-3.5 text-right text-white flex items-center justify-between gap-3 shadow-sm hover:brightness-110 transition cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-11 w-11 rounded-xl bg-white p-1 grid place-items-center shrink-0 shadow-sm overflow-hidden">
              <img
                src="/images/games/icon-tug.webp"
                decoding="async"
                alt="شدّ الحبل"
                className="h-full w-full object-contain scale-110"
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-xs sm:text-sm font-black">لعبة شدّ الحبل</span>
                <span className="rounded-full bg-rose-500 px-2 py-0.5 text-[9.5px] font-black text-white">
                  جديدة
                </span>
              </div>
              <p className="text-[11px] font-semibold text-blue-100/85 truncate mt-0.5">
                شد المنافس بإجاباتك الصح وفعل «الشدّة الخارقة ×2»!
              </p>
            </div>
          </div>
          <span className="shrink-0 rounded-xl bg-amber-400 px-3 py-1.5 text-[11px] font-black text-[#0b1224]">
            العب الآن
          </span>
        </button>
      </div>

      {/* Instant Available Classmates Online Panel (Visible immediately on entering Arena) */}
      <div className="rounded-2xl border border-emerald-200/80 dark:border-emerald-500/30 bg-card p-4 space-y-3 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse shrink-0" />
            <h2 className="text-sm sm:text-base font-black text-foreground truncate">
              مين متاح للتحدي دلوقتي؟
            </h2>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-black shrink-0 ${
                hubAvailableCount > 0
                  ? "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80"
                  : "bg-muted text-muted-foreground"
              }`}
            >
              {hubAvailableCount} متاح الآن
            </span>
          </div>

          <button
            type="button"
            disabled={loadingHubPeers}
            onClick={() => void loadHubPeers(hubPeerQuery, selectedSubject || overview?.activeSubject || "")}
            className="h-8 px-2.5 rounded-xl border border-border bg-background hover:bg-muted text-[11px] font-extrabold text-muted-foreground hover:text-foreground inline-flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingHubPeers ? "animate-spin text-[#2563EB]" : ""}`} />
            تحديث
          </button>
        </div>

        {/* Quick Peer Search + Lesson Picker for 1-Click Direct Challenge */}
        {(() => {
          const unlockedLessons = (overview?.units || []).flatMap((u) =>
            u.lessons.filter((l) => l.unlocked),
          );
          const pickedHubLesson =
            unlockedLessons.find((l) => `${l.unit}|||${l.lesson}` === hubChallengeLessonKey) ||
            nextActiveLesson ||
            unlockedLessons[0] ||
            null;

          return (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-muted-foreground absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={hubPeerQuery}
                    onChange={(e) => setHubPeerQuery(e.target.value)}
                    placeholder="ابحث عن زميلك بالاسم لتحديه..."
                    className="w-full h-9 rounded-xl border border-border bg-background pr-8 pl-3 text-xs font-semibold focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
                {unlockedLessons.length > 0 && (
                  <select
                    value={pickedHubLesson ? `${pickedHubLesson.unit}|||${pickedHubLesson.lesson}` : ""}
                    onChange={(e) => setHubChallengeLessonKey(e.target.value)}
                    aria-label="الدرس المختار للتحدي المباشر"
                    className="h-9 w-full rounded-xl border border-border bg-background px-2.5 text-xs font-bold"
                  >
                    {(overview?.units || []).map((u) => {
                      const unitUnlocked = u.lessons.filter((l) => l.unlocked);
                      if (unitUnlocked.length === 0) return null;
                      return (
                        <optgroup key={u.unit} label={u.unit}>
                          {unitUnlocked.map((l) => (
                            <option key={`${l.unit}|||${l.lesson}`} value={`${l.unit}|||${l.lesson}`}>
                              {l.lesson}
                            </option>
                          ))}
                        </optgroup>
                      );
                    })}
                  </select>
                )}
              </div>

              {pickedHubLesson && (
                <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] px-3 py-2 text-[11.5px] leading-relaxed flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="font-black text-emerald-700 dark:text-emerald-300">التحدي الحالي على:</span>
                  <span className="font-bold text-foreground/85">{pickedHubLesson.unit}</span>
                  <span className="text-muted-foreground">•</span>
                  <span className="font-extrabold text-foreground">{pickedHubLesson.lesson}</span>
                </div>
              )}

              {loadingHubPeers && hubPeers.length === 0 ? (
                <div className="py-4 flex items-center justify-center gap-2 text-xs text-muted-foreground font-bold">
                  <Loader2 className="h-4 w-4 animate-spin text-[#2563EB]" />
                  جاري البحث عن المتاحين للتحدي الآن...
                </div>
              ) : hubPeers.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border bg-muted/25 p-3.5 text-center space-y-1.5">
                  <p className="text-xs font-bold text-foreground/85">
                    {hubPeerQuery.trim().length >= 2
                      ? "مفيش طالب بالاسم ده في نفس المسار."
                      : "مفيش طلاب فاتحين ساحة التحدي في مسارك في اللحظة دي."}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    ابحث باسم صاحبك فوق أو اعمل «غرفة 1 ضد 1» تحت وابعتله الرابط على واتساب!
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {hubPeers.map((peer) => {
                    const isOutgoingThis = outgoingChallenges.some((c) => c.opponentId === peer.studentId);
                    const busyNow = peer.isOnline && peer.inActiveChallenge;
                    const waitingSpecific =
                      peer.waitingUnit && peer.waitingLesson
                        ? unlockedLessons.find(
                            (l) => l.unit === peer.waitingUnit && l.lesson === peer.waitingLesson,
                          ) || pickedHubLesson
                        : pickedHubLesson;

                    return (
                      <div
                        key={peer.studentId}
                        className="rounded-xl border border-border/80 bg-background p-3 flex flex-col gap-2"
                      >
                        <div className="flex items-center justify-between gap-2.5">
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <PlayerBadgeAvatar
                              name={peer.name}
                              avatarUrl={peer.avatarUrl}
                              id={peer.studentId}
                              size="sm"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-black text-foreground leading-snug break-words">
                                <bdi>{peer.name}</bdi>
                              </p>
                              <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-bold mt-0.5">
                                {busyNow ? (
                                  <span className="text-amber-600 dark:text-amber-400">
                                    🟡 {peer.activeChallengeLabel || "في تحدي الآن"}
                                  </span>
                                ) : peer.isOnline ? (
                                  <span className="text-emerald-600 dark:text-emerald-400">
                                    🟢 متاح للتحدي
                                  </span>
                                ) : (
                                  <span className="text-muted-foreground">غير متواجد الآن</span>
                                )}
                                <span className="text-muted-foreground">· {peer.wins} فوز</span>
                              </div>
                            </div>
                          </div>

                          {busyNow && peer.spectatableDuelId ? (
                            <Button
                              size="sm"
                              onClick={() => setSpectateDuelId(peer.spectatableDuelId!)}
                              className="shrink-0 h-8 rounded-xl bg-[#0B1533] hover:bg-[#13224f] text-[#F5B800] font-black text-[11px] px-3 cursor-pointer"
                            >
                              اتفرج لايف
                            </Button>
                          ) : busyNow ? (
                            <span className="shrink-0 rounded-lg bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-200 px-2.5 py-1 text-[10.5px] font-black">
                              مشغول
                            </span>
                          ) : peer.isOnline ? (
                            <Button
                              size="sm"
                              disabled={!waitingSpecific || challengingId === peer.studentId || isOutgoingThis}
                              onClick={() => void handleChallengeOpponent(peer.studentId, waitingSpecific)}
                              className={`shrink-0 h-8 rounded-xl text-white font-black text-[11px] px-3 cursor-pointer ${
                                isOutgoingThis
                                  ? "bg-amber-500 hover:bg-amber-500"
                                  : "bg-emerald-600 hover:bg-emerald-700"
                              }`}
                            >
                              {challengingId === peer.studentId ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : isOutgoingThis ? (
                                "تم الإرسال"
                              ) : (
                                "تحدّاه ⚔️"
                              )}
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleOpenRoomBuilder("1v1")}
                              className="shrink-0 h-8 rounded-xl text-[10.5px] font-extrabold px-2.5 cursor-pointer"
                            >
                              دعوة بغرفة
                            </Button>
                          )}
                        </div>

                        {peer.waitingLesson ? (
                          <div className="rounded-lg bg-[#EFF6FF] dark:bg-[#2563EB]/15 border border-[#2563EB]/20 px-2.5 py-1.5 text-[10.5px] leading-relaxed font-bold text-[#1D4ED8] dark:text-blue-200">
                            مستني في: {peer.waitingUnit ? `${peer.waitingUnit} · ` : ""}
                            {peer.waitingLesson}
                          </div>
                        ) : (
                          waitingSpecific && (
                            <div className="rounded-lg bg-muted/50 px-2.5 py-1.5 text-[10.5px] leading-relaxed text-muted-foreground">
                              <span className="font-bold text-foreground/80">{waitingSpecific.unit}</span>
                              {" · "}
                              <span>{waitingSpecific.lesson}</span>
                            </div>
                          )
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          );
        })()}
      </div>

      {/* Always-Visible Classmate 1v1 Spectator Radar (right at the top!) */}
      <div className="rounded-2xl border border-[#2563EB]/30 bg-card p-4 space-y-3 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                live1v1Matches.length > 0 ? "bg-red-500 animate-pulse" : "bg-emerald-500"
              }`}
            />
            <h2 className="text-sm font-black text-foreground truncate">
              مواجهات زمايلك (1 ضد 1) — ساحة المتفرجين
            </h2>
          </div>
          <button
            type="button"
            onClick={() => void fetchLive1v1Matches()}
            className="text-[11px] font-extrabold text-[#2563EB] hover:underline shrink-0 cursor-pointer"
          >
            تحديث الآن
          </button>
        </div>

        {live1v1Matches.length > 0 ? (
          <div className="space-y-2">
            {live1v1Matches.slice(0, 5).map((m) => (
              <div
                key={m.duelId}
                className="rounded-xl bg-red-500/5 border border-red-500/25 px-3 py-2.5 flex items-center justify-between gap-2.5"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-black text-foreground truncate">
                    <span className="px-1.5 py-0.5 rounded bg-red-500 text-white text-[9px] font-black shrink-0">
                      مباشر
                    </span>
                    <span className="truncate">
                      {m.player1.name} <span className="text-[#2563EB]">ضد</span> {m.player2.name}
                    </span>
                  </div>
                  <div className="text-[10.5px] font-semibold text-muted-foreground truncate tabular-nums mt-0.5">
                    {m.lesson} · النتيجة الآن {m.player1.score} — {m.player2.score}
                  </div>
                </div>
                <Button
                  size="sm"
                  onClick={() => setSpectateDuelId(m.duelId)}
                  className="h-8 px-3 rounded-xl bg-[#0B1533] hover:bg-[#13224f] text-[#F5B800] text-[11px] font-black shrink-0 cursor-pointer"
                >
                  ادخل اتفرج
                </Button>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-xl bg-muted/40 border border-dashed border-border px-3 py-2.5 text-xs font-semibold text-muted-foreground">
            مفيش مواجهة (1 ضد 1) شغالة في الثانية دي — أول ما اتنين من زمايلك يبدأوا تحدي هتظهرلك هنا فوراً بزر «ادخل اتفرج»!
          </div>
        )}

        {recent1v1Matches.length > 0 && (
          <div className="space-y-1.5 pt-1 border-t border-border/60">
            <div className="text-[11px] font-extrabold text-muted-foreground">
              آخر مواجهات زمايلك (1 ضد 1) اليوم:
            </div>
            <div className="space-y-1.5">
              {recent1v1Matches.slice(0, 4).map((m) => (
                <div
                  key={m.duelId}
                  className="rounded-xl bg-muted/30 border border-border/70 px-3 py-2 flex items-center justify-between gap-2.5"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-foreground truncate">
                      {m.player1.name} <span className="text-[#2563EB] mx-0.5">ضد</span>{" "}
                      {m.player2.name}
                    </div>
                    <div className="text-[10.5px] font-semibold text-muted-foreground truncate tabular-nums">
                      {m.lesson} · انتهت {m.player1.score} — {m.player2.score}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setSpectateDuelId(m.duelId)}
                    className="h-7 px-2.5 rounded-lg text-[11px] font-extrabold shrink-0 cursor-pointer"
                  >
                    عرض المواجهة
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Stitch Hero 1v1 Live Duel Card */}
      <div className="rounded-2xl border border-border/80 bg-card overflow-hidden shadow-md">
        <div className="bg-gradient-to-l from-[#2563EB] to-[#1D4ED8] p-4 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-10 w-10 rounded-xl bg-white/15 border border-white/20 grid place-items-center shrink-0">
              <Swords className="h-5 w-5 text-white" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-black truncate">غرف التنافس المباشر لايف</h2>
              <p className="text-xs text-blue-100 font-semibold truncate">
                العب 1 ضد 1 أو بطولة جماعية (3 – 30 طالب) بترتيب لايف!
              </p>
            </div>
          </div>
          <span className="shrink-0 inline-flex items-center gap-1.5 rounded-full bg-white text-[#1D4ED8] px-2.5 py-1 text-[11px] font-black shadow-xs">
            <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
            لايف
          </span>
        </div>

        <div className="p-4 space-y-3">
          {/* Primary Room Actions: 1v1 + Group Battle Royale */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <Button
              disabled={creatingRoom}
              onClick={() => handleOpenRoomBuilder("1v1")}
              className="h-11 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] border-b-2 border-[#1E40AF] text-white font-extrabold text-xs gap-1.5 shadow-xs"
            >
              {creatingRoom ? <Loader2 className="h-4 w-4 animate-spin" /> : <Swords className="h-4 w-4" />}
              غرفة 1 ضد 1 (اختار الدروس)
            </Button>
            <Button
              disabled={creatingRoom}
              onClick={() => handleOpenRoomBuilder("group")}
              className="h-11 rounded-xl bg-violet-600 hover:bg-violet-700 border-b-2 border-violet-800 text-white font-extrabold text-xs gap-1.5 shadow-xs"
            >
              {creatingRoom ? <Loader2 className="h-4 w-4 animate-spin" /> : <Users className="h-4 w-4" />}
              بطولة جماعية (3 – 30 طالب)
            </Button>
          </div>

          {/* Join any 1v1 or Group Battle room by 4-digit code */}
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              inputMode="numeric"
              maxLength={4}
              value={roomCodeInput}
              onChange={(e) => setRoomCodeInput(e.target.value.replace(/\D/g, "").slice(0, 4))}
              placeholder="معاك كود غرفة 4 أرقام؟ اكتبه هنا"
              className="flex-1 min-w-0 h-11 rounded-xl border border-border bg-muted/40 px-3 text-center text-sm font-black tracking-widest tabular-nums focus:outline-none focus:border-[#2563EB] focus:bg-background"
            />
            <Button
              disabled={joiningRoom || roomCodeInput.length !== 4}
              onClick={() => void handleJoinPrivateRoomByCode()}
              className="shrink-0 h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 border-b-2 border-emerald-800 text-white font-extrabold text-xs px-5"
            >
              {joiningRoom ? <Loader2 className="h-4 w-4 animate-spin" /> : "ادخل"}
            </Button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/50">
            <span className="text-[11px] font-bold text-muted-foreground">عدد أسئلة الغرفة:</span>
            <div className="flex items-center gap-1.5">
              {[5, 10, 15, 20].map((cnt) => (
                <button
                  key={cnt}
                  type="button"
                  onClick={() => setSelectedQuestionCount(cnt)}
                  className={`h-7 min-w-[32px] px-2.5 rounded-lg text-[11px] font-extrabold tabular-nums transition-all ${
                    selectedQuestionCount === cnt
                      ? "bg-[#2563EB] text-white shadow-xs"
                      : "bg-muted text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {cnt}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Stitch Quick Challenge Modes Section */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between px-0.5">
          <h2 className="text-sm font-black text-foreground">ألعاب سريعة تشعل الحماس</h2>
          <span className="text-[11px] font-bold text-muted-foreground">7 ألعاب جاهزة</span>
        </div>

        {/* Full-Width Daily Challenge Gradient Banner */}
        {overview?.dailyChallenge && (
          <button
            type="button"
            disabled={startingFallback === "daily"}
            onClick={() => void handleStartDailyChallenge()}
            className="w-full text-right rounded-2xl bg-gradient-to-l from-[#2563EB] to-[#1D4ED8] hover:brightness-105 p-4 text-white flex items-center justify-between gap-3 shadow-md transition-all active:scale-[0.99]"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-12 w-12 rounded-xl bg-white p-1 grid place-items-center shrink-0 shadow-sm overflow-hidden">
                {startingFallback === "daily" ? (
                  <Loader2 className="h-5 w-5 animate-spin text-[#2563EB]" />
                ) : (
                  <img
                    src="/images/games/icon-daily.webp"
                    decoding="async"
                    alt="تحدّي النهارده"
                    className="h-full w-full object-contain"
                  />
                )}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm sm:text-base font-black">تحدّي النهارده</span>
                  <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-extrabold">
                    {overview.dailyChallenge.completed ? "مكتمل" : "جديد اليوم"}
                  </span>
                </div>
                <p className="text-xs text-blue-100 font-semibold truncate mt-0.5">
                  {overview.dailyChallenge.completed
                    ? `جبت ${overview.dailyChallenge.correctCount} من ${overview.dailyChallenge.totalQuestions} النهارده — اضغط للمراجعة`
                    : "حافظ على حماس الأيام · نفس الـ 5 أسئلة لكل زمايلك"}
                </p>
              </div>
            </div>
            <ChevronLeft className="h-5 w-5 text-white/80 shrink-0" />
          </button>
        )}

        {/* (Champions Arena moved to top of Games Hub for immediate access) */}

        {/* 2x2 Quick Modes Grid */}
        {nextActiveLesson && (
          <div className="grid grid-cols-2 gap-2.5">
            {/* Millionaire Ladder */}
            <button
              type="button"
              disabled={Boolean(startingFallback)}
              onClick={() => openGameScopePicker("millionaire")}
              className="text-right rounded-2xl border border-border/80 bg-card hover:border-indigo-300 dark:hover:border-indigo-500/50 p-3.5 space-y-2.5 shadow-xs transition-all active:scale-[0.98]"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="h-12 w-12 rounded-xl bg-white border border-amber-200/70 p-0.5 grid place-items-center shadow-xs overflow-hidden">
                  {startingFallback === "millionaire" ? (
                    <Loader2 className="h-5 w-5 animate-spin text-amber-500" />
                  ) : (
                    <img
                      src="/images/games/icon-trophy.webp"
                      decoding="async"
                      alt="سُلّم المليون"
                      className="h-full w-full object-contain"
                    />
                  )}
                </div>
                <span className="rounded-full bg-[#EEF2FF] dark:bg-indigo-500/15 text-[#4338CA] dark:text-indigo-300 px-2 py-0.5 text-[10px] font-extrabold">
                  3 مساعدات
                </span>
              </div>
              <div>
                <p className="text-sm font-black text-foreground">سُلّم المليون</p>
                <p className="text-[11px] text-muted-foreground font-semibold mt-0.5">اطلع السُلّم واكسب القمة</p>
              </div>
            </button>

            {/* 60-Second Sprint */}
            <button
              type="button"
              disabled={Boolean(startingFallback)}
              onClick={() => openGameScopePicker("sprint60")}
              className="text-right rounded-2xl border border-border/80 bg-card hover:border-orange-300 dark:hover:border-orange-500/50 p-3.5 space-y-2.5 shadow-xs transition-all active:scale-[0.98]"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="h-12 w-12 rounded-xl bg-white border border-orange-200/70 p-0.5 grid place-items-center shadow-xs overflow-hidden">
                  {startingFallback === "sprint60" ? (
                    <Loader2 className="h-5 w-5 animate-spin text-[#F97316]" />
                  ) : (
                    <img
                      src="/images/games/icon-sprint.webp"
                      decoding="async"
                      alt="سباق 60 ثانية"
                      className="h-full w-full object-contain"
                    />
                  )}
                </div>
                <span className="rounded-full bg-[#FFF7ED] dark:bg-orange-500/15 text-[#C2410C] dark:text-orange-300 px-2 py-0.5 text-[10px] font-extrabold tabular-nums">
                  60 ث
                </span>
              </div>
              <div>
                <p className="text-sm font-black text-foreground">سباق 60 ثانية</p>
                <p className="text-[11px] text-muted-foreground font-semibold mt-0.5">جاوب بأقصى سرعة</p>
              </div>
            </button>

            {/* 3-Hearts Survival */}
            <button
              type="button"
              disabled={Boolean(startingFallback)}
              onClick={() => openGameScopePicker("survival")}
              className="text-right rounded-2xl border border-border/80 bg-card hover:border-rose-300 dark:hover:border-rose-500/50 p-3.5 space-y-2.5 shadow-xs transition-all active:scale-[0.98]"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="h-12 w-12 rounded-xl bg-white border border-rose-200/70 p-0.5 grid place-items-center shadow-xs overflow-hidden">
                  {startingFallback === "survival" ? (
                    <Loader2 className="h-5 w-5 animate-spin text-[#F43F5E]" />
                  ) : (
                    <img
                      src="/images/games/icon-hearts.webp"
                      decoding="async"
                      alt="تحدّي الـ 3 قلوب"
                      className="h-full w-full object-contain"
                    />
                  )}
                </div>
                <span className="rounded-full bg-[#FFF1F2] dark:bg-rose-500/15 text-[#BE123C] dark:text-rose-300 px-2 py-0.5 text-[10px] font-extrabold">
                  3 قلوب
                </span>
              </div>
              <div>
                <p className="text-sm font-black text-foreground">تحدّي الـ 3 قلوب</p>
                <p className="text-[11px] text-muted-foreground font-semibold mt-0.5">5 صح يرجّعوا قلب</p>
              </div>
            </button>

            {/* Definitions Challenge */}
            <button
              type="button"
              disabled={Boolean(startingFallback)}
              onClick={() => openGameScopePicker("definitions")}
              className="text-right rounded-2xl border border-border/80 bg-card hover:border-sky-300 dark:hover:border-sky-500/50 p-3.5 space-y-2.5 shadow-xs transition-all active:scale-[0.98]"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="h-12 w-12 rounded-xl bg-white border border-sky-200/70 p-0.5 grid place-items-center shadow-xs overflow-hidden">
                  {startingFallback === "definitions" ? (
                    <Loader2 className="h-5 w-5 animate-spin text-[#0EA5E9]" />
                  ) : (
                    <img
                      src="/images/games/icon-book.webp"
                      decoding="async"
                      alt="لعبة التعريفات"
                      className="h-full w-full object-contain scale-105"
                    />
                  )}
                </div>
                <span className="rounded-full bg-[#F0F9FF] dark:bg-sky-500/15 text-[#0369A1] dark:text-sky-300 px-2 py-0.5 text-[10px] font-extrabold">
                  سريع
                </span>
              </div>
              <div>
                <p className="text-sm font-black text-foreground">لعبة التعريفات</p>
                <p className="text-[11px] text-muted-foreground font-semibold mt-0.5">اختبر حفظك للتعريفات</p>
              </div>
            </button>

            {/* Matching Game */}
            <button
              type="button"
              onClick={() => openGameScopePicker("matching_game")}
              className="text-right rounded-2xl border border-blue-200/80 dark:border-blue-500/35 bg-card hover:border-blue-400 p-3.5 space-y-2.5 shadow-xs transition-all active:scale-[0.98] cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="h-12 w-12 rounded-xl bg-white border border-blue-200/70 p-0.5 grid place-items-center shadow-xs overflow-hidden">
                  <img
                    src="/images/games/icon-matching.webp"
                    decoding="async"
                    alt="توصيل المصطلحات"
                    className="h-full w-full object-contain scale-105"
                  />
                </div>
                <span className="rounded-full bg-blue-50 dark:bg-blue-500/15 text-[#1D4ED8] dark:text-blue-300 px-2 py-0.5 text-[10px] font-extrabold">
                  جديدة
                </span>
              </div>
              <div>
                <p className="text-sm font-black text-foreground">توصيل المصطلحات</p>
                <p className="text-[11px] text-muted-foreground font-semibold mt-0.5">وصّل العمود (أ) بـ (ب)</p>
              </div>
            </button>

            {/* Fill-in-the-Blank Game */}
            <button
              type="button"
              onClick={() => openGameScopePicker("fill_blank")}
              className="text-right rounded-2xl border border-emerald-200/80 dark:border-emerald-500/35 bg-card hover:border-emerald-400 p-3.5 space-y-2.5 shadow-xs transition-all active:scale-[0.98] cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="h-12 w-12 rounded-xl bg-white border border-emerald-200/70 p-0.5 grid place-items-center shadow-xs overflow-hidden">
                  <img
                    src="/images/games/icon-fill-blank.webp"
                    decoding="async"
                    alt="املأ الفراغات"
                    className="h-full w-full object-contain scale-105"
                  />
                </div>
                <span className="rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 text-[10px] font-extrabold">
                  جديدة
                </span>
              </div>
              <div>
                <p className="text-sm font-black text-foreground">املأ الفراغات</p>
                <p className="text-[11px] text-muted-foreground font-semibold mt-0.5">كمّل الجملة بالمصطلح</p>
              </div>
            </button>
          </div>
        )}
      </div>

        {/* ── Unified Game Scope Picker Modal (Lesson / Unit / Full Curriculum) ── */}
        {scopePickerGame && overview && (() => {
          const gameMeta: Record<PickableGame, { title: string; icon: string; badge: string }> = {
            millionaire: { title: "سُلّم المليون", icon: "/images/games/icon-trophy.webp", badge: "3 مساعدات" },
            sprint60: { title: "سباق 60 ثانية", icon: "/images/games/icon-sprint.webp", badge: "60 ث" },
            survival: { title: "تحدّي الـ 3 قلوب", icon: "/images/games/icon-hearts.webp", badge: "3 قلوب" },
            definitions: { title: "لعبة التعريفات", icon: "/images/games/icon-book.webp", badge: "سريع" },
            matching_game: { title: "توصيل المصطلحات", icon: "/images/games/icon-matching.webp", badge: "جديدة" },
            fill_blank: { title: "املأ الفراغات", icon: "/images/games/icon-fill-blank.webp", badge: "جديدة" },
          };
          const meta = gameMeta[scopePickerGame];
          const activeUnitObj =
            overview.units.find((u) => u.unit === scopePickerUnit) || overview.units[0];
          const totalLessons = overview.units.reduce((acc, u) => acc + u.lessons.length, 0);

          return (
            <div
              className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs overflow-y-auto flex items-end sm:items-center justify-center p-0 sm:p-4"
              onClick={() => setScopePickerGame(null)}
            >
              <div
                dir="rtl"
                onClick={(e) => e.stopPropagation()}
                className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-card border border-border shadow-2xl p-4 sm:p-5 space-y-4 max-h-[90dvh] overflow-y-auto animate-in fade-in slide-in-from-bottom-4 duration-200"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="h-12 w-12 rounded-2xl bg-white border border-border/80 p-1 grid place-items-center shadow-xs shrink-0 overflow-hidden">
                      <img src={meta.icon} alt={meta.title} className="h-full w-full object-contain" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-base font-black text-foreground truncate">{meta.title}</h3>
                      <p className="text-[11px] font-semibold text-muted-foreground">
                        اختار عاوز تلعب على إيه قبل ما نبدأ
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setScopePickerGame(null)}
                    className="h-8 w-8 rounded-full border border-border bg-muted/40 hover:bg-muted grid place-items-center text-muted-foreground cursor-pointer shrink-0"
                    aria-label="إغلاق"
                  >
                    ✕
                  </button>
                </div>

                {/* 3 Scope Options */}
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: "lesson" as const, label: "درس واحد", sub: "مركّز", emoji: "🎯" },
                    { id: "unit" as const, label: "وحدة كاملة", sub: `${overview.units.length} وحدات`, emoji: "📚" },
                    { id: "all" as const, label: "المنهج كله", sub: `${totalLessons} درس`, emoji: "🌍" },
                  ].map((opt) => {
                    const active = scopePickerMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setScopePickerMode(opt.id)}
                        className={`rounded-2xl border p-3 text-center space-y-1 transition-all cursor-pointer ${
                          active
                            ? "border-[#0055EE] bg-[#EEF4FF] dark:bg-blue-500/15 ring-2 ring-[#0055EE]/20"
                            : "border-border bg-background hover:border-blue-300"
                        }`}
                      >
                        <div className="text-xl leading-none">{opt.emoji}</div>
                        <div className={`text-xs font-black ${active ? "text-[#0044CC] dark:text-blue-300" : "text-foreground"}`}>
                          {opt.label}
                        </div>
                        <div className="text-[10px] font-semibold text-muted-foreground">{opt.sub}</div>
                      </button>
                    );
                  })}
                </div>

                {/* Dynamic Unit / Lesson Selectors */}
                {scopePickerMode !== "all" && (
                  <div className="space-y-2.5">
                    <div className="space-y-1">
                      <label className="text-[11px] font-extrabold text-muted-foreground block">اختر الوحدة</label>
                      <select
                        value={activeUnitObj?.unit || ""}
                        onChange={(e) => {
                          const newUnit = e.target.value;
                          setScopePickerUnit(newUnit);
                          const uObj = overview.units.find((u) => u.unit === newUnit);
                          setScopePickerLesson(uObj?.lessons[0]?.lesson || "");
                        }}
                        className="w-full h-11 rounded-xl border border-border bg-background px-3 text-xs font-bold"
                      >
                        {overview.units.map((u) => (
                          <option key={u.unit} value={u.unit}>
                            {u.unit}
                          </option>
                        ))}
                      </select>
                    </div>

                    {scopePickerMode === "lesson" && activeUnitObj && (
                      <div className="space-y-1">
                        <label className="text-[11px] font-extrabold text-muted-foreground block">اختر الدرس</label>
                        <select
                          value={scopePickerLesson || activeUnitObj.lessons[0]?.lesson || ""}
                          onChange={(e) => setScopePickerLesson(e.target.value)}
                          className="w-full h-11 rounded-xl border border-border bg-background px-3 text-xs font-bold"
                        >
                          {activeUnitObj.lessons.map((l) => (
                            <option key={l.lesson} value={l.lesson}>
                              {l.lesson}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                )}

                {scopePickerMode === "all" && (
                  <div className="rounded-2xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 p-3 text-xs font-bold text-emerald-800 dark:text-emerald-200 text-center">
                    أسئلة متنوعة من جميع الوحدات ({overview.units.length} وحدات · {totalLessons} درس)!
                  </div>
                )}

                <Button
                  type="button"
                  onClick={confirmGameScopeStart}
                  className="w-full h-12 rounded-2xl bg-[#0055EE] hover:bg-[#0044CC] text-white font-black text-sm shadow-md cursor-pointer"
                >
                  ابدأ اللعب الآن
                </Button>
              </div>
            </div>
          );
        })()}

      {/* Solo Curriculum Section Header + Coverage Card */}
      {lp && (
        <div className="space-y-2.5 pt-1">
          <div className="flex items-center justify-between px-0.5">
            <h2 className="text-sm font-black text-foreground">اختار درسك وابدأ التحدي</h2>
            <span className="rounded-full bg-[#ECFDF5] dark:bg-emerald-500/15 text-[#047857] dark:text-emerald-300 px-2.5 py-0.5 text-[10px] font-extrabold">
              كل الدروس مفتوحة
            </span>
          </div>

          {(() => {
            const totalQ = lp.totalCurriculumQuestions ?? 0;
            const solvedQ = lp.solvedCurriculumQuestions ?? 0;
            const remainingQ = lp.remainingCurriculumQuestions ?? Math.max(0, totalQ - solvedQ);
            const covPct = lp.curriculumCoveragePercent ?? (totalQ > 0 ? Math.round((solvedQ / totalQ) * 100) : 0);
            return (
              <div className="rounded-2xl border border-border/80 bg-card p-4 space-y-2.5 shadow-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-foreground">مشوارك في المنهج</span>
                  <span className="rounded-full bg-[#EFF6FF] dark:bg-[#2563EB]/20 text-[#2563EB] dark:text-blue-300 px-2.5 py-0.5 text-xs font-black tabular-nums">
                    {covPct}%
                  </span>
                </div>
                <div
                  className="h-2.5 w-full rounded-full bg-muted overflow-hidden"
                  role="progressbar"
                  aria-valuenow={covPct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className="h-full rounded-full bg-gradient-to-l from-emerald-500 to-[#2563EB] transition-all duration-500"
                    style={{ width: `${Math.max(4, covPct)}%` }}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-semibold text-muted-foreground">
                  <span>
                    حلّيت <strong className="text-foreground tabular-nums">{solvedQ}</strong> من أصل{" "}
                    <strong className="text-foreground tabular-nums">{totalQ}</strong> سؤال في {lp.totalLevels} درس
                  </span>
                  <span>
                    {remainingQ === 0
                      ? "مقفّل المنهج 100%"
                      : `جمّعت ${lp.totalStarsEarned ?? 0}/${lp.maxStars ?? lp.totalLevels * 3} نجمة`}
                  </span>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* Subject Switcher if multiple subjects exist */}
      {overview && overview.subjects.length > 1 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {overview.subjects.map((subj) => (
            <button
              key={subj}
              type="button"
              onClick={() => {
                setSelectedSubject(subj);
                void loadOverview(subj);
              }}
              className={`shrink-0 rounded-xl px-3.5 py-2 text-xs font-bold border transition-all ${
                activeSubject === subj
                  ? "bg-[#2563EB] text-white border-[#2563EB]"
                  : "bg-card text-muted-foreground border-border"
              }`}
            >
              {subj}
            </button>
          ))}
        </div>
      )}

      {/* Collapsible Units — Only Active Unit Expanded by Default (Zero Wall of Text!) */}
      {!overview || overview.units.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card p-8 text-center space-y-2">
          <Sparkles className="h-7 w-7 mx-auto text-muted-foreground/60" />
          <p className="text-sm font-bold">مفيش دروس متاحة للعب دلوقتي</p>
        </div>
      ) : (
        <div className="space-y-3">
          {overview.units.map((unitGroup, uIdx) => {
            const isExpanded = expandedUnit === unitGroup.unit;
            return (
              <div
                key={unitGroup.unit}
                className="rounded-2xl border border-border/70 bg-card overflow-hidden"
              >
                {/* Unit Header (Tap to Expand/Collapse) */}
                <button
                  type="button"
                  onClick={() => setExpandedUnit(isExpanded ? null : unitGroup.unit)}
                  className="w-full text-right p-4 flex items-center justify-between gap-3 hover:bg-muted/30 transition-colors"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-[#2563EB]">الوحدة {uIdx + 1}</span>
                      <span className="text-xs text-muted-foreground">
                        · حلّيت {unitGroup.solvedQuestionsCount ?? 0} من {unitGroup.totalQuestionsCount ?? 0} سؤال ({unitGroup.coveragePercent ?? 0}%)
                      </span>
                    </div>
                    <h3
                      dir={overview?.track === "en" ? "ltr" : "rtl"}
                      className={`text-sm sm:text-base font-bold leading-snug line-clamp-2 ${
                        overview?.track === "en" ? "text-left" : "text-right"
                      }`}
                    >
                      {formatUnitTitleForDisplay(unitGroup.unit, overview?.track === "en")}
                    </h3>
                  </div>
                  <ChevronDown
                    className={`h-5 w-5 text-muted-foreground shrink-0 transition-transform ${
                      isExpanded ? "rotate-180" : ""
                    }`}
                  />
                </button>

                {/* Subtle Unit Question Coverage Line */}
                <div className="px-4 pb-3">
                  <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#2563EB] transition-all duration-300"
                      style={{ width: `${unitGroup.coveragePercent ?? unitGroup.progressPercent}%` }}
                    />
                  </div>
                </div>

                {/* Expanded Lessons List — Every Lesson Open + 3 Stars + Lesson Champion */}
                {isExpanded && (
                  <div className="px-4 pb-4 space-y-2 border-t border-border/50 pt-3">
                    {unitGroup.lessons.map((lessonCard, lIdx) => {
                      const stars = lessonCard.stars ?? 0;
                      const isMastered = stars >= 3;
                      return (
                        <button
                          key={`${lessonCard.unit}-${lessonCard.lesson}`}
                          type="button"
                          onClick={() => handleOpenLessonLobby(lessonCard)}
                          className={`w-full text-right rounded-xl p-3 flex items-center justify-between gap-3 transition-all ${
                            isMastered
                              ? "bg-emerald-50/60 dark:bg-emerald-500/10 border border-emerald-200/70 dark:border-emerald-500/20"
                              : "hover:bg-[#EFF6FF]/70 dark:hover:bg-[#2563EB]/10 border border-border/50"
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              className={`h-9 w-9 shrink-0 rounded-xl grid place-items-center font-bold text-sm ${
                                isMastered
                                  ? "bg-emerald-600 text-white"
                                  : stars > 0
                                    ? "bg-amber-500 text-white"
                                    : "bg-[#2563EB] text-white"
                              }`}
                            >
                              {isMastered ? <Check className="h-4 w-4 stroke-[3]" /> : lIdx + 1}
                            </div>

                            <div className="min-w-0 space-y-1">
                              <p
                                dir="auto"
                                className="text-sm font-bold leading-snug line-clamp-2"
                              >
                                {lessonCard.lesson}
                              </p>
                              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                                <span className="inline-flex items-center gap-0.5" aria-label={`${stars} من 3 نجوم`}>
                                  {[1, 2, 3].map((s) => (
                                    <Star
                                      key={s}
                                      className={`h-3.5 w-3.5 ${
                                        s <= stars
                                          ? "text-amber-500 fill-amber-400"
                                          : "text-muted-foreground/30"
                                      }`}
                                    />
                                  ))}
                                </span>
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                                    (lessonCard.remainingQuestionsCount ?? 1) === 0
                                      ? "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                      : "bg-muted text-muted-foreground"
                                  }`}
                                >
                                  {(lessonCard.remainingQuestionsCount ?? 1) === 0
                                    ? `خلصت ${lessonCard.questionCount}/${lessonCard.questionCount} سؤال`
                                    : (lessonCard.solvedQuestionsCount ?? 0) > 0
                                      ? `حلّيت ${lessonCard.solvedQuestionsCount}/${lessonCard.questionCount} · فاضل ${lessonCard.remainingQuestionsCount}`
                                      : `${lessonCard.questionCount} سؤال جديد`}
                                </span>
                                {lessonCard.champion && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 px-2 py-0.5 text-[11px] font-bold">
                                    <Crown className="h-3 w-3" />
                                    بطل الدرس: {lessonCard.champion.name.split(" ")[0]}
                                  </span>
                                )}
                                {lessonCard.waitingCount > 0 && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 text-[11px] font-bold">
                                    ● {lessonCard.waitingCount} أونلاين
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <span
                            className={`shrink-0 rounded-xl px-3.5 py-2 text-xs font-extrabold flex items-center gap-1 shadow-xs ${
                              isMastered
                                ? "bg-[#047857] text-white border-b-2 border-emerald-900"
                                : "bg-[#2563EB] text-white border-b-2 border-[#1E40AF]"
                            }`}
                          >
                            <Play className="h-3 w-3 fill-current" />
                            العب
                          </span>
                        </button>
                      );
                    })}

                    {/* Compact Secondary Unit Blitz Action */}
                    <div className="pt-2 flex justify-end">
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={startingBlitzUnit === unitGroup.unit}
                        onClick={() => void handleStartUnitBlitz(unitGroup.unit)}
                        className="rounded-xl text-[#2563EB] hover:bg-[#EFF6FF] dark:hover:bg-[#2563EB]/15 font-bold text-xs gap-1.5"
                      >
                        {startingBlitzUnit === unitGroup.unit ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Zap className="h-3.5 w-3.5" />
                        )}
                        لمّ الوحدة (مراجعة سريعة)
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Single Primary CTA at Bottom — Full Lesson Title without Cutting */}
      {nextActiveLesson && (
        <div className="space-y-1.5 pt-1">
          <Button
            onClick={() => handleOpenLessonLobby(nextActiveLesson)}
            className="w-full min-h-[56px] h-auto py-2.5 px-4 rounded-2xl bg-[#2563EB] hover:bg-[#1D4ED8] border-b-2 border-[#1E40AF] text-white font-bold whitespace-normal flex flex-col items-center justify-center gap-0.5 text-center shadow-sm"
          >
            <span className="inline-flex items-center gap-1.5 text-sm sm:text-base font-black">
              <Play className="h-4 w-4 fill-white shrink-0" />
              العب دلوقتي
            </span>
            <span
              dir="auto"
              className="text-xs font-semibold text-blue-100 leading-snug break-words max-w-full"
            >
              {nextActiveLesson.lesson}
            </span>
          </Button>
          <p className="text-center text-xs text-muted-foreground">
            تحدّي الـ 3 قلوب · سباق 60 ثانية · تحدّى صاحبك على واتساب
          </p>
        </div>
      )}

      <LiveSpectatorModal
        endpoint={spectateDuelId ? `/api/learning/duels/${spectateDuelId}/spectate` : null}
        fetcher={(url) => studentApi(url)}
        onClose={() => setSpectateDuelId(null)}
      />
    </div>
  );
}
