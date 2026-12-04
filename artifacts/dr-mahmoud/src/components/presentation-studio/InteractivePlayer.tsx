import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock,
  Download,
  Edit3,
  Eraser,
  Eye,
  EyeOff,
  FileJson,
  FileText,
  FolderOpen,
  GraduationCap,
  Hand,
  Highlighter,
  Layers,
  LayoutGrid,
  Maximize2,
  Minimize2,
  Minus,
  Monitor,
  MousePointer2,
  MoveUpRight,
  Palette,
  Pause,
  PenTool,
  Play,
  Plus,
  Presentation,
  Radio,
  Redo2,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  Type,
  Undo2,
  User,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { DESIGN_SYSTEM_PRESETS, resolveSlideTokens } from "./design-systems";
import { SlideEditorDrawer } from "./SlideEditorDrawer";
import { getSlideMaxSteps, SlideRenderer } from "./SlideRenderer";
import { renderStrokeSvgElement, SmartboardInkLayer } from "./SmartboardInkLayer";
import {
  LAYOUT_FAMILY_LABELS,
  type BrandKitRecord,
  type DesignDirection,
  type InkTool,
  type PresentationDeckRecord,
  type PresentationSlide,
  type VectorStroke,
} from "./types";

interface InteractivePlayerProps {
  deck: PresentationDeckRecord;
  initialSession?: {
    session_name?: string;
    annotations_by_slide?: Record<string, VectorStroke[]>;
    stroke_timeline?: Array<{ slideId: string; strokeId: string; timestamp: number }>;
    current_slide_index?: number;
  } | null;
  brandKits: BrandKitRecord[];
  onBack: () => void;
  onDeckUpdated: (updated: PresentationDeckRecord) => void;
}

const INK_COLORS = [
  { hex: "#2563EB", label: "أزرق" },
  { hex: "#EF4444", label: "أحمر" },
  { hex: "#FACC15", label: "أصفر" },
  { hex: "#10B981", label: "أخضر" },
  { hex: "#A855F7", label: "بنفسجي" },
  { hex: "#0F172A", label: "أسود" },
];

const TIMER_PRESETS = [60, 180, 300, 600];

function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function playSoftChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.18);
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.55);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.56);
  } catch {
    // ignore audio block
  }
}

