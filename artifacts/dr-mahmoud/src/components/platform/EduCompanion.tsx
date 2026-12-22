import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  BookOpen,
  Calendar,
  CheckCircle2,
  Compass,
  Crown,
  Flame,
  Headphones,
  Loader2,
  Lock,
  MessageCircle,
  Minimize2,
  Move,
  Palette,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Scale,
  Search,
  ShieldCheck,
  Sparkles,
  Swords,
  Target,
  Timer,
  Volume2,
  X,
  XCircle,
  Zap,
} from "lucide-react";
import {createPortal} from "react-dom";
import {EduToday} from "./EduToday";
import { studentApi } from "@/components/kholasa/kholasa-api";
import { EDU_TEXTBOOK_COMPARISONS } from "./eduComparisons";
import { pickEduMotivation, type EduGender } from "./eduMotivations";
import { isEnglishText, speakTerm } from "./eduSpeech";
import { lessonKeyOf } from "./eduMastery";

interface EduCompanionProps {
  slot?:HTMLDivElement|null;
  onOpenCoach:(unit?:string,lesson?:string)=>void;
  studentName: string;
  activeTab: string;
  unresolvedMistakesCount: number;
  isHidden?: boolean;
  onNavigateTab: (tab: string) => void;
  onOpenKholasaLesson: (unit: string, lesson: string) => void;
  onOpenEduDrill: (lessonKey: string) => void;
}

interface EduMissingItem {
  id: string;
  title: string;
  detail: string;
  actionLabel: string;
  targetTab: "quizzes" | "mistakes" | "diagnostic" | "kholasa" | "essay-exams" | "duels" | "mastaba" | "edu-quick-quiz";
  lessonTarget?: { unit: string; lesson: string };
  severity: "urgent" | "important" | "tip";
}

interface EduStatusResponse {
  track: "ar" | "en";
  unresolvedMistakes: number;
  dailyChallengeCompleted?: boolean;
  whatsappNumber?: string;
  solvedLast48h?: number;
  accuracyLast48h?: number;
  moodState?: "proud" | "normal" | "sad";
  streakDays?: number;
  solvedToday?: number;
  streakAtRisk?: boolean;
  totalSolvedEver?: number;
  essayAttemptsCount?: number;
  essayWeakCount?: number;
  essayAvgPct?: number | null;
  hasCompletedDiagnostic: boolean;
  latestReadinessPct: number | null;
  inProgressDiagnostic: {
    id: number;
    answeredCount: number;
    totalQuestions: number;
  } | null;
  nextPlanStep: {
    dayNumber: number;
    title: string;
    unit: string;
    lesson: string;
    stepLabel: string;
    kind: "kholasa" | "mistakes" | "practice" | "essay";
    progressPct: number;
  } | null;
  weakestLesson: {
    unit: string;
    lesson: string;
    pct: number;
  } | null;
  missingChecklist?: EduMissingItem[];
  missingSummaryText?: string;
}

interface EduSearchResult {
  term: string;
  meaning: string;
  explanation?: string | null;
  translation: string | null;
  options?: string[];
  correctIndex?: number | null;
  concept?: string | null;
  unit: string;
  lesson: string;
  kind: "definition" | "concept" | "mcq" | "true_false" | "essay";
}

interface EduQuickQuestion {
  questionBankId: number;
  unit: string;
  lesson: string;
  concept: string;
  questionType: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string | null;
  fromWeakLesson: boolean;
}

function getFirstName(fullName: string): string {
  const clean = String(fullName || "").trim();
  if (!clean) return "يا بطل";
  return clean.split(/\s+/)[0] || "يا بطل";
}

