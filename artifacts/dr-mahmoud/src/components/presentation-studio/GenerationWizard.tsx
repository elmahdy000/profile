import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BookOpen,
  Check,
  CheckCircle2,
  ClipboardList,
  FileSpreadsheet,
  FileText,
  Globe,
  Image as ImageIcon,
  Layers,
  Loader2,
  Lock,
  Palette,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlock,
  Upload,
  Wand2,
  X,
} from "lucide-react";
import { DESIGN_SYSTEM_PRESETS } from "./design-systems";
import {
  LAYOUT_FAMILY_LABELS,
  type BrandKitRecord,
  type BrandTokens,
  type ContentMode,
  type DesignDirection,
  type GenerationConfig,
  type OutlineItem,
  type PresentationDeckRecord,
  type SlideLayoutFamily,
} from "./types";

interface CurriculumStage {
  stage: string;
  units: Array<{
    unit: string;
    lessons: Array<{
      lesson: string;
      hasExplanation: boolean;
      mcqCount: number;
      tfCount: number;
      essayCount: number;
      assessmentCount?: number;
      assessmentMcqCount?: number;
      assessmentEssayCount?: number;
    }>;
  }>;
}

interface CurriculumQuiz {
  id: number;
  title: string;
  stage?: string | null;
  unit?: string | null;
  lesson?: string | null;
  isPublished?: boolean;
  questionsCount: number;
}

interface ExtractedSourceChip {
  sourceName: string;
  sourceType: string;
  text: string;
  charCount: number;
  pagesCount: number;
  hasImage?: boolean;
  imageBase64?: string;
  mimeType?: string;
}

interface JobStatus {
  id: string;
  status: "queued" | "running" | "completed" | "failed" | "cancelled";
  current_stage: string;
  progress: number;
  deck_id?: number | null;
  error?: string | null;
  stages_log?: Array<{ agent: string; label: string; status: string; detail?: string }>;
  token_usage?: { promptTokens?: number; completionTokens?: number; totalTokens?: number };
}

interface GenerationWizardProps {
  brandKits: BrandKitRecord[];
  onBrandKitsChanged: () => void;
  onCancel: () => void;
  onDeckReady: (deck: PresentationDeckRecord) => void;
}

const DEFAULT_CONFIG: GenerationConfig = {
  purpose: "شرح تفاعلي ومراجعة نهائية للطلاب",
  audience: "طلاب المرحلة الثانوية",
  educationalLevel: "الثانوية العامة",
  language: "ar",
  slideCount: "auto",
  detailLevel: "balanced",
  durationMinutes: 45,
  designDirection: "modern_educational",
  brandKitId: null,
  aspectRatio: "16:9",
  animationLevel: "subtle",
  includeDiagrams: true,
  includeSpeakerNotes: true,
  contentMode: "strict",
  includeExplanation: true,
  includeDefinitions: true,
  includeMcq: true,
  includeTrueFalse: true,
  includeEssay: true,
  maxQuestions: 30,
  mcqLimit: 10,
  tfLimit: 8,
  essayLimit: 10,
  questionSource: "all",
  assessmentCategory: "all",
  questionTimerSeconds: 0,
};