export const InteractivePlayer: React.FC<InteractivePlayerProps> = ({
  deck,
  initialSession,
  brandKits,
  onBack,
  onDeckUpdated,
}) => {
  const playerRootRef = useRef<HTMLDivElement | null>(null);
  const [slides, setSlides] = useState<PresentationSlide[]>(deck.slides || []);
  const [currentIdx, setCurrentIdx] = useState<number>(() =>
    Math.min(Math.max(0, initialSession?.current_slide_index || 0), Math.max(0, (deck.slides?.length || 1) - 1)),
  );
  const [designStyle, setDesignStyle] = useState<DesignDirection>(deck.design_style || "modern_educational");
  const [activeBrandKitId, setActiveBrandKitId] = useState<number | null>(deck.brand_kit_id ?? null);

  // Views & Panels
  const [focusMode, setFocusMode] = useState(true);
  const [focusHudVisible, setFocusHudVisible] = useState(true);
  const [focusInkOpen, setFocusInkOpen] = useState(false);
  const focusHudTimerRef = useRef<number | null>(null);
  const focusHudHoveredRef = useRef(false);
  const slideBoxRef = useRef<HTMLDivElement | null>(null);
  const [stageWidth, setStageWidth] = useState(1060);
  const [teacherView, setTeacherView] = useState(true);
  const [leftTab, setLeftTab] = useState<"slides" | "outline">("slides");
  const [leftSidebarOpen, setLeftSidebarOpen] = useState(true);
  const [rightRailOpen, setRightRailOpen] = useState(true);
  const [slideSearch, setSlideSearch] = useState("");
  const [showOverviewModal, setShowOverviewModal] = useState(false);
  const [showThemePopover, setShowThemePopover] = useState(false);
  const [showMotionPopover, setShowMotionPopover] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Live Presentation Motion & PowerPoint Animation Controls
  type TransitionStyle = "slide" | "morph" | "fade" | "flip" | "split" | "none";
  const [transitionStyle, setTransitionStyle] = useState<TransitionStyle>("slide");
  const [animLevel, setAnimLevel] = useState<"none" | "subtle" | "dynamic">(
    deck.config?.animationLevel || "dynamic",
  );
  const [clickRevealPptx, setClickRevealPptx] = useState(true);
  const [animReplaySeed, setAnimReplaySeed] = useState(0);
  const [prevIdxState, setPrevIdxState] = useState(currentIdx);
  const [navDir, setNavDir] = useState<1 | -1>(1);
  if (prevIdxState !== currentIdx) {
    setNavDir(currentIdx > prevIdxState ? 1 : -1);
    setPrevIdxState(currentIdx);
  }

  // Zoom, Pan & Font Scale
  const [zoom, setZoom] = useState(100);
  const [fontScale, setFontScale] = useState(1);
  const [panMode, setPanMode] = useState(false);
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const panDragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const pinchRef = useRef<{ dist: number; startZoom: number } | null>(null);

  // Inline Slide Editor, Question Picker, Multiple Teaching Sessions & Tablet Drawer
  const [showSlideEditor, setShowSlideEditor] = useState(false);
  const [showQuestionPicker, setShowQuestionPicker] = useState(false);
  const [showTabletTools, setShowTabletTools] = useState(false);
  const [sessionName, setSessionName] = useState<string>(initialSession?.session_name || "الجلسة الحالية");
  const [savedSessions, setSavedSessions] = useState<Array<{ sessionName: string; annotatedSlidesCount: number }>>([]);
  const [showSessionsMenu, setShowSessionsMenu] = useState(false);
  const [newSessionName, setNewSessionName] = useState("");

  // Educational Progressive Reveal State per slide
  const [stepBySlide, setStepBySlide] = useState<Record<string, number>>({});
  const [answerRevealedBySlide, setAnswerRevealedBySlide] = useState<Record<string, boolean>>({});
  const [explanationRevealedBySlide, setExplanationRevealedBySlide] = useState<Record<string, boolean>>({});
  const [selectedOptionBySlide, setSelectedOptionBySlide] = useState<Record<string, number | null>>({});
  const [essayDraftBySlide, setEssayDraftBySlide] = useState<Record<string, string>>({});

  // Smartboard Digital Ink State (100% independent of original slide content!)
  const [tool, setTool] = useState<InkTool>("cursor");
  const [inkColor, setInkColor] = useState("#2563EB");
  const [strokeWidth, setStrokeWidth] = useState(4);
  const [inkOpacity, setInkOpacity] = useState(1);
  const [palmRejection, setPalmRejection] = useState(false);
  const [showPenProps, setShowPenProps] = useState(false);
  const [annotationsBySlide, setAnnotationsBySlide] = useState<Record<string, VectorStroke[]>>(
    () => initialSession?.annotations_by_slide || {},
  );
  const [redoBySlide, setRedoBySlide] = useState<Record<string, VectorStroke[]>>({});
  const [sessionSaveState, setSessionSaveState] = useState<"idle" | "saving" | "saved">("idle");

  // Recording & Replay
  const [isRecording, setIsRecording] = useState(false);
  const [recordingStartedAt, setRecordingStartedAt] = useState<number | null>(null);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [strokeTimeline, setStrokeTimeline] = useState<Array<{ slideId: string; strokeId: string; timestamp: number }>>(
    () => initialSession?.stroke_timeline || [],
  );
  const [isReplaying, setIsReplaying] = useState(false);
  const [replayCutoffMs, setReplayCutoffMs] = useState<number | null>(null);

  // Classroom Utilities (Timer, Spotlight, Magnifier, Whiteboard)
  const [timerPresetSec, setTimerPresetSec] = useState(300);
  const [timerRemainingSec, setTimerRemainingSec] = useState(300);
  const [timerRunning, setTimerRunning] = useState(false);
  const [spotlightEnabled, setSpotlightEnabled] = useState(false);
  const [magnifierEnabled, setMagnifierEnabled] = useState(false);
  const [whiteboardMode, setWhiteboardMode] = useState(false);
  const [pointerNorm, setPointerNorm] = useState<{ x: number; y: number; clientX: number; clientY: number } | null>(
    null,
  );

  // Sync if deck prop changes
  useEffect(() => {
    setSlides(deck.slides || []);
    setDesignStyle(deck.design_style || "modern_educational");
    setActiveBrandKitId(deck.brand_kit_id ?? null);
  }, [deck.id]);

  const currentSlide = slides[currentIdx] || slides[0];
  const currentAnnotationKey = whiteboardMode ? "__whiteboard__" : currentSlide?.id || "slide-0";
  const currentStrokes = annotationsBySlide[currentAnnotationKey] || [];
  const currentRedo = redoBySlide[currentAnnotationKey] || [];

  const activeBrandKit = useMemo(
    () => brandKits.find((b) => b.id === activeBrandKitId) || null,
    [brandKits, activeBrandKitId],
  );
  const slideTokens = useMemo(
    () => resolveSlideTokens(designStyle, activeBrandKit?.tokens || null),
    [designStyle, activeBrandKit],
  );

  const maxSteps = useMemo(() => (currentSlide ? getSlideMaxSteps(currentSlide) : 1), [currentSlide]);
  const currentSteps = currentSlide ? (stepBySlide[currentSlide.id] ?? maxSteps) : 1;
  const isAnswerRevealed = currentSlide ? Boolean(answerRevealedBySlide[currentSlide.id]) : false;
  const isExplanationRevealed = currentSlide ? Boolean(explanationRevealedBySlide[currentSlide.id]) : false;

  // Countdown Timer
  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setTimerRemainingSec((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          playSoftChime();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  // Recording clock
  useEffect(() => {
    if (!isRecording) return;
    const id = window.setInterval(() => setRecordingSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [isRecording]);

  // Fullscreen listener
  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  // Responsive typography auto-scaling when stage expands in Clean Focus Mode
  useEffect(() => {
    const el = slideBoxRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect?.width;
      if (w && w > 0) setStageWidth(w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [focusMode]);

  const effectiveFontScale = useMemo(() => {
    const autoScale = stageWidth > 1080 ? Math.min(1.32, Math.max(1, stageWidth / 1060)) : 1;
    return Number((fontScale * autoScale).toFixed(2));
  }, [fontScale, stageWidth]);

  // Auto-hiding minimal floating pill controller in Clean Content Focus Mode
  const scheduleHideFocusHud = useCallback((delayMs = 2400) => {
    if (focusHudTimerRef.current) window.clearTimeout(focusHudTimerRef.current);
    focusHudTimerRef.current = window.setTimeout(() => {
      if (!focusHudHoveredRef.current) {
        setFocusHudVisible(false);
      }
    }, delayMs);
  }, []);

  const revealFocusHud = useCallback(
    (delayMs = 2400) => {
      setFocusHudVisible(true);
      scheduleHideFocusHud(delayMs);
    },
    [scheduleHideFocusHud],
  );

  useEffect(() => {
    if (focusMode) {
      setShowMotionPopover(false);
      setShowExportMenu(false);
      setShowThemePopover(false);
      setShowSessionsMenu(false);
      setShowQuestionPicker(false);
      revealFocusHud(2600);
    } else if (focusHudTimerRef.current) {
      window.clearTimeout(focusHudTimerRef.current);
    }
    return () => {
      if (focusHudTimerRef.current) window.clearTimeout(focusHudTimerRef.current);
    };
  }, [focusMode, revealFocusHud]);

  // Load saved teaching sessions list for this deck
  const refreshSessionsList = useCallback(async () => {
    try {
      const res = await fetch(`/api/admin/presentation-studio/decks/${deck.id}/sessions`, { credentials: "include" });
      if (res.ok) {
        const data = await res.json();
        setSavedSessions(data.sessions || []);
      }
    } catch {
      // ignore
    }
  }, [deck.id]);

  useEffect(() => {
    void refreshSessionsList();
  }, [refreshSessionsList]);

  const handleSwitchSession = useCallback(
    async (targetName: string) => {
      const cleaned = targetName.trim();
      if (!cleaned) return;
      setShowSessionsMenu(false);
      setSessionName(cleaned);
      try {
        const res = await fetch(
          `/api/admin/presentation-studio/decks/${deck.id}/session?name=${encodeURIComponent(cleaned)}`,
          { credentials: "include" },
        );
        if (res.ok) {
          const data = await res.json();
          setAnnotationsBySlide(data.session?.annotations_by_slide || {});
          setStrokeTimeline(data.session?.stroke_timeline || []);
          setRedoBySlide({});
        }
      } catch {
        setAnnotationsBySlide({});
        setStrokeTimeline([]);
      }
    },
    [deck.id],
  );

  // Auto-save independent session annotations (debounced 1.2s)
  const saveTimerRef = useRef<number | null>(null);
  const isInitialMountRef = useRef(true);
  useEffect(() => {
    if (isInitialMountRef.current) {
      isInitialMountRef.current = false;
      return;
    }
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    setSessionSaveState("saving");
    saveTimerRef.current = window.setTimeout(async () => {
      try {
        await fetch(`/api/admin/presentation-studio/decks/${deck.id}/session`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            sessionName,
            annotationsBySlide,
            strokeTimeline,
            currentSlideIndex: currentIdx,
          }),
        });
        setSessionSaveState("saved");
        void refreshSessionsList();
      } catch {
        setSessionSaveState("idle");
      }
    }, 1200);
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, [annotationsBySlide, strokeTimeline, currentIdx, deck.id, sessionName, refreshSessionsList]);

  // Persist deck metadata/slides changes (only explicit structural changes like theme, layout variant, blank slide)
  const persistDeckPatch = useCallback(
    async (patch: { designStyle?: DesignDirection; brandKitId?: number | null; slides?: PresentationSlide[] }) => {
      try {
        const res = await fetch(`/api/admin/presentation-studio/decks/${deck.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify(patch),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.deck) onDeckUpdated(data.deck);
        }
      } catch {
        // ignore transient errors
      }
    },
    [deck.id, onDeckUpdated],
  );

  // Navigation
  const goToSlide = useCallback(
    (idx: number) => {
      const clamped = Math.max(0, Math.min(slides.length - 1, idx));
      setCurrentIdx(clamped);
      setWhiteboardMode(false);
      setIsReplaying(false);
      setReplayCutoffMs(null);
      const target = slides[clamped];
      if (target?.questionData?.timerSeconds && target.questionData.timerSeconds > 0 && !timerRunning) {
        setTimerPresetSec(target.questionData.timerSeconds);
        setTimerRemainingSec(target.questionData.timerSeconds);
      }
    },
    [slides, timerRunning],
  );

  const goNext = useCallback(() => goToSlide(currentIdx + 1), [goToSlide, currentIdx]);
  const goPrev = useCallback(() => goToSlide(currentIdx - 1), [goToSlide, currentIdx]);

  // Digital Ink handlers
  const handleAddStroke = useCallback(
    (stroke: VectorStroke) => {
      setAnnotationsBySlide((prev) => ({
        ...prev,
        [currentAnnotationKey]: [...(prev[currentAnnotationKey] || []), stroke],
      }));
      setRedoBySlide((prev) => ({ ...prev, [currentAnnotationKey]: [] }));
      if (isRecording) {
        setStrokeTimeline((prev) => [
          ...prev,
          { slideId: currentAnnotationKey, strokeId: stroke.id, timestamp: stroke.timestamp },
        ]);
      }
    },
    [currentAnnotationKey, isRecording],
  );

  const handleEraseStroke = useCallback(
    (strokeId: string) => {
      setAnnotationsBySlide((prev) => {
        const list = prev[currentAnnotationKey] || [];
        const target = list.find((s) => s.id === strokeId);
        if (!target) return prev;
        setRedoBySlide((rPrev) => ({
          ...rPrev,
          [currentAnnotationKey]: [...(rPrev[currentAnnotationKey] || []), target],
        }));
        return {
          ...prev,
          [currentAnnotationKey]: list.filter((s) => s.id !== strokeId),
        };
      });
    },
    [currentAnnotationKey],
  );

  const handleUndo = useCallback(() => {
    setAnnotationsBySlide((prev) => {
      const list = prev[currentAnnotationKey] || [];
      if (list.length === 0) return prev;
      const last = list[list.length - 1];
      setRedoBySlide((rPrev) => ({
        ...rPrev,
        [currentAnnotationKey]: [...(rPrev[currentAnnotationKey] || []), last],
      }));
      return { ...prev, [currentAnnotationKey]: list.slice(0, -1) };
    });
  }, [currentAnnotationKey]);

  const handleRedo = useCallback(() => {
    setRedoBySlide((rPrev) => {
      const stack = rPrev[currentAnnotationKey] || [];
      if (stack.length === 0) return rPrev;
      const restored = stack[stack.length - 1];
      setAnnotationsBySlide((prev) => ({
        ...prev,
        [currentAnnotationKey]: [...(prev[currentAnnotationKey] || []), restored],
      }));
      return { ...rPrev, [currentAnnotationKey]: stack.slice(0, -1) };
    });
  }, [currentAnnotationKey]);

  const handleClearSlideInk = useCallback(() => {
    if (currentStrokes.length === 0) return;
    setRedoBySlide((rPrev) => ({
      ...rPrev,
      [currentAnnotationKey]: [...(rPrev[currentAnnotationKey] || []), ...currentStrokes],
    }));
    setAnnotationsBySlide((prev) => ({ ...prev, [currentAnnotationKey]: [] }));
  }, [currentAnnotationKey, currentStrokes]);

  // Educational Reveal Controls
  const handleStepReveal = useCallback(() => {
    if (!currentSlide) return;
    setStepBySlide((prev) => {
      const cur = prev[currentSlide.id];
      if (cur === undefined || cur >= maxSteps) {
        return { ...prev, [currentSlide.id]: 1 };
      }
      return { ...prev, [currentSlide.id]: Math.min(maxSteps, cur + 1) };
    });
  }, [currentSlide, maxSteps]);

  const handleRevealAnswer = useCallback(() => {
    if (!currentSlide) return;
    setAnswerRevealedBySlide((prev) => ({ ...prev, [currentSlide.id]: true }));
  }, [currentSlide]);

  const handleHideAnswer = useCallback(() => {
    if (!currentSlide) return;
    setAnswerRevealedBySlide((prev) => ({ ...prev, [currentSlide.id]: false }));
    setSelectedOptionBySlide((prev) => ({ ...prev, [currentSlide.id]: null }));
  }, [currentSlide]);

  const handleToggleExplanation = useCallback(() => {
    if (!currentSlide) return;
    setExplanationRevealedBySlide((prev) => ({ ...prev, [currentSlide.id]: !prev[currentSlide.id] }));
  }, [currentSlide]);

  const handleJumpNextQuestion = useCallback(() => {
    const isQ = (s: PresentationSlide) =>
      s.layout === "mcq_question" || s.layout === "tf_question" || s.layout === "essay_question";
    const after = slides.findIndex((s, i) => i > currentIdx && isQ(s));
    if (after !== -1) {
      goToSlide(after);
      return;
    }
    const first = slides.findIndex((s) => isQ(s));
    if (first !== -1) goToSlide(first);
  }, [slides, currentIdx, goToSlide]);

  const handleCycleLayoutVariant = useCallback(() => {
    if (!currentSlide) return;
    const nextSlides = slides.map((s, idx) =>
      idx === currentIdx ? { ...s, layoutVariant: ((s.layoutVariant || 0) + 1) % 3 } : s,
    );
    setSlides(nextSlides);
    void persistDeckPatch({ slides: nextSlides });
  }, [currentSlide, slides, currentIdx, persistDeckPatch]);

  const handleAddBlankSlide = useCallback(() => {
    const blank: PresentationSlide = {
      id: `blank-${Date.now()}`,
      layout: "blank_teaching",
      layoutVariant: 0,
      direction: deck.language === "en" ? "ltr" : "rtl",
      eyebrow: "سبورة شرح حرة",
      title: "مساحة شرح تفاعلية",
      speakerNotes: "شريحة فارغة للشرح المباشر بالرسم والكتابة.",
    };
    const nextSlides = [...slides.slice(0, currentIdx + 1), blank, ...slides.slice(currentIdx + 1)];
    setSlides(nextSlides);
    setCurrentIdx(currentIdx + 1);
    setWhiteboardMode(false);
    setTool("pen");
    void persistDeckPatch({ slides: nextSlides });
  }, [slides, currentIdx, deck.language, persistDeckPatch]);

  // Inline Slide Editor handlers
  const handleSlideLiveEdit = useCallback(
    (updated: PresentationSlide) => {
      setSlides((prev) => prev.map((s, idx) => (idx === currentIdx ? updated : s)));
    },
    [currentIdx],
  );

  const handleSlideSave = useCallback(
    (updated: PresentationSlide) => {
      const nextSlides = slides.map((s, idx) => (idx === currentIdx ? updated : s));
      setSlides(nextSlides);
      void persistDeckPatch({ slides: nextSlides });
      setShowSlideEditor(false);
    },
    [slides, currentIdx, persistDeckPatch],
  );

  const handleDuplicateSlide = useCallback(() => {
    if (!currentSlide) return;
    const copy: PresentationSlide = {
      ...JSON.parse(JSON.stringify(currentSlide)),
      id: `copy-${Date.now()}`,
    };
    const nextSlides = [...slides.slice(0, currentIdx + 1), copy, ...slides.slice(currentIdx + 1)];
    setSlides(nextSlides);
    setCurrentIdx(currentIdx + 1);
    void persistDeckPatch({ slides: nextSlides });
  }, [currentSlide, slides, currentIdx, persistDeckPatch]);

  const handleDeleteSlide = useCallback(() => {
    if (slides.length <= 1) return;
    if (!window.confirm("حذف هذه الشريحة نهائياً من العرض؟")) return;
    const nextSlides = slides.filter((_, idx) => idx !== currentIdx);
    setSlides(nextSlides);
    setCurrentIdx(Math.max(0, Math.min(currentIdx, nextSlides.length - 1)));
    setShowSlideEditor(false);
    void persistDeckPatch({ slides: nextSlides });
  }, [slides, currentIdx, persistDeckPatch]);

  const handleMoveSlide = useCallback(
    (dir: -1 | 1) => {
      const target = currentIdx + dir;
      if (target < 0 || target >= slides.length) return;
      const nextSlides = [...slides];
      [nextSlides[currentIdx], nextSlides[target]] = [nextSlides[target], nextSlides[currentIdx]];
      setSlides(nextSlides);
      setCurrentIdx(target);
      void persistDeckPatch({ slides: nextSlides });
    },
    [slides, currentIdx, persistDeckPatch],
  );

  const handleExportPptx = useCallback(
    (annotated: boolean) => {
      setShowExportMenu(false);
      const url = `/api/admin/presentation-studio/decks/${deck.id}/export.pptx?annotated=${annotated ? "1" : "0"}&teacher=${teacherView ? "1" : "0"}&sessionName=${encodeURIComponent(sessionName)}&transition=${encodeURIComponent(transitionStyle)}&animation=${encodeURIComponent(animLevel)}&clickReveal=${clickRevealPptx ? "1" : "0"}`;
      const a = document.createElement("a");
      a.href = url;
      a.download = `presentation-${deck.id}${annotated ? "-annotated" : ""}.pptx`;
      a.click();
    },
    [deck.id, teacherView, sessionName, transitionStyle, animLevel, clickRevealPptx],
  );

  const questionSlides = useMemo(
    () =>
      slides
        .map((s, index) => ({ slide: s, index }))
        .filter(
          ({ slide }) =>
            slide.layout === "mcq_question" || slide.layout === "tf_question" || slide.layout === "essay_question",
        ),
    [slides],
  );

  // Stroke Replay on current slide
  const handleReplayStrokes = useCallback(() => {
    if (currentStrokes.length === 0) return;
    if (isReplaying) {
      setIsReplaying(false);
      setReplayCutoffMs(null);
      return;
    }
    setIsReplaying(true);
    const ordered = [...currentStrokes].sort((a, b) => a.timestamp - b.timestamp);
    let idx = 0;
    setReplayCutoffMs(ordered[0].timestamp - 1);
    const step = window.setInterval(() => {
      if (idx >= ordered.length) {
        window.clearInterval(step);
        setIsReplaying(false);
        setReplayCutoffMs(null);
        return;
      }
      setReplayCutoffMs(ordered[idx].timestamp);
      idx++;
    }, 450);
  }, [currentStrokes, isReplaying]);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        setFocusMode(true);
        await playerRootRef.current?.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // ignore browser fullscreen denial
    }
  }, []);

  // Export Original or Annotated Printable HTML/PDF or JSON
  const handleExportHtml = useCallback(
    (includeAnnotations: boolean) => {
      setShowExportMenu(false);
      const escapeHtml = (str?: string) =>
        (str || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

      const viewH = deck.aspect_ratio === "4:3" ? 750 : 562.5;
      const slideHtml = slides
        .map((s, idx) => {
          const strokes = includeAnnotations ? annotationsBySlide[s.id] || [] : [];
          const strokesSvg = strokes
            .map((st) => {
              if (!st.points.length) return "";
              if (st.tool === "pen" || st.tool === "highlighter") {
                const d = st.points.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
                const w = st.tool === "highlighter" ? Math.max(18, st.width * 4) : st.width;
                const op = st.tool === "highlighter" ? 0.35 : st.opacity;
                return `<path d="${d}" fill="none" stroke="${st.color}" stroke-width="${w}" stroke-opacity="${op}" stroke-linecap="round" stroke-linejoin="round"/>`;
              }
              if (st.tool === "text" && st.text) {
                return `<text x="${st.points[0].x}" y="${st.points[0].y}" fill="${st.color}" font-size="22" font-weight="700">${escapeHtml(st.text)}</text>`;
              }
              if (st.points.length >= 2) {
                const a = st.points[0];
                const b = st.points[st.points.length - 1];
                if (st.tool === "rectangle") {
                  return `<rect x="${Math.min(a.x, b.x)}" y="${Math.min(a.y, b.y)}" width="${Math.abs(b.x - a.x)}" height="${Math.abs(b.y - a.y)}" fill="none" stroke="${st.color}" stroke-width="${st.width}"/>`;
                }
                if (st.tool === "circle") {
                  return `<ellipse cx="${(a.x + b.x) / 2}" cy="${(a.y + b.y) / 2}" rx="${Math.abs(b.x - a.x) / 2}" ry="${Math.abs(b.y - a.y) / 2}" fill="none" stroke="${st.color}" stroke-width="${st.width}"/>`;
                }
                return `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${st.color}" stroke-width="${st.width}" stroke-linecap="round"/>`;
              }
              return "";
            })
            .join("");

          const bodyHtml = [
            s.body ? `<p style="font-size:18px;line-height:1.8;margin:12px 0;">${escapeHtml(s.body)}</p>` : "",
            s.bullets?.length
              ? `<ul style="font-size:17px;line-height:1.9;padding-inline-start:24px;">${s.bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join("")}</ul>`
              : "",
            s.items?.length
              ? `<div style="display:grid;grid-template-columns:repeat(2,1fr);gap:14px;margin-top:14px;">${s.items
                  .map(
                    (it) =>
                      `<div style="background:#fff;border:1px solid #cbd5e1;border-radius:14px;padding:14px;"><strong style="color:${slideTokens.primaryColor};display:block;margin-bottom:6px;">${escapeHtml(it.title)}</strong><div style="font-size:14px;color:#334155;">${escapeHtml(it.body)}</div></div>`,
                  )
                  .join("")}</div>`
              : "",
            s.questionData
              ? `<div style="background:#fff;border:2px solid ${slideTokens.primaryColor}33;border-radius:16px;padding:18px;margin-top:14px;">
                  <div style="font-size:19px;font-weight:800;margin-bottom:12px;">${escapeHtml(s.questionData.prompt)}</div>
                  ${
                    s.questionData.options?.length
                      ? `<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">${s.questionData.options
                          .map((opt, oi) => {
                            const isCorrect = teacherView && oi === s.questionData?.correctIndex;
                            return `<div style="padding:10px 14px;border-radius:10px;border:1px solid ${isCorrect ? "#059669" : "#cbd5e1"};background:${isCorrect ? "#ecfdf5" : "#f8fafc"};font-weight:${isCorrect ? "800" : "600"};">${escapeHtml(opt)}</div>`;
                          })
                          .join("")}</div>`
                      : ""
                  }
                  ${
                    teacherView && (s.questionData.modelAnswer || s.questionData.explanation)
                      ? `<div style="margin-top:12px;padding:12px;border-radius:10px;background:#ecfdf5;border:1px solid #a7f3d0;color:#065f46;font-size:14px;"><strong>الإجابة والشرح:</strong> ${escapeHtml(s.questionData.modelAnswer || s.questionData.explanation)}</div>`
                      : ""
                  }
                </div>`
              : "",
          ].join("");

          return `
            <section class="page" dir="${s.direction || "rtl"}" style="background:${slideTokens.surfaceColor};color:${slideTokens.textColor};">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
                <span style="background:${slideTokens.primaryColor};color:#fff;padding:4px 14px;border-radius:999px;font-size:12px;font-weight:700;">${escapeHtml(s.eyebrow || LAYOUT_FAMILY_LABELS[s.layout])}</span>
                <span style="font-size:12px;color:${slideTokens.mutedTextColor};">${idx + 1} / ${slides.length}</span>
              </div>
              <h1 style="font-size:28px;font-weight:900;margin:0 0 8px 0;">${escapeHtml(s.title)}</h1>
              ${s.subtitle ? `<p style="font-size:15px;color:${slideTokens.mutedTextColor};margin:0 0 12px 0;">${escapeHtml(s.subtitle)}</p>` : ""}
              <div style="flex:1;overflow:hidden;">${bodyHtml}</div>
              ${s.takeaway ? `<div style="margin-top:12px;background:${slideTokens.footerBgColor};color:#fff;padding:10px 16px;border-radius:12px;font-size:14px;font-weight:700;">${escapeHtml(s.takeaway)}</div>` : ""}
              ${
                includeAnnotations && strokesSvg
                  ? `<svg viewBox="0 0 1000 ${viewH}" preserveAspectRatio="none" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;">${strokesSvg}</svg>`
                  : ""
              }
            </section>`;
        })
        .join("");

      const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${escapeHtml(deck.title)}</title>
      <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800;900&display=swap" rel="stylesheet">
      <style>
        @page { size: landscape; margin: 0; }
        body { margin: 0; font-family: 'Cairo', sans-serif; background: #0f172a; }
        .page { position: relative; width: 100vw; height: 100vh; box-sizing: border-box; padding: 36px 48px; display: flex; flex-direction: column; page-break-after: always; overflow: hidden; }
        @media print { body { background: #fff; } }
      </style></head><body>${slideHtml}<script>window.onload=()=>setTimeout(()=>window.print(),450);</script></body></html>`;

      const win = window.open("", "_blank");
      if (win) {
        win.document.open();
        win.document.write(html);
        win.document.close();
      }
    },
    [deck, slides, annotationsBySlide, slideTokens, teacherView],
  );

  const handleExportJson = useCallback(() => {
    setShowExportMenu(false);
    const payload = {
      deck: { ...deck, slides, design_style: designStyle },
      annotationsBySlide,
      exportedAt: new Date().toISOString(),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `presentation-${deck.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [deck, slides, designStyle, annotationsBySlide]);

  // Keyboard & Presenter Clicker Shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if (e.key === "ArrowLeft" || e.key === "PageDown") {
        e.preventDefault();
        goNext();
      } else if (e.key === "ArrowRight" || e.key === "PageUp") {
        e.preventDefault();
        goPrev();
      } else if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        if (currentSlide?.questionData && !isAnswerRevealed) {
          handleRevealAnswer();
        } else if (currentSteps < maxSteps) {
          handleStepReveal();
        } else {
          goNext();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        handleRedo();
      } else if (e.key.toLowerCase() === "p") {
        setTool("pen");
        if (focusMode) setFocusInkOpen(true);
      } else if (e.key.toLowerCase() === "h") {
        setTool("highlighter");
        if (focusMode) setFocusInkOpen(true);
      } else if (e.key.toLowerCase() === "l") {
        setTool("laser");
        if (focusMode) setFocusInkOpen(true);
      } else if (e.key.toLowerCase() === "e") {
        setTool("eraser");
        if (focusMode) setFocusInkOpen(true);
      } else if (e.key.toLowerCase() === "c") {
        setFocusMode((v) => !v);
      } else if (e.key === "Escape") {
        if (showOverviewModal) {
          setShowOverviewModal(false);
        } else if (showSlideEditor) {
          setShowSlideEditor(false);
        } else {
          setTool("cursor");
          setFocusInkOpen(false);
          setShowPenProps(false);
          setSpotlightEnabled(false);
          setMagnifierEnabled(false);
        }
      } else if (e.key.toLowerCase() === "f") {
        void toggleFullscreen();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    goNext,
    goPrev,
    currentSlide,
    isAnswerRevealed,
    handleRevealAnswer,
    currentSteps,
    maxSteps,
    handleStepReveal,
    handleUndo,
    handleRedo,
    toggleFullscreen,
    focusMode,
    showOverviewModal,
    showSlideEditor,
  ]);

  const filteredSlideEntries = useMemo(() => {
    const q = slideSearch.trim().toLowerCase();
    return slides
      .map((s, i) => ({ slide: s, index: i }))
      .filter(
        ({ slide }) =>
          !q ||
          slide.title.toLowerCase().includes(q) ||
          (slide.subtitle || "").toLowerCase().includes(q) ||
          (slide.eyebrow || "").toLowerCase().includes(q) ||
          (LAYOUT_FAMILY_LABELS[slide.layout] || "").toLowerCase().includes(q),
      );
  }, [slides, slideSearch]);

  const aspectStyle = deck.aspect_ratio === "4:3" ? "aspect-[4/3]" : "aspect-[16/9]";
  const viewH = deck.aspect_ratio === "4:3" ? 750 : 562.5;

  return (
    <div
      ref={playerRootRef}
      dir="rtl"
      onMouseMove={(e) => {
        if (!focusMode) return;
        if (window.innerHeight - e.clientY <= 96) {
          revealFocusHud(2600);
        }
      }}
      className={`fixed inset-0 z-50 flex flex-col ${focusMode ? "bg-[#070B14]" : "bg-[#0B1120]"} text-slate-100 select-none overflow-hidden font-sans`}
    >
      {/* ═══════════════════ TOP STUDIO BAR (Hidden in Clean Content Focus Mode) ═══════════════════ */}
      {!focusMode && (
      <header className="h-14 shrink-0 border-b border-slate-800/90 bg-[#0F172A]/95 backdrop-blur px-3 lg:px-4 flex items-center justify-between gap-2 z-30">
        {/* Right (RTL Start): Brand + Back + Deck Title */}
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="h-9 px-2.5 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-200 flex items-center gap-1.5 text-xs font-bold border border-slate-700/70 transition"
            title="العودة للمكتبة"
          >
            <ArrowRight className="w-4 h-4" />
            <span className="hidden sm:inline">المكتبة</span>
          </button>
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-blue-600/30 shrink-0">
            <Presentation className="w-4 h-4 text-white" />
          </div>
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-extrabold text-white truncate max-w-[180px] sm:max-w-[300px]">
              {deck.title}
            </div>
            <div className="text-[10px] text-slate-400 flex items-center gap-2 truncate">
              <span>{deck.source_mode === "strict" ? "الالتزام الحرفي 100%" : deck.source_mode === "enhanced" ? "الوضع المحسّن" : "وضع البحث"}</span>
              <span>•</span>
              <span>{sessionSaveState === "saving" ? "جاري حفظ التعليقات..." : sessionSaveState === "saved" ? "تم حفظ التعليقات" : `${slides.length} شريحة`}</span>
            </div>
          </div>
        </div>

        {/* Center: Teacher View / Student View Pill Switcher */}
        <div className="hidden md:flex items-center rounded-xl bg-slate-900 p-1 border border-slate-700/80 shadow-inner">
          <button
            type="button"
            onClick={() => setTeacherView(true)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-extrabold flex items-center gap-1.5 transition ${
              teacherView
                ? "bg-blue-600 text-white shadow-md shadow-blue-600/40"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <GraduationCap className="w-3.5 h-3.5" />
            <span>وضع المعلم</span>
            <span className="text-[10px] opacity-75 hidden lg:inline">Teacher View</span>
          </button>
          <button
            type="button"
            onClick={() => setTeacherView(false)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-extrabold flex items-center gap-1.5 transition ${
              !teacherView
                ? "bg-emerald-600 text-white shadow-md shadow-emerald-600/40"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <User className="w-3.5 h-3.5" />
            <span>وضع الطالب</span>
            <span className="text-[10px] opacity-75 hidden lg:inline">Student View</span>
          </button>
        </div>

        {/* Left (RTL End): Sessions + Edit Slide + Recording + Export + Tablet Tools + Fullscreen */}
        <div className="flex items-center gap-1.5">
          {/* Multiple Teaching Sessions Switcher */}
          <div className="relative hidden md:block">
            <button
              type="button"
              onClick={() => setShowSessionsMenu((v) => !v)}
              className="h-9 px-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-xs font-bold flex items-center gap-1.5 text-slate-200 max-w-[155px]"
              title="تبديل جلسة شرح المجموعة (يحفظ كتابات كل مجموعة بشكل مستقل)"
            >
              <FolderOpen className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span className="truncate">{sessionName}</span>
            </button>
            {showSessionsMenu && (
              <div className="absolute left-0 top-11 w-64 rounded-2xl bg-[#131C31] border border-slate-700 shadow-2xl p-3 z-50 space-y-2.5">
                <div className="text-xs font-black text-white">جلسات الشرح المحفوظة</div>
                <div className="space-y-1 max-h-44 overflow-y-auto">
                  {Array.from(new Set([sessionName, ...savedSessions.map((s) => s.sessionName)])).map((name) => {
                    const meta = savedSessions.find((s) => s.sessionName === name);
                    return (
                      <button
                        key={name}
                        type="button"
                        onClick={() => void handleSwitchSession(name)}
                        className={`w-full px-2.5 py-1.5 rounded-lg text-right text-xs font-bold flex items-center justify-between ${
                          name === sessionName
                            ? "bg-blue-600/25 text-white border border-blue-500/40"
                            : "hover:bg-slate-800 text-slate-300"
                        }`}
                      >
                        <span className="truncate">{name}</span>
                        <span className="text-[10px] text-slate-400 font-mono">
                          {meta ? `${meta.annotatedSlidesCount} ش` : "حالية"}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <div className="pt-2 border-t border-slate-800 flex items-center gap-1.5">
                  <input
                    type="text"
                    value={newSessionName}
                    onChange={(e) => setNewSessionName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && newSessionName.trim()) {
                        void handleSwitchSession(newSessionName.trim());
                        setNewSessionName("");
                      }
                    }}
                    placeholder="اسم جلسة جديدة (مثلاً: مجموعة السبت)..."
                    className="flex-1 h-8 px-2 rounded-lg bg-slate-950 border border-slate-700 text-[11px] text-white outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (newSessionName.trim()) {
                        void handleSwitchSession(newSessionName.trim());
                        setNewSessionName("");
                      }
                    }}
                    className="h-8 px-2.5 rounded-lg bg-blue-600 text-white text-xs font-black"
                  >
                    +
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Motion & Transitions Studio Popover */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setShowMotionPopover((v) => !v);
                setShowExportMenu(false);
                setShowThemePopover(false);
              }}
              className={`h-9 px-2.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition ${
                showMotionPopover || transitionStyle !== "none"
                  ? "bg-indigo-600/25 border-indigo-400/50 text-indigo-200 hover:bg-indigo-600/35"
                  : "bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200"
              }`}
              title="حركات الانتقال والأنيميشن للعرض وملف PowerPoint"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              <span className="hidden lg:inline">الحركة</span>
            </button>
            {showMotionPopover && (
              <div className="absolute left-0 top-11 w-72 rounded-2xl bg-[#131C31] border border-slate-700 shadow-2xl p-3 z-50 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-white flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                    حركات العرض و PowerPoint
                  </span>
                  <button
                    type="button"
                    onClick={() => setAnimReplaySeed((s) => s + 1)}
                    className="px-2 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-[10px] font-black text-white flex items-center gap-1"
                    title="إعادة تشغيل أنيميشن الشريحة الحالية"
                  >
                    <Play className="w-2.5 h-2.5" />
                    معاينة
                  </button>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold text-slate-400">حركة الانتقال بين الشرائح (Slide Transition)</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: "slide", label: "انزلاق" },
                        { id: "morph", label: "مورف / زوم" },
                        { id: "fade", label: "تلاشي" },
                        { id: "flip", label: "قلب 3D" },
                        { id: "split", label: "ستارة" },
                        { id: "none", label: "بدون" },
                      ] as Array<{ id: TransitionStyle; label: string }>
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setTransitionStyle(opt.id);
                          setAnimReplaySeed((s) => s + 1);
                        }}
                        className={`px-2 py-1.5 rounded-lg text-[11px] font-bold border transition ${
                          transitionStyle === opt.id
                            ? "bg-blue-600 border-blue-400 text-white"
                            : "bg-slate-900/80 border-slate-700/80 text-slate-300 hover:bg-slate-800"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold text-slate-400">أنيميشن العناصر (العناوين، الكروت، الأسئلة)</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: "dynamic", label: "ديناميكي" },
                        { id: "subtle", label: "ناعم" },
                        { id: "none", label: "بدون" },
                      ] as Array<{ id: "none" | "subtle" | "dynamic"; label: string }>
                    ).map((lvl) => (
                      <button
                        key={lvl.id}
                        type="button"
                        onClick={() => {
                          setAnimLevel(lvl.id);
                          setAnimReplaySeed((s) => s + 1);
                        }}
                        className={`px-2 py-1.5 rounded-lg text-[11px] font-bold border transition ${
                          animLevel === lvl.id
                            ? "bg-emerald-600 border-emerald-400 text-white"
                            : "bg-slate-900/80 border-slate-700/80 text-slate-300 hover:bg-slate-800"
                        }`}
                      >
                        {lvl.label}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800 cursor-pointer">
                  <span className="text-[11px] font-bold text-slate-300">إظهار الإجابة بالنقر في PowerPoint</span>
                  <input
                    type="checkbox"
                    checked={clickRevealPptx}
                    onChange={(e) => setClickRevealPptx(e.target.checked)}
                    className="w-4 h-4 accent-emerald-500 rounded"
                  />
                </label>
              </div>
            )}
          </div>

          {/* Inline Slide Editor Toggle */}
          <button
            type="button"
            onClick={() => setShowSlideEditor((v) => !v)}
            className={`h-9 px-2.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition ${
              showSlideEditor
                ? "bg-blue-600 border-blue-500 text-white"
                : "bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200"
            }`}
            title="تعديل محتوى وتخطيط الشريحة الحالية"
          >
            <Edit3 className="w-3.5 h-3.5 text-sky-300" />
            <span className="hidden lg:inline">تعديل الشريحة</span>
          </button>

          {/* Tablet / Mobile Classroom Tools Trigger */}
          <button
            type="button"
            onClick={() => setShowTabletTools(true)}
            className="xl:hidden h-9 px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold flex items-center gap-1.5 text-sky-300"
            title="أدوات المعلم والفصل"
          >
            <Clock className="w-3.5 h-3.5" />
            <span>أدوات</span>
          </button>

          {/* Stroke Recording */}
          <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-900/90 border border-slate-700/80">
            <button
              type="button"
              onClick={() => {
                if (isRecording) {
                  setIsRecording(false);
                } else {
                  setIsRecording(true);
                  setRecordingStartedAt(Date.now());
                  setRecordingSeconds(0);
                }
              }}
              className="flex items-center gap-1.5 text-xs font-bold"
              title="تسجيل حركات القلم لإعادة العرض"
            >
              <span
                className={`w-2.5 h-2.5 rounded-full ${
                  isRecording ? "bg-red-500 animate-pulse shadow-sm shadow-red-500" : "bg-slate-500"
                }`}
              />
              <span className={isRecording ? "text-red-400" : "text-slate-300"}>
                {isRecording ? "تسجيل" : "تسجيل الشرح"}
              </span>
            </button>
            <span className="font-mono text-xs text-slate-300 px-1.5 border-r border-slate-700">
              {formatClock(recordingSeconds)}
            </span>
            {currentStrokes.length > 0 && (
              <button
                type="button"
                onClick={handleReplayStrokes}
                className={`p-1 rounded-md transition ${
                  isReplaying ? "bg-amber-500/20 text-amber-300" : "hover:bg-slate-800 text-slate-400 hover:text-white"
                }`}
                title="إعادة تشغيل رسم الشريحة"
              >
                <Radio className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Export Menu */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowExportMenu((v) => !v)}
              className="h-9 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold flex items-center gap-1.5 transition"
            >
              <Download className="w-3.5 h-3.5 text-sky-400" />
              <span className="hidden sm:inline">تصدير</span>
            </button>
            {showExportMenu && (
              <div className="absolute left-0 top-11 w-64 rounded-2xl bg-[#131C31] border border-slate-700 shadow-2xl p-2 z-50 space-y-1">
                <button
                  type="button"
                  onClick={() => handleExportPptx(false)}
                  className="w-full px-3 py-2 rounded-xl hover:bg-slate-800 text-right text-xs font-bold flex items-center gap-2.5 text-slate-200"
                >
                  <Presentation className="w-4 h-4 text-orange-400 shrink-0" />
                  <div>
                    <div>ملف PowerPoint احترافي + حركات (.pptx)</div>
                    <div className="text-[10px] text-slate-400 font-normal">
                      تصميم كامل + انتقالات + إظهار الإجابة بالنقر
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => handleExportPptx(true)}
                  className="w-full px-3 py-2 rounded-xl hover:bg-slate-800 text-right text-xs font-bold flex items-center gap-2.5 text-slate-200"
                >
                  <Presentation className="w-4 h-4 text-emerald-400 shrink-0" />
                  <div>
                    <div>PowerPoint مشروح بالكتابة (.pptx)</div>
                    <div className="text-[10px] text-slate-400 font-normal">شامل رسومات القلم لجلسة {sessionName}</div>
                  </div>
                </button>
                <div className="h-px bg-slate-800 my-1" />
                <button
                  type="button"
                  onClick={() => handleExportHtml(false)}
                  className="w-full px-3 py-2 rounded-xl hover:bg-slate-800 text-right text-xs font-bold flex items-center gap-2.5 text-slate-200"
                >
                  <FileText className="w-4 h-4 text-sky-400 shrink-0" />
                  <div>
                    <div>النسخة الأصلية (PDF / طباعة)</div>
                    <div className="text-[10px] text-slate-400 font-normal">بدون كتابات القلم</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => handleExportHtml(true)}
                  className="w-full px-3 py-2 rounded-xl hover:bg-slate-800 text-right text-xs font-bold flex items-center gap-2.5 text-slate-200"
                >
                  <PenTool className="w-4 h-4 text-emerald-400 shrink-0" />
                  <div>
                    <div>النسخة المشروحة (PDF / طباعة)</div>
                    <div className="text-[10px] text-slate-400 font-normal">شاملة جميع تعليقات السبورة</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={handleExportJson}
                  className="w-full px-3 py-2 rounded-xl hover:bg-slate-800 text-right text-xs font-bold flex items-center gap-2.5 text-slate-200"
                >
                  <FileJson className="w-4 h-4 text-amber-400 shrink-0" />
                  <div>نسخة احتياطية JSON</div>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setFocusMode(true)}
            className="h-9 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 border border-emerald-400/50 text-xs font-extrabold text-white flex items-center gap-1.5 shadow-lg shadow-emerald-600/25 transition"
            title="إخفاء كل الأدوات وعرض شاشة المحتوى فقط (C)"
          >
            <Monitor className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">شاشة المحتوى فقط</span>
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            className="h-9 w-9 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 flex items-center justify-center text-slate-200 transition"
            title="ملء الشاشة (F)"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </header>
      )}

      {/* ═══════════════════ MAIN STUDIO WORKSPACE ═══════════════════ */}
      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        {/* ─── RIGHT RAIL (in RTL visually on right): Classroom Utilities (Timer, Spotlight, Magnifier, Whiteboard) ─── */}
        {!focusMode && rightRailOpen && (
          <aside className="hidden xl:flex w-60 shrink-0 border-l border-slate-800/90 bg-[#0E1629] flex-col p-3 gap-3 overflow-y-auto z-20">
            {/* 1. Interactive Timer Card */}
            <div className="rounded-2xl bg-[#152038] border border-slate-700/70 p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-slate-200 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-sky-400" />
                  المؤقت
                </span>
                <span className="text-[10px] text-slate-400 font-mono">TIMER</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <div
                  className={`text-2xl font-black font-mono tracking-wider ${
                    timerRemainingSec <= 15 && timerRemainingSec > 0 ? "text-rose-400 animate-pulse" : "text-white"
                  }`}
                >
                  {formatClock(timerRemainingSec)}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setTimerRunning((r) => !r)}
                    className={`w-8 h-8 rounded-full flex items-center justify-center transition ${
                      timerRunning ? "bg-amber-500 text-slate-950" : "bg-blue-600 hover:bg-blue-500 text-white"
                    }`}
                  >
                    {timerRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTimerRunning(false);
                      setTimerRemainingSec(timerPresetSec);
                    }}
                    className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center"
                    title="إعادة المؤقت"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-4 gap-1">
                {TIMER_PRESETS.map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => {
                      setTimerRunning(false);
                      setTimerPresetSec(sec);
                      setTimerRemainingSec(sec);
                    }}
                    className={`py-1 rounded-lg text-[10px] font-bold font-mono transition ${
                      timerPresetSec === sec
                        ? "bg-blue-600 text-white"
                        : "bg-slate-800/80 text-slate-400 hover:text-white"
                    }`}
                  >
                    {formatClock(sec)}
                  </button>
                ))}
              </div>
            </div>

            {/* 2. Spotlight Card */}
            <div className="rounded-2xl bg-[#152038] border border-slate-700/70 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-slate-200">التركيز (Spotlight)</span>
                <button
                  type="button"
                  onClick={() => {
                    setSpotlightEnabled((v) => !v);
                    if (!spotlightEnabled) setMagnifierEnabled(false);
                  }}
                  className={`w-10 h-5 rounded-full transition relative ${
                    spotlightEnabled ? "bg-blue-500" : "bg-slate-700"
                  }`}
                >
                  <span
                    className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all ${
                      spotlightEnabled ? "left-0.5" : "left-5"
                    }`}
                  />
                </button>
              </div>
              <div className="h-14 rounded-xl bg-slate-950/90 border border-slate-800 relative overflow-hidden flex items-center justify-center">
                <div className="w-12 h-12 rounded-full bg-sky-200/90 blur-[1px] flex items-center justify-center text-[9px] font-black text-slate-900 shadow-[0_0_24px_rgba(56,189,248,0.6)]">
                  تركيز
                </div>
              </div>
            </div>

            {/* 3. Magnifier Card */}
            <div className="rounded-2xl bg-[#152038] border border-slate-700/70 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-slate-200">المكبر (Magnifier)</span>
                <button
                  type="button"
                  onClick={() => {
                    setMagnifierEnabled((v) => !v);
                    if (!magnifierEnabled) setSpotlightEnabled(false);
                  }}
                  className={`w-10 h-5 rounded-full transition relative ${
                    magnifierEnabled ? "bg-blue-500" : "bg-slate-700"
                  }`}
                >
                  <span
                    className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all ${
                      magnifierEnabled ? "left-0.5" : "left-5"
                    }`}
                  />
                </button>
              </div>
              <div className="h-14 rounded-xl bg-slate-900 border border-slate-700/80 relative overflow-hidden flex items-center justify-center">
                <span className="px-2 py-0.5 rounded bg-amber-300 text-slate-950 text-xs font-black">×2.5 تكبير فوري</span>
              </div>
            </div>

            {/* 4. Whiteboard Mode Card */}
            <div className="rounded-2xl bg-[#152038] border border-slate-700/70 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-slate-200">السبورة البيضاء</span>
                <button
                  type="button"
                  onClick={() => {
                    setWhiteboardMode((v) => !v);
                    if (!whiteboardMode) setTool("pen");
                  }}
                  className={`w-10 h-5 rounded-full transition relative ${
                    whiteboardMode ? "bg-emerald-500" : "bg-slate-700"
                  }`}
                >
                  <span
                    className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all ${
                      whiteboardMode ? "left-0.5" : "left-5"
                    }`}
                  />
                </button>
              </div>
              <div
                onClick={() => {
                  setWhiteboardMode(true);
                  setTool("pen");
                }}
                className="h-14 rounded-xl bg-white border border-slate-300 cursor-pointer flex items-center justify-center gap-2 text-[10px] font-bold text-slate-700"
              >
                <span className="px-2 py-0.5 rounded border border-red-400 text-red-600">شرح حر</span>
                <span>↔</span>
                <span className="px-2 py-0.5 rounded border border-blue-400 text-blue-600">سبورة</span>
              </div>
            </div>

            {/* 5. Teacher Speaker Notes (Only visible in Teacher View!) */}
            {teacherView && currentSlide && (currentSlide.speakerNotes || currentSlide.sourceRef) && (
              <div className="rounded-2xl bg-indigo-950/50 border border-indigo-500/30 p-3 space-y-1.5">
                <div className="text-[11px] font-extrabold text-indigo-300 flex items-center gap-1.5">
                  <BookOpen className="w-3.5 h-3.5" />
                  ملاحظات المعلم (Teacher Notes)
                </div>
                {currentSlide.speakerNotes && (
                  <p className="text-[11px] leading-relaxed text-slate-200">{currentSlide.speakerNotes}</p>
                )}
                {currentSlide.sourceRef && (
                  <div className="text-[10px] text-sky-300 pt-1 border-t border-indigo-500/20">
                    المصدر: {currentSlide.sourceRef}
                  </div>
                )}
              </div>
            )}
          </aside>
        )}

        {/* ─── CENTER INTERACTIVE STAGE + FLOATING DOCKS ─── */}
        <main
          className={`flex-1 min-w-0 relative flex items-center justify-center overflow-auto ${
            focusMode
              ? "p-2 sm:p-3 lg:p-4 bg-[radial-gradient(circle_at_center,#0F172A_0%,#050811_80%)]"
              : "p-3 sm:p-5 lg:p-6 bg-[radial-gradient(circle_at_top,#172554_0%,#0B1120_65%)]"
          }`}
        >
          {/* Floating Right Educational Reveal Dock (hidden in Clean Content Focus Mode) */}
          {!focusMode && (
          <div className="hidden lg:flex flex-col gap-1.5 p-2 rounded-2xl bg-[#131C31]/95 border border-slate-700/80 shadow-2xl backdrop-blur z-30 shrink-0 ml-3">
            <button
              type="button"
              onClick={handleStepReveal}
              className="px-3 py-2 rounded-xl hover:bg-blue-600/20 text-slate-200 hover:text-white flex items-center justify-between gap-2.5 text-xs font-bold transition min-w-[136px]"
            >
              <span>إظهار تدريجي</span>
              <span className="flex items-center gap-1 text-sky-400">
                <span className="text-[10px] font-mono">{currentSteps}/{maxSteps}</span>
                <Eye className="w-4 h-4" />
              </span>
            </button>
            <button
              type="button"
              onClick={handleRevealAnswer}
              className={`px-3 py-2 rounded-xl flex items-center justify-between gap-2.5 text-xs font-bold transition ${
                isAnswerRevealed
                  ? "bg-emerald-600/25 text-emerald-300 border border-emerald-500/40"
                  : "hover:bg-slate-800 text-slate-200"
              }`}
            >
              <span>إظهار الإجابة</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            </button>
            <button
              type="button"
              onClick={handleHideAnswer}
              className="px-3 py-2 rounded-xl hover:bg-slate-800 text-slate-300 hover:text-white flex items-center justify-between gap-2.5 text-xs font-bold transition"
            >
              <span>إخفاء الإجابة</span>
              <EyeOff className="w-4 h-4 text-slate-400" />
            </button>
            <button
              type="button"
              onClick={handleToggleExplanation}
              className={`px-3 py-2 rounded-xl flex items-center justify-between gap-2.5 text-xs font-bold transition ${
                isExplanationRevealed
                  ? "bg-amber-500/20 text-amber-300 border border-amber-400/40"
                  : "hover:bg-slate-800 text-slate-200"
              }`}
            >
              <span>عرض الشرح</span>
              <BookOpen className="w-4 h-4 text-amber-400" />
            </button>
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  if (questionSlides.length > 0) setShowQuestionPicker((v) => !v);
                  else handleJumpNextQuestion();
                }}
                className="w-full px-3 py-2 rounded-xl hover:bg-slate-800 text-slate-200 hover:text-white flex items-center justify-between gap-2.5 text-xs font-bold transition"
              >
                <span>سؤال تفاعلي</span>
                <span className="flex items-center gap-1">
                  {questionSlides.length > 0 && (
                    <span className="text-[10px] font-mono text-sky-300">{questionSlides.length}</span>
                  )}
                  <Sparkles className="w-4 h-4 text-sky-400" />
                </span>
              </button>
              {showQuestionPicker && questionSlides.length > 0 && (
                <div className="absolute right-full mr-2 top-0 w-72 max-h-80 overflow-y-auto rounded-2xl bg-[#131C31] border border-slate-700 shadow-2xl p-2.5 z-50 space-y-1.5">
                  <div className="flex items-center justify-between px-1 pb-1 border-b border-slate-800">
                    <span className="text-xs font-black text-white">الانتقال السريع للأسئلة ({questionSlides.length})</span>
                    <button type="button" onClick={() => setShowQuestionPicker(false)} className="text-slate-400 hover:text-white">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {questionSlides.map(({ slide: qs, index: qi }) => (
                    <button
                      key={qs.id}
                      type="button"
                      onClick={() => {
                        goToSlide(qi);
                        setShowQuestionPicker(false);
                      }}
                      className={`w-full p-2 rounded-xl text-right text-[11px] font-bold flex items-start justify-between gap-2 transition ${
                        qi === currentIdx ? "bg-blue-600/25 text-white border border-blue-500/40" : "hover:bg-slate-800 text-slate-300"
                      }`}
                    >
                      <span className="line-clamp-2">{qs.questionData?.prompt || qs.title}</span>
                      <span className="px-1.5 py-0.5 rounded bg-slate-900 text-[9px] font-mono text-sky-300 shrink-0">
                        {qs.layout === "tf_question" ? "صح/خطأ" : qs.layout === "essay_question" ? "مقالي" : "MCQ"} #{qi + 1}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={handleCycleLayoutVariant}
              className="px-3 py-2 rounded-xl hover:bg-slate-800 text-slate-200 hover:text-white flex items-center justify-between gap-2.5 text-xs font-bold transition"
              title="تبديل تنسيق وتوزيع الشريحة الحالية"
            >
              <span>تبديل العرض</span>
              <Layers className="w-4 h-4 text-indigo-400" />
            </button>
          </div>
          )}

          {/* ─── SLIDE CANVAS STAGE (Supports Multi-Touch Pinch-Zoom & Drag-to-Pan) ─── */}
          <div
            className={`flex-1 min-w-0 h-full flex items-center justify-center overflow-hidden ${
              panMode ? "cursor-grab active:cursor-grabbing" : ""
            }`}
            onMouseDown={(e) => {
              if (!panMode) return;
              panDragRef.current = {
                startX: e.clientX,
                startY: e.clientY,
                origX: panOffset.x,
                origY: panOffset.y,
              };
            }}
            onMouseMove={(e) => {
              if (!panDragRef.current) return;
              setPanOffset({
                x: panDragRef.current.origX + (e.clientX - panDragRef.current.startX),
                y: panDragRef.current.origY + (e.clientY - panDragRef.current.startY),
              });
            }}
            onMouseUp={() => {
              panDragRef.current = null;
            }}
            onMouseLeave={() => {
              panDragRef.current = null;
            }}
            onTouchStart={(e) => {
              if (e.touches.length === 2) {
                const dx = e.touches[0].clientX - e.touches[1].clientX;
                const dy = e.touches[0].clientY - e.touches[1].clientY;
                pinchRef.current = { dist: Math.hypot(dx, dy), startZoom: zoom };
              }
            }}
            onTouchMove={(e) => {
              if (e.touches.length === 2 && pinchRef.current) {
                const dx = e.touches[0].clientX - e.touches[1].clientX;
                const dy = e.touches[0].clientY - e.touches[1].clientY;
                const ratio = Math.hypot(dx, dy) / Math.max(10, pinchRef.current.dist);
                setZoom(Math.round(Math.max(60, Math.min(200, pinchRef.current.startZoom * ratio))));
              }
            }}
            onTouchEnd={() => {
              pinchRef.current = null;
            }}
          >
            <div
              ref={slideBoxRef}
              className={`relative ${focusMode ? "" : "w-full max-w-[1060px]"} ${aspectStyle} rounded-2xl shadow-[0_25px_70px_-15px_rgba(0,0,0,0.85)] ring-1 ring-white/15 overflow-hidden transition-transform duration-100 bg-white`}
              style={{
                ...(focusMode
                  ? {
                      width:
                        deck.aspect_ratio === "4:3"
                          ? isFullscreen
                            ? "min(98vw, calc(96vh * 4 / 3))"
                            : "min(96vw, calc(94vh * 4 / 3))"
                          : isFullscreen
                            ? "min(98vw, calc(96vh * 16 / 9))"
                            : "min(96vw, calc(94vh * 16 / 9))",
                    }
                  : {}),
                transform: `translate(${panOffset.x}px, ${panOffset.y}px) scale(${zoom / 100})`,
                transformOrigin: "center center",
              }}
            >
              {/* Underlying Slide OR Dedicated Whiteboard */}
              {whiteboardMode ? (
                <div
                  className="w-full h-full relative flex flex-col justify-between p-6"
                  style={{
                    backgroundColor: "#FFFFFF",
                    backgroundImage: "radial-gradient(#CBD5E1 1.25px, transparent 1.25px)",
                    backgroundSize: "24px 24px",
                  }}
                >
                  <div className="flex items-center justify-between pointer-events-none">
                    <span className="px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-extrabold">
                      وضع السبورة البيضاء التفاعلية (Whiteboard Mode)
                    </span>
                    <span className="text-xs text-slate-400 font-bold">الشريحة الأصلية محفوظة وآمنة</span>
                  </div>
                </div>
              ) : (
                currentSlide && (
                  <div className="w-full h-full relative overflow-hidden" style={{ perspective: 1400 }}>
                    <AnimatePresence mode="wait" initial={false}>
                      <motion.div
                        key={`${currentSlide.id}-${animReplaySeed}`}
                        className="w-full h-full"
                        initial={
                          transitionStyle === "none"
                            ? false
                            : transitionStyle === "slide"
                              ? { opacity: 0, x: (currentSlide.direction === "ltr" ? 1 : -1) * navDir * 72, scale: 0.985 }
                              : transitionStyle === "morph"
                                ? { opacity: 0, scale: 0.92, filter: "blur(6px)" }
                                : transitionStyle === "flip"
                                  ? { opacity: 0, rotateY: navDir * 24, scale: 0.94 }
                                  : transitionStyle === "split"
                                    ? { opacity: 0, y: navDir * 44, scale: 0.96 }
                                    : { opacity: 0 }
                        }
                        animate={{ opacity: 1, x: 0, y: 0, scale: 1, rotateY: 0, filter: "blur(0px)" }}
                        exit={
                          transitionStyle === "none"
                            ? undefined
                            : transitionStyle === "slide"
                              ? { opacity: 0, x: (currentSlide.direction === "ltr" ? -1 : 1) * navDir * 56, scale: 0.985 }
                              : transitionStyle === "morph"
                                ? { opacity: 0, scale: 1.04, filter: "blur(4px)" }
                                : transitionStyle === "flip"
                                  ? { opacity: 0, rotateY: -navDir * 24, scale: 0.94 }
                                  : transitionStyle === "split"
                                    ? { opacity: 0, y: -navDir * 36, scale: 0.97 }
                                    : { opacity: 0 }
                        }
                        transition={{
                          duration: transitionStyle === "none" ? 0 : transitionStyle === "fade" ? 0.24 : 0.36,
                          ease: [0.22, 1, 0.36, 1],
                        }}
                      >
                        <SlideRenderer
                          slide={currentSlide}
                          tokens={slideTokens}
                          slideIndex={currentIdx}
                          totalSlides={slides.length}
                          fontScale={effectiveFontScale}
                          revealedSteps={currentSteps}
                          answerRevealed={isAnswerRevealed}
                          explanationRevealed={isExplanationRevealed}
                          selectedOption={selectedOptionBySlide[currentSlide.id] ?? null}
                          onSelectOption={(optIdx) =>
                            setSelectedOptionBySlide((prev) => ({ ...prev, [currentSlide.id]: optIdx }))
                          }
                          teacherView={teacherView}
                          animationLevel={animLevel}
                          studentEssayDraft={essayDraftBySlide[currentSlide.id] || ""}
                          onStudentEssayChange={(val) =>
                            setEssayDraftBySlide((prev) => ({ ...prev, [currentSlide.id]: val }))
                          }
                        />
                      </motion.div>
                    </AnimatePresence>
                  </div>
                )
              )}

              {/* Smooth Vector Smartboard Ink Layer */}
              <SmartboardInkLayer
                aspectRatio={deck.aspect_ratio || "16:9"}
                tool={tool}
                color={inkColor}
                strokeWidth={strokeWidth}
                opacity={inkOpacity}
                palmRejection={palmRejection}
                strokes={currentStrokes}
                onAddStroke={handleAddStroke}
                onEraseStroke={handleEraseStroke}
                spotlightEnabled={spotlightEnabled}
                magnifierEnabled={magnifierEnabled}
                onPointerMoveNormalized={setPointerNorm}
                replayCutoffMs={replayCutoffMs}
                recordingStartedAt={isRecording ? recordingStartedAt : null}
              />

              {/* Real-Time Magnifier ×2.5 Loupe Overlay */}
              {magnifierEnabled && pointerNorm && currentSlide && !whiteboardMode && (
                <div
                  className="pointer-events-none absolute z-30 w-48 h-48 rounded-full border-4 border-sky-400 shadow-[0_12px_40px_rgba(0,0,0,0.7)] overflow-hidden bg-white"
                  style={{
                    left: `${(pointerNorm.x / 1000) * 100}%`,
                    top: `${(pointerNorm.y / viewH) * 100}%`,
                    transform: "translate(-50%, -50%)",
                  }}
                >
                  <div
                    className="w-[1000px] h-[562.5px] origin-top-left"
                    style={{
                      transform: `scale(2.2) translate(${96 / 2.2 - pointerNorm.x}px, ${96 / 2.2 - pointerNorm.y}px)`,
                    }}
                  >
                    <SlideRenderer
                      slide={currentSlide}
                      tokens={slideTokens}
                      slideIndex={currentIdx}
                      totalSlides={slides.length}
                      fontScale={effectiveFontScale}
                      revealedSteps={currentSteps}
                      answerRevealed={isAnswerRevealed}
                      explanationRevealed={isExplanationRevealed}
                      selectedOption={selectedOptionBySlide[currentSlide.id] ?? null}
                      teacherView={teacherView}
                    />
                    <svg
                      viewBox={`0 0 1000 ${viewH}`}
                      className="absolute inset-0 w-full h-full"
                    >
                      {currentStrokes.map((st) => renderStrokeSvgElement(st))}
                    </svg>
                  </div>
                  <div className="absolute bottom-2 inset-x-0 text-center">
                    <span className="px-2 py-0.5 rounded-full bg-slate-950/80 text-sky-300 text-[10px] font-mono font-bold">
                      ×2.5
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Floating Left Vertical Ink Toolbar + Properties Popover (On-demand overlay in Clean Focus Mode) */}
          {(!focusMode || focusInkOpen) && (
          <div
            className={
              focusMode
                ? "fixed left-3 top-1/2 -translate-y-1/2 flex items-center z-40"
                : "relative flex items-center mr-3 z-30 shrink-0"
            }
          >
            {/* Collapsible Pen Properties Popover */}
            {showPenProps && (
              <div
                className={`absolute ${focusMode ? "left-14" : "right-14"} top-6 w-56 rounded-2xl bg-[#131C31]/95 border border-slate-700/90 shadow-2xl backdrop-blur p-3.5 space-y-3.5 z-40`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-white">خصائص القلم</span>
                  <button
                    type="button"
                    onClick={() => setShowPenProps(false)}
                    className="text-slate-400 hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Live Stroke Preview */}
                <div className="h-12 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center px-3">
                  <svg viewBox="0 0 180 40" className="w-full h-full">
                    <path
                      d="M 12 24 Q 52 6, 92 22 T 168 18"
                      fill="none"
                      stroke={inkColor}
                      strokeWidth={tool === "highlighter" ? Math.min(20, strokeWidth * 2.5) : strokeWidth}
                      strokeOpacity={tool === "highlighter" ? Math.min(0.45, inkOpacity) : inkOpacity}
                      strokeLinecap="round"
                    />
                  </svg>
                </div>

                {/* Color Selector */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold text-slate-400">اللون</div>
                  <div className="flex items-center justify-between gap-1.5">
                    {INK_COLORS.map((c) => (
                      <button
                        key={c.hex}
                        type="button"
                        onClick={() => setInkColor(c.hex)}
                        title={c.label}
                        className={`w-6 h-6 rounded-full border-2 transition ${
                          inkColor === c.hex ? "border-white scale-110 shadow-md" : "border-slate-700"
                        }`}
                        style={{ backgroundColor: c.hex }}
                      />
                    ))}
                  </div>
                </div>

                {/* Stroke Width */}
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] font-bold text-slate-300">
                    <span>سمك الخط</span>
                    <span className="font-mono text-sky-400">{strokeWidth} px</span>
                  </div>
                  <input
                    type="range"
                    min={2}
                    max={16}
                    value={strokeWidth}
                    onChange={(e) => setStrokeWidth(Number(e.target.value))}
                    className="w-full accent-blue-500"
                  />
                </div>

                {/* Opacity */}
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] font-bold text-slate-300">
                    <span>الشفافية</span>
                    <span className="font-mono text-sky-400">{Math.round(inkOpacity * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={20}
                    max={100}
                    value={Math.round(inkOpacity * 100)}
                    onChange={(e) => setInkOpacity(Number(e.target.value) / 100)}
                    className="w-full accent-blue-500"
                  />
                </div>

                {/* Palm Rejection Toggle */}
                <label className="flex items-center justify-between pt-2 border-t border-slate-800 cursor-pointer">
                  <span className="text-[11px] font-bold text-slate-300">رفض راحة اليد (Stylus)</span>
                  <input
                    type="checkbox"
                    checked={palmRejection}
                    onChange={(e) => setPalmRejection(e.target.checked)}
                    className="accent-blue-500 w-4 h-4"
                  />
                </label>
              </div>
            )}

            {/* Floating Vertical Ink Tools Rail */}
            <div className="flex flex-col items-center gap-1 p-1.5 rounded-2xl bg-[#131C31]/95 border border-slate-700/80 shadow-2xl backdrop-blur">
              {(
                [
                  { id: "cursor", icon: MousePointer2, label: "المؤشر والتفاعل" },
                  { id: "pen", icon: PenTool, label: "قلم (P)" },
                  { id: "highlighter", icon: Highlighter, label: "تظليل (H)" },
                  { id: "eraser", icon: Eraser, label: "ممحاة (E)" },
                  { id: "laser", icon: Sparkles, label: "ليزر (L)" },
                  { id: "text", icon: Type, label: "إضافة نص" },
                  { id: "line", icon: Minus, label: "خط مستقيم" },
                  { id: "arrow", icon: MoveUpRight, label: "سهم" },
                  { id: "circle", icon: Circle, label: "دائرة" },
                  { id: "rectangle", icon: Square, label: "مستطيل" },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const active = tool === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setTool(item.id);
                      if (item.id === "highlighter") setInkColor("#FACC15");
                      if (item.id === "pen" || item.id === "highlighter") setShowPenProps(true);
                    }}
                    title={item.label}
                    className={`w-9 h-9 rounded-xl flex items-center justify-center transition ${
                      active
                        ? "bg-blue-600 text-white shadow-md shadow-blue-600/40"
                        : "text-slate-300 hover:bg-slate-800 hover:text-white"
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </button>
                );
              })}

              <div className="w-6 h-px bg-slate-700/80 my-0.5" />

              <button
                type="button"
                onClick={() => setShowPenProps((v) => !v)}
                title="خصائص القلم واللون"
                className={`w-9 h-9 rounded-xl flex items-center justify-center transition ${
                  showPenProps ? "bg-slate-700 text-sky-400" : "text-slate-300 hover:bg-slate-800"
                }`}
              >
                <SlidersHorizontal className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleUndo}
                disabled={currentStrokes.length === 0}
                title="تراجع (Ctrl+Z)"
                className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-300 hover:bg-slate-800 disabled:opacity-30 transition"
              >
                <Undo2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleRedo}
                disabled={currentRedo.length === 0}
                title="إعادة (Ctrl+Y)"
                className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-300 hover:bg-slate-800 disabled:opacity-30 transition"
              >
                <Redo2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleClearSlideInk}
                disabled={currentStrokes.length === 0}
                title="مسح رسومات الشريحة الحالية"
                className="w-9 h-9 rounded-xl flex items-center justify-center text-rose-400 hover:bg-rose-500/15 disabled:opacity-30 transition"
              >
                <Trash2 className="w-4 h-4" />
              </button>
              {focusMode && (
                <>
                  <div className="w-6 h-px bg-slate-700/80 my-0.5" />
                  <button
                    type="button"
                    onClick={() => {
                      setFocusInkOpen(false);
                      setShowPenProps(false);
                      setTool("cursor");
                    }}
                    title="إخفاء شريط القلم (Esc)"
                    className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 hover:bg-slate-800 hover:text-white transition"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>
          </div>
          )}
        </main>

        {/* ─── LEFT PANEL (in RTL visually on left): Thumbnails & Outline Navigator ─── */}
        {!focusMode && leftSidebarOpen && (
          <aside className="hidden md:flex w-56 shrink-0 border-r border-slate-800/90 bg-[#0E1629] flex-col z-20">
            {/* Tabs: الشرائح / المخطط */}
            <div className="p-2.5 border-b border-slate-800 space-y-2">
              <div className="grid grid-cols-2 rounded-xl bg-slate-900 p-1 border border-slate-800">
                <button
                  type="button"
                  onClick={() => setLeftTab("slides")}
                  className={`py-1.5 rounded-lg text-xs font-extrabold transition ${
                    leftTab === "slides" ? "bg-blue-600 text-white" : "text-slate-400 hover:text-white"
                  }`}
                >
                  الشرائح
                </button>
                <button
                  type="button"
                  onClick={() => setLeftTab("outline")}
                  className={`py-1.5 rounded-lg text-xs font-extrabold transition ${
                    leftTab === "outline" ? "bg-blue-600 text-white" : "text-slate-400 hover:text-white"
                  }`}
                >
                  المخطط
                </button>
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute right-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={slideSearch}
                  onChange={(e) => setSlideSearch(e.target.value)}
                  placeholder="بحث في الشرائح..."
                  className="w-full pr-8 pl-2.5 py-1.5 rounded-lg bg-slate-900/90 border border-slate-800 text-xs text-slate-200 placeholder:text-slate-500 outline-none focus:border-blue-500"
                />
              </div>
            </div>

            {/* Slides List */}
            <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5">
              {leftTab === "slides"
                ? filteredSlideEntries.map(({ slide, index }) => {
                    const isActive = index === currentIdx && !whiteboardMode;
                    const hasInk = (annotationsBySlide[slide.id]?.length || 0) > 0;
                    return (
                      <button
                        key={slide.id}
                        type="button"
                        onClick={() => goToSlide(index)}
                        className={`w-full group text-right rounded-xl p-1.5 transition border ${
                          isActive
                            ? "border-blue-500 bg-blue-600/15 ring-2 ring-blue-500/40"
                            : "border-slate-800 bg-slate-900/60 hover:border-slate-600"
                        }`}
                      >
                        <div className="flex items-center justify-between px-1 mb-1">
                          <span className={`text-[10px] font-black font-mono ${isActive ? "text-blue-400" : "text-slate-400"}`}>
                            {index + 1}
                          </span>
                          <span className="text-[9px] text-slate-400 truncate max-w-[120px]">
                            {LAYOUT_FAMILY_LABELS[slide.layout]}
                          </span>
                          {hasInk && <span className="w-2 h-2 rounded-full bg-amber-400" title="تحتوي على تعليقات" />}
                        </div>
                        <div className="aspect-[16/9] w-full rounded-lg overflow-hidden bg-white pointer-events-none border border-slate-700/50">
                          <SlideRenderer
                            slide={slide}
                            tokens={slideTokens}
                            slideIndex={index}
                            totalSlides={slides.length}
                            compactThumbnail
                          />
                        </div>
                      </button>
                    );
                  })
                : filteredSlideEntries.map(({ slide, index }) => {
                    const isActive = index === currentIdx && !whiteboardMode;
                    return (
                      <button
                        key={slide.id}
                        type="button"
                        onClick={() => goToSlide(index)}
                        className={`w-full text-right p-2.5 rounded-xl border transition ${
                          isActive
                            ? "border-blue-500 bg-blue-600/20 text-white"
                            : "border-slate-800 bg-slate-900/50 text-slate-300 hover:border-slate-700"
                        }`}
                      >
                        <div className="flex items-center justify-between text-[10px] text-sky-400 font-bold mb-0.5">
                          <span>{LAYOUT_FAMILY_LABELS[slide.layout]}</span>
                          <span className="font-mono">#{index + 1}</span>
                        </div>
                        <div className="text-xs font-bold line-clamp-2">{slide.title}</div>
                      </button>
                    );
                  })}
            </div>

            {/* Add Blank Teaching Slide */}
            <div className="p-2.5 border-t border-slate-800">
              <button
                type="button"
                onClick={handleAddBlankSlide}
                className="w-full py-2 px-3 rounded-xl bg-slate-800 hover:bg-blue-600 text-slate-200 hover:text-white border border-slate-700 text-xs font-extrabold flex items-center justify-center gap-1.5 transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>إضافة شريحة فارغة</span>
              </button>
            </div>
          </aside>
        )}
      </div>

      {/* ═══════════════════ CLEAN FOCUS MODE FLOATING MINI-PILL (Auto-Hides) ═══════════════════ */}
      {focusMode && (
        <>
          {/* Subtle corner wake button (for touchscreens / smartboards when pill is hidden) */}
          <button
            type="button"
            onClick={() => revealFocusHud(4500)}
            title="إظهار شريط التحكم السريع (أو اضغط C لإظهار كل الأدوات)"
            className={`fixed bottom-3 left-3 z-40 h-9 px-3 rounded-full bg-[#0F172A]/80 hover:bg-[#0F172A] border border-slate-700/80 text-slate-300 hover:text-white text-xs font-bold backdrop-blur-md flex items-center gap-1.5 shadow-lg transition-all duration-300 ${
              focusHudVisible ? "opacity-0 pointer-events-none scale-95" : "opacity-30 hover:opacity-100"
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">التحكم</span>
          </button>

          {/* Auto-hiding ultra-minimal center-bottom control pill */}
          <div
            onMouseEnter={() => {
              focusHudHoveredRef.current = true;
              if (focusHudTimerRef.current) window.clearTimeout(focusHudTimerRef.current);
              setFocusHudVisible(true);
            }}
            onMouseLeave={() => {
              focusHudHoveredRef.current = false;
              scheduleHideFocusHud(1800);
            }}
            className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-40 max-w-[96vw] overflow-x-auto rounded-2xl bg-[#0F172A]/90 backdrop-blur-xl border border-slate-700/80 shadow-[0_18px_50px_rgba(0,0,0,0.65)] px-2.5 py-1.5 flex items-center gap-1.5 transition-all duration-300 ${
              focusHudVisible
                ? "opacity-100 translate-y-0"
                : "opacity-0 translate-y-3 pointer-events-none"
            }`}
          >
            <button
              type="button"
              onClick={onBack}
              title="العودة للمكتبة"
              className="h-8 w-8 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-200 flex items-center justify-center shrink-0 transition"
            >
              <ArrowRight className="w-4 h-4" />
            </button>

            <div className="w-px h-5 bg-slate-700/80 mx-0.5 shrink-0" />

            <button
              type="button"
              onClick={goPrev}
              disabled={currentIdx <= 0}
              title="الشريحة السابقة"
              className="h-8 w-8 rounded-xl bg-slate-800/90 hover:bg-blue-600 disabled:opacity-35 text-white flex items-center justify-center shrink-0 transition"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setShowOverviewModal(true)}
              title="عرض كل الشرائح"
              className="h-8 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-xs font-black font-mono text-white shrink-0 transition"
            >
              {currentIdx + 1} / {slides.length}
            </button>
            <button
              type="button"
              onClick={goNext}
              disabled={currentIdx >= slides.length - 1}
              title="الشريحة التالية"
              className="h-8 w-8 rounded-xl bg-slate-800/90 hover:bg-blue-600 disabled:opacity-35 text-white flex items-center justify-center shrink-0 transition"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            {(currentSlide?.questionData || maxSteps > 1) && (
              <>
                <div className="w-px h-5 bg-slate-700/80 mx-0.5 shrink-0" />
                {currentSlide?.questionData ? (
                  <>
                    <button
                      type="button"
                      onClick={() => (isAnswerRevealed ? handleHideAnswer() : handleRevealAnswer())}
                      className={`h-8 px-3 rounded-xl text-xs font-extrabold flex items-center gap-1.5 shrink-0 transition ${
                        isAnswerRevealed
                          ? "bg-emerald-600 text-white"
                          : "bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-300 border border-emerald-500/40"
                      }`}
                    >
                      {isAnswerRevealed ? <EyeOff className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                      <span>{isAnswerRevealed ? "إخفاء الإجابة" : "إظهار الإجابة"}</span>
                    </button>
                    {currentSlide.questionData.explanation && (
                      <button
                        type="button"
                        onClick={handleToggleExplanation}
                        title="عرض/إخفاء الشرح"
                        className={`h-8 px-2.5 rounded-xl text-xs font-bold flex items-center gap-1 shrink-0 transition ${
                          isExplanationRevealed
                            ? "bg-amber-500/25 text-amber-300 border border-amber-400/50"
                            : "bg-slate-800/80 hover:bg-slate-700 text-slate-300"
                        }`}
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">الشرح</span>
                      </button>
                    )}
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={handleStepReveal}
                    className="h-8 px-2.5 rounded-xl bg-slate-800/80 hover:bg-blue-600/30 text-sky-300 text-xs font-bold flex items-center gap-1.5 shrink-0 transition"
                    title="إظهار تدريجي"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span className="font-mono text-[11px]">
                      {currentSteps}/{maxSteps}
                    </span>
                  </button>
                )}
              </>
            )}

            <div className="w-px h-5 bg-slate-700/80 mx-0.5 shrink-0" />

            <button
              type="button"
              onClick={() => {
                setFocusInkOpen((open) => {
                  const next = !open;
                  setTool(next ? "pen" : "cursor");
                  if (!next) setShowPenProps(false);
                  return next;
                });
              }}
              title="أدوات القلم والسبورة (P)"
              className={`h-8 px-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 shrink-0 transition ${
                focusInkOpen
                  ? "bg-blue-600 text-white shadow-md shadow-blue-600/40"
                  : "bg-slate-800/80 hover:bg-slate-700 text-slate-200"
              }`}
            >
              <PenTool className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">القلم</span>
            </button>

            <button
              type="button"
              onClick={() => setFocusMode(false)}
              title="إظهار جميع أدوات الاستوديو والتصدير والتحرير (C)"
              className="h-8 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600/80 text-xs font-extrabold text-slate-100 flex items-center gap-1.5 shrink-0 transition"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-sky-400" />
              <span className="hidden sm:inline">كل الأدوات</span>
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              title="ملء الشاشة (F)"
              className="h-8 w-8 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-200 flex items-center justify-center shrink-0 transition"
            >
              {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
          </div>
        </>
      )}

      {/* ═══════════════════ BOTTOM CONTROL BAR (Hidden in Clean Content Focus Mode) ═══════════════════ */}
      {!focusMode && (
      <footer className="h-12 shrink-0 border-t border-slate-800/90 bg-[#0F172A]/95 px-3 lg:px-4 flex items-center justify-between gap-3 z-30">
        {/* Right: Panel Toggles & Overview & Theme Switcher */}
        <div className="flex items-center gap-1.5 relative">
          <button
            type="button"
            onClick={() => setFocusMode(true)}
            className="h-8 px-2.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/40 text-xs font-extrabold text-emerald-300 flex items-center gap-1.5 transition"
            title="شاشة المحتوى فقط (C)"
          >
            <Monitor className="w-3.5 h-3.5" />
            <span className="hidden md:inline">المحتوى فقط</span>
          </button>

          <button
            type="button"
            onClick={() => setRightRailOpen((v) => !v)}
            className={`h-8 px-2.5 rounded-lg text-xs font-bold border transition hidden xl:flex items-center gap-1.5 ${
              rightRailOpen ? "bg-slate-800 border-slate-700 text-sky-400" : "bg-slate-900 border-slate-800 text-slate-400"
            }`}
            title="إظهار/إخفاء أدوات الفصل"
          >
            <Clock className="w-3.5 h-3.5" />
            <span>أدوات الفصل</span>
          </button>

          <button
            type="button"
            onClick={() => setShowOverviewModal(true)}
            className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 flex items-center gap-1.5"
            title="نظرة عامة على كل الشرائح"
          >
            <LayoutGrid className="w-3.5 h-3.5 text-sky-400" />
            <span className="hidden sm:inline">كل الشرائح</span>
          </button>

          {/* Live 16 Design Direction & Brand Kit Switcher */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowThemePopover((v) => !v)}
              className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 flex items-center gap-1.5"
            >
              <Palette className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden sm:inline">نمط التصميم</span>
            </button>
            {showThemePopover && (
              <div className="absolute right-0 bottom-11 w-80 max-h-[420px] overflow-y-auto rounded-2xl bg-[#131C31] border border-slate-700 shadow-2xl p-3 space-y-3 z-50">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-white">نظام التصميم والهوية البصرية</span>
                  <button type="button" onClick={() => setShowThemePopover(false)} className="text-slate-400 hover:text-white">
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {brandKits.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-extrabold text-sky-400">هوياتي المستخرجة (Brand Kits)</div>
                    <div className="space-y-1">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveBrandKitId(null);
                          void persistDeckPatch({ brandKitId: null });
                        }}
                        className={`w-full px-2.5 py-1.5 rounded-lg text-right text-xs font-bold flex items-center justify-between border ${
                          activeBrandKitId === null ? "border-blue-500 bg-blue-600/20 text-white" : "border-slate-800 text-slate-300"
                        }`}
                      >
                        <span>بدون Brand Kit (استخدم نمط التصميم)</span>
                        {activeBrandKitId === null && <Check className="w-3.5 h-3.5 text-blue-400" />}
                      </button>
                      {brandKits.map((bk) => (
                        <button
                          key={bk.id}
                          type="button"
                          onClick={() => {
                            setActiveBrandKitId(bk.id);
                            void persistDeckPatch({ brandKitId: bk.id });
                          }}
                          className={`w-full px-2.5 py-1.5 rounded-lg text-right text-xs font-bold flex items-center justify-between border ${
                            activeBrandKitId === bk.id ? "border-blue-500 bg-blue-600/20 text-white" : "border-slate-800 text-slate-300"
                          }`}
                        >
                          <span className="flex items-center gap-2">
                            <span className="w-3 h-3 rounded-full" style={{ backgroundColor: bk.tokens.primaryColor }} />
                            <span>{bk.name}</span>
                          </span>
                          {activeBrandKitId === bk.id && <Check className="w-3.5 h-3.5 text-blue-400" />}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="text-[10px] font-extrabold text-amber-400">أنماط التصميم المتقدمة (16 نمطاً)</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {DESIGN_SYSTEM_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setDesignStyle(preset.id);
                          setActiveBrandKitId(null);
                          void persistDeckPatch({ designStyle: preset.id, brandKitId: null });
                        }}
                        className={`p-2 rounded-xl text-right border transition ${
                          designStyle === preset.id && activeBrandKitId === null
                            ? "border-blue-500 bg-blue-600/20"
                            : "border-slate-800 bg-slate-900/70 hover:border-slate-600"
                        }`}
                      >
                        <div className="flex items-center gap-1 mb-1">
                          <span className="w-3 h-3 rounded-full border border-white/20" style={{ backgroundColor: preset.tokens.surfaceColor }} />
                          <span className="w-3 h-3 rounded-full" style={{ backgroundColor: preset.tokens.primaryColor }} />
                          <span className="w-3 h-3 rounded-full" style={{ backgroundColor: preset.tokens.accentColor }} />
                        </div>
                        <div className="text-[11px] font-extrabold text-white truncate">{preset.nameAr}</div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Center: Slide Navigation (Prev / Current / Total / Next) */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={goPrev}
            disabled={currentIdx <= 0}
            className="w-8 h-8 rounded-full bg-slate-800 hover:bg-blue-600 disabled:opacity-35 flex items-center justify-center text-white transition"
            title="الشريحة السابقة"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <div className="px-3.5 py-1 rounded-full bg-slate-900 border border-slate-700 text-xs font-black font-mono text-white min-w-[74px] text-center">
            {currentIdx + 1} / {slides.length}
          </div>
          <button
            type="button"
            onClick={goNext}
            disabled={currentIdx >= slides.length - 1}
            className="w-8 h-8 rounded-full bg-slate-800 hover:bg-blue-600 disabled:opacity-35 flex items-center justify-center text-white transition"
            title="الشريحة التالية"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
        </div>

        {/* Left: Font Scale + Zoom + Left Panel Toggle */}
        <div className="flex items-center gap-2">
          <div className="hidden sm:flex items-center gap-1 rounded-lg bg-slate-900 border border-slate-800 px-1.5 py-0.5">
            <button
              type="button"
              onClick={() => setFontScale((f) => Math.max(0.8, Number((f - 0.1).toFixed(2))))}
              className="px-1.5 text-xs font-bold text-slate-300 hover:text-white"
              title="تصغير الخط"
            >
              A-
            </button>
            <button
              type="button"
              onClick={() => setFontScale(1)}
              className="px-1 text-[10px] font-mono text-slate-400 hover:text-white"
            >
              {Math.round(fontScale * 100)}%
            </button>
            <button
              type="button"
              onClick={() => setFontScale((f) => Math.min(1.4, Number((f + 0.1).toFixed(2))))}
              className="px-1.5 text-xs font-bold text-slate-300 hover:text-white"
              title="تكبير الخط"
            >
              A+
            </button>
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-slate-900 border border-slate-800 px-1.5 py-0.5">
            <button
              type="button"
              onClick={() => {
                setPanMode((v) => !v);
                if (!panMode) setTool("cursor");
              }}
              className={`p-1 rounded transition ${panMode ? "bg-blue-600 text-white" : "text-slate-300 hover:text-white"}`}
              title="تحريك وسحب الشريحة (Pan)"
            >
              <Hand className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(60, z - 10))}
              className="p-1 text-slate-300 hover:text-white"
              title="تصغير العرض"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setZoom(100);
                setPanOffset({ x: 0, y: 0 });
              }}
              className="px-1 text-[11px] font-mono font-bold text-slate-200"
              title="إعادة التكبير والموضع 100%"
            >
              {zoom}%
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(200, z + 10))}
              className="p-1 text-slate-300 hover:text-white"
              title="تكبير العرض"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setLeftSidebarOpen((v) => !v)}
            className="hidden md:flex h-8 w-8 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 items-center justify-center text-slate-300"
            title="إظهار/إخفاء الشرائح المصغرة"
          >
            <ArrowLeft className={`w-4 h-4 transition-transform ${leftSidebarOpen ? "" : "rotate-180"}`} />
          </button>
        </div>
      </footer>
      )}

      {/* ═══════════════════ INLINE SLIDE EDITOR DRAWER ═══════════════════ */}
      {showSlideEditor && currentSlide && (
        <SlideEditorDrawer
          deckId={deck.id}
          slide={currentSlide}
          slideIndex={currentIdx}
          totalSlides={slides.length}
          onChange={handleSlideLiveEdit}
          onSaveAndClose={handleSlideSave}
          onDuplicate={handleDuplicateSlide}
          onDelete={handleDeleteSlide}
          onMove={handleMoveSlide}
          onClose={() => setShowSlideEditor(false)}
        />
      )}

      {/* ═══════════════════ RESPONSIVE TABLET / IPAD TOOLS SHEET ═══════════════════ */}
      {showTabletTools && (
        <div className="fixed inset-0 z-50 xl:hidden bg-slate-950/75 backdrop-blur-sm flex justify-end">
          <div className="w-full max-w-xs h-full bg-[#0F172A] border-r border-slate-700 p-4 overflow-y-auto space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <span className="text-sm font-black text-white">أدوات المعلم والفصل</span>
              <button type="button" onClick={() => setShowTabletTools(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setTeacherView(true)}
                className={`py-2 rounded-xl text-xs font-extrabold ${teacherView ? "bg-blue-600 text-white" : "bg-slate-800 text-slate-300"}`}
              >
                وضع المعلم
              </button>
              <button
                type="button"
                onClick={() => setTeacherView(false)}
                className={`py-2 rounded-xl text-xs font-extrabold ${!teacherView ? "bg-emerald-600 text-white" : "bg-slate-800 text-slate-300"}`}
              >
                وضع الطالب
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={handleStepReveal} className="p-2.5 rounded-xl bg-slate-800 text-xs font-bold text-sky-300">
                إظهار تدريجي ({currentSteps}/{maxSteps})
              </button>
              <button type="button" onClick={handleRevealAnswer} className="p-2.5 rounded-xl bg-emerald-600/20 border border-emerald-500/40 text-xs font-bold text-emerald-300">
                إظهار الإجابة
              </button>
              <button type="button" onClick={handleHideAnswer} className="p-2.5 rounded-xl bg-slate-800 text-xs font-bold text-slate-300">
                إخفاء الإجابة
              </button>
              <button type="button" onClick={handleToggleExplanation} className="p-2.5 rounded-xl bg-amber-500/20 text-xs font-bold text-amber-300">
                عرض الشرح
              </button>
              <button type="button" onClick={handleCycleLayoutVariant} className="p-2.5 rounded-xl bg-slate-800 text-xs font-bold text-indigo-300">
                تبديل العرض
              </button>
              <button type="button" onClick={handleAddBlankSlide} className="p-2.5 rounded-xl bg-slate-800 text-xs font-bold text-white">
                + شريحة فارغة
              </button>
            </div>

            <div className="p-3 rounded-2xl bg-[#152038] border border-slate-700 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold">المؤقت</span>
                <span className="font-mono text-lg font-black">{formatClock(timerRemainingSec)}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTimerRunning((r) => !r)}
                  className="flex-1 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-bold"
                >
                  {timerRunning ? "إيقاف مؤقت" : "تشغيل"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTimerRunning(false);
                    setTimerRemainingSec(timerPresetSec);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 text-xs font-bold"
                >
                  إعادة
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={() => {
                  setSpotlightEnabled((v) => !v);
                  setShowTabletTools(false);
                }}
                className={`w-full py-2.5 px-3 rounded-xl text-xs font-bold flex justify-between ${spotlightEnabled ? "bg-blue-600 text-white" : "bg-slate-800 text-slate-200"}`}
              >
                <span>التركيز (Spotlight)</span>
                <span>{spotlightEnabled ? "مفعل" : "متوقف"}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMagnifierEnabled((v) => !v);
                  setShowTabletTools(false);
                }}
                className={`w-full py-2.5 px-3 rounded-xl text-xs font-bold flex justify-between ${magnifierEnabled ? "bg-blue-600 text-white" : "bg-slate-800 text-slate-200"}`}
              >
                <span>المكبر (Magnifier ×2.5)</span>
                <span>{magnifierEnabled ? "مفعل" : "متوقف"}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setWhiteboardMode((v) => !v);
                  setShowTabletTools(false);
                }}
                className={`w-full py-2.5 px-3 rounded-xl text-xs font-bold flex justify-between ${whiteboardMode ? "bg-emerald-600 text-white" : "bg-slate-800 text-slate-200"}`}
              >
                <span>السبورة البيضاء</span>
                <span>{whiteboardMode ? "مفعلة" : "متوقفة"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ═══════════════════ THUMBNAIL GRID OVERVIEW MODAL ═══════════════════ */}
      {showOverviewModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-md flex flex-col p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-lg font-black text-white">نظرة عامة على الشرائح ({slides.length})</h2>
              <p className="text-xs text-slate-400">اضغط على أي شريحة للانتقال الفوري إليها</p>
            </div>
            <button
              type="button"
              onClick={() => setShowOverviewModal(false)}
              className="h-10 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold flex items-center gap-2"
            >
              <X className="w-4 h-4" />
              إغلاق
            </button>
          </div>
          <div className="flex-1 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 pb-8">
            {slides.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  goToSlide(idx);
                  setShowOverviewModal(false);
                }}
                className={`text-right rounded-2xl p-2 border transition bg-[#131C31] ${
                  idx === currentIdx ? "border-blue-500 ring-2 ring-blue-500/40" : "border-slate-700 hover:border-sky-400"
                }`}
              >
                <div className="aspect-[16/9] rounded-xl overflow-hidden bg-white pointer-events-none mb-2">
                  <SlideRenderer slide={s} tokens={slideTokens} slideIndex={idx} totalSlides={slides.length} compactThumbnail />
                </div>
                <div className="flex items-center justify-between gap-2 px-1">
                  <span className="text-xs font-extrabold text-white truncate">{s.title}</span>
                  <span className="text-[10px] font-mono text-sky-400 shrink-0">#{idx + 1}</span>
                </div>
                <div className="text-[10px] text-slate-400 px-1 mt-0.5">{LAYOUT_FAMILY_LABELS[s.layout]}</div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