function formatTimerMMSS(sec: number): string {
  const m = Math.floor(Math.max(0, sec) / 60);
  const s = Math.max(0, sec) % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

const EDU_POS_STORAGE_KEY = "drelmahdy_edu_pos_v1";
const EDU_COMPACT_STORAGE_KEY = "drelmahdy_edu_compact_v1";
const EDU_SKIN_STORAGE_KEY = "drelmahdy_edu_skin_v1";
const EDU_ACC_STORAGE_KEY = "drelmahdy_edu_acc_v1";
const EDU_GENDER_STORAGE_PREFIX = "drelmahdy_edu_gender_v2_";

function getEduGenderStorageKey(name: string): string {
  const norm = String(name || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_");
  return `${EDU_GENDER_STORAGE_PREFIX}${norm || "default"}`;
}

function readStoredGenderForStudent(name: string): EduGender | null {
  try {
    const v = window.localStorage.getItem(getEduGenderStorageKey(name));
    return v === "boy" || v === "girl" ? v : null;
  } catch {
    return null;
  }
}

type EduSkinId = "royal" | "emerald" | "violet" | "gold";
type EduAccessoryId = "none" | "glasses" | "headphones" | "cap" | "crown";

const EDU_SKINS: Array<{
  id: EduSkinId;
  label: string;
  start: string;
  end: string;
  accent: string;
  reqSolved: number;
  reqStreak?: number;
  hint: string;
}> = [
  { id: "royal", label: "الأزرق الملكي", start: "#2563EB", end: "#4F46E5", accent: "#38BDF8", reqSolved: 0, hint: "متاح للجميع" },
  { id: "emerald", label: "الزمردي", start: "#10B981", end: "#047857", accent: "#6EE7B7", reqSolved: 20, reqStreak: 2, hint: "حل 20 سؤال أو سلسلة يومين" },
  { id: "violet", label: "البنفسجي النيون", start: "#8B5CF6", end: "#5B21B6", accent: "#DDD6FE", reqSolved: 60, reqStreak: 5, hint: "حل 60 سؤال أو سلسلة 5 أيام" },
  { id: "gold", label: "الذهبي الأسطوري", start: "#F59E0B", end: "#B45309", accent: "#FDE68A", reqSolved: 120, reqStreak: 7, hint: "حل 120 سؤال أو سلسلة 7 أيام" },
];

const EDU_ACCESSORIES: Array<{
  id: EduAccessoryId;
  label: string;
  emoji: string;
  reqSolved: number;
  reqStreak?: number;
  reqListened?: boolean;
  hint: string;
}> = [
  { id: "none", label: "كلاسيك", emoji: "🤖", reqSolved: 0, hint: "متاح للجميع" },
  { id: "glasses", label: "نضارة مبرمج", emoji: "🕶️", reqSolved: 10, hint: "حل 10 أسئلة" },
  { id: "headphones", label: "سماعة المصطبة", emoji: "🎧", reqSolved: 25, reqListened: true, hint: "حل 25 سؤال أو اسمع زتونة درس" },
  { id: "cap", label: "كاب الشطار", emoji: "🧢", reqSolved: 50, reqStreak: 3, hint: "حل 50 سؤال أو سلسلة 3 أيام" },
  { id: "crown", label: "تاج الأبطال", emoji: "👑", reqSolved: 100, reqStreak: 7, hint: "حل 100 سؤال أو سلسلة 7 أيام" },
];

function clampEduPos(x: number, y: number, compact: boolean): { x: number; y: number } {
  if (typeof window === "undefined") return { x, y };
  const w = compact ? 44 : 68;
  const h = compact ? 44 : 80;
  const maxX = Math.max(12, window.innerWidth - w - 12);
  const maxY = Math.max(12, window.innerHeight - h - 12);
  return {
    x: Math.min(Math.max(12, x), maxX),
    y: Math.min(Math.max(12, y), maxY),
  };
}

function getDefaultEduPos(): { x: number; y: number } {
  if (typeof window === "undefined") return { x: 20, y: 500 };
  const bottomOffset = window.innerWidth < 1024 ? 156 : 104;
  return {
    x: window.innerWidth < 1024 ? 12 : 20,
    y: Math.max(16, window.innerHeight - bottomOffset),
  };
}

export function EduCompanion({
  slot,
  onOpenCoach,
  studentName,
  activeTab,
  unresolvedMistakesCount,
  isHidden = false,
  onNavigateTab,
  onOpenKholasaLesson,
  onOpenEduDrill,
}: EduCompanionProps) {
  const [busyInActivity, setBusyInActivity] = useState(false);
  const [open, setOpen] = useState(false);
  const [compact, setCompact] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(EDU_COMPACT_STORAGE_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [pos, setPos] = useState<{ x: number; y: number }>(() => {
    try {
      const raw = window.localStorage.getItem(EDU_POS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { x?: number; y?: number };
        if (typeof parsed.x === "number" && typeof parsed.y === "number") {
          return clampEduPos(parsed.x, parsed.y, false);
        }
      }
    } catch {
      // ignore
    }
    return getDefaultEduPos();
  });
  const [dragging, setDragging] = useState(false);
  const dragStateRef = useRef<{
    active: boolean;
    moved: boolean;
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
  }>({ active: false, moved: false, startClientX: 0, startClientY: 0, originX: 0, originY: 0 });
  const [mode, setMode] = useState<"coach" | "ask" | "quiz">("coach");
  const [askSubMode, setAskSubMode] = useState<"search" | "compare">("search");
  const [selectedCompareId, setSelectedCompareId] = useState<string>(EDU_TEXTBOOK_COMPARISONS[0].id);

  // Live coach status
  const [status, setStatus] = useState<EduStatusResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);

  // Edu Gender Personalization (scoped per student so accounts on the same device never collide)
  const [gender, setGender] = useState<EduGender | null>(() => readStoredGenderForStudent(studentName));
  const [dailyMotivation, setDailyMotivation] = useState<{ idx: number; title: string; message: string }>(() =>
    pickEduMotivation(readStoredGenderForStudent(studentName) || "boy", getFirstName(studentName)),
  );

  // Edu Wardrobe (Skins & Accessories unlocked by real studying)
  const [wardrobeOpen, setWardrobeOpen] = useState(false);
  const [selectedSkin, setSelectedSkin] = useState<EduSkinId>(() => {
    try {
      const v = window.localStorage.getItem(EDU_SKIN_STORAGE_KEY) as EduSkinId | null;
      return v && EDU_SKINS.some((s) => s.id === v) ? v : "royal";
    } catch {
      return "royal";
    }
  });
  const [selectedAcc, setSelectedAcc] = useState<EduAccessoryId>(() => {
    try {
      const v = window.localStorage.getItem(EDU_ACC_STORAGE_KEY) as EduAccessoryId | null;
      return v && EDU_ACCESSORIES.some((a) => a.id === v) ? v : "none";
    } catch {
      return "none";
    }
  });
  const [listenedZatoonaCount, setListenedZatoonaCount] = useState<number>(() => {
    try {
      const raw = window.localStorage.getItem("drelmahdy_zatoona_listened_v1");
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr.length : 0;
    } catch {
      return 0;
    }
  });

  // Global Zatoona Audio Player (linked with قعدة المصطبة & background playback)
  const [zatoonaTrack, setZatoonaTrack] = useState<{
    id: number;
    unit: string;
    lesson: string;
    audioUrl: string;
    durationSec?: number | null;
    script?: string | null;
  } | null>(null);
  const [zatoonaPlaying, setZatoonaPlaying] = useState(false);
  const [zatoonaTime, setZatoonaTime] = useState(0);
  const [zatoonaDuration, setZatoonaDuration] = useState(0);
  const [zatoonaRate, setZatoonaRate] = useState<number>(1);
  const zatoonaAudioRef = useRef<HTMLAudioElement | null>(null);
  const zatoonaListenedSentRef = useRef<Set<number>>(new Set());

  // Instant textbook & question bank lookup
  const [searchQuery, setSearchQuery] = useState("");
  const [searchFilter, setSearchFilter] = useState<"all" | "questions" | "definitions">("all");
  const [searchCounts, setSearchCounts] = useState<{ all: number; definitions: number; questions: number } | null>(null);
  const [searchResults, setSearchResults] = useState<EduSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);

  // 10-second micro-quiz
  const [quickQ, setQuickQ] = useState<EduQuickQuestion | null>(null);
  const [loadingQ, setLoadingQ] = useState(false);
  const [quickError,setQuickError]=useState("");
  const [savingAnswer,setSavingAnswer]=useState(false);
  const [pickedOpt, setPickedOpt] = useState<number | null>(null);

  // 25-min / 15-min Pomodoro Focus Timer
  const [focusDurationSec, setFocusDurationSec] = useState<number>(25 * 60);
  const [focusRemainingSec, setFocusRemainingSec] = useState<number>(25 * 60);
  const [focusRunning, setFocusRunning] = useState<boolean>(false);

  // Live celebration / empathetic reaction toast next to إيدو
  const [celebration, setCelebration] = useState<{ title: string; message: string; tone?: "happy" | "sad" | "encourage" | "zagharouta" | "siuuu" } | null>(null);
  const [shakeTick, setShakeTick] = useState(0);
  const celebrationTimerRef = useRef<number | null>(null);
  const initialMoodAnnouncedRef = useRef(false);

  const firstName = useMemo(() => getFirstName(studentName), [studentName]);

  const triggerCelebration = useCallback((title: string, message: string, tone: "happy" | "sad" | "encourage" | "zagharouta" | "siuuu" = "happy") => {
    setCelebration({ title, message, tone });
    if (tone === "happy" || tone === "zagharouta" || tone === "siuuu") setShakeTick((t) => t + 1);
    if (celebrationTimerRef.current) window.clearTimeout(celebrationTimerRef.current);
    celebrationTimerRef.current = window.setTimeout(() => {
      setCelebration(null);
    }, tone === "zagharouta" || tone === "siuuu" ? 5500 : 5000);
  }, []);

  // Reload student-scoped gender whenever studentName changes (e.g., switching accounts on same browser)
  useEffect(() => {
    const stored = readStoredGenderForStudent(studentName);
    setGender(stored);
    setDailyMotivation(pickEduMotivation(stored || "boy", getFirstName(studentName)));
  }, [studentName]);

  // Sync motivation pool whenever gender changes
  useEffect(() => {
    if (gender) {
      setDailyMotivation(pickEduMotivation(gender, getFirstName(studentName)));
    }
  }, [gender, studentName]);

  // Auto-rotate motivational quote smoothly every 18 seconds while Edu panel is open
  useEffect(() => {
    if (!gender || !open || mode !== "coach") return;
    const t = window.setInterval(() => {
      setDailyMotivation((prev) => pickEduMotivation(gender, getFirstName(studentName), prev.idx));
    }, 18_000);
    return () => window.clearInterval(t);
  }, [gender, open, mode, studentName]);

  // Periodic gentle motivational toast every 4.5 minutes when browsing calmly
  useEffect(() => {
    if (!gender || isHidden || busyInActivity) return;
    const interval = window.setInterval(() => {
      if (open || compact || dragging) return;
      const hasRecentWork = (status?.solvedLast48h ?? 0) > 0 || (status?.solvedToday ?? 0) > 0;
      if (!hasRecentWork) {
        triggerCelebration(
          `جاهز نبدأ يا ${firstName}؟ 💡`,
          "حلّ بس 5 أسئلة سريعة دلوقتي عشان إيدو يتابع مستواك.",
          "encourage",
        );
        return;
      }
      const next = pickEduMotivation(gender, getFirstName(studentName), dailyMotivation.idx);
      setDailyMotivation(next);
      setShakeTick((t) => t + 1);
      triggerCelebration(next.title, next.message, "happy");
    }, 270_000);
    return () => window.clearInterval(interval);
  }, [gender, isHidden, busyInActivity, open, compact, dragging, studentName, firstName, status?.solvedLast48h, status?.solvedToday, dailyMotivation.idx, triggerCelebration]);

  const handleSelectGender = (chosen: EduGender) => {
    setGender(chosen);
    try {
      window.localStorage.setItem(getEduGenderStorageKey(studentName), chosen);
    } catch {}
    const welcome = pickEduMotivation(chosen, firstName);
    setDailyMotivation(welcome);
    setShakeTick((t) => t + 1);
    triggerCelebration(
      chosen === "girl" ? `أهلاً بيكي يا أشطر بطلة ${firstName} ✨` : `أهلاً بيك يا بطل ${firstName} 🔥`,
      chosen === "girl"
        ? "مبسوط جداً إني معاكي! هنقفل المنهج سوا بهدوء وشطارة 🌸"
        : "جاهزين نكسر الدنيا ونقفل المنهج سوا يا وحش! 💪",
      "happy",
    );
  };

  // Keep إيدو safely inside viewport on window resize
  useEffect(() => {
    const onResize = () => {
      setPos((p) => clampEduPos(p.x, p.y, compact));
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [compact]);

  const setCompactPersisted = useCallback((next: boolean) => {
    setCompact(next);
    if (next) setOpen(false);
    try {
      window.localStorage.setItem(EDU_COMPACT_STORAGE_KEY, next ? "1" : "0");
    } catch {
      // ignore
    }
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    // Only primary button / touch
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      active: true,
      moved: false,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX: pos.x,
      originY: pos.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const st = dragStateRef.current;
    if (!st.active) return;
    const dx = e.clientX - st.startClientX;
    const dy = e.clientY - st.startClientY;
    if (!st.moved && Math.hypot(dx, dy) > 6) {
      st.moved = true;
      setDragging(true);
    }
    if (st.moved) {
      const next = clampEduPos(st.originX + dx, st.originY + dy, compact);
      setPos(next);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const st = dragStateRef.current;
    if (!st.active) return;
    st.active = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (st.moved) {
      setDragging(false);
      setPos((curr) => {
        try {
          window.localStorage.setItem(EDU_POS_STORAGE_KEY, JSON.stringify(curr));
        } catch {
          // ignore
        }
        return curr;
      });
      return;
    }
    // Regular tap/click (not a drag)
    setCelebration(null);
    if (compact) {
      setCompactPersisted(false);
      setOpen(true);
    } else {
      setOpen((v) => !v);
    }
  };

  // Auto-hide smoothly whenever student enters an active exam or live game
  useEffect(() => {
    const onBusy = (ev: Event) => {
      const detail = (ev as CustomEvent<{ busy?: boolean }>).detail;
      setBusyInActivity(Boolean(detail?.busy));
      if (detail?.busy) setOpen(false);
    };
    const onCelebrate = (ev: Event) => {
      const detail = (ev as CustomEvent<{ title?: string; message?: string; tone?: "happy" | "sad" | "encourage" | "zagharouta" | "siuuu" }>).detail;
      if (detail?.title) {
        triggerCelebration(detail.title, detail.message || "جامد يا بطل! استمر كده!", detail.tone || "happy");
      }
    };
    window.addEventListener("edu:busy", onBusy);
    window.addEventListener("edu:celebrate", onCelebrate);
    return () => {
      window.removeEventListener("edu:busy", onBusy);
      window.removeEventListener("edu:celebrate", onCelebrate);
      if (celebrationTimerRef.current) window.clearTimeout(celebrationTimerRef.current);
    };
  }, [triggerCelebration]);

  // Pomodoro tick effect
  useEffect(() => {
    if (!focusRunning) return;
    const id = window.setInterval(() => {
      setFocusRemainingSec((prev) => {
        if (prev <= 1) {
          setFocusRunning(false);
          triggerCelebration("عاش يا بطل! خلّصت جلسة التركيز 🎉", "يلا سؤال سريع يثبّت اللي ذاكرته!");
          setOpen(true);
          setMode("quiz");
          return focusDurationSec;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [focusRunning, focusDurationSec, triggerCelebration]);

  const fetchStatus = useCallback(async () => {
    setLoadingStatus(true);
    try {
      const res = await studentApi<EduStatusResponse>("/api/learning/edu/status");
      setStatus(res);
    } catch {
      // non-fatal
    } finally {
      setLoadingStatus(false);
    }
  }, []);

  // Fetch real live mood ONCE on mount so إيدو immediately reflects proud/normal/sad state!
  useEffect(() => {
    void fetchStatus();
  }, [fetchStatus]);

  // Announce empathetic mood once per browser session (never spammy!)
  useEffect(() => {
    if (!status || initialMoodAnnouncedRef.current || open || compact) return;
    const sessionKey = "drelmahdy_edu_mood_greeted_v1";
    try {
      if (window.sessionStorage.getItem(sessionKey) === "1") {
        initialMoodAnnouncedRef.current = true;
        return;
      }
      window.sessionStorage.setItem(sessionKey, "1");
    } catch {
      // ignore
    }
    initialMoodAnnouncedRef.current = true;
    if (status.moodState === "sad") {
      const topGap = status.missingChecklist?.[0];
      triggerCelebration(
        `بقالنا يومين غايبين يا ${firstName} 😔`,
        topGap
          ? `عشان الدنيا تبقى تمام: ${status.missingSummaryText || topGap.title}`
          : "حلّ بس كام سؤال سريع أو ادخل تراجع الناقصك عشان نرجع بقوة 💪",
        "sad",
      );
    } else if (status.moodState === "proud" && (status.solvedLast48h ?? 0) > 0) {
      const pendingUrgent = (status.missingChecklist || []).find((m) => m.severity !== "tip");
      triggerCelebration(
        `جامد يا ${firstName}! 🔥`,
        pendingUrgent
          ? `حلّيت ${status.solvedLast48h ?? 0} سؤال اليومين دول — باقي بس: ${pendingUrgent.title}!`
          : `حلّيت ${status.solvedLast48h ?? 0} سؤال اليومين دول — مستواك في التمام، مكملين!`,
        "happy",
      );
    }
  }, [status, open, compact, firstName, triggerCelebration]);

  // Refresh real status once whenever panel opens or switches to coach/tab (never loop on `status`)
  useEffect(() => {
    if (open && mode === "coach") {
      void fetchStatus();
    }
  }, [open, mode, activeTab, fetchStatus]);

  const broadcastZatoonaState = useCallback((id: number | null, playing: boolean) => {
    window.dispatchEvent(new CustomEvent("edu:zatoona-state", { detail: { id, playing } }));
  }, []);

  const markZatoonaListened = useCallback((lessonId: number, lessonTitle: string) => {
    if (zatoonaListenedSentRef.current.has(lessonId)) return;
    zatoonaListenedSentRef.current.add(lessonId);
    try {
      const raw = localStorage.getItem("drelmahdy_zatoona_listened_v1");
      const arr: number[] = raw ? JSON.parse(raw) : [];
      if (!arr.includes(lessonId)) {
        arr.push(lessonId);
        localStorage.setItem("drelmahdy_zatoona_listened_v1", JSON.stringify(arr));
      }
    } catch {
      // ignore
    }
    window.dispatchEvent(new Event("edu:zatoona-listened"));
    window.dispatchEvent(
      new CustomEvent("edu:celebrate", {
        detail: {
          title: "جامد يا بطل! سمعت الزتونة 🎧🔥",
          message: `خلّصت شرح «${lessonTitle}» — يلا حل 5 أسئلة دلوقتي وثبّت الدرس!`,
          tone: "happy",
        },
      }),
    );
  }, []);

  useEffect(() => {
    const onPlayZatoona = (e: Event) => {
      const detail = (e as CustomEvent<{
        id: number;
        unit: string;
        lesson: string;
        audioUrl: string;
        durationSec?: number | null;
        script?: string | null;
      }>).detail;
      if (!detail?.audioUrl) return;
      setZatoonaTrack(detail);
      setZatoonaTime(0);
      setZatoonaDuration(detail.durationSec || 0);
      setTimeout(() => {
        const el = zatoonaAudioRef.current;
        if (!el) return;
        el.src = detail.audioUrl;
        el.playbackRate = zatoonaRate;
        void el.play().then(() => {
          setZatoonaPlaying(true);
          broadcastZatoonaState(detail.id, true);
        }).catch(() => {
          setZatoonaPlaying(false);
          broadcastZatoonaState(detail.id, false);
        });
      }, 20);
    };

    const onToggleZatoona = () => {
      const el = zatoonaAudioRef.current;
      if (!el || !zatoonaTrack) return;
      if (el.paused) {
        void el.play().then(() => {
          setZatoonaPlaying(true);
          broadcastZatoonaState(zatoonaTrack.id, true);
        }).catch(() => {});
      } else {
        el.pause();
        setZatoonaPlaying(false);
        broadcastZatoonaState(zatoonaTrack.id, false);
      }
    };

    const onQueryState = () => {
      broadcastZatoonaState(zatoonaTrack ? zatoonaTrack.id : null, zatoonaPlaying);
    };

    window.addEventListener("edu:play-zatoona", onPlayZatoona);
    window.addEventListener("edu:zatoona-toggle", onToggleZatoona);
    window.addEventListener("edu:zatoona-query-state", onQueryState);
    return () => {
      window.removeEventListener("edu:play-zatoona", onPlayZatoona);
      window.removeEventListener("edu:zatoona-toggle", onToggleZatoona);
      window.removeEventListener("edu:zatoona-query-state", onQueryState);
    };
  }, [broadcastZatoonaState, zatoonaPlaying, zatoonaRate, zatoonaTrack]);

  useEffect(() => {
    if ((isHidden || busyInActivity) && zatoonaAudioRef.current && !zatoonaAudioRef.current.paused) {
      zatoonaAudioRef.current.pause();
      setZatoonaPlaying(false);
      if (zatoonaTrack) broadcastZatoonaState(zatoonaTrack.id, false);
    }
  }, [isHidden, busyInActivity, zatoonaTrack, broadcastZatoonaState]);

  const runSearch = useCallback(
    async (q: string, filterOverride?: "all" | "questions" | "definitions") => {
      const trimmed = q.trim();
      const activeFilter = filterOverride ?? searchFilter;
      if (trimmed.length < 2) {
        setSearchResults([]);
        setSearchCounts(null);
        setHasSearched(false);
        return;
      }
      setSearching(true);
      setHasSearched(true);
      try {
        const res = await studentApi<{
          query: string;
          counts?: { all: number; definitions: number; questions: number };
          results: EduSearchResult[];
        }>(
          `/api/learning/edu/ask?q=${encodeURIComponent(trimmed)}&type=${encodeURIComponent(activeFilter)}`,
        );
        setSearchResults(res.results || []);
        setSearchCounts(res.counts || null);
      } catch {
        setSearchResults([]);
        setSearchCounts(null);
      } finally {
        setSearching(false);
      }
    },
    [searchFilter],
  );

  const fetchQuickQuestion = useCallback(async (excludeId?: number) => {
    setLoadingQ(true);
    setQuickError("");
    setPickedOpt(null);
    try {
      const res = await studentApi<EduQuickQuestion>(
        `/api/learning/edu/quick-question${excludeId ? `?excludeId=${excludeId}` : ""}`,
      );
      setQuickQ(res);
    } catch (e) {
      setQuickError((e as Error).message || "تعذر تحميل السؤال");
      setQuickQ(null);
    } finally {
      setLoadingQ(false);
    }
  }, []);

  useEffect(() => {
    if (!isHidden && !busyInActivity && open && mode === "quiz" && !quickError && !quickQ && !loadingQ) {
      void fetchQuickQuestion();
    }
  }, [open, mode, quickQ, loadingQ, fetchQuickQuestion,quickError,isHidden,busyInActivity]);

  const handleQuickAnswer = async (optIdx:number) => {
    if (!quickQ || pickedOpt!==null || savingAnswer) return;
    setSavingAnswer(true);
    setQuickError("");
    try {
      const result=await studentApi<{isCorrect:boolean;correctIndex:number}>("/api/learning/edu/quick-answer",{
        method:"POST",body:JSON.stringify({questionBankId:quickQ.questionBankId,selectedOption:optIdx})
      });
      setQuickQ({...quickQ,correctIndex:result.correctIndex});
      setPickedOpt(optIdx);
      if(result.isCorrect)setShakeTick(t=>t+1);
      void fetchStatus();
    }catch(e){setQuickError((e as Error).message||"تعذر حفظ الإجابة. اختار الإجابة تاني.")}
    finally{setSavingAnswer(false)}
  };

  const handleMissingAction = useCallback(
    (item: EduMissingItem) => {
      if (item.targetTab === "edu-quick-quiz") {
        setMode("quiz");
        return;
      }
      setOpen(false);
      if (item.targetTab === "kholasa" && item.lessonTarget) {
        onOpenKholasaLesson(item.lessonTarget.unit, item.lessonTarget.lesson);
        return;
      }
      if (item.targetTab === "essay-exams" && item.lessonTarget) {
        onOpenCoach(item.lessonTarget.unit,item.lessonTarget.lesson);
        return;
      }
      onNavigateTab(item.targetTab);
    },
    [onNavigateTab, onOpenKholasaLesson,onOpenCoach],
  );

  const handleAskDrMahmoud = () => {
    const wa = (status?.whatsappNumber || "201066711545").replace(/\D/g, "") || "201066711545";
    const topic = searchQuery.trim() ? `بخصوص: «${searchQuery.trim()}»` : `وأنا في صفحة (${activeTab})`;
    const text = `السلام عليكم يا دكتور محمود، أنا الطالب ${studentName} — عندي سؤال ${topic}:\n`;
    window.open(`https://wa.me/${wa}?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
  };

  if (isHidden || busyInActivity) {
    return null;
  }

  const effectiveMistakes = status?.unresolvedMistakes ?? unresolvedMistakesCount;
  const isEnTrack = status?.track === "en";
  const suggestionChips = isEnTrack
    ? ["TLS", "PDCA", "CRAP", "Zero Trust", "Qubit"]
    : ["التشفير", "قانون مور", "PDCA", "الثقة الصفرية", "التحيز"];
  const activeComparison =
    EDU_TEXTBOOK_COMPARISONS.find((c) => c.id === selectedCompareId) || EDU_TEXTBOOK_COMPARISONS[0];

  const isZagharouta = celebration?.tone === "zagharouta";
  const isSiuuu = celebration?.tone === "siuuu";
  const isSadMood = status?.moodState === "sad" && !isZagharouta && !isSiuuu && celebration?.tone !== "happy";
  const solvedLast48hCount = status?.solvedLast48h ?? 0;
  const solvedTodayCount = status?.solvedToday ?? 0;
  const isProudMood =
    isZagharouta || isSiuuu || (solvedLast48hCount > 0 && (status?.moodState === "proud" || celebration?.tone === "happy"));
  const totalSolvedEver = status?.totalSolvedEver ?? solvedLast48hCount;
  const streakDays = status?.streakDays ?? 0;
  const streakAtRisk = Boolean(status?.streakAtRisk);

  const isSkinUnlocked = (s: (typeof EDU_SKINS)[number]) =>
    totalSolvedEver >= s.reqSolved || (s.reqStreak !== undefined && streakDays >= s.reqStreak);
  const isAccUnlocked = (a: (typeof EDU_ACCESSORIES)[number]) =>
    totalSolvedEver >= a.reqSolved ||
    (a.reqStreak !== undefined && streakDays >= a.reqStreak) ||
    Boolean(a.reqListened && listenedZatoonaCount > 0);

  const activeSkinObj =
    EDU_SKINS.find((s) => s.id === selectedSkin && isSkinUnlocked(s)) || EDU_SKINS[0];
  const activeAccId: EduAccessoryId =
    EDU_ACCESSORIES.find((a) => a.id === selectedAcc && isAccUnlocked(a))?.id || "none";
  const unlockedWardrobeCount =
    EDU_SKINS.filter(isSkinUnlocked).length + EDU_ACCESSORIES.filter(isAccUnlocked).length;

  const bodyColorStart = isSadMood ? "#DC2626" : activeSkinObj.start;
  const bodyColorEnd = isSadMood ? "#991B1B" : activeSkinObj.end;
  const accentGlow = isSadMood ? "#FCA5A5" : isProudMood ? "#FBBF24" : activeSkinObj.accent;
  const eyeColor = isSadMood ? "#FCA5A5" : isProudMood ? "#FBBF24" : "#38BDF8";
  const mouthColor = isSadMood ? "#FCA5A5" : "#34D399";
  const mouthPath = isSadMood
    ? "M 43 54 Q 50 48 57 54"
    : isProudMood
      ? "M 40 48 Q 50 57 60 48"
      : "M 42 49 Q 50 55 58 49";

  const isPanelOnRightSide = typeof window !== "undefined" && pos.x > window.innerWidth / 2;
  const isPanelNearTop = typeof window !== "undefined" && pos.y < window.innerHeight * 0.45;

  return (
    <>
      {slot && activeTab==="dashboard" && createPortal(<EduToday name={firstName} track={status?.track} today={status?.solvedToday??0} streak={status?.streakDays??0} next={status?.missingChecklist?.[0]?.actionLabel} launch={(action)=>{
        if(action==="essay"){setOpen(false);onOpenCoach();return}
        const item=status?.missingChecklist?.[0];
        if(action==="next"&&item&&item.targetTab!=="edu-quick-quiz"){handleMissingAction(item);return}
        setCompactPersisted(false);setOpen(true);
        if(action==="search"||action==="compare"){setAskSubMode(action);setMode("ask")}
        else if(action==="quiz"||action==="next"){setMode("quiz")}
        else setMode("coach");
      }}/>,slot)}
      {/* Draggable Floating إيدو Avatar (can be moved anywhere or shrunk to tiny pill) */}
      <div
        dir="rtl"
        style={{ left: `${pos.x}px`, top: `${pos.y}px` }}
        className="fixed z-40 select-none touch-none print:hidden"
      >
        <div className="relative flex flex-col items-center gap-1">
          {focusRunning && !open && (
            <button
              type="button"
              onClick={() => {
                setCompactPersisted(false);
                setOpen(true);
              }}
              className="rounded-full bg-[#1D4ED8] text-white px-2.5 py-0.5 text-[10px] font-mono font-black shadow-md flex items-center gap-1 cursor-pointer"
            >
              <Timer className="h-3 w-3 animate-pulse" />
              {formatTimerMMSS(focusRemainingSec)}
            </button>
          )}

          {compact ? (
            /* Ultra-compact minimized pill — unobtrusive & still draggable */
            <button
              type="button"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              aria-label="إظهار إيدو"
              title="اضغط لفتح إيدو أو اسحبه لأي مكان"
              className={`h-10 w-10 rounded-full text-white shadow-lg ring-2 ring-background/80 grid place-items-center transition ${
                isSadMood ? "bg-rose-600 hover:bg-rose-700" : "bg-[#2563EB]/90 hover:bg-[#1D4ED8]"
              } ${dragging ? "cursor-grabbing scale-110" : "cursor-grab"}`}
            >
              <Sparkles className="h-4 w-4 text-sky-200" />
            </button>
          ) : (
            <div className="relative group">
              {/* Quick 1-click Minimize button on top-left corner of إيدو */}
              {!open && !dragging && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setCompactPersisted(true);
                  }}
                  aria-label="تصغير إيدو"
                  title="تصغير إيدو عشان ما يضايقكش"
                  className="absolute -top-1 -left-1 z-20 h-5 w-5 rounded-full bg-card border border-border text-muted-foreground hover:text-foreground hover:bg-muted shadow-sm grid place-items-center transition cursor-pointer"
                >
                  <Minimize2 className="h-2.5 w-2.5" />
                </button>
              )}

              <motion.button
                key={`edu-anim-${shakeTick}`}
                type="button"
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                animate={
                  dragging
                    ? { y: 0, rotate: 0 }
                    : shakeTick > 0 && celebration?.tone === "happy"
                      ? { y: [0, -10, 0, -6, 0], rotate: [0, -9, 9, -6, 6, 0] }
                      : isSadMood
                        ? { y: [0, 2, 0], rotate: [0, -2, 0, 2, 0] }
                        : { y: [0, -4, 0], rotate: 0 }
                }
                transition={
                  shakeTick > 0 && celebration?.tone === "happy"
                    ? { duration: 0.75, ease: "easeInOut" }
                    : { duration: 3, repeat: Infinity, ease: "easeInOut" }
                }
                aria-label="إيدو — اسحبه لأي مكان أو اضغط لفتحه"
                title={
                  isSadMood
                    ? status?.missingSummaryText
                      ? `إيدو قلقان عليك — اللي ناقصك: ${status.missingSummaryText}`
                      : "إيدو قلقان عليك — اضغط شوف إيه اللي ناقصك!"
                    : "اسحب إيدو لأي مكان في الشاشة أو اضغط عليه لفتحه"
                }
                className={`relative h-[64px] w-[58px] sm:h-[70px] sm:w-[64px] shrink-0 grid place-items-center focus:outline-none ${
                  dragging ? "cursor-grabbing scale-105" : "cursor-grab"
                }`}
              >
                {!open && (
                  <span
                    className={`absolute -top-0.5 right-0 h-3 w-3 rounded-full ring-2 ring-background animate-pulse z-10 ${
                      isSadMood ? "bg-rose-500" : isProudMood ? "bg-amber-400" : "bg-emerald-500"
                    }`}
                  />
                )}
                <svg viewBox="0 0 100 110" className="w-full h-full drop-shadow-md pointer-events-none overflow-visible">
                  <defs>
                    <linearGradient id="eduBodyGrad" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stopColor={bodyColorStart} />
                      <stop offset="100%" stopColor={bodyColorEnd} />
                    </linearGradient>
                    <linearGradient id="eduVisorGrad" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stopColor="#0F172A" />
                      <stop offset="100%" stopColor="#1E293B" />
                    </linearGradient>
                  </defs>
                  {isZagharouta && (
                    <style>{`
                      @keyframes eduZaghHand {
                        0%, 100% { transform: translate(0px, 0px) rotate(0deg); }
                        25% { transform: translate(-2.2px, -1.6px) rotate(-9deg); }
                        50% { transform: translate(1.8px, 1px) rotate(8deg); }
                        75% { transform: translate(-2px, -1px) rotate(-8deg); }
                      }
                      @keyframes eduZaghWave {
                        0% { opacity: 0.95; transform: translateX(0px) scale(0.75); }
                        100% { opacity: 0; transform: translateX(14px) scale(1.3); }
                      }
                      @keyframes eduZaghMouth {
                        0%, 100% { transform: scaleY(1) scaleX(1); }
                        50% { transform: scaleY(1.28) scaleX(0.9); }
                      }
                      @keyframes eduZaghArm {
                        0%, 100% { transform: rotate(0deg); }
                        50% { transform: rotate(-16deg) translateY(-2px); }
                      }
                      .edu-zagh-hand { animation: eduZaghHand 0.25s ease-in-out infinite; transform-origin: 70px 72px; }
                      .edu-zagh-arm { animation: eduZaghArm 0.42s ease-in-out infinite; transform-origin: 30px 72px; }
                      .edu-zagh-mouth { animation: eduZaghMouth 0.22s ease-in-out infinite; transform-origin: 50px 49px; }
                      .edu-zagh-w1 { animation: eduZaghWave 0.72s ease-out infinite; transform-origin: 78px 46px; }
                      .edu-zagh-w2 { animation: eduZaghWave 0.72s ease-out 0.24s infinite; transform-origin: 78px 46px; }
                    `}</style>
                  )}
                  {isSiuuu && (
                    <style>{`
                      @keyframes eduSiuuuBody {
                        0%   { transform: translateX(-14px) translateY(0) scale(1); }
                        18%  { transform: translateX(-4px) translateY(5px) scaleX(1.06) scaleY(0.90); }
                        38%  { transform: translateX(0px) translateY(-28px) rotateY(180deg) scale(1.04); }
                        56%  { transform: translateX(0px) translateY(-20px) rotateY(360deg) scale(1.02); }
                        66%  { transform: translateX(0px) translateY(3px) scaleX(1.10) scaleY(0.89); }
                        78%  { transform: translateX(0px) translateY(-1.5px) scaleX(1.02) scaleY(0.99); }
                        100% { transform: translateX(0px) translateY(0) scale(1); }
                      }
                      @keyframes eduSiuuuArmL {
                        0%, 18%  { transform: rotate(10deg); }
                        38%, 54% { transform: rotate(-115deg) translate(3px, -3px); }
                        66%, 100%{ transform: rotate(36deg) translate(-2px, 2px); }
                      }
                      @keyframes eduSiuuuArmR {
                        0%, 18%  { transform: rotate(-10deg); }
                        38%, 54% { transform: rotate(115deg) translate(-3px, -3px); }
                        66%, 100%{ transform: rotate(-36deg) translate(2px, 2px); }
                      }
                      @keyframes eduSiuuuLegL {
                        0%, 18%  { transform: rotate(10deg); }
                        38%, 54% { transform: rotate(-12deg) translateY(-3px); }
                        66%, 100%{ transform: rotate(28deg) translateX(-4px); }
                      }
                      @keyframes eduSiuuuLegR {
                        0%, 18%  { transform: rotate(-10deg); }
                        38%, 54% { transform: rotate(12deg) translateY(-3px); }
                        66%, 100%{ transform: rotate(-28deg) translateX(4px); }
                      }
                      @keyframes eduSiuuuRing {
                        0%, 62% { opacity: 0; transform: scale(0.35); }
                        72%     { opacity: 0.95; transform: scale(0.95); }
                        100%    { opacity: 0; transform: scale(2.15); }
                      }
                      .edu-siuuu-body { animation: eduSiuuuBody 1.65s cubic-bezier(0.22, 1, 0.36, 1) forwards; transform-origin: 50% 86%; transform-style: preserve-3d; }
                      .edu-siuuu-arm-l { animation: eduSiuuuArmL 1.65s cubic-bezier(0.22, 1, 0.36, 1) forwards; transform-origin: 30px 72px; }
                      .edu-siuuu-arm-r { animation: eduSiuuuArmR 1.65s cubic-bezier(0.22, 1, 0.36, 1) forwards; transform-origin: 70px 72px; }
                      .edu-siuuu-leg-l { animation: eduSiuuuLegL 1.65s cubic-bezier(0.22, 1, 0.36, 1) forwards; transform-origin: 41px 92px; }
                      .edu-siuuu-leg-r { animation: eduSiuuuLegR 1.65s cubic-bezier(0.22, 1, 0.36, 1) forwards; transform-origin: 59px 92px; }
                      .edu-siuuu-ring { animation: eduSiuuuRing 1.65s ease-out forwards; transform-origin: 50px 110px; }
                    `}</style>
                  )}
                  <ellipse cx="50" cy="103" rx="22" ry="4.5" fill={bodyColorStart} opacity="0.25" />
                  {isSiuuu && (
                    <>
                      <ellipse className="edu-siuuu-ring" cx="50" cy="110" rx="28" ry="6" fill="none" stroke="#FBBF24" strokeWidth="4" opacity="0" />
                      <ellipse className="edu-siuuu-ring" cx="50" cy="110" rx="28" ry="6" fill="none" stroke="#38BDF8" strokeWidth="2.5" opacity="0" style={{ animationDelay: "0.08s" }} />
                    </>
                  )}
                  <g className={isSiuuu ? "edu-siuuu-body" : undefined}>
                  {isSiuuu && (
                    <>
                      <g className="edu-siuuu-leg-l">
                        <line x1="41" y1="92" x2="36" y2="108" stroke="url(#eduBodyGrad)" strokeWidth="8" strokeLinecap="round" />
                        <rect x="27" y="105" width="12.5" height="6" rx="3" fill="#0F172A" stroke="#FBBF24" strokeWidth="1.2" />
                      </g>
                      <g className="edu-siuuu-leg-r">
                        <line x1="59" y1="92" x2="64" y2="108" stroke="url(#eduBodyGrad)" strokeWidth="8" strokeLinecap="round" />
                        <rect x="60.5" y="105" width="12.5" height="6" rx="3" fill="#0F172A" stroke="#FBBF24" strokeWidth="1.2" />
                      </g>
                    </>
                  )}
                  {isZagharouta && (
                    <>
                      <path className="edu-zagh-w1" d="M 80 39 Q 86 46 80 53" fill="none" stroke="#F59E0B" strokeWidth="2.4" strokeLinecap="round" />
                      <path className="edu-zagh-w2" d="M 87 34 Q 96 46 87 58" fill="none" stroke="#10B981" strokeWidth="2.4" strokeLinecap="round" />
                    </>
                  )}
                  <line x1="50" y1="18" x2="50" y2="10" stroke={accentGlow} strokeWidth="3" strokeLinecap="round" />
                  <circle cx="50" cy="8" r="5" fill={accentGlow} />
                  <rect x="20" y="18" width="60" height="46" rx="18" fill="url(#eduBodyGrad)" />
                  <rect x="13" y="33" width="7" height="16" rx="3.5" fill={accentGlow} />
                  <rect x="80" y="33" width="7" height="16" rx="3.5" fill={accentGlow} />
                  <rect x="27" y="26" width="46" height="30" rx="11" fill="url(#eduVisorGrad)" />
                  {isSadMood && (
                    <>
                      <line x1="34" y1="33" x2="44" y2="35.5" stroke="#FCA5A5" strokeWidth="2.2" strokeLinecap="round" />
                      <line x1="66" y1="33" x2="56" y2="35.5" stroke="#FCA5A5" strokeWidth="2.2" strokeLinecap="round" />
                    </>
                  )}
                  {isZagharouta ? (
                    <>
                      <ellipse cx="34" cy="45" rx="4" ry="2.4" fill="#FB7185" opacity="0.65" />
                      <ellipse cx="66" cy="45" rx="4" ry="2.4" fill="#FB7185" opacity="0.65" />
                      <path d="M 34 40 Q 39.5 32 45 40" fill="none" stroke="#38BDF8" strokeWidth="3.1" strokeLinecap="round" />
                      <path d="M 55 40 Q 60.5 32 66 40" fill="none" stroke="#38BDF8" strokeWidth="3.1" strokeLinecap="round" />
                    </>
                  ) : isSiuuu ? (
                    <>
                      <line x1="33" y1="33" x2="45" y2="36" stroke="#FBBF24" strokeWidth="2.4" strokeLinecap="round" />
                      <line x1="67" y1="33" x2="55" y2="36" stroke="#FBBF24" strokeWidth="2.4" strokeLinecap="round" />
                      <circle cx="40" cy="41" r="4.6" fill="#FBBF24" />
                      <circle cx="60" cy="41" r="4.6" fill="#FBBF24" />
                      <circle cx="41.5" cy="39.5" r="1.4" fill="#FFFFFF" />
                      <circle cx="61.5" cy="39.5" r="1.4" fill="#FFFFFF" />
                    </>
                  ) : (
                    <>
                      <circle cx="40" cy="40" r="4.6" fill={eyeColor} />
                      <circle cx="60" cy="40" r="4.6" fill={eyeColor} />
                      <circle cx="41.5" cy="38.5" r="1.5" fill="#FFFFFF" />
                      <circle cx="61.5" cy="38.5" r="1.5" fill="#FFFFFF" />
                    </>
                  )}

                  {/* Unlocked SVG Accessories rendered directly on إيدو */}
                  {activeAccId === "glasses" && (
                    <g>
                      <rect x="30" y="34" width="17" height="11" rx="3.5" fill="#020617" fillOpacity="0.88" stroke="#38BDF8" strokeWidth="1.8" />
                      <rect x="53" y="34" width="17" height="11" rx="3.5" fill="#020617" fillOpacity="0.88" stroke="#38BDF8" strokeWidth="1.8" />
                      <line x1="47" y1="39" x2="53" y2="39" stroke="#38BDF8" strokeWidth="1.8" />
                      <line x1="33" y1="37" x2="37" y2="37" stroke="#FFFFFF" strokeWidth="1.2" opacity="0.7" strokeLinecap="round" />
                      <line x1="56" y1="37" x2="60" y2="37" stroke="#FFFFFF" strokeWidth="1.2" opacity="0.7" strokeLinecap="round" />
                    </g>
                  )}
                  {activeAccId === "headphones" && (
                    <g>
                      <path d="M 16 38 C 16 8, 84 8, 84 38" fill="none" stroke="#F59E0B" strokeWidth="4.2" strokeLinecap="round" />
                      <rect x="9" y="31" width="9" height="19" rx="4.5" fill="#1E293B" stroke="#F59E0B" strokeWidth="2" />
                      <rect x="82" y="31" width="9" height="19" rx="4.5" fill="#1E293B" stroke="#F59E0B" strokeWidth="2" />
                    </g>
                  )}
                  {activeAccId === "cap" && (
                    <g>
                      <path d="M 22 22 C 25 9, 75 9, 78 22 Z" fill="#0F172A" stroke="#38BDF8" strokeWidth="1.8" />
                      <path d="M 20 22 L 88 24 C 86 28, 76 28, 68 25 L 22 24 Z" fill="#F59E0B" />
                      <circle cx="50" cy="15" r="2.2" fill="#FDE68A" />
                    </g>
                  )}
                  {activeAccId === "crown" && (
                    <g>
                      <path
                        d="M 31 19 L 35 6 L 44 14 L 50 4 L 56 14 L 65 6 L 69 19 Z"
                        fill="#FBBF24"
                        stroke="#B45309"
                        strokeWidth="1.6"
                        strokeLinejoin="round"
                      />
                      <circle cx="50" cy="13" r="2.2" fill="#EF4444" />
                      <circle cx="38" cy="15" r="1.6" fill="#38BDF8" />
                      <circle cx="62" cy="15" r="1.6" fill="#38BDF8" />
                    </g>
                  )}
                  {isZagharouta ? (
                    <g className="edu-zagh-mouth">
                      <ellipse cx="50" cy="48.5" rx="6.8" ry="5.2" fill="#0F172A" stroke="#34D399" strokeWidth="2" />
                      <ellipse cx="50" cy="50.5" rx="4" ry="2.2" fill="#FB7185" />
                    </g>
                  ) : isSiuuu ? (
                    <g>
                      <ellipse cx="50" cy="50" rx="6.8" ry="4.5" fill="#0F172A" stroke="#FBBF24" strokeWidth="2" />
                      <ellipse cx="50" cy="51.2" rx="3.8" ry="1.9" fill="#FB7185" />
                    </g>
                  ) : (
                    <path
                      d={mouthPath}
                      fill="none"
                      stroke={mouthColor}
                      strokeWidth="2.6"
                      strokeLinecap="round"
                    />
                  )}
                  <rect x="30" y="67" width="40" height="27" rx="12" fill="url(#eduBodyGrad)" />
                  <rect x="40" y="75" width="20" height="10" rx="5" fill="#0F172A" opacity="0.55" />
                  <circle cx="50" cy="80" r="3" fill={mouthColor} />
                  {isZagharouta ? (
                    <>
                      <g className="edu-zagh-arm">
                        <path d="M 30 72 Q 12 60 8 38" fill="none" stroke={accentGlow} strokeWidth="6" strokeLinecap="round" />
                        <circle cx="8" cy="36" r="4.5" fill={accentGlow} />
                      </g>
                      <g className="edu-zagh-hand">
                        <path d="M 70 72 Q 82 62 66 50" fill="none" stroke={accentGlow} strokeWidth="6" strokeLinecap="round" />
                        <circle cx="63" cy="48" r="4.6" fill={accentGlow} />
                        <line x1="59.5" y1="45" x2="56.5" y2="42" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" opacity="0.9" />
                      </g>
                    </>
                  ) : isSiuuu ? (
                    <>
                      <g className="edu-siuuu-arm-l">
                        <path d="M 30 72 L 10 92" fill="none" stroke={accentGlow} strokeWidth="6.5" strokeLinecap="round" />
                        <circle cx="9" cy="93" r="4.6" fill={accentGlow} />
                      </g>
                      <g className="edu-siuuu-arm-r">
                        <path d="M 70 72 L 90 92" fill="none" stroke={accentGlow} strokeWidth="6.5" strokeLinecap="round" />
                        <circle cx="91" cy="93" r="4.6" fill={accentGlow} />
                      </g>
                    </>
                  ) : (
                    <>
                      <path
                        d={isSadMood ? "M 70 74 Q 80 80 79 88" : "M 70 72 Q 86 64 89 52"}
                        fill="none"
                        stroke={accentGlow}
                        strokeWidth="6"
                        strokeLinecap="round"
                      />
                      <path d="M 30 72 Q 19 78 21 86" fill="none" stroke={accentGlow} strokeWidth="6" strokeLinecap="round" />
                    </>
                  )}
                  </g>
                </svg>
                <span
                  className={`mt-[-6px] rounded-full text-white px-2.5 py-0.5 text-[10px] font-black shadow-xs inline-flex items-center gap-1 pointer-events-none ${
                    isSiuuu
                      ? "bg-amber-400 text-[#0b1224] animate-bounce"
                      : isZagharouta
                        ? "bg-amber-500 animate-bounce"
                        : isSadMood
                          ? "bg-rose-700"
                          : isProudMood
                            ? "bg-emerald-600"
                            : "bg-[#1D4ED8]"
                  }`}
                >
                  <Move className="h-2.5 w-2.5 opacity-80" />
                  {isSiuuu
                    ? "SIUUU!"
                    : isZagharouta
                      ? "لولولولولوي!"
                      : isSadMood
                        ? "قلقان"
                        : streakDays > 0
                          ? `إيدو 🔥${streakDays}`
                          : "إيدو"}
                </span>
              </motion.button>
            </div>
          )}

          {/* Live Celebration / Empathetic Reaction Toast */}
          <AnimatePresence>
            {celebration && !open && (
              <motion.div
                initial={{ opacity: 0, y: 10, scale: 0.94 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.94 }}
                className={`absolute ${isPanelOnRightSide ? "right-full mr-2" : "left-full ml-2"} bottom-0 w-[245px] rounded-2xl border backdrop-blur-md p-3 shadow-xl space-y-1.5 ${
                  celebration.tone === "sad"
                    ? "border-rose-300 dark:border-rose-500/40 bg-rose-50/95 dark:bg-rose-950/90"
                    : "border-emerald-300 dark:border-emerald-500/40 bg-card/95"
                }`}
              >
                <p
                  className={`text-xs font-black ${
                    celebration.tone === "sad"
                      ? "text-rose-700 dark:text-rose-200"
                      : "text-emerald-700 dark:text-emerald-300"
                  }`}
                >
                  {celebration.title}
                </p>
                <p className="text-[11px] text-foreground/85 leading-relaxed">{celebration.message}</p>
                {celebration.tone === "sad" && (
                  <button
                    type="button"
                    onClick={() => {
                      setCelebration(null);
                      setOpen(true);
                      setMode("coach");
                    }}
                    className="mt-1 w-full h-7 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-black cursor-pointer"
                  >
                    ورّيني إيه اللي ناقصني 👀
                  </button>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Interactive 3-Tab Assistant Panel (anchored smartly to stay 100% inside screen) */}
      <AnimatePresence>
        {open && (
          <motion.div
            dir="rtl"
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 10 }}
            transition={{ duration: 0.18 }}
            className={`fixed z-40 ${
              isPanelOnRightSide ? "right-3 lg:right-5" : "left-3 lg:left-5"
            } ${
              isPanelNearTop ? "top-20" : "bottom-[152px] lg:bottom-24"
            } w-[min(365px,calc(100vw-24px))] rounded-3xl border border-blue-200/80 dark:border-blue-500/30 bg-card shadow-2xl shadow-slate-900/15 overflow-hidden print:hidden`}
          >
            {/* Header */}
            <div className="bg-gradient-to-l from-[#2563EB] to-indigo-700 px-4 py-3 text-white flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Sparkles className="h-4 w-4 text-sky-300 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-black truncate">
                    إيدو · {gender === "girl" ? "رفيقك يا بطلة ✨" : gender === "boy" ? "صاحبك يا بطل 🔥" : "مساعدك الشخصي"}
                  </p>
                  <p className="text-[10px] text-white/80 truncate">{status?(isEnTrack?"لغات • English + عربي":"المسار العربي"):"اسحب إيدو لأي مكان أو صغّره براحتك"}</p>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {gender && (
                  <button
                    type="button"
                    onClick={() => handleSelectGender(gender === "girl" ? "boy" : "girl")}
                    title="تبديل أسلوب الكلام (ولد / بنت)"
                    className="h-7 px-2 rounded-lg bg-white/15 hover:bg-white/25 inline-flex items-center gap-1 text-[10px] font-bold transition cursor-pointer"
                  >
                    {gender === "girl" ? "👧 بطلة" : "👦 بطل"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setCompactPersisted(true)}
                  aria-label="تصغير إيدو"
                  title="تصغير إيدو لأيقونة صغيرة"
                  className="h-7 px-2 rounded-lg bg-white/15 hover:bg-white/25 inline-flex items-center gap-1 text-[10px] font-bold transition cursor-pointer"
                >
                  <Minimize2 className="h-3 w-3" />
                  تصغير
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="إغلاق إيدو"
                  className="h-7 w-7 rounded-lg bg-white/15 hover:bg-white/25 grid place-items-center transition cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* 3 Superpower Mode Tabs */}
            <div className="grid grid-cols-3 gap-1 p-1.5 bg-muted/50 border-b border-border/70 text-[11px] font-extrabold">
              <button
                type="button"
                onClick={() => setMode("coach")}
                className={`h-8 rounded-xl flex items-center justify-center gap-1 transition cursor-pointer ${
                  mode === "coach"
                    ? "bg-[#2563EB] text-white shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Compass className="h-3.5 w-3.5" />
                خطوتك
              </button>
              <button
                type="button"
                onClick={() => setMode("ask")}
                className={`h-8 rounded-xl flex items-center justify-center gap-1 transition cursor-pointer ${
                  mode === "ask"
                    ? "bg-[#2563EB] text-white shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Search className="h-3.5 w-3.5" />
                اسأل وقارن
              </button>
              <button
                type="button"
                onClick={() => setMode("quiz")}
                className={`h-8 rounded-xl flex items-center justify-center gap-1 transition cursor-pointer ${
                  mode === "quiz"
                    ? "bg-[#2563EB] text-white shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Zap className="h-3.5 w-3.5" />
                سؤال سريع
              </button>
            </div>

            {/* Panel Body */}
            <div className="p-3.5 max-h-[min(385px,calc(100dvh-280px))] overflow-y-auto space-y-2.5">
              {/* ─── TAB 1: LIVE PERSONAL COACH + POMODORO TIMER ─── */}
              {mode === "coach" && (
                <>
                  {loadingStatus && !status ? (
                    <div className="py-8 flex flex-col items-center gap-2 text-muted-foreground">
                      <Loader2 className="h-5 w-5 animate-spin text-[#2563EB]" />
                      <span className="text-xs font-bold">بقرأ مستواك وخطة مذاكرتك...</span>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {/* Compact Live Progress Summary Strip */}
                      {status && (
                        <div className="grid grid-cols-3 gap-1.5 text-center">
                          <div className="rounded-xl border border-border/70 bg-muted/35 px-2 py-1.5">
                            <p className="text-[10px] font-bold text-muted-foreground">النهارده</p>
                            <p className="text-sm font-black text-foreground tabular-nums">{solvedTodayCount}</p>
                          </div>
                          <div className="rounded-xl border border-border/70 bg-muted/35 px-2 py-1.5">
                            <p className="text-[10px] font-bold text-muted-foreground">آخر 48 ساعة</p>
                            <p className="text-sm font-black text-foreground tabular-nums">{solvedLast48hCount}</p>
                          </div>
                          <div className="rounded-xl border border-border/70 bg-muted/35 px-2 py-1.5">
                            <p className="text-[10px] font-bold text-muted-foreground">الإجمالي</p>
                            <p className="text-sm font-black text-foreground tabular-nums">{totalSolvedEver}</p>
                          </div>
                        </div>
                      )}

                      {/* First-time Gender Prompt: Ask Boy or Girl */}
                      {!gender ? (
                        <div className="rounded-2xl border border-blue-200 dark:border-blue-500/35 bg-gradient-to-l from-blue-50 via-indigo-50/60 to-pink-50/40 dark:from-blue-500/15 dark:to-pink-500/10 p-3 space-y-2.5">
                          <div className="space-y-0.5">
                            <p className="text-xs font-black text-foreground">
                              أهلاً يا {firstName} 😊 إنت ولد ولا بنت؟
                            </p>
                            <p className="text-[11px] text-muted-foreground leading-relaxed">
                              اختار عشان إيدو يكلّمك بأحلى أسلوب ويبعتلك رسائل تحفيزية مخصوصة ليك!
                            </p>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => handleSelectGender("boy")}
                              className="h-9 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-black transition cursor-pointer shadow-xs"
                            >
                              👦 ولد (بطل)
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSelectGender("girl")}
                              className="h-9 rounded-xl bg-gradient-to-l from-pink-500 to-rose-500 hover:brightness-105 text-white text-xs font-black transition cursor-pointer shadow-xs"
                            >
                              👧 بنت (بطلة)
                            </button>
                          </div>
                        </div>
                      ) : (
                        /* Personalized Motivational Card (auto-rotates smoothly every 18s) */
                        <motion.div
                          key={dailyMotivation.idx}
                          initial={{ opacity: 0, y: 4 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.25 }}
                          className={`rounded-2xl border p-3 space-y-1.5 ${
                            gender === "girl"
                              ? "border-pink-200/90 dark:border-pink-500/30 bg-gradient-to-l from-pink-50/80 via-rose-50/40 to-amber-50/40 dark:from-pink-500/15 dark:to-amber-500/10"
                              : "border-blue-200/90 dark:border-blue-500/30 bg-gradient-to-l from-blue-50/80 via-indigo-50/40 to-sky-50/40 dark:from-blue-500/15 dark:to-indigo-500/10"
                          }`}
                        >
                          <p
                            className={`text-xs font-black ${
                              gender === "girl"
                                ? "text-rose-700 dark:text-pink-300"
                                : "text-[#1D4ED8] dark:text-blue-300"
                            }`}
                          >
                            {dailyMotivation.title}
                          </p>
                          <p className="text-[11px] text-foreground/90 leading-relaxed">
                            {dailyMotivation.message}
                          </p>
                        </motion.div>
                      )}

                      {/* Clear Status & Actionable "What You're Missing" Coach Section */}
                      {isSadMood ? (
                        <div className="rounded-2xl border border-rose-300 dark:border-rose-500/40 bg-rose-50/85 dark:bg-rose-500/15 p-3 space-y-2">
                          <p className="text-xs font-black text-rose-800 dark:text-rose-200">
                            {gender === "girl"
                              ? `قلقان عليكي يا ${firstName} 😔 (بقالك يومين ما حلّيتيش!)`
                              : `قلقان عليك يا ${firstName} 😔 (بقالك يومين ما حلّيتش!)`}
                          </p>
                          <p className="text-[11px] text-rose-900/90 dark:text-rose-200/90 leading-relaxed">
                            عشان الدنيا تبقى تمام وترجعي/ترجع في الأمان، خلّص اللي ناقصك تحت ده الأول:
                          </p>
                          {status?.missingChecklist && status.missingChecklist.length > 0 ? (
                            <button
                              type="button"
                              onClick={() => handleMissingAction(status.missingChecklist![0])}
                              className="w-full h-8 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black cursor-pointer"
                            >
                              ابدأ بأهم حاجة: {status.missingChecklist[0].actionLabel} ⚡
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setMode("quiz")}
                              className="w-full h-8 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black cursor-pointer"
                            >
                              حل سؤال سريع دلوقتي ⚡
                            </button>
                          )}
                        </div>
                      ) : isProudMood ? (
                        <div className="rounded-2xl border border-emerald-300/80 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 px-3 py-2.5 space-y-1">
                          <p className="text-xs font-black text-emerald-800 dark:text-emerald-300">
                            {gender === "girl"
                              ? `شاطرة جداً يا ${firstName}! ✨ حلّيتي ${solvedLast48hCount} سؤال اليومين دول — فخور بيكي!`
                              : `جامد يا ${firstName}! 🔥 حلّيت ${solvedLast48hCount} سؤال اليومين دول — فخور بيك!`}
                          </p>
                          {status?.missingChecklist && status.missingChecklist.length > 0 && (
                            <p className="text-[10.5px] font-bold text-emerald-900/80 dark:text-emerald-200/80">
                              عشان تقفّل الـ 100%: شوف الحاجات البسيطة اللي ناقصاك تحت ↓
                            </p>
                          )}
                        </div>
                      ) : status && solvedLast48hCount === 0 ? (
                        <div className="rounded-2xl border border-blue-200/90 dark:border-blue-500/30 bg-blue-50/60 dark:bg-blue-500/10 px-3 py-2.5 space-y-1.5">
                          <p className="text-xs font-black text-[#1D4ED8] dark:text-blue-300">
                            {totalSolvedEver === 0
                              ? `أهلاً بيك يا ${firstName}! لسه ما بدأتش الحل النهارده 👋`
                              : `يلا نرجع للحل يا ${firstName}! 💪`}
                          </p>
                          <p className="text-[10.5px] text-muted-foreground leading-relaxed">
                            حلّ أول 5 أسئلة سريعة دلوقتي عشان إيدو يقيس مستواك ويظهر لك التشجيع الحقيقي.
                          </p>
                          <button
                            type="button"
                            onClick={() => setMode("quiz")}
                            className="w-full h-8 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-black cursor-pointer"
                          >
                            ابدأ بأول سؤال سريع ⚡
                          </button>
                        </div>
                      ) : null}

                      {/* Concrete "What You Need to Complete" Checklist */}
                      {status?.missingChecklist && status.missingChecklist.length > 0 ? (
                        <div className="rounded-2xl border border-amber-200/90 dark:border-amber-500/35 bg-amber-50/45 dark:bg-amber-500/10 p-3 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-black text-amber-950 dark:text-amber-200 flex items-center gap-1.5">
                              <Compass className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                              اللي ناقصك عشان الدنيا تبقى تمام
                            </p>
                            <span className="rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 px-2 py-0.5 text-[10px] font-black">
                              {status.missingChecklist.length} {status.missingChecklist.length === 1 ? "مهمة" : "مهام"}
                            </span>
                          </div>
                          <div className="space-y-1.5">
                            {status.missingChecklist.map((item) => {
                              const badgeClass =
                                item.severity === "urgent"
                                  ? "bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-200"
                                  : item.severity === "important"
                                    ? "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200"
                                    : "bg-blue-100 text-[#1D4ED8] dark:bg-blue-500/20 dark:text-blue-200";
                              const badgeLabel =
                                item.severity === "urgent" ? "مهم جداً" : item.severity === "important" ? "مهم" : "تظبيط";
                              return (
                                <div
                                  key={item.id}
                                  className="rounded-xl border border-border/70 bg-card/90 p-2.5 space-y-1.5"
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <p className="text-[11px] font-black text-foreground leading-snug">{item.title}</p>
                                    <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[9px] font-black ${badgeClass}`}>
                                      {badgeLabel}
                                    </span>
                                  </div>
                                  <p className="text-[10.5px] text-muted-foreground leading-relaxed">{item.detail}</p>
                                  <button
                                    type="button"
                                    onClick={() => handleMissingAction(item)}
                                    className="w-full h-7 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[10.5px] font-extrabold transition cursor-pointer"
                                  >
                                    {item.actionLabel}
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ) : status ? (
                        <div className="rounded-2xl border border-emerald-200 dark:border-emerald-500/35 bg-emerald-50/60 dark:bg-emerald-500/10 p-3 flex items-start gap-2">
                          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                          <div className="space-y-0.5">
                            <p className="text-xs font-black text-emerald-800 dark:text-emerald-200">
                              كله تمام يا {firstName}! 🎉
                            </p>
                            <p className="text-[10.5px] text-emerald-900/80 dark:text-emerald-200/80 leading-relaxed">
                              ما عندكش لا امتحانات متأخرة ولا واجبات ناقصة ولا أخطاء متراكمة — كمّل تحدي صحابك أو مراجعة الزتونة!
                            </p>
                          </div>
                        </div>
                      ) : null}

                      {/* Streak Protection & Live Counter Card */}
                      {streakAtRisk ? (
                        <div className="rounded-2xl border border-orange-300 dark:border-orange-500/40 bg-gradient-to-l from-orange-50 to-amber-50/70 dark:from-orange-500/15 dark:to-amber-500/10 p-3 space-y-2">
                          <p className="text-xs font-black text-orange-900 dark:text-orange-200 flex items-center gap-1.5">
                            <Flame className="h-4 w-4 text-orange-500 shrink-0 animate-pulse" />
                            سلسلة الـ {streakDays} أيام هتضيع النهارده يا {firstName}!
                          </p>
                          <p className="text-[11px] text-orange-900/80 dark:text-orange-200/80 leading-relaxed">
                            حلّ سؤال سريع دلوقتي بس عشان تنقذ السلسلة وتكمّل رقمك القياسي!
                          </p>
                          <button
                            type="button"
                            onClick={() => setMode("quiz")}
                            className="w-full h-8 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-black cursor-pointer"
                          >
                            أنقذ السلسلة دلوقتي 🔥
                          </button>
                        </div>
                      ) : streakDays > 0 ? (
                        <div className="rounded-2xl border border-amber-200/90 dark:border-amber-500/30 bg-amber-50/60 dark:bg-amber-500/10 px-3 py-2 flex items-center justify-between gap-2">
                          <span className="text-xs font-black text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                            <Flame className="h-4 w-4 text-orange-500 shrink-0" />
                            سلسلة {streakDays} {streakDays === 1 ? "يوم" : streakDays === 2 ? "يومين" : "أيام"} متواصلة!
                          </span>
                          <span className="text-[10px] font-extrabold text-amber-800/80 dark:text-amber-300">
                            إجمالي حلك: {totalSolvedEver} سؤال
                          </span>
                        </div>
                      ) : null}

                      {/* Edu Wardrobe (Skins & Accessories unlocked by studying) */}
                      <div className="rounded-2xl border border-border bg-background overflow-hidden">
                        <button
                          type="button"
                          onClick={() => {
                            try {
                              const raw = window.localStorage.getItem("drelmahdy_zatoona_listened_v1");
                              const arr = raw ? JSON.parse(raw) : [];
                              setListenedZatoonaCount(Array.isArray(arr) ? arr.length : 0);
                            } catch {}
                            setWardrobeOpen((v) => !v);
                          }}
                          className="w-full px-3 py-2.5 flex items-center justify-between gap-2 hover:bg-muted/40 transition cursor-pointer"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="h-7 w-7 rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 text-white grid place-items-center shrink-0">
                              <Crown className="h-3.5 w-3.5" />
                            </span>
                            <div className="text-right min-w-0">
                              <p className="text-xs font-black text-foreground">دولاب إيدو ✨</p>
                              <p className="text-[10px] text-muted-foreground">
                                مفتوحلك {unlockedWardrobeCount} من {EDU_SKINS.length + EDU_ACCESSORIES.length} (بمذاكرتك)
                              </p>
                            </div>
                          </div>
                          <span className="text-[10px] font-black text-[#1D4ED8] dark:text-blue-300 shrink-0">
                            {wardrobeOpen ? "إغلاق" : "لبّس إيدو"}
                          </span>
                        </button>

                        {wardrobeOpen && (
                          <div className="px-3 pb-3 pt-1.5 border-t border-border/60 space-y-2.5">
                            {/* Accessories */}
                            <div className="space-y-1.5">
                              <p className="text-[10px] font-black text-muted-foreground flex items-center gap-1">
                                <Sparkles className="h-3 w-3 text-amber-500" />
                                الإكسسوارات
                              </p>
                              <div className="grid grid-cols-2 gap-1.5">
                                {EDU_ACCESSORIES.map((acc) => {
                                  const unlocked = isAccUnlocked(acc);
                                  const equipped = activeAccId === acc.id;
                                  return (
                                    <button
                                      key={acc.id}
                                      type="button"
                                      disabled={!unlocked}
                                      onClick={() => {
                                        setSelectedAcc(acc.id);
                                        try {
                                          window.localStorage.setItem(EDU_ACC_STORAGE_KEY, acc.id);
                                        } catch {}
                                        setShakeTick((t) => t + 1);
                                        triggerCelebration("إيه الشياكة دي! 😎✨", `لبّست إيدو «${acc.label}»!`, "happy");
                                      }}
                                      title={unlocked ? `اضغط للبس ${acc.label}` : acc.hint}
                                      className={`rounded-xl border p-2 text-right transition ${
                                        equipped
                                          ? "border-[#2563EB] bg-blue-50/80 dark:bg-blue-500/15"
                                          : unlocked
                                            ? "border-border bg-card hover:bg-muted/60 cursor-pointer"
                                            : "border-border/50 bg-muted/30 opacity-65 cursor-not-allowed"
                                      }`}
                                    >
                                      <div className="flex items-center justify-between gap-1">
                                        <span className="text-[11px] font-black text-foreground">
                                          {acc.emoji} {acc.label}
                                        </span>
                                        {!unlocked ? (
                                          <Lock className="h-3 w-3 text-muted-foreground shrink-0" />
                                        ) : equipped ? (
                                          <CheckCircle2 className="h-3 w-3 text-[#2563EB] shrink-0" />
                                        ) : null}
                                      </div>
                                      <p className="text-[9px] text-muted-foreground mt-0.5 truncate">
                                        {unlocked ? (equipped ? "مُفعّل الآن ✓" : "مفتوح — اضغط") : acc.hint}
                                      </p>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>

                            {/* Body Skins */}
                            <div className="space-y-1.5">
                              <p className="text-[10px] font-black text-muted-foreground flex items-center gap-1">
                                <Palette className="h-3 w-3 text-[#2563EB]" />
                                ألوان إيدو
                              </p>
                              <div className="grid grid-cols-2 gap-1.5">
                                {EDU_SKINS.map((skin) => {
                                  const unlocked = isSkinUnlocked(skin);
                                  const equipped = activeSkinObj.id === skin.id;
                                  return (
                                    <button
                                      key={skin.id}
                                      type="button"
                                      disabled={!unlocked}
                                      onClick={() => {
                                        setSelectedSkin(skin.id);
                                        try {
                                          window.localStorage.setItem(EDU_SKIN_STORAGE_KEY, skin.id);
                                        } catch {}
                                        setShakeTick((t) => t + 1);
                                        triggerCelebration("لون جامد! 🎨🔥", `غيّرت لون إيدو لـ «${skin.label}»!`, "happy");
                                      }}
                                      title={unlocked ? `اضغط لاختيار ${skin.label}` : skin.hint}
                                      className={`rounded-xl border p-2 text-right transition ${
                                        equipped
                                          ? "border-[#2563EB] bg-blue-50/80 dark:bg-blue-500/15"
                                          : unlocked
                                            ? "border-border bg-card hover:bg-muted/60 cursor-pointer"
                                            : "border-border/50 bg-muted/30 opacity-65 cursor-not-allowed"
                                      }`}
                                    >
                                      <div className="flex items-center justify-between gap-1">
                                        <span className="flex items-center gap-1.5 text-[11px] font-black text-foreground">
                                          <span
                                            className="h-3 w-3 rounded-full shrink-0 border border-white/50 shadow-xs"
                                            style={{ background: `linear-gradient(135deg, ${skin.start}, ${skin.end})` }}
                                          />
                                          {skin.label}
                                        </span>
                                        {!unlocked ? (
                                          <Lock className="h-3 w-3 text-muted-foreground shrink-0" />
                                        ) : equipped ? (
                                          <CheckCircle2 className="h-3 w-3 text-[#2563EB] shrink-0" />
                                        ) : null}
                                      </div>
                                      <p className="text-[9px] text-muted-foreground mt-0.5 truncate">
                                        {unlocked ? (equipped ? "مُفعّل الآن ✓" : "مفتوح — اضغط") : skin.hint}
                                      </p>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Pomodoro Focus Timer Card */}
                      <div className="rounded-2xl border border-indigo-200/80 dark:border-indigo-500/30 bg-indigo-50/50 dark:bg-indigo-500/10 p-3 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[11px] font-black text-indigo-800 dark:text-indigo-300 flex items-center gap-1">
                            <Timer className="h-3.5 w-3.5" />
                            ذاكر معايا بتركيز
                          </p>
                          <div className="flex items-center gap-1.5 mt-1">
                            <span className="text-base font-mono font-black text-foreground tabular-nums">
                              {formatTimerMMSS(focusRemainingSec)}
                            </span>
                            {!focusRunning && (
                              <div className="flex items-center gap-1">
                                {[15, 25].map((m) => (
                                  <button
                                    key={m}
                                    type="button"
                                    onClick={() => {
                                      setFocusDurationSec(m * 60);
                                      setFocusRemainingSec(m * 60);
                                    }}
                                    className={`rounded-md px-1.5 py-0.5 text-[10px] font-extrabold cursor-pointer ${
                                      focusDurationSec === m * 60
                                        ? "bg-[#2563EB] text-white"
                                        : "bg-card text-muted-foreground border border-border"
                                    }`}
                                  >
                                    {m}د
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => setFocusRunning((r) => !r)}
                            className="h-8 px-2.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                          >
                            {focusRunning ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3 fill-current" />}
                            {focusRunning ? "إيقاف" : "ابدأ"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setFocusRunning(false);
                              setFocusRemainingSec(focusDurationSec);
                            }}
                            aria-label="إعادة ضبط المؤقت"
                            className="h-8 w-8 rounded-xl border border-border bg-card grid place-items-center text-muted-foreground hover:text-foreground cursor-pointer"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Daily Challenge Streak Nudge */}
                      {status && !status.dailyChallengeCompleted && (
                        <div className="rounded-xl border border-amber-200/80 dark:border-amber-500/30 bg-amber-50/70 dark:bg-amber-500/10 px-3 py-2 flex items-center justify-between gap-2">
                          <p className="text-[11px] font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                            <Flame className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                            لسه ما لعبتش تحدي النهارده!
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setOpen(false);
                              onNavigateTab("duels");
                            }}
                            className="shrink-0 rounded-lg bg-amber-500 hover:bg-amber-600 text-white px-2 py-1 text-[10px] font-black cursor-pointer"
                          >
                            العبه
                          </button>
                        </div>
                      )}

                      {!status?.missingChecklist && (
                        <>
                          {/* In-Progress Diagnostic Resume */}
                          {status?.inProgressDiagnostic && (
                            <div className="rounded-2xl border border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-500/10 p-3 space-y-2">
                              <p className="text-xs font-black text-[#1D4ED8] dark:text-blue-300 flex items-center gap-1.5">
                                <Target className="h-3.5 w-3.5" />
                                تقييمك الشامل مستنّيك!
                              </p>
                              <p className="text-[11px] text-foreground/85">
                                جاوبت {status.inProgressDiagnostic.answeredCount} من {status.inProgressDiagnostic.totalQuestions} سؤال — كمل عشان أطلّعلك خطة مذاكرتك.
                              </p>
                              <button
                                type="button"
                                onClick={() => {
                                  setOpen(false);
                                  onNavigateTab("diagnostic");
                                }}
                                className="w-full h-8 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-extrabold cursor-pointer"
                              >
                                استكمل التقييم الآن
                              </button>
                            </div>
                          )}

                          {/* Active Study Plan Next Step */}
                          {status?.nextPlanStep ? (
                            <div className="rounded-2xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/60 dark:bg-emerald-500/10 p-3 space-y-2">
                              <span className="text-xs font-black text-emerald-800 dark:text-emerald-300 flex items-center gap-1">
                                <Calendar className="h-3.5 w-3.5" />
                                مهمتك الجاية ({status.nextPlanStep.progressPct}%)
                              </span>
                              <p className="text-xs font-extrabold text-foreground">{status.nextPlanStep.title}</p>
                              <p className="text-[11px] text-muted-foreground">{status.nextPlanStep.stepLabel}</p>
                              <button
                                type="button"
                                onClick={() => {
                                  setOpen(false);
                                  if (status.nextPlanStep!.kind === "kholasa") {
                                    onOpenKholasaLesson(status.nextPlanStep!.unit, status.nextPlanStep!.lesson);
                                  } else if (status.nextPlanStep!.kind === "mistakes") {
                                    onNavigateTab("mistakes");
                                  } else if (status.nextPlanStep!.kind === "essay") {
                                    onNavigateTab("essay-exams");
                                    setTimeout(() => {
                                      window.dispatchEvent(
                                        new CustomEvent("edu:launch-essay-coach", {
                                          detail: {
                                            unit: status.nextPlanStep!.unit,
                                            lesson: status.nextPlanStep!.lesson,
                                          },
                                        }),
                                      );
                                    }, 80);
                                  } else {
                                    onNavigateTab("duels");
                                  }
                                }}
                                className="w-full h-8 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer"
                              >
                                نفّذ المهمة دلوقتي
                              </button>
                            </div>
                          ) : !status?.inProgressDiagnostic && !status?.hasCompletedDiagnostic ? (
                            <div className="rounded-2xl border border-blue-200 dark:border-blue-500/30 bg-blue-50/60 dark:bg-blue-500/10 p-3 space-y-2">
                              <p className="text-xs font-black text-[#1D4ED8] dark:text-blue-300">ابدأ من هنا يا {firstName}!</p>
                              <p className="text-[11px] text-foreground/85 leading-relaxed">
                                لسه ما عملتش «التقييم الشامل» — ادخله دلوقتي وهطلعلك أضعف دروسك وخطة مذاكرة يوم بيوم.
                              </p>
                              <button
                                type="button"
                                onClick={() => {
                                  setOpen(false);
                                  onNavigateTab("diagnostic");
                                }}
                                className="w-full h-8 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-extrabold cursor-pointer"
                              >
                                افتح التقييم الشامل
                              </button>
                            </div>
                          ) : null}

                          {/* Weakest Lesson Quick Jump */}
                          {status?.weakestLesson && status.weakestLesson.pct < 80 && (
                            <div className="rounded-2xl border border-border bg-background p-3 space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="text-[11px] text-muted-foreground font-bold">أضعف درس عندك ({status.weakestLesson.pct}%)</p>
                                  <p className="text-xs font-extrabold text-foreground truncate">{status.weakestLesson.lesson}</p>
                                </div>
                                <span className="shrink-0 rounded-lg bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-200/70 px-2 py-0.5 text-[10px] font-black">
                                  محتاج تقوية
                                </span>
                              </div>
                              <div className="grid grid-cols-2 gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpen(false);
                                    onOpenKholasaLesson(status.weakestLesson!.unit, status.weakestLesson!.lesson);
                                  }}
                                  className="rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#1D4ED8] dark:text-blue-300 border border-blue-200/70 px-2.5 py-1.5 text-[11px] font-extrabold cursor-pointer"
                                >
                                  اسمع الزتونة
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpen(false);
                                    onOpenEduDrill(
                                      lessonKeyOf(status.weakestLesson!.unit, status.weakestLesson!.lesson),
                                    );
                                  }}
                                  className="rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white px-2.5 py-1.5 text-[11px] font-extrabold cursor-pointer"
                                >
                                  تدرّب عليه ⚡
                                </button>
                              </div>
                            </div>
                          )}

                          {/* Mastery Map Shortcut */}
                          <button
                            type="button"
                            onClick={() => {
                              setOpen(false);
                              onNavigateTab("edu");
                            }}
                            className="w-full rounded-2xl border border-emerald-200 dark:border-emerald-500/30 bg-gradient-to-l from-emerald-50 via-teal-50/60 to-blue-50/40 dark:from-emerald-500/15 dark:via-teal-500/10 dark:to-blue-500/10 p-3 text-right hover:brightness-98 transition cursor-pointer flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-black text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                                <Compass className="h-4 w-4 text-emerald-600 shrink-0" />
                                خريطة إتقانك وتدريب علاجي 🗺️
                              </p>
                              <p className="text-[10px] text-muted-foreground mt-0.5">
                                شوف مستواك في كل درس وابدأ تدريب بأسئلة مخصصة لنقاط ضعفك
                              </p>
                            </div>
                            <span className="shrink-0 rounded-xl bg-emerald-600 text-white px-2.5 py-1 text-[10px] font-black">
                              افتح
                            </span>
                          </button>
                        </>
                      )}

                      {/* Quick Shortcuts Row */}
                      <button
                        type="button"
                        onClick={() => {
                          setOpen(false);
                          onOpenCoach(status?.weakestLesson?.unit,status?.weakestLesson?.lesson);
                        }}
                        className="w-full rounded-2xl border border-blue-200 dark:border-blue-500/30 bg-gradient-to-l from-blue-50 via-indigo-50/70 to-emerald-50/40 dark:from-blue-500/15 dark:via-indigo-500/10 dark:to-emerald-500/10 p-3 text-right hover:brightness-98 transition cursor-pointer flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-black text-[#1D4ED8] dark:text-blue-300 flex items-center gap-1.5">
                            <Sparkles className="h-4 w-4 text-amber-500 shrink-0" />
                            إيدو يختبرك مقالي ويصحّحلك ✍️
                          </p>
                          <p className="text-[10px] text-muted-foreground mt-0.5">
                            {status?.essayAttemptsCount
                              ? `متوسطك في المقالي ${status.essayAvgPct ?? 0}% · ${status.essayWeakCount ?? 0} سؤال للمراجعة`
                              : "اكتب أو سمّع بصوتك وإيدو يطلّعلك الدرجة والناقص فوراً"}
                          </p>
                        </div>
                        <span className="shrink-0 rounded-xl bg-[#2563EB] text-white px-2.5 py-1 text-[10px] font-black">
                          اختبرني
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setOpen(false);
                          onNavigateTab("mastaba");
                        }}
                        className="w-full rounded-2xl border border-indigo-200 dark:border-indigo-500/30 bg-gradient-to-l from-indigo-50 via-blue-50/70 to-amber-50/50 dark:from-indigo-500/15 dark:via-blue-500/10 dark:to-amber-500/10 p-3 text-right hover:brightness-98 transition cursor-pointer flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-black text-[#1D4ED8] dark:text-blue-300 flex items-center gap-1.5">
                            <Headphones className="h-4 w-4 text-amber-500 shrink-0" />
                            قعدة المصطبة — اسمع الزتونة
                          </p>
                          <p className="text-[10px] text-muted-foreground mt-0.5">
                            شرح الدروس صوتياً بالعامية المصرية وتريكات الامتحان
                          </p>
                        </div>
                        <span className="shrink-0 rounded-xl bg-[#2563EB] text-white px-2.5 py-1 text-[10px] font-black">
                          افتح
                        </span>
                      </button>

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setOpen(false);
                            onNavigateTab("mistakes");
                          }}
                          className="rounded-xl border border-amber-200 dark:border-amber-500/30 bg-amber-50/70 dark:bg-amber-500/10 p-2.5 text-right hover:bg-amber-100/70 transition cursor-pointer"
                        >
                          <p className="text-[11px] font-black text-amber-800 dark:text-amber-300 flex items-center gap-1">
                            <ShieldCheck className="h-3.5 w-3.5" />
                            ركن غلطاتي
                          </p>
                          <p className="text-[10px] text-muted-foreground mt-0.5">
                            {effectiveMistakes > 0 ? `${effectiveMistakes} غلطات للمراجعة` : "فاضي ونظيف ✓"}
                          </p>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setOpen(false);
                            onNavigateTab("duels");
                          }}
                          className="rounded-xl border border-blue-200 dark:border-blue-500/30 bg-blue-50/60 dark:bg-blue-500/10 p-2.5 text-right hover:bg-blue-100/70 transition cursor-pointer"
                        >
                          <p className="text-[11px] font-black text-[#1D4ED8] dark:text-blue-300 flex items-center gap-1">
                            <Swords className="h-3.5 w-3.5" />
                            ساحة الألعاب
                          </p>
                          <p className="text-[10px] text-muted-foreground mt-0.5">تحدّى نفسك أو صاحبك</p>
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}

              {/* ─── TAB 2: TEXTBOOK SEARCH + PRONUNCIATION + COMPARISONS + ASK DR. MAHMOUD ─── */}
              {mode === "ask" && (
                <div className="space-y-2.5">
                  {/* Sub-switcher: Search vs Key Comparisons */}
                  <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-muted/60 text-[11px] font-extrabold">
                    <button
                      type="button"
                      onClick={() => setAskSubMode("search")}
                      className={`h-7 rounded-lg flex items-center justify-center gap-1 cursor-pointer transition ${
                        askSubMode === "search" ? "bg-card text-[#1D4ED8] shadow-xs" : "text-muted-foreground"
                      }`}
                    >
                      <Search className="h-3 w-3" />
                      بحث أسئلة وتعريفات
                    </button>
                    <button
                      type="button"
                      onClick={() => setAskSubMode("compare")}
                      className={`h-7 rounded-lg flex items-center justify-center gap-1 cursor-pointer transition ${
                        askSubMode === "compare" ? "bg-card text-[#1D4ED8] shadow-xs" : "text-muted-foreground"
                      }`}
                    >
                      <Scale className="h-3 w-3" />
                      أهم المقارنات ({EDU_TEXTBOOK_COMPARISONS.length})
                    </button>
                  </div>

                  {askSubMode === "search" ? (
                    <>
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void runSearch(searchQuery);
                        }}
                        className="flex items-center gap-1.5"
                      >
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="اكتب أي سؤال أو مصطلح (Firewall، التشفير، ما هو...)"
                          className="flex-1 h-9 rounded-xl border border-border bg-background px-3 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
                        />
                        <button
                          type="submit"
                          disabled={searching}
                          className="h-9 px-3 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-extrabold cursor-pointer shrink-0"
                        >
                          {searching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "ابحث"}
                        </button>
                      </form>

                      {/* Filter pills: All / Questions & Answers / Definitions */}
                      <div className="flex items-center gap-1 text-[10px] font-extrabold">
                        {(
                          [
                            { id: "all", label: "الكل" },
                            {
                              id: "questions",
                              label: `أسئلة وإجابات${searchCounts ? ` (${searchCounts.questions})` : ""}`,
                            },
                            {
                              id: "definitions",
                              label: `تعريفات${searchCounts ? ` (${searchCounts.definitions})` : ""}`,
                            },
                          ] as const
                        ).map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => {
                              setSearchFilter(f.id);
                              if (searchQuery.trim().length >= 2) {
                                void runSearch(searchQuery, f.id);
                              }
                            }}
                            className={`rounded-lg px-2 py-1 border transition cursor-pointer ${
                              searchFilter === f.id
                                ? "bg-[#2563EB] text-white border-[#2563EB]"
                                : "bg-background text-muted-foreground border-border hover:bg-muted"
                            }`}
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>

                      <div className="flex flex-wrap items-center gap-1">
                        {suggestionChips.map((chip) => (
                          <button
                            key={chip}
                            type="button"
                            onClick={() => {
                              setSearchQuery(chip);
                              void runSearch(chip);
                            }}
                            className="rounded-full bg-muted hover:bg-blue-50 hover:text-[#1D4ED8] px-2.5 py-1 text-[10px] font-bold text-muted-foreground transition cursor-pointer"
                          >
                            {chip}
                          </button>
                        ))}
                      </div>

                      {searching ? (
                        <div className="py-6 grid place-items-center">
                          <Loader2 className="h-5 w-5 animate-spin text-[#2563EB]" />
                        </div>
                      ) : hasSearched && searchResults.length === 0 ? (
                        <p className="text-xs text-muted-foreground text-center py-4">
                          ملقتش سؤال أو مصطلح مطابق لـ «{searchQuery}» — جرّب كلمة أقصر أو ابعت سؤالك لد. محمود تحت.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {searchResults.map((r, idx) => {
                            const isQuestion = r.kind === "mcq" || r.kind === "true_false" || r.kind === "essay";
                            const termIsEn = isEnglishText(r.term);
                            const meaningIsEn = isEnglishText(r.meaning);
                            const expIsEn = isEnglishText(r.explanation);
                            const kindBadge =
                              r.kind === "mcq"
                                ? { label: "سؤال اختياري", cls: "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30" }
                                : r.kind === "true_false"
                                ? { label: "صح وغلط", cls: "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30" }
                                : r.kind === "essay"
                                ? { label: "سؤال مقالي", cls: "bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-500/15 dark:text-purple-300 dark:border-purple-500/30" }
                                : r.kind === "concept"
                                ? { label: "مفهوم أساسي", cls: "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-500/30" }
                                : { label: "تعريف رسمي", cls: "bg-blue-50 text-[#1D4ED8] border-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30" };

                            return (
                              <div key={idx} className="rounded-2xl border border-border/80 bg-background p-3 space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <button
                                      type="button"
                                      onClick={() => speakTerm(`${r.term}. ${r.meaning}`)}
                                      title="اسمع النطق والإجابة"
                                      aria-label="نطق النتيجة"
                                      className="h-6 w-6 rounded-lg bg-blue-50 dark:bg-blue-500/15 text-[#2563EB] grid place-items-center shrink-0 hover:bg-blue-100 cursor-pointer"
                                    >
                                      <Volume2 className="h-3.5 w-3.5" />
                                    </button>
                                    <span className={`rounded-full border px-2 py-0.5 text-[9px] font-black shrink-0 ${kindBadge.cls}`}>
                                      {kindBadge.label}
                                    </span>
                                    {r.lesson && (
                                      <span className="text-[10px] font-bold text-muted-foreground truncate">
                                        {r.lesson}
                                      </span>
                                    )}
                                  </div>
                                  {r.unit && r.lesson && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpen(false);
                                        onOpenKholasaLesson(r.unit, r.lesson);
                                      }}
                                      className="shrink-0 inline-flex items-center gap-1 text-[10px] font-extrabold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                                    >
                                      <BookOpen className="h-3 w-3" />
                                      افتح الدرس
                                    </button>
                                  )}
                                </div>

                                <p
                                  dir={termIsEn ? "ltr" : "rtl"}
                                  className={`text-xs font-black text-foreground leading-relaxed ${
                                    termIsEn ? "text-left" : "text-right"
                                  }`}
                                >
                                  {r.term}
                                </p>

                                {isQuestion ? (
                                  <>
                                    {Array.isArray(r.options) && r.options.length > 0 ? (
                                      <div className="space-y-1">
                                        {r.options.map((opt, oi) => {
                                          const isCorrect = oi === r.correctIndex;
                                          const optIsEn = isEnglishText(opt);
                                          return (
                                            <div
                                              key={oi}
                                              dir={optIsEn ? "ltr" : "rtl"}
                                              className={`rounded-lg px-2.5 py-1.5 text-[11px] leading-snug border flex items-center justify-between gap-2 ${
                                                isCorrect
                                                  ? "border-emerald-400/80 bg-emerald-50/90 dark:bg-emerald-500/15 text-emerald-900 dark:text-emerald-200 font-extrabold"
                                                  : "border-border/60 bg-muted/25 text-muted-foreground font-medium"
                                              }`}
                                            >
                                              <span className={optIsEn ? "text-left" : "text-right"}>{opt}</span>
                                              {isCorrect && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />}
                                            </div>
                                          );
                                        })}
                                      </div>
                                    ) : (
                                      <div className="rounded-xl border border-emerald-300/70 bg-emerald-50/80 dark:bg-emerald-500/10 p-2.5 space-y-1">
                                        <p className="text-[10px] font-black text-emerald-800 dark:text-emerald-300">
                                          الإجابة النموذجية ✓
                                        </p>
                                        <p
                                          dir={meaningIsEn ? "ltr" : "rtl"}
                                          className={`text-[11px] text-foreground/90 leading-relaxed whitespace-pre-line ${
                                            meaningIsEn ? "text-left" : "text-right"
                                          }`}
                                        >
                                          {r.meaning}
                                        </p>
                                      </div>
                                    )}

                                    {r.explanation && (
                                      <p
                                        dir={expIsEn ? "ltr" : "rtl"}
                                        className={`text-[11px] text-foreground/85 bg-blue-50/60 dark:bg-blue-500/10 rounded-xl px-2.5 py-1.5 leading-relaxed ${
                                          expIsEn ? "text-left" : "text-right"
                                        }`}
                                      >
                                        <span className="font-black text-[#1D4ED8] dark:text-blue-300">
                                          {expIsEn ? "Why: " : "الشرح: "}
                                        </span>
                                        {r.explanation}
                                      </p>
                                    )}
                                  </>
                                ) : (
                                  <p
                                    dir={meaningIsEn ? "ltr" : "rtl"}
                                    className={`text-[11px] text-foreground/90 leading-relaxed ${
                                      meaningIsEn ? "text-left" : "text-right"
                                    }`}
                                  >
                                    {r.meaning}
                                  </p>
                                )}

                                {r.translation && (
                                  <p
                                    dir={isEnglishText(r.translation) ? "ltr" : "rtl"}
                                    className="text-[11px] text-muted-foreground leading-relaxed border-t border-border/50 pt-1 text-right"
                                  >
                                    {r.translation}
                                  </p>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </>
                  ) : (
                    /* Key Official Comparisons View */
                    <div className="space-y-2.5">
                      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                        {EDU_TEXTBOOK_COMPARISONS.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => setSelectedCompareId(c.id)}
                            className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-extrabold border transition cursor-pointer ${
                              c.id === activeComparison.id
                                ? "bg-[#2563EB] text-white border-[#2563EB]"
                                : "bg-background text-muted-foreground border-border hover:bg-muted"
                            }`}
                          >
                            {isEnTrack ? c.titleEn : c.titleAr}
                          </button>
                        ))}
                      </div>

                      <div className="rounded-2xl border border-border/80 bg-background overflow-hidden">
                        <div className="px-3 py-2 bg-muted/50 border-b border-border/60 flex items-center justify-between gap-2">
                          <span dir={isEnTrack ? "ltr" : "rtl"} className="text-xs font-black text-[#1D4ED8] dark:text-blue-300">
                            {isEnTrack ? activeComparison.titleEn : activeComparison.titleAr}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              speakTerm(isEnTrack ? activeComparison.titleEn : activeComparison.titleAr)
                            }
                            aria-label="نطق عنوان المقارنة"
                            className="h-6 w-6 rounded-lg bg-card border border-border grid place-items-center text-[#2563EB] cursor-pointer shrink-0"
                          >
                            <Volume2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <div className="grid grid-cols-2 divide-x divide-x-reverse divide-border/60 text-[11px]">
                          <div className="p-2.5 space-y-1.5">
                            <p dir={isEnTrack ? "ltr" : "rtl"} className="font-black text-foreground">
                              {isEnTrack ? activeComparison.leftTitleEn : activeComparison.leftTitleAr}
                            </p>
                            {activeComparison.rows.map((row, ri) => (
                              <p key={ri} dir={isEnTrack ? "ltr" : "rtl"} className="text-foreground/85 leading-relaxed">
                                <span className="font-bold text-muted-foreground">
                                  {isEnTrack ? `${row.aspectEn}: ` : `${row.aspectAr}: `}
                                </span>
                                {isEnTrack ? row.leftEn : row.leftAr}
                              </p>
                            ))}
                          </div>
                          <div className="p-2.5 space-y-1.5">
                            <p dir={isEnTrack ? "ltr" : "rtl"} className="font-black text-foreground">
                              {isEnTrack ? activeComparison.rightTitleEn : activeComparison.rightTitleAr}
                            </p>
                            {activeComparison.rows.map((row, ri) => (
                              <p key={ri} dir={isEnTrack ? "ltr" : "rtl"} className="text-foreground/85 leading-relaxed">
                                <span className="font-bold text-muted-foreground">
                                  {isEnTrack ? `${row.aspectEn}: ` : `${row.aspectAr}: `}
                                </span>
                                {isEnTrack ? row.rightEn : row.rightAr}
                              </p>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Ask Dr. Mahmoud Escalation Button */}
                  <button
                    type="button"
                    onClick={handleAskDrMahmoud}
                    className="w-full h-9 rounded-xl border border-emerald-300/80 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 hover:bg-emerald-100/70 text-emerald-800 dark:text-emerald-300 text-[11px] font-extrabold flex items-center justify-center gap-1.5 transition cursor-pointer"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    لسه مش فاهم؟ ابعت سؤالك لد. محمود على واتساب
                  </button>
                </div>
              )}

              {/* ─── TAB 3: 10-SECOND INSTANT MICRO-QUIZ ─── */}
              {mode === "quiz" && (
                <div className="space-y-2.5">
                  {loadingQ ? (
                    <div className="py-8 flex flex-col items-center gap-2 text-muted-foreground">
                      <Loader2 className="h-5 w-5 animate-spin text-[#2563EB]" />
                      <span className="text-xs font-bold">بختارلك سؤال ذكي من المنهج...</span>
                    </div>
                  ) : !quickQ ? (
                    <div className="py-6 text-center space-y-2">
                      <p className="text-xs text-muted-foreground">{quickError||"تعذر تحميل سؤال سريع دلوقتي."}</p>
                      <button
                        type="button"
                        onClick={() => void fetchQuickQuestion()}
                        className="rounded-xl bg-[#2563EB] text-white px-3 py-1.5 text-xs font-bold cursor-pointer"
                      >
                        جرّب تاني
                      </button>
                    </div>
                  ) : (
                    (() => {
                      const isEnQ = isEnglishText(quickQ.prompt);
                      return (
                        <div className="space-y-2.5">
                          <div className="flex items-center justify-between gap-1.5 text-[10px] font-bold">
                            <span className="rounded-lg bg-blue-50 dark:bg-blue-500/15 text-[#1D4ED8] dark:text-blue-300 px-2 py-0.5 truncate max-w-[200px]">
                              {quickQ.concept}
                            </span>
                            {quickQ.fromWeakLesson && (
                              <span className="rounded-lg bg-amber-50 text-amber-700 px-2 py-0.5 shrink-0">
                                من أضعف دروسك
                              </span>
                            )}
                          </div>

                          <p dir={isEnQ ? "ltr" : "rtl"} className={`text-xs font-extrabold text-foreground leading-relaxed ${isEnQ ? "text-left" : "text-right"}`}>
                            {quickQ.prompt}
                          </p>

                          <div className="space-y-1.5">
                            {quickError&&<p role="alert" className="text-xs text-rose-600">{quickError}</p>}
                            {savingAnswer&&<span role="status" className="text-xs">بحفظ إجابتك…</span>}
                            {quickQ.options.map((opt, idx) => {
                              const answered = pickedOpt !== null;
                              const isCorrectOpt = idx === quickQ.correctIndex;
                              const isPicked = idx === pickedOpt;
                              let cls = "border-border bg-background hover:border-blue-300";
                              if (answered) {
                                if (isCorrectOpt) cls = "border-emerald-500 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-200";
                                else if (isPicked) cls = "border-rose-500 bg-rose-50 dark:bg-rose-500/15 text-rose-800 dark:text-rose-200";
                                else cls = "border-border/50 opacity-60";
                              }
                              return (
                                <button
                                  key={idx}
                                  type="button"
                                  disabled={answered||savingAnswer}
                                  onClick={() => handleQuickAnswer(idx)}
                                  dir={isEnQ ? "ltr" : "rtl"}
                                  className={`w-full rounded-xl border px-3 py-2 text-[11px] font-bold flex items-center justify-between gap-2 transition cursor-pointer ${
                                    isEnQ ? "text-left" : "text-right"
                                  } ${cls}`}
                                >
                                  <span className="flex-1">{opt}</span>
                                  {answered && isCorrectOpt && <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />}
                                  {answered && isPicked && !isCorrectOpt && <XCircle className="h-4 w-4 text-rose-600 shrink-0" />}
                                </button>
                              );
                            })}
                          </div>

                          {pickedOpt !== null && (
                            <div className="space-y-2 pt-1">
                              {quickQ.explanation && (
                                <div dir={isEnglishText(quickQ.explanation) ? "ltr" : "rtl"} className="rounded-xl bg-blue-50/70 dark:bg-blue-500/10 border border-blue-200/60 p-2.5 text-[11px] text-foreground/90 leading-relaxed">
                                  <span className="font-extrabold text-[#1D4ED8] dark:text-blue-300">
                                    {isEnglishText(quickQ.explanation) ? "Why: " : "الشرح: "}
                                  </span>
                                  {quickQ.explanation}
                                </div>
                              )}
                              <button
                                type="button"
                                onClick={() => void fetchQuickQuestion(quickQ.questionBankId)}
                                className="w-full h-9 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                              >
                                <RefreshCw className="h-3.5 w-3.5" />
                                سؤال تاني سريع ⚡
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })()
                  )}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Hidden Global Audio Element for Zatoona (persists across tabs) */}
      <audio
        ref={zatoonaAudioRef}
        preload="metadata"
        onTimeUpdate={(e) => {
          const el = e.currentTarget;
          setZatoonaTime(el.currentTime || 0);
          if (el.duration && Number.isFinite(el.duration)) {
            setZatoonaDuration(el.duration);
            if (zatoonaTrack && el.currentTime / el.duration >= 0.85) {
              markZatoonaListened(zatoonaTrack.id, zatoonaTrack.lesson);
            }
          }
        }}
        onLoadedMetadata={(e) => {
          const el = e.currentTarget;
          if (el.duration && Number.isFinite(el.duration)) {
            setZatoonaDuration(el.duration);
          }
        }}
        onEnded={() => {
          setZatoonaPlaying(false);
          if (zatoonaTrack) {
            broadcastZatoonaState(zatoonaTrack.id, false);
            markZatoonaListened(zatoonaTrack.id, zatoonaTrack.lesson);
          }
        }}
      />

      {/* Floating Mini Zatoona Player Bar (shows whenever a lesson audio is active) */}
      <AnimatePresence>
        {zatoonaTrack && (
          <motion.div
            dir="rtl"
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 18 }}
            transition={{ duration: 0.2 }}
            className="fixed bottom-3 right-3 sm:right-5 z-40 w-[min(360px,calc(100vw-24px))] rounded-2xl border border-blue-200 dark:border-blue-500/35 bg-card/95 backdrop-blur-md shadow-2xl shadow-slate-900/20 p-3 space-y-2 print:hidden"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="h-8 w-8 rounded-xl bg-gradient-to-br from-[#2563EB] to-indigo-600 text-white grid place-items-center shrink-0 shadow-xs">
                  <Headphones className={`h-4 w-4 ${zatoonaPlaying ? "animate-pulse" : ""}`} />
                </span>
                <div className="min-w-0">
                  <p className="text-[10px] font-black text-amber-600 dark:text-amber-400">
                    الزتونة الصوتية · إيدو بيشرحلك
                  </p>
                  <p className="text-xs font-extrabold text-foreground truncate">{zatoonaTrack.lesson}</p>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => onNavigateTab("mastaba")}
                  className="h-6 px-2 rounded-lg bg-blue-50 dark:bg-blue-500/15 text-[#1D4ED8] dark:text-blue-300 text-[10px] font-black cursor-pointer hover:bg-blue-100"
                >
                  المصطبة
                </button>
                <button
                  type="button"
                  aria-label="إغلاق مشغل الزتونة"
                  onClick={() => {
                    if (zatoonaAudioRef.current) {
                      zatoonaAudioRef.current.pause();
                      zatoonaAudioRef.current.currentTime = 0;
                    }
                    setZatoonaPlaying(false);
                    setZatoonaTrack(null);
                    broadcastZatoonaState(null, false);
                  }}
                  className="h-6 w-6 rounded-lg hover:bg-muted text-muted-foreground grid place-items-center cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Progress bar */}
            <div className="flex items-center gap-2 text-[10px] font-bold text-muted-foreground tabular-nums">
              <span>
                {Math.floor(zatoonaTime / 60)}:{String(Math.floor(zatoonaTime % 60)).padStart(2, "0")}
              </span>
              <input
                type="range"
                min={0}
                max={Math.max(1, Math.floor(zatoonaDuration || 1))}
                value={Math.min(Math.floor(zatoonaTime), Math.floor(zatoonaDuration || 1))}
                onChange={(e) => {
                  const t = Number(e.target.value);
                  setZatoonaTime(t);
                  if (zatoonaAudioRef.current) zatoonaAudioRef.current.currentTime = t;
                }}
                aria-label="التحكم في وقت الشرح"
                className="flex-1 accent-[#2563EB] h-1.5 cursor-pointer"
              />
              <span>
                {Math.floor(zatoonaDuration / 60)}:{String(Math.floor(zatoonaDuration % 60)).padStart(2, "0")}
              </span>
            </div>

            {/* Controls */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    if (zatoonaAudioRef.current) {
                      zatoonaAudioRef.current.currentTime = Math.max(0, zatoonaAudioRef.current.currentTime - 10);
                    }
                  }}
                  title="ترجيع 10 ثواني"
                  className="h-8 w-8 rounded-xl border border-border bg-background hover:bg-muted grid place-items-center text-foreground cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => window.dispatchEvent(new Event("edu:zatoona-toggle"))}
                  className="h-8 px-3.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {zatoonaPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 fill-current" />}
                  {zatoonaPlaying ? "إيقاف" : "تشغيل"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (zatoonaAudioRef.current) {
                      zatoonaAudioRef.current.currentTime = Math.min(
                        zatoonaDuration || 9999,
                        zatoonaAudioRef.current.currentTime + 10,
                      );
                    }
                  }}
                  title="تقديم 10 ثواني"
                  className="h-8 w-8 rounded-xl border border-border bg-background hover:bg-muted grid place-items-center text-foreground cursor-pointer"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* Speed toggle */}
              <div className="flex items-center gap-1">
                {[1, 1.25, 1.5, 2].map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => {
                      setZatoonaRate(rate);
                      if (zatoonaAudioRef.current) zatoonaAudioRef.current.playbackRate = rate;
                    }}
                    className={`h-7 px-2 rounded-lg text-[10px] font-black border transition cursor-pointer ${
                      zatoonaRate === rate
                        ? "bg-[#2563EB] text-white border-[#2563EB]"
                        : "bg-background text-muted-foreground border-border hover:bg-muted"
                    }`}
                  >
                    {rate}x
                  </button>
                ))}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