export const GenerationWizard: React.FC<GenerationWizardProps> = ({
  brandKits,
  onBrandKitsChanged,
  onCancel,
  onDeckReady,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [sourceTab, setSourceTab] = useState<"curriculum" | "quiz" | "external">("curriculum");

  // Platform Curriculum Data
  const [loadingSources, setLoadingSources] = useState(true);
  const [stages, setStages] = useState<CurriculumStage[]>([]);
  const [quizzes, setQuizzes] = useState<CurriculumQuiz[]>([]);
  const [selectedStage, setSelectedStage] = useState<string>("");
  const [selectedUnit, setSelectedUnit] = useState<string>("");
  const [selectedLessons, setSelectedLessons] = useState<string[]>([]);
  const [selectedQuizId, setSelectedQuizId] = useState<number | null>(null);

  // External Multi-Source State
  const [prompt, setPrompt] = useState("");
  const [rawText, setRawText] = useState("");
  const [urlsText, setUrlsText] = useState("");
  const [extractedSources, setExtractedSources] = useState<ExtractedSourceChip[]>([]);
  const [extractingFiles, setExtractingFiles] = useState(false);

  // Generation Config
  const [config, setConfig] = useState<GenerationConfig>(DEFAULT_CONFIG);

  // Brand Kit Extractor State
  const [extractingBrand, setExtractingBrand] = useState(false);
  const [brandConfidenceNote, setBrandConfidenceNote] = useState<string | null>(null);
  const [editingKit, setEditingKit] = useState<BrandKitRecord | null>(null);

  // Outline & Multi-Agent Generation State
  const [loadingOutline, setLoadingOutline] = useState(false);
  const [outlineTitle, setOutlineTitle] = useState("");
  const [coverageNotes, setCoverageNotes] = useState("");
  const [outline, setOutline] = useState<OutlineItem[]>([]);
  const [generating, setGenerating] = useState(false);
  const [activeJob, setActiveJob] = useState<JobStatus | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const pollRef = useRef<number | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await fetch("/api/admin/presentation-studio/curriculum-sources", { credentials: "include" });
        if (!res.ok) throw new Error("تعذر تحميل مصادر المنهج من المنصة");
        const data = await res.json();
        if (!alive) return;
        const stList: CurriculumStage[] = data.stages || [];
        setStages(stList);
        setQuizzes(data.quizzes || []);
        if (stList.length > 0) {
          setSelectedStage(stList[0].stage);
          if (stList[0].units.length > 0) {
            setSelectedUnit(stList[0].units[0].unit);
            if (stList[0].units[0].lessons.length > 0) {
              setSelectedLessons([stList[0].units[0].lessons[0].lesson]);
            }
          }
        }
      } catch (err) {
        if (alive) setErrorMsg((err as Error).message);
      } finally {
        if (alive) setLoadingSources(false);
      }
    })();
    return () => {
      alive = false;
      if (pollRef.current) window.clearInterval(pollRef.current);
    };
  }, []);

  const currentStageObj = useMemo(() => stages.find((s) => s.stage === selectedStage), [stages, selectedStage]);
  const currentUnitObj = useMemo(
    () => currentStageObj?.units.find((u) => u.unit === selectedUnit),
    [currentStageObj, selectedUnit],
  );

  const toggleLesson = (lessonName: string) => {
    setSelectedLessons((prev) =>
      prev.includes(lessonName) ? prev.filter((l) => l !== lessonName) : [...prev, lessonName],
    );
  };

  const handleUploadExternalFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setExtractingFiles(true);
    setErrorMsg(null);
    try {
      const fd = new FormData();
      Array.from(fileList).forEach((f) => fd.append("files", f));
      const res = await fetch("/api/admin/presentation-studio/extract-sources", {
        method: "POST",
        credentials: "include",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "فشل استخراج الملفات");
      setExtractedSources((prev) => [...prev, ...(data.sources || [])]);
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setExtractingFiles(false);
    }
  };

  const handleExtractUrlsAndText = async () => {
    if (!urlsText.trim() && !rawText.trim()) return;
    setExtractingFiles(true);
    setErrorMsg(null);
    try {
      const fd = new FormData();
      if (rawText.trim()) fd.append("rawText", rawText.trim());
      if (urlsText.trim()) fd.append("urls", urlsText.trim());
      const res = await fetch("/api/admin/presentation-studio/extract-sources", {
        method: "POST",
        credentials: "include",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "فشل استخراج الروابط");
      setExtractedSources((prev) => [...prev, ...(data.sources || [])]);
      setRawText("");
      setUrlsText("");
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setExtractingFiles(false);
    }
  };

  const handleExtractBrandReference = async (file: File | null) => {
    if (!file) return;
    setExtractingBrand(true);
    setBrandConfidenceNote(null);
    setErrorMsg(null);
    try {
      const fd = new FormData();
      fd.append("reference", file);
      const res = await fetch("/api/admin/presentation-studio/brand-kits/extract", {
        method: "POST",
        credentials: "include",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "فشل تحليل المرجع البصري");
      setBrandConfidenceNote(data.confidenceNote || "تم استخراج الهوية البصرية بنجاح.");
      onBrandKitsChanged();
      if (data.brandKit) {
        setConfig((c) => ({ ...c, brandKitId: data.brandKit.id }));
        setEditingKit(data.brandKit);
      }
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setExtractingBrand(false);
    }
  };

  const handleSaveEditedKit = async () => {
    if (!editingKit) return;
    try {
      const res = await fetch(`/api/admin/presentation-studio/brand-kits/${editingKit.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          name: editingKit.name,
          locked: editingKit.locked,
          tokens: editingKit.tokens,
        }),
      });
      if (res.ok) {
        onBrandKitsChanged();
        setEditingKit(null);
      }
    } catch {
      setErrorMsg("تعذر حفظ تعديلات الهوية البصرية");
    }
  };

  const handleUploadBrandLogo = (file: File | null) => {
    if (!file || !editingKit) return;
    if (file.size > 400 * 1024) {
      setErrorMsg("حجم الشعار يجب أن يكون أقل من 400KB (PNG/WEBP/SVG)");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      setEditingKit((prev) =>
        prev ? { ...prev, tokens: { ...prev.tokens, logoDataUrl: dataUrl } } : null,
      );
    };
    reader.readAsDataURL(file);
  };

  const buildPayload = () => {
    // Allow combining Platform Curriculum / Quiz WITH external uploaded files & prompt simultaneously!
    const curriculum =
      selectedQuizId && sourceTab === "quiz"
        ? { quizId: selectedQuizId }
        : selectedLessons.length > 0 && selectedStage
          ? { stage: selectedStage, unit: selectedUnit || undefined, lessons: selectedLessons }
          : sourceTab === "curriculum" && selectedStage
            ? { stage: selectedStage, unit: selectedUnit || undefined, lessons: selectedLessons }
            : selectedQuizId
              ? { quizId: selectedQuizId }
              : undefined;

    return {
      config,
      curriculum,
      sources: extractedSources,
      prompt: prompt.trim(),
    };
  };

  const hasValidSource =
    selectedLessons.length > 0 ||
    (sourceTab === "curriculum" && Boolean(selectedStage)) ||
    Boolean(selectedQuizId) ||
    extractedSources.length > 0 ||
    prompt.trim().length >= 5;

  const startPollingJob = (jobId: string) => {
    if (pollRef.current) window.clearInterval(pollRef.current);
    pollRef.current = window.setInterval(async () => {
      try {
        const jRes = await fetch(`/api/admin/presentation-studio/jobs/${jobId}`, { credentials: "include" });
        if (!jRes.ok) return;
        const jData = await jRes.json();
        const job: JobStatus = jData.job;
        setActiveJob(job);

        if (job.status === "completed" && job.deck_id) {
          if (pollRef.current) window.clearInterval(pollRef.current);
          const dRes = await fetch(`/api/admin/presentation-studio/decks/${job.deck_id}`, { credentials: "include" });
          if (dRes.ok) {
            const dData = await dRes.json();
            setGenerating(false);
            onDeckReady(dData.deck);
          }
        } else if (job.status === "failed" || job.status === "cancelled") {
          if (pollRef.current) window.clearInterval(pollRef.current);
          setGenerating(false);
          if (job.error) setErrorMsg(job.error);
        }
      } catch {
        // retry next tick
      }
    }, 1300);
  };

  const handleResumeJob = async () => {
    if (!activeJob) return;
    setErrorMsg(null);
    setGenerating(true);
    try {
      const res = await fetch(`/api/admin/presentation-studio/jobs/${activeJob.id}/resume`, {
        method: "POST",
        credentials: "include",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "تعذر استئناف المهمة");
      setActiveJob((prev) =>
        prev ? { ...prev, status: "running", current_stage: "جاري استئناف التوليد من آخر نقطة حفظ..." } : null,
      );
      startPollingJob(activeJob.id);
    } catch (err) {
      setGenerating(false);
      setErrorMsg((err as Error).message);
    }
  };

  const handleBuildOutline = async () => {
    setErrorMsg(null);
    setLoadingOutline(true);
    try {
      const res = await fetch("/api/admin/presentation-studio/outline", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(buildPayload()),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "تعذر إنشاء المخطط");
      setOutlineTitle(data.title || "عرض تفاعلي جديد");
      setCoverageNotes(data.coverageNotes || "");
      setOutline(Array.isArray(data.outline) ? data.outline : []);
      setStep(3);
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setLoadingOutline(false);
    }
  };

  const handleGenerateDeck = async (useApprovedOutline: boolean) => {
    setErrorMsg(null);
    setGenerating(true);
    setActiveJob(null);
    try {
      const payload = {
        ...buildPayload(),
        outline: useApprovedOutline && outline.length > 0 ? outline : undefined,
      };
      const res = await fetch("/api/admin/presentation-studio/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "فشل بدء التوليد");

      if (data.instant && data.deck) {
        setGenerating(false);
        onDeckReady(data.deck);
        return;
      }

      // Poll async Multi-Agent AI job
      const jobId = data.jobId as string;
      setActiveJob({
        id: jobId,
        status: "running",
        current_stage: "جاري تشغيل وكلاء الذكاء الاصطناعي...",
        progress: 10,
        stages_log: [],
      });
      startPollingJob(jobId);
    } catch (err) {
      setGenerating(false);
      setErrorMsg((err as Error).message);
    }
  };

  const handleCancelJob = async () => {
    if (!activeJob) return;
    try {
      await fetch(`/api/admin/presentation-studio/jobs/${activeJob.id}/cancel`, {
        method: "POST",
        credentials: "include",
      });
      if (pollRef.current) window.clearInterval(pollRef.current);
      setGenerating(false);
      setActiveJob(null);
    } catch {
      // ignore
    }
  };

  const moveOutline = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= outline.length) return;
    const copy = [...outline];
    [copy[idx], copy[target]] = [copy[target], copy[idx]];
    setOutline(copy);
  };

  return (
    <div dir="rtl" className="min-h-screen bg-[#0B1120] text-slate-100 flex flex-col">
      {/* Header */}
      <header className="h-16 border-b border-slate-800 bg-[#0F172A]/95 backdrop-blur px-4 sm:px-8 flex items-center justify-between sticky top-0 z-30">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="h-9 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold flex items-center gap-1.5 border border-slate-700"
          >
            <ArrowRight className="w-4 h-4" />
            <span>العودة للاستوديو</span>
          </button>
          <div>
            <h1 className="text-sm sm:text-base font-black text-white flex items-center gap-2">
              <Wand2 className="w-4 h-4 text-sky-400" />
              معالج إنشاء العروض التفاعلية (AI Presentation Wizard)
            </h1>
            <p className="text-[11px] text-slate-400">
              منهج المنصة الحرفي 100% أو استيراد PDF / Word / PPTX / Excel / صور / روابط مع وكلاء ذكاء اصطناعي متخصصين
            </p>
          </div>
        </div>

        {/* Stepper */}
        <div className="hidden md:flex items-center gap-2">
          {[
            { num: 1, label: "1. المصادر والمحتوى" },
            { num: 2, label: "2. التصميم والهوية" },
            { num: 3, label: "3. المخطط والتوليد" },
          ].map((s) => (
            <button
              key={s.num}
              type="button"
              onClick={() => {
                if (s.num < step) setStep(s.num as 1 | 2 | 3);
              }}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold border transition ${
                step === s.num
                  ? "bg-blue-600 border-blue-500 text-white shadow-lg shadow-blue-600/30"
                  : step > s.num
                    ? "bg-emerald-600/20 border-emerald-500/40 text-emerald-300"
                    : "bg-slate-900 border-slate-800 text-slate-500"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {errorMsg && (
          <div className="p-4 rounded-2xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-sm font-bold flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <AlertCircle className="w-5 h-5 text-rose-400 shrink-0" />
              <span>{errorMsg}</span>
            </div>
            <div className="flex items-center gap-2">
              {activeJob && (activeJob.status === "failed" || activeJob.status === "cancelled") && (
                <button
                  type="button"
                  onClick={() => void handleResumeJob()}
                  className="px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-extrabold"
                >
                  استئناف من آخر نقطة حفظ
                </button>
              )}
              <button type="button" onClick={() => setErrorMsg(null)} className="text-rose-300 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* ════════════════ STEP 1: SOURCES ════════════════ */}
        {step === 1 && (
          <div className="space-y-6">
            {/* Source Type Tabs */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                {
                  id: "curriculum",
                  title: "منهج المنصة وبنك الأسئلة",
                  desc: "دروسك المرفوعة + أسئلة الاختياري وصح/خطأ والمقالي (التزام حرفي 100%)",
                  icon: BookOpen,
                },
                {
                  id: "quiz",
                  title: "مراجعة امتحان منشور",
                  desc: "حوّل أي امتحان منشور على المنصة لعرض تفاعلي سؤال بسؤال مع الشرح",
                  icon: ClipboardList,
                },
                {
                  id: "external",
                  title: "ملفات ومصادر متعددة",
                  desc: "PDF, Word, PowerPoint, Excel, CSV, JSON, Markdown, صور, روابط, نص",
                  icon: Upload,
                },
              ].map((t) => {
                const Icon = t.icon;
                const active = sourceTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSourceTab(t.id as "curriculum" | "quiz" | "external")}
                    className={`p-4 rounded-2xl text-right border transition flex flex-col gap-2 ${
                      active
                        ? "bg-blue-600/15 border-blue-500 ring-2 ring-blue-500/30"
                        : "bg-[#131C31] border-slate-800 hover:border-slate-600"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <Icon className={`w-5 h-5 ${active ? "text-sky-400" : "text-slate-400"}`} />
                      {active && (
                        <span className="px-2 py-0.5 rounded-full bg-blue-600 text-[10px] font-extrabold text-white">
                          محدد
                        </span>
                      )}
                    </div>
                    <div className="text-sm font-black text-white">{t.title}</div>
                    <div className="text-xs text-slate-400 leading-relaxed">{t.desc}</div>
                  </button>
                );
              })}
            </div>

            {/* Tab 1: Platform Curriculum */}
            {sourceTab === "curriculum" && (
              <div className="rounded-2xl bg-[#131C31] border border-slate-800 p-5 space-y-5">
                {loadingSources ? (
                  <div className="py-12 flex items-center justify-center gap-3 text-slate-400">
                    <Loader2 className="w-5 h-5 animate-spin text-sky-400" />
                    <span className="text-sm font-bold">جاري تحميل دروس وبنوك أسئلة المنصة...</span>
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-extrabold text-slate-300 mb-2">المرحلة / القسم</label>
                        <select
                          value={selectedStage}
                          onChange={(e) => {
                            const st = e.target.value;
                            setSelectedStage(st);
                            const found = stages.find((s) => s.stage === st);
                            const firstU = found?.units[0]?.unit || "";
                            setSelectedUnit(firstU);
                            setSelectedLessons(
                              found?.units[0]?.lessons[0] ? [found.units[0].lessons[0].lesson] : [],
                            );
                          }}
                          className="w-full h-11 px-3 rounded-xl bg-slate-900 border border-slate-700 text-sm font-bold text-white outline-none focus:border-blue-500"
                        >
                          {stages.map((s) => (
                            <option key={s.stage} value={s.stage}>
                              {s.stage}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-extrabold text-slate-300 mb-2">الوحدة</label>
                        <select
                          value={selectedUnit}
                          onChange={(e) => {
                            const u = e.target.value;
                            setSelectedUnit(u);
                            const uObj = currentStageObj?.units.find((x) => x.unit === u);
                            setSelectedLessons(uObj?.lessons[0] ? [uObj.lessons[0].lesson] : []);
                          }}
                          className="w-full h-11 px-3 rounded-xl bg-slate-900 border border-slate-700 text-sm font-bold text-white outline-none focus:border-blue-500"
                        >
                          {(currentStageObj?.units || []).map((u) => (
                            <option key={u.unit} value={u.unit}>
                              {u.unit}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Multi-Lesson Checkboxes */}
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-extrabold text-slate-300">
                          اختر درساً واحداً أو عدة دروس ({selectedLessons.length} محدد)
                        </label>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedLessons((currentUnitObj?.lessons || []).map((l) => l.lesson))
                            }
                            className="text-xs font-bold text-sky-400 hover:underline"
                          >
                            تحديد كل دروس الوحدة
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedLessons([])}
                            className="text-xs font-bold text-slate-400 hover:underline"
                          >
                            إلغاء التحديد
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-72 overflow-y-auto pr-1">
                        {(currentUnitObj?.lessons || []).map((l) => {
                          const checked = selectedLessons.includes(l.lesson);
                          return (
                            <button
                              key={l.lesson}
                              type="button"
                              onClick={() => toggleLesson(l.lesson)}
                              className={`p-3 rounded-xl border text-right transition flex items-start justify-between gap-2 ${
                                checked
                                  ? "bg-blue-600/20 border-blue-500 text-white"
                                  : "bg-slate-900/70 border-slate-800 text-slate-300 hover:border-slate-600"
                              }`}
                            >
                              <div className="space-y-1.5">
                                <div className="text-xs font-extrabold leading-snug">{l.lesson}</div>
                                <div className="flex flex-wrap gap-1.5 text-[10px] font-bold">
                                  {l.hasExplanation && (
                                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300">
                                      شرح منهجي
                                    </span>
                                  )}
                                  {(l.assessmentCount || 0) > 0 && (
                                    <span className="px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/30">
                                      {l.assessmentCount} تقييم وزاري
                                    </span>
                                  )}
                                  {l.mcqCount > 0 && (
                                    <span className="px-2 py-0.5 rounded-full bg-blue-500/20 text-sky-300">
                                      {l.mcqCount} اختياري
                                    </span>
                                  )}
                                  {l.tfCount > 0 && (
                                    <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300">
                                      {l.tfCount} صح/خطأ
                                    </span>
                                  )}
                                  {l.essayCount > 0 && (
                                    <span className="px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300">
                                      {l.essayCount} مقالي
                                    </span>
                                  )}
                                </div>
                              </div>
                              <span
                                className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 mt-0.5 ${
                                  checked ? "bg-blue-600 border-blue-500 text-white" : "border-slate-600"
                                }`}
                              >
                                {checked && <Check className="w-3.5 h-3.5" />}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Tab 2: Published Quizzes */}
            {sourceTab === "quiz" && (
              <div className="rounded-2xl bg-[#131C31] border border-slate-800 p-5 space-y-3">
                <div className="text-xs font-extrabold text-slate-300">
                  اختر امتحاناً منشوراً لعرض أسئلته وإجاباته النموذجية بشكل تفاعلي للطلاب
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-80 overflow-y-auto">
                  {quizzes.map((q) => (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => setSelectedQuizId(q.id)}
                      className={`p-3.5 rounded-xl border text-right transition flex items-center justify-between gap-3 ${
                        selectedQuizId === q.id
                          ? "bg-blue-600/20 border-blue-500 text-white"
                          : "bg-slate-900/70 border-slate-800 text-slate-300 hover:border-slate-600"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold truncate">{q.title}</div>
                        <div className="text-[11px] text-slate-400 mt-1">
                          {q.stage || ""} {q.unit ? `· ${q.unit}` : ""} · {q.questionsCount} سؤال
                        </div>
                      </div>
                      <span className="px-2.5 py-1 rounded-lg bg-slate-800 text-[11px] font-mono text-sky-400 shrink-0">
                        #{q.id}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Tab 3: Multi-File, URLs, Prompt & Lecture Notes */}
            {sourceTab === "external" && (
              <div className="rounded-2xl bg-[#131C31] border border-slate-800 p-5 space-y-5">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  {/* File Dropzone */}
                  <div className="space-y-3">
                    <label className="block text-xs font-extrabold text-slate-200">
                      رفع ملفات متعددة (PDF, DOCX, PPTX, XLSX, CSV, JSON, MD, صور)
                    </label>
                    <label className="flex flex-col items-center justify-center gap-2 p-6 rounded-2xl border-2 border-dashed border-slate-700 hover:border-sky-500 bg-slate-900/60 cursor-pointer transition">
                      {extractingFiles ? (
                        <Loader2 className="w-7 h-7 text-sky-400 animate-spin" />
                      ) : (
                        <Upload className="w-7 h-7 text-sky-400" />
                      )}
                      <span className="text-xs font-extrabold text-white">
                        اضغط لاختيار ملف أو عدة ملفات معاً
                      </span>
                      <span className="text-[11px] text-slate-400">
                        يدعم حتى 10 ملفات (25MB للملف) — يتم استخراج النصوص والصفحات تلقائياً
                      </span>
                      <input
                        type="file"
                        multiple
                        accept=".pdf,.docx,.pptx,.xlsx,.csv,.json,.md,.txt,.png,.jpg,.jpeg,.webp"
                        className="hidden"
                        onChange={(e) => void handleUploadExternalFiles(e.target.files)}
                      />
                    </label>

                    {/* URLs + Lecture Notes */}
                    <div className="space-y-2">
                      <label className="block text-xs font-bold text-slate-300 flex items-center gap-1.5">
                        <Globe className="w-3.5 h-3.5 text-sky-400" />
                        روابط مواقع (رابط في كل سطر)
                      </label>
                      <textarea
                        rows={2}
                        value={urlsText}
                        onChange={(e) => setUrlsText(e.target.value)}
                        placeholder="https://..."
                        className="w-full p-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white outline-none focus:border-blue-500"
                      />
                    </div>
                  </div>

                  {/* Prompt & Raw Lecture Notes */}
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-extrabold text-slate-200 mb-1.5">
                        وصف العرض المطلوب (Prompt)
                      </label>
                      <textarea
                        rows={3}
                        value={prompt}
                        onChange={(e) => setPrompt(e.target.value)}
                        placeholder="مثال: أنشئ عرضاً تعليمياً تفاعلياً حول تطبيقات الويب والمعمارية ثلاثية الطبقات مع أسئلة مراجعة..."
                        className="w-full p-3 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white outline-none focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-extrabold text-slate-200 mb-1.5">
                        لصق نص محاضرة / بنك أسئلة / ملخص مباشر
                      </label>
                      <textarea
                        rows={4}
                        value={rawText}
                        onChange={(e) => setRawText(e.target.value)}
                        placeholder="الصق هنا نص الدرس أو الأسئلة المراد تحويلها لشرائح..."
                        className="w-full p-3 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white outline-none focus:border-blue-500"
                      />
                    </div>
                    {(rawText.trim() || urlsText.trim()) && (
                      <button
                        type="button"
                        onClick={handleExtractUrlsAndText}
                        disabled={extractingFiles}
                        className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-extrabold flex items-center gap-2"
                      >
                        <Plus className="w-4 h-4" />
                        إضافة النص/الروابط إلى قائمة المصادر
                      </button>
                    )}
                  </div>
                </div>

                {/* Extracted Sources Chips */}
                {extractedSources.length > 0 && (
                  <div className="pt-3 border-t border-slate-800 space-y-2">
                    <div className="text-xs font-extrabold text-emerald-400">
                      المصادر المستخرجة والجاهزة ({extractedSources.length})
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {extractedSources.map((src, idx) => (
                        <div
                          key={`${src.sourceName}-${idx}`}
                          className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 flex items-center gap-2.5 text-xs"
                        >
                          {src.hasImage ? (
                            <ImageIcon className="w-4 h-4 text-amber-400" />
                          ) : src.sourceType === "xlsx" || src.sourceType === "csv" ? (
                            <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
                          ) : (
                            <FileText className="w-4 h-4 text-sky-400" />
                          )}
                          <div>
                            <div className="font-bold text-white">{src.sourceName}</div>
                            <div className="text-[10px] text-slate-400">
                              {src.charCount.toLocaleString()} حرف {src.pagesCount > 0 ? `· ${src.pagesCount} صفحة` : ""}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setExtractedSources((prev) => prev.filter((_, i) => i !== idx))}
                            className="text-slate-400 hover:text-rose-400"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Combined Multi-Source Summary + Next Step Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl bg-[#131C31] border border-slate-800">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-extrabold text-slate-400">المصادر المدمجة:</span>
                {selectedLessons.length > 0 && (
                  <span className="px-2.5 py-1 rounded-full bg-blue-600/20 border border-blue-500/40 text-sky-300 font-bold">
                    {selectedLessons.length} درس من المنهج
                  </span>
                )}
                {selectedQuizId && (
                  <span className="px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-300 font-bold">
                    امتحان #{selectedQuizId}
                  </span>
                )}
                {extractedSources.length > 0 && (
                  <span className="px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 font-bold">
                    {extractedSources.length} ملف/رابط خارجي
                  </span>
                )}
                {prompt.trim().length >= 5 && (
                  <span className="px-2.5 py-1 rounded-full bg-purple-500/20 border border-purple-400/40 text-purple-300 font-bold">
                    وصف مخصص (Prompt)
                  </span>
                )}
              </div>
              <button
                type="button"
                disabled={!hasValidSource}
                onClick={() => setStep(2)}
                className="h-11 px-6 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-sm font-black flex items-center gap-2 shadow-lg shadow-blue-600/30 transition"
              >
                <span>التالي: إعدادات المحتوى والتصميم</span>
                <ArrowLeft className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* ════════════════ STEP 2: CONTENT MODE, OPTIONS, 16 DESIGN STYLES & BRAND KIT ════════════════ */}
        {step === 2 && (
          <div className="space-y-6">
            {/* 3 Primary Content Modes */}
            <div className="rounded-2xl bg-[#131C31] border border-slate-800 p-5 space-y-3">
              <div className="text-sm font-black text-white flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                وضع الالتزام بالمصدر (Content Mode)
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {(
                  [
                    {
                      id: "strict",
                      title: "الالتزام الحرفي بالمصدر (Strict Source)",
                      desc: "يحافظ على محتوى المنهج والأسئلة 100% بدون أي إضافات أو حذف أو تغيير في المعنى مع حفظ المرجع.",
                      badge: "موصى به للمنهج",
                    },
                    {
                      id: "enhanced",
                      title: "الوضع المحسّن (Enhanced Content)",
                      desc: "يحسّن التنظيم والشرح والأمثلة والتواصل البصري مع تمييز أي محتوى مضاف بوضوح.",
                      badge: "تنظيمي ذكي",
                    },
                    {
                      id: "research",
                      title: "وضع البحث والتوسّع (Research Mode)",
                      desc: "يثري العرض بتحليلات ومقارنات ومراجع علمية منظمة مع تضمين الاستشهادات.",
                      badge: "متقدم",
                    },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setConfig((c) => ({ ...c, contentMode: m.id as ContentMode }))}
                    className={`p-4 rounded-xl border text-right transition space-y-1.5 ${
                      config.contentMode === m.id
                        ? "bg-blue-600/20 border-blue-500 ring-2 ring-blue-500/30"
                        : "bg-slate-900/70 border-slate-800 hover:border-slate-600"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-black text-white">{m.title}</span>
                      <span className="px-2 py-0.5 rounded-full bg-slate-800 text-[10px] font-bold text-sky-300 shrink-0">
                        {m.badge}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 leading-relaxed">{m.desc}</p>
                  </button>
                ))}
              </div>
            </div>

            {/* Educational & Presentation Controls */}
            <div className="rounded-2xl bg-[#131C31] border border-slate-800 p-5 space-y-4">
              <div className="text-sm font-black text-white flex items-center gap-2">
                <Layers className="w-4 h-4 text-sky-400" />
                إعدادات العرض والأسئلة التفاعلية
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-400 mb-1">اللغة</label>
                  <select
                    value={config.language}
                    onChange={(e) => setConfig((c) => ({ ...c, language: e.target.value as "ar" | "en" | "bilingual" }))}
                    className="w-full h-10 px-3 rounded-xl bg-slate-900 border border-slate-700 text-xs font-bold text-white"
                  >
                    <option value="ar">العربية (RTL)</option>
                    <option value="en">English (LTR)</option>
                    <option value="bilingual">ثنائي اللغة (عربي + إنجليزي)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-400 mb-1">مستوى التفاصيل</label>
                  <select
                    value={config.detailLevel}
                    onChange={(e) =>
                      setConfig((c) => ({ ...c, detailLevel: e.target.value as "concise" | "balanced" | "detailed" }))
                    }
                    className="w-full h-10 px-3 rounded-xl bg-slate-900 border border-slate-700 text-xs font-bold text-white"
                  >
                    <option value="concise">مختصر للمراجعة السريعة</option>
                    <option value="balanced">متوازن (مثالي للشرح)</option>
                    <option value="detailed">مفصّل وشامل</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-400 mb-1">نسبة الأبعاد</label>
                  <select
                    value={config.aspectRatio}
                    onChange={(e) => setConfig((c) => ({ ...c, aspectRatio: e.target.value as "16:9" | "4:3" }))}
                    className="w-full h-10 px-3 rounded-xl bg-slate-900 border border-slate-700 text-xs font-bold text-white"
                  >
                    <option value="16:9">16:9 شاشات وسبورات حديثة</option>
                    <option value="4:3">4:3 بروجيكتور كلاسيكي</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-400 mb-1">الحد الأقصى للأسئلة</label>
                  <input
                    type="number"
                    min={0}
                    max={150}
                    value={config.maxQuestions}
                    onChange={(e) => setConfig((c) => ({ ...c, maxQuestions: Math.max(0, Number(e.target.value) || 0) }))}
                    className="w-full h-10 px-3 rounded-xl bg-slate-900 border border-slate-700 text-xs font-bold text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-400 mb-1">الهدف من العرض</label>
                  <input
                    type="text"
                    value={config.purpose}
                    onChange={(e) => setConfig((c) => ({ ...c, purpose: e.target.value }))}
                    className="w-full h-10 px-3 rounded-xl bg-slate-900 border border-slate-700 text-xs font-bold text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-400 mb-1">الجمهور والمرحلة</label>
                  <input
                    type="text"
                    value={config.audience}
                    onChange={(e) => setConfig((c) => ({ ...c, audience: e.target.value, educationalLevel: e.target.value }))}
                    className="w-full h-10 px-3 rounded-xl bg-slate-900 border border-slate-700 text-xs font-bold text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-400 mb-1">عدد الشرائح (اتركه تلقائي)</label>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setConfig((c) => ({ ...c, slideCount: "auto" }))}
                      className={`px-2.5 h-10 rounded-xl text-xs font-bold border ${
                        config.slideCount === "auto"
                          ? "bg-blue-600/20 border-blue-500 text-white"
                          : "bg-slate-900 border-slate-700 text-slate-400"
                      }`}
                    >
                      تلقائي
                    </button>
                    <input
                      type="number"
                      min={3}
                      max={120}
                      placeholder="يدوي"
                      value={config.slideCount === "auto" ? "" : config.slideCount}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setConfig((c) => ({ ...c, slideCount: v >= 3 ? v : "auto" }));
                      }}
                      className="flex-1 min-w-0 h-10 px-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs font-bold text-white"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-400 mb-1">مدة العرض (دقيقة) & حركات الشرائح</label>
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      min={5}
                      max={180}
                      value={config.durationMinutes}
                      onChange={(e) => setConfig((c) => ({ ...c, durationMinutes: Math.max(5, Number(e.target.value) || 45) }))}
                      className="w-16 h-10 px-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-bold text-white font-mono"
                      title="مدة الحصة بالدقائق"
                    />
                    <select
                      value={config.animationLevel}
                      onChange={(e) =>
                        setConfig((c) => ({ ...c, animationLevel: e.target.value as "none" | "subtle" | "dynamic" }))
                      }
                      className="flex-1 min-w-0 h-10 px-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-bold text-white"
                    >
                      <option value="none">بدون حركة</option>
                      <option value="subtle">حركة ناعمة</option>
                      <option value="dynamic">حركة ديناميكية</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-400 mb-1">مؤقت السؤال التلقائي (ثانية)</label>
                  <input
                    type="number"
                    min={0}
                    max={300}
                    value={config.questionTimerSeconds}
                    onChange={(e) =>
                      setConfig((c) => ({ ...c, questionTimerSeconds: Math.max(0, Number(e.target.value) || 0) }))
                    }
                    placeholder="0 = بدون مؤقت"
                    className="w-full h-10 px-3 rounded-xl bg-slate-900 border border-slate-700 text-xs font-bold text-white"
                  />
                </div>
              </div>

              {/* Dedicated Per-Type Question Quotas & Official Assessments Filter */}
              <div className="p-4 rounded-2xl bg-slate-900/80 border border-blue-500/30 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-black text-sky-300">
                    توزيع أنواع الأسئلة وتقييمات الوزارة (اختياري + صح/خطأ + مقالي)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setConfig((c) => ({
                        ...c,
                        includeMcq: true,
                        includeTrueFalse: true,
                        includeEssay: true,
                        mcqLimit: 60,
                        tfLimit: 60,
                        essayLimit: 60,
                        maxQuestions: 180,
                      }))
                    }
                    className="px-2.5 py-1 rounded-lg bg-blue-600/25 hover:bg-blue-600/40 border border-blue-500/40 text-[11px] font-extrabold text-sky-200"
                  >
                    تضمين كل أسئلة الدرس (MCQ + صح/خطأ + مقالي)
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 mb-1">مصدر الأسئلة</label>
                    <select
                      value={config.questionSource || "all"}
                      onChange={(e) =>
                        setConfig((c) => ({
                          ...c,
                          questionSource: e.target.value as "all" | "assessments_only" | "bank_only",
                        }))
                      }
                      className="w-full h-9 px-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs font-bold text-white"
                    >
                      <option value="all">الكل (تقييمات الوزارة + البنك)</option>
                      <option value="assessments_only">تقييمات الوزارة المحلولة فقط</option>
                      <option value="bank_only">بنك أسئلة المنصة فقط</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 mb-1">تصنيف التقييم الوزاري</label>
                    <select
                      value={config.assessmentCategory || "all"}
                      onChange={(e) =>
                        setConfig((c) => ({
                          ...c,
                          assessmentCategory: e.target.value as "all" | "classwork" | "homework" | "weekly_assessment",
                        }))
                      }
                      className="w-full h-9 px-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs font-bold text-white"
                    >
                      <option value="all">كل التقييمات (صفي + واجب + أسبوعي)</option>
                      <option value="classwork">نشاط صفي (Classwork)</option>
                      <option value="homework">واجب منزلي (Homework)</option>
                      <option value="weekly_assessment">تقييم أسبوعي (نماذج A/B/C)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-sky-300 mb-1">عدد الاختياري (MCQ)</label>
                    <input
                      type="number"
                      min={0}
                      max={150}
                      value={config.mcqLimit ?? 10}
                      onChange={(e) => {
                        const v = Math.max(0, Number(e.target.value) || 0);
                        setConfig((c) => ({ ...c, mcqLimit: v, includeMcq: v > 0 }));
                      }}
                      className="w-full h-9 px-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs font-black text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-amber-300 mb-1">عدد صح وخطأ (T/F)</label>
                    <input
                      type="number"
                      min={0}
                      max={150}
                      value={config.tfLimit ?? 8}
                      onChange={(e) => {
                        const v = Math.max(0, Number(e.target.value) || 0);
                        setConfig((c) => ({ ...c, tfLimit: v, includeTrueFalse: v > 0 }));
                      }}
                      className="w-full h-9 px-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs font-black text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-purple-300 mb-1">عدد المقالي (Essay)</label>
                    <input
                      type="number"
                      min={0}
                      max={150}
                      value={config.essayLimit ?? 10}
                      onChange={(e) => {
                        const v = Math.max(0, Number(e.target.value) || 0);
                        setConfig((c) => ({ ...c, essayLimit: v, includeEssay: v > 0 }));
                      }}
                      className="w-full h-9 px-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs font-black text-white font-mono"
                    />
                  </div>
                </div>
              </div>

              {/* Educational & AI Agent Component Checkboxes */}
              <div className="flex flex-wrap gap-2.5 pt-1">
                {(
                  [
                    { key: "includeExplanation", label: "شرائح الشرح المنهجي" },
                    { key: "includeDefinitions", label: "التعريفات والمفاهيم" },
                    { key: "includeMcq", label: "أسئلة الاختياري (MCQ)" },
                    { key: "includeTrueFalse", label: "أسئلة صح وخطأ" },
                    { key: "includeEssay", label: "الأسئلة المقالية" },
                    { key: "includeDiagrams", label: "المخططات والرسوم البيانية" },
                    { key: "includeSpeakerNotes", label: "ملاحظات المعلم" },
                    { key: "generateImages", label: "توليد صور بالذكاء الاصطناعي (Image Agent)" },
                    ...(config.contentMode === "research"
                      ? [{ key: "enableWebResearch" as const, label: "بحث ويب موثق (Google Search Grounding)" }]
                      : []),
                  ] as const
                ).map((opt) => (
                  <label
                    key={opt.key}
                    className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-2 cursor-pointer transition ${
                      config[opt.key]
                        ? "bg-blue-600/20 border-blue-500 text-white"
                        : "bg-slate-900 border-slate-800 text-slate-400"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(config[opt.key])}
                      onChange={(e) => setConfig((c) => ({ ...c, [opt.key]: e.target.checked }))}
                      className="accent-blue-500"
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* 16 Visual Design Systems + Reference-Based Brand Kit */}
            <div className="rounded-2xl bg-[#131C31] border border-slate-800 p-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-black text-white flex items-center gap-2">
                    <Palette className="w-4 h-4 text-amber-400" />
                    الاتجاه البصري (16 نظام تصميم حقيقي) أو استخراج هوية من مرجع
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5">
                    كل نمط له نظام ألوان وخطوط وتكوين هندسي متكامل — أو ارفع صورة/PDF/PPTX لاستخراج Brand Kit تلقائياً
                  </p>
                </div>

                <label className="px-4 py-2 rounded-xl bg-gradient-to-l from-indigo-600 to-blue-600 hover:opacity-95 text-white text-xs font-extrabold flex items-center gap-2 cursor-pointer shadow-lg shadow-blue-600/25">
                  {extractingBrand ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  <span>استخراج هوية من صورة / PDF / PPTX</span>
                  <input
                    type="file"
                    accept=".png,.jpg,.jpeg,.webp,.pdf,.pptx"
                    className="hidden"
                    onChange={(e) => void handleExtractBrandReference(e.target.files?.[0] || null)}
                  />
                </label>
              </div>

              {brandConfidenceNote && (
                <div className="p-3 rounded-xl bg-emerald-950/50 border border-emerald-500/30 text-xs text-emerald-200 font-bold">
                  {brandConfidenceNote}
                </div>
              )}

              {/* Saved Brand Kits */}
              {brandKits.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-extrabold text-sky-400">الهويات البصرية المستخرجة (Brand Kits)</div>
                  <div className="flex flex-wrap gap-2.5">
                    {brandKits.map((bk) => {
                      const active = config.brandKitId === bk.id;
                      return (
                        <div
                          key={bk.id}
                          className={`p-2.5 rounded-xl border flex items-center gap-3 transition ${
                            active
                              ? "bg-blue-600/20 border-blue-500"
                              : "bg-slate-900/80 border-slate-800 hover:border-slate-600"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setConfig((c) => ({ ...c, brandKitId: active ? null : bk.id }))
                            }
                            className="flex items-center gap-2 text-right"
                          >
                            <div className="flex -space-x-1 space-x-reverse">
                              <span className="w-4 h-4 rounded-full border border-white/30" style={{ backgroundColor: bk.tokens.primaryColor }} />
                              <span className="w-4 h-4 rounded-full border border-white/30" style={{ backgroundColor: bk.tokens.secondaryColor }} />
                              <span className="w-4 h-4 rounded-full border border-white/30" style={{ backgroundColor: bk.tokens.accentColor }} />
                            </div>
                            <span className="text-xs font-extrabold text-white">{bk.name}</span>
                            {bk.locked && <Lock className="w-3 h-3 text-amber-400" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingKit(bk)}
                            className="px-2 py-0.5 rounded-md bg-slate-800 hover:bg-slate-700 text-[10px] font-bold text-slate-300"
                          >
                            تعديل
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Inline Brand Kit Token Editor */}
              {editingKit && (
                <div className="p-4 rounded-2xl bg-slate-900 border border-sky-500/40 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={editingKit.name}
                        onChange={(e) => setEditingKit({ ...editingKit, name: e.target.value })}
                        className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs font-extrabold text-white"
                      />
                      <button
                        type="button"
                        onClick={() => setEditingKit({ ...editingKit, locked: !editingKit.locked })}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 border ${
                          editingKit.locked
                            ? "bg-amber-500/20 border-amber-400 text-amber-300"
                            : "bg-slate-800 border-slate-700 text-slate-300"
                        }`}
                      >
                        {editingKit.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                        {editingKit.locked ? "مقفل ضد التعديل التلقائي" : "غير مقفل"}
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleSaveEditedKit}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-extrabold"
                      >
                        حفظ الهوية
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingKit(null)}
                        className="p-1.5 text-slate-400 hover:text-white"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                    {(
                      [
                        { k: "primaryColor", label: "الأساسي" },
                        { k: "secondaryColor", label: "الثانوي" },
                        { k: "accentColor", label: "التمييز" },
                        { k: "surfaceColor", label: "خلفية الشريحة" },
                        { k: "footerBgColor", label: "شريط الخلاصة" },
                      ] as const
                    ).map((f) => (
                      <label key={f.k} className="p-2 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2 text-[11px] font-bold">
                        <span>{f.label}</span>
                        <input
                          type="color"
                          value={editingKit.tokens[f.k]}
                          onChange={(e) =>
                            setEditingKit({
                              ...editingKit,
                              tokens: { ...editingKit.tokens, [f.k]: e.target.value } as BrandTokens,
                            })
                          }
                          className="w-7 h-7 rounded cursor-pointer bg-transparent border-0"
                        />
                      </label>
                    ))}
                  </div>
                  {/* Extended Brand Kit Structural Tokens & Logo Upload */}
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-1">
                    <select
                      value={editingKit.tokens.borderRadius}
                      onChange={(e) =>
                        setEditingKit({
                          ...editingKit,
                          tokens: { ...editingKit.tokens, borderRadius: e.target.value as BrandTokens["borderRadius"] },
                        })
                      }
                      className="h-9 px-2 rounded-xl bg-slate-950 border border-slate-800 text-[11px] font-bold text-white"
                    >
                      <option value="sharp">حواف حادة</option>
                      <option value="soft">حواف ناعمة</option>
                      <option value="rounded">حواف مستديرة</option>
                      <option value="pill">حواف دائرية كبيرة</option>
                    </select>
                    <select
                      value={editingKit.tokens.shadowStyle}
                      onChange={(e) =>
                        setEditingKit({
                          ...editingKit,
                          tokens: { ...editingKit.tokens, shadowStyle: e.target.value as BrandTokens["shadowStyle"] },
                        })
                      }
                      className="h-9 px-2 rounded-xl bg-slate-950 border border-slate-800 text-[11px] font-bold text-white"
                    >
                      <option value="none">بدون ظل</option>
                      <option value="subtle">ظل خفيف</option>
                      <option value="elevated">ظل بارز</option>
                    </select>
                    <select
                      value={editingKit.tokens.backgroundPattern}
                      onChange={(e) =>
                        setEditingKit({
                          ...editingKit,
                          tokens: {
                            ...editingKit.tokens,
                            backgroundPattern: e.target.value as BrandTokens["backgroundPattern"],
                          },
                        })
                      }
                      className="h-9 px-2 rounded-xl bg-slate-950 border border-slate-800 text-[11px] font-bold text-white"
                    >
                      <option value="gradient">خلفية متدرجة</option>
                      <option value="clean">خلفية نظيفة</option>
                      <option value="grid">شبكة هندسية</option>
                      <option value="dots">نقاط سبورة</option>
                      <option value="paper">ورق دفتري</option>
                    </select>
                    <select
                      value={editingKit.tokens.logoPlacement}
                      onChange={(e) =>
                        setEditingKit({
                          ...editingKit,
                          tokens: {
                            ...editingKit.tokens,
                            logoPlacement: e.target.value as BrandTokens["logoPlacement"],
                          },
                        })
                      }
                      className="h-9 px-2 rounded-xl bg-slate-950 border border-slate-800 text-[11px] font-bold text-white"
                    >
                      <option value="top-right">الشعار: أعلى اليمين</option>
                      <option value="top-left">الشعار: أعلى اليسار</option>
                      <option value="bottom-left">الشعار: أسفل اليسار</option>
                      <option value="none">إخفاء الشعار</option>
                    </select>
                    <label className="h-9 px-2.5 rounded-xl bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/40 text-[11px] font-extrabold text-sky-300 flex items-center justify-center gap-1.5 cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{editingKit.tokens.logoDataUrl ? "تغيير الشعار" : "رفع شعارك (Logo)"}</span>
                      <input
                        type="file"
                        accept=".png,.jpg,.jpeg,.webp,.svg"
                        className="hidden"
                        onChange={(e) => handleUploadBrandLogo(e.target.files?.[0] || null)}
                      />
                    </label>
                  </div>
                </div>
              )}

              {/* 16 Design Presets Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {DESIGN_SYSTEM_PRESETS.map((preset) => {
                  const active = config.designDirection === preset.id && !config.brandKitId;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        setConfig((c) => ({ ...c, designDirection: preset.id as DesignDirection, brandKitId: null }))
                      }
                      className={`p-3 rounded-xl border text-right transition flex flex-col gap-1.5 ${
                        active
                          ? "bg-blue-600/20 border-blue-500 ring-2 ring-blue-500/30"
                          : "bg-slate-900/70 border-slate-800 hover:border-slate-600"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1">
                          <span className="w-4 h-4 rounded-md border border-white/20" style={{ backgroundColor: preset.tokens.surfaceColor }} />
                          <span className="w-4 h-4 rounded-md" style={{ backgroundColor: preset.tokens.primaryColor }} />
                          <span className="w-4 h-4 rounded-md" style={{ backgroundColor: preset.tokens.accentColor }} />
                        </div>
                        {active && <CheckCircle2 className="w-4 h-4 text-sky-400" />}
                      </div>
                      <div className="text-xs font-black text-white">{preset.nameAr}</div>
                      <div className="text-[10px] text-slate-400 line-clamp-2">{preset.description}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Navigation Buttons */}
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="h-11 px-5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-extrabold flex items-center gap-2"
              >
                <ArrowRight className="w-4 h-4" />
                <span>السابق</span>
              </button>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => void handleGenerateDeck(false)}
                  disabled={generating || loadingOutline}
                  className="h-11 px-5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-extrabold text-slate-200 flex items-center gap-2"
                >
                  <Sparkles className="w-4 h-4 text-amber-400" />
                  <span>توليد فوري بدون مراجعة المخطط</span>
                </button>
                <button
                  type="button"
                  onClick={handleBuildOutline}
                  disabled={loadingOutline || generating}
                  className="h-11 px-6 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-black flex items-center gap-2 shadow-lg shadow-blue-600/30"
                >
                  {loadingOutline ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowLeft className="w-4 h-4" />}
                  <span>{loadingOutline ? "جاري بناء المخطط..." : "إنشاء المخطط القابل للتعديل"}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ════════════════ STEP 3: EDITABLE OUTLINE & MULTI-AGENT GENERATION ════════════════ */}
        {step === 3 && (
          <div className="space-y-5">
            {generating && activeJob ? (
              <div className="rounded-3xl bg-[#131C31] border border-blue-500/40 p-6 sm:p-8 space-y-6 shadow-2xl">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-2xl bg-blue-600/20 border border-blue-500/40 flex items-center justify-center">
                      <Loader2 className="w-6 h-6 text-sky-400 animate-spin" />
                    </div>
                    <div>
                      <h2 className="text-base font-black text-white">نظام الوكلاء المتعددين يعمل الآن...</h2>
                      <p className="text-xs text-sky-300 font-bold mt-0.5">{activeJob.current_stage}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleCancelJob}
                    className="px-4 py-2 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-rose-300 text-xs font-extrabold"
                  >
                    إلغاء العملية
                  </button>
                </div>

                {/* Progress Bar */}
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs font-bold text-slate-300">
                    <span>التقدم العام</span>
                    <span className="font-mono text-sky-400">{activeJob.progress}%</span>
                  </div>
                  <div className="h-3 rounded-full bg-slate-900 overflow-hidden border border-slate-800">
                    <div
                      className="h-full bg-gradient-to-l from-sky-400 to-blue-600 transition-all duration-500"
                      style={{ width: `${Math.max(5, activeJob.progress)}%` }}
                    />
                  </div>
                </div>

                {/* Multi-Agent Stages Log */}
                {activeJob.stages_log && activeJob.stages_log.length > 0 && (
                  <div className="space-y-2">
                    {activeJob.stages_log.map((st, idx) => (
                      <div
                        key={idx}
                        className="px-3.5 py-2.5 rounded-xl bg-slate-900/90 border border-slate-800 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="flex items-center gap-2.5">
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                          <span className="font-extrabold text-white">{st.label}</span>
                          {st.detail && <span className="text-slate-400">— {st.detail}</span>}
                        </div>
                        <span className="font-mono text-[10px] text-sky-400">{st.agent}</span>
                      </div>
                    ))}
                  </div>
                )}

                {activeJob.token_usage && activeJob.token_usage.totalTokens ? (
                  <div className="text-[11px] text-slate-400 font-mono">
                    Tokens: {activeJob.token_usage.totalTokens.toLocaleString()}
                  </div>
                ) : null}
              </div>
            ) : (
              <>
                <div className="rounded-2xl bg-[#131C31] border border-slate-800 p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base font-black text-white">{outlineTitle}</h2>
                      {coverageNotes && <p className="text-xs text-emerald-300 font-bold mt-1">{coverageNotes}</p>}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setOutline((prev) => [
                          ...prev,
                          {
                            id: `custom-${Date.now()}`,
                            title: "شريحة جديدة",
                            layout: "concept_explanation",
                            summary: "نقاط الشرح",
                          },
                        ])
                      }
                      className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold flex items-center gap-1.5"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      إضافة شريحة للمخطط
                    </button>
                  </div>

                  {/* Editable Outline List */}
                  <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
                    {outline.map((item, idx) => (
                      <div
                        key={item.id}
                        className="p-3 rounded-xl bg-slate-900/90 border border-slate-800 flex flex-col sm:flex-row sm:items-center gap-2.5"
                      >
                        <span className="w-7 h-7 rounded-lg bg-blue-600/20 text-sky-400 font-mono text-xs font-black flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <input
                          type="text"
                          value={item.title}
                          onChange={(e) =>
                            setOutline((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, title: e.target.value } : x)),
                            )
                          }
                          className="flex-1 h-9 px-3 rounded-lg bg-slate-950 border border-slate-800 text-xs font-bold text-white outline-none focus:border-blue-500"
                        />
                        <select
                          value={item.layout}
                          onChange={(e) =>
                            setOutline((prev) =>
                              prev.map((x, i) =>
                                i === idx ? { ...x, layout: e.target.value as SlideLayoutFamily } : x,
                              ),
                            )
                          }
                          className="h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-800 text-xs font-bold text-sky-300"
                        >
                          {Object.entries(LAYOUT_FAMILY_LABELS).map(([k, label]) => (
                            <option key={k} value={k}>
                              {label}
                            </option>
                          ))}
                        </select>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => moveOutline(idx, -1)}
                            disabled={idx === 0}
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-30 text-slate-300"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveOutline(idx, 1)}
                            disabled={idx === outline.length - 1}
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-30 text-slate-300"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setOutline((prev) => prev.filter((_, i) => i !== idx))}
                            className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 text-rose-400"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="h-11 px-5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-extrabold flex items-center gap-2"
                  >
                    <ArrowRight className="w-4 h-4" />
                    <span>تعديل الإعدادات</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleGenerateDeck(true)}
                    disabled={generating || outline.length === 0}
                    className="h-12 px-7 rounded-xl bg-gradient-to-l from-blue-600 to-indigo-600 hover:opacity-95 text-white text-sm font-black flex items-center gap-2 shadow-xl shadow-blue-600/30"
                  >
                    {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
                    <span>اعتماد المخطط وتوليد العرض ({outline.length} شريحة)</span>
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </main>
    </div>
  );
};
