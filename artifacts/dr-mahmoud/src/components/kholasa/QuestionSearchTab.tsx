import { useState, useEffect, useCallback, useRef } from "react";
import { motion } from "framer-motion";
import {
  Search,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Sparkles,
  BookOpen,
  X,
  Languages,
  ArrowUpLeft,
  HelpCircle,
  Camera,
  ImagePlus,
  Lightbulb,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { studentApi } from "./kholasa-api";
import { BidiStatement, BilingualTextBlock } from "./BidiStatement";
import { StructuredModelAnswer } from "./StructuredModelAnswer";
import { isPrimarilyEnglish } from "./kholasa-speech";
import { PhotoQuestionCropModal } from "./PhotoQuestionCropModal";

interface SearchQuestionItem {
  id: string;
  sourceType: "mcq" | "true_false" | "essay";
  unit: string;
  lesson: string;
  difficulty: string;
  prompt: string;
  translation: string | null;
  options: string[];
  correctIndex: number | null;
  correctAnswer: string | null;
  modelAnswer: string | null;
  explanation: string | null;
  imageUrl: string | null;
  assessmentBadge: string | null;
}

interface QuestionSearchTabProps {
  onOpenLessonInKholasa?: (unit: string, lesson: string) => void;
  isLanguages?: boolean;
}

const ARABIC_LETTERS = ["أ", "ب", "ج", "د", "هـ", "و"];
const ENGLISH_LETTERS = ["A", "B", "C", "D", "E", "F"];

const QUICK_SUGGESTIONS_AR = [
  "الواجهة الأمامية",
  "التشفير",
  "الذكاء الاصطناعي",
  "قانون مور",
  "التفكير التصميمي",
  "HTTP",
];

const QUICK_SUGGESTIONS_EN = [
  "Frontend",
  "Encryption",
  "Moore's Law",
  "HTTP",
  "Design Thinking",
  "Hallucination",
];

export function QuestionSearchTab({
  onOpenLessonInKholasa,
  isLanguages = false,
}: QuestionSearchTabProps) {
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [qType, setQType] = useState<"all" | "mcq" | "true_false" | "essay">("all");
  const [selectedUnit, setSelectedUnit] = useState("");
  const [units, setUnits] = useState<string[]>([]);
  const [items, setItems] = useState<SearchQuestionItem[]>([]);
  const [totalMatched, setTotalMatched] = useState(0);
  const [loading, setLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [showAnswersImmediately, setShowAnswersImmediately] = useState(true);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [showTransMap, setShowTransMap] = useState<Record<string, boolean>>({});

  // Photo Question Search (Beta-Gated: hidden from students until enabled)
  const [photoSearchEnabled, setPhotoSearchEnabled] = useState(false);
  const [photoRemainingToday, setPhotoRemainingToday] = useState<number>(15);
  const [cropImageUrl, setCropImageUrl] = useState<string | null>(null);
  const [scanningPreviewUrl, setScanningPreviewUrl] = useState<string | null>(null);
  const [scanStageIdx, setScanStageIdx] = useState(0);
  const [photoLoading, setPhotoLoading] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [detectedQuestions, setDetectedQuestions] = useState<
    Array<{ text: string; options: string[]; language: "ar" | "en" }>
  >([]);
  const [photoExtractedText, setPhotoExtractedText] = useState<string | null>(null);
  const [photoMatchSource, setPhotoMatchSource] = useState<"platform_bank" | "ai_hybrid" | "platform_similar" | null>(null);
  const [aiSolution, setAiSolution] = useState<{
    answer: string;
    explanation: string;
    arabicTranslation: string | null;
    language: "ar" | "en";
  } | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  const handleSelectPhotoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (cropImageUrl) URL.revokeObjectURL(cropImageUrl);
    setPhotoError(null);
    setCropImageUrl(URL.createObjectURL(file));
  };

  const clearPhotoState = () => {
    setDetectedQuestions([]);
    setPhotoExtractedText(null);
    setPhotoMatchSource(null);
    setAiSolution(null);
    setPhotoError(null);
  };

  const submitPhotoSearch = async (payload: {
    imageBase64?: string;
    mimeType?: string;
    selectedQuestionText?: string;
    selectedOptions?: string[];
  }) => {
    if (payload.imageBase64) {
      setScanningPreviewUrl(payload.imageBase64);
    }
    if (cropImageUrl) {
      URL.revokeObjectURL(cropImageUrl);
      setCropImageUrl(null);
    }
    setScanStageIdx(0);
    setPhotoLoading(true);
    setPhotoError(null);
    const t1 = window.setTimeout(() => setScanStageIdx(1), 1200);
    const t2 = window.setTimeout(() => setScanStageIdx(2), 2600);
    try {
      const res = await studentApi<{
        multipleDetected?: boolean;
        detectedQuestions?: Array<{ text: string; options: string[]; language: "ar" | "en" }>;
        matchSource?: "platform_bank" | "ai_hybrid" | "platform_similar";
        extractedText?: string;
        items?: SearchQuestionItem[];
        aiSolution?: {
          answer: string;
          explanation: string;
          arabicTranslation: string | null;
          language: "ar" | "en";
        } | null;
        remainingToday?: number;
      }>("/api/learning/kholasa/questions/photo-search", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      if (typeof res.remainingToday === "number") {
        setPhotoRemainingToday(res.remainingToday);
      }

      if (cropImageUrl) {
        URL.revokeObjectURL(cropImageUrl);
        setCropImageUrl(null);
      }

      if (res.multipleDetected && Array.isArray(res.detectedQuestions) && res.detectedQuestions.length > 1) {
        setDetectedQuestions(res.detectedQuestions);
        setPhotoExtractedText(null);
        setAiSolution(null);
        setPhotoMatchSource(null);
        return;
      }

      setDetectedQuestions([]);
      setPhotoExtractedText(res.extractedText || null);
      setPhotoMatchSource(res.matchSource || null);
      setAiSolution(res.aiSolution || null);
      const foundItems = Array.isArray(res.items) ? res.items : [];
      setItems(foundItems);
      setTotalMatched(foundItems.length);
      setHasSearched(true);
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : "تعذر قراءة السؤال من الصورة — جرّب تاني.");
      if (cropImageUrl) {
        URL.revokeObjectURL(cropImageUrl);
        setCropImageUrl(null);
      }
    } finally {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      setPhotoLoading(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  const runSearch = useCallback(
    async (qStr: string, typeVal: string, unitVal: string) => {
      try {
        setLoading(true);
        const params = new URLSearchParams();
        if (qStr) params.set("q", qStr);
        params.set("type", typeVal);
        if (unitVal) params.set("unit", unitVal);
        params.set("limit", "40");

        const res = await studentApi<{
          query: string;
          totalMatched: number;
          units: string[];
          items: SearchQuestionItem[];
          photoSearchEnabled?: boolean;
          photoSearchRemainingToday?: number;
        }>(`/api/learning/kholasa/questions/search?${params.toString()}`);

        if (typeof res.photoSearchEnabled === "boolean") {
          setPhotoSearchEnabled(res.photoSearchEnabled);
        }
        if (typeof res.photoSearchRemainingToday === "number") {
          setPhotoRemainingToday(res.photoSearchRemainingToday);
        }
        if (Array.isArray(res.units) && res.units.length > 0) {
          setUnits(res.units);
        }
        setItems(Array.isArray(res.items) ? res.items : []);
        setTotalMatched(Number(res.totalMatched) || 0);
        setHasSearched(qStr.length >= 2);
      } catch {
        setItems([]);
        setTotalMatched(0);
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  // Initial load for units metadata + live search on debounced query/filters
  useEffect(() => {
    void runSearch(debouncedQuery, qType, selectedUnit);
  }, [debouncedQuery, qType, selectedUnit, runSearch]);

  const suggestions = isLanguages ? QUICK_SUGGESTIONS_EN : QUICK_SUGGESTIONS_AR;

  return (
    <div className="space-y-5 text-right" dir="rtl">
      {cropImageUrl && (
        <PhotoQuestionCropModal
          imageUrl={cropImageUrl}
          submitting={photoLoading}
          onCancel={() => {
            if (cropImageUrl) URL.revokeObjectURL(cropImageUrl);
            setCropImageUrl(null);
          }}
          onConfirm={(croppedBase64, mimeType) => {
            void submitPhotoSearch({ imageBase64: croppedBase64, mimeType });
          }}
        />
      )}

      {/* Hidden inputs for Camera & Gallery */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleSelectPhotoFile}
        className="hidden"
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        onChange={handleSelectPhotoFile}
        className="hidden"
      />

      {/* Header & Search Box */}
      <div className="rounded-3xl border border-border bg-card p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-[11px] font-black text-primary mb-2">
              <Search className="h-3.5 w-3.5" />
              <span>محرك البحث الفوري في بنك الأسئلة والتقييمات</span>
            </div>
            <h2 className="text-lg sm:text-xl font-black text-foreground">
              ابحث عن أي سؤال واعرف إجابته فوراً
            </h2>
            <p className="text-xs sm:text-sm text-muted-foreground mt-1">
              اكتب أي كلمة أو جزء من السؤال (اختيار من متعدد، صح وخطأ، أو مقالي) وسيظهر لك السؤال مع الإجابة الصحيحة والتوضيح والدرس التابع له.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowAnswersImmediately((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-extrabold transition cursor-pointer ${
              showAnswersImmediately
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                : "border-border bg-muted/40 text-muted-foreground hover:text-foreground"
            }`}
          >
            {showAnswersImmediately ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            <span>{showAnswersImmediately ? "إظهار الإجابات فوراً: مفعّل" : "إخفاء الإجابات (اختبر نفسك)"}</span>
          </button>
        </div>

        {/* Search Input */}
        <div className="relative">
          <Search className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              if (photoExtractedText || aiSolution || detectedQuestions.length > 0) {
                clearPhotoState();
              }
              setQuery(e.target.value);
            }}
            placeholder="اكتب جزءاً من السؤال أو مصطلحاً للبحث... مثال: الواجهة الأمامية، التشفير، HTTP..."
            className="w-full h-12 sm:h-13 rounded-2xl border border-border bg-background pr-12 pl-11 text-sm font-semibold text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="مسح البحث"
              className="absolute left-3 top-1/2 -translate-y-1/2 grid h-8 w-8 place-items-center rounded-xl text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Photo Question Search Bar (Beta-Gated: Visible ONLY to Admin/Test until enabled!) */}
        {photoSearchEnabled && (
          <div className="rounded-2xl border border-[#2563EB]/25 bg-[#EFF6FF]/70 dark:bg-[#2563EB]/10 p-3 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <div className="h-8 w-8 rounded-xl bg-[#2563EB] text-white grid place-items-center shrink-0">
                <Camera className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-black text-foreground">صوّر السؤال وهات الحل فوراً</span>
                  <span className="rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 text-[10px] font-extrabold">
                    جديد
                  </span>
                </div>
                <p className="text-[11px] text-muted-foreground font-semibold">
                  حدّد السؤال بإطار القصّ — يدعم العربي والإنجليزي والأكواد (متبقي {photoRemainingToday} اليوم)
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button
                type="button"
                size="sm"
                disabled={photoLoading || photoRemainingToday <= 0}
                onClick={() => cameraInputRef.current?.click()}
                className="rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-extrabold text-xs h-9 px-3.5 gap-1.5"
              >
                <Camera className="h-3.5 w-3.5" />
                تصوير بالكاميرا
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={photoLoading || photoRemainingToday <= 0}
                onClick={() => galleryInputRef.current?.click()}
                className="rounded-xl font-bold text-xs h-9 px-3 gap-1.5 bg-card"
              >
                <ImagePlus className="h-3.5 w-3.5 text-[#2563EB]" />
                اختيار صورة
              </Button>
            </div>
          </div>
        )}

        {photoError && (
          <div className="rounded-xl border border-rose-300/70 bg-rose-50 dark:bg-rose-500/15 px-3.5 py-2.5 text-xs font-bold text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2">
            <span>{photoError}</span>
            <button type="button" onClick={() => setPhotoError(null)} className="shrink-0">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Filters Row */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5 rounded-2xl border border-border bg-muted/40 p-1">
            {[
              { id: "all" as const, label: "الكل" },
              { id: "mcq" as const, label: "اختيار من متعدد" },
              { id: "true_false" as const, label: "صح وخطأ" },
              { id: "essay" as const, label: "مقالي" },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setQType(t.id)}
                className={`rounded-xl px-3 py-1.5 text-xs font-extrabold transition cursor-pointer ${
                  qType === t.id
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {units.length > 0 && (
            <select
              value={selectedUnit}
              onChange={(e) => setSelectedUnit(e.target.value)}
              className="h-9 rounded-xl border border-border bg-background px-3 text-xs font-bold text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 max-w-full sm:max-w-[280px]"
            >
              <option value="">كل الوحدات ({units.length})</option>
              {units.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Quick suggestions when empty */}
        {!hasSearched && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="text-[11px] font-bold text-muted-foreground">جرّب البحث عن:</span>
            {suggestions.map((term) => (
              <button
                key={term}
                type="button"
                onClick={() => setQuery(term)}
                className="rounded-full border border-border bg-muted/40 px-3 py-1 text-[11px] font-bold text-foreground hover:border-primary/50 hover:bg-primary/5 transition cursor-pointer"
              >
                {term}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Multi-Question Picker (When Photo Contains Multiple Stacked Questions) */}
      {detectedQuestions.length > 1 && (
        <div className="rounded-3xl border-2 border-[#2563EB]/40 bg-card p-5 space-y-3 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm sm:text-base font-black text-foreground">
                لقينا {detectedQuestions.length} أسئلة في الصورة — اختار السؤال اللي عاوز حله:
              </h3>
              <p className="text-xs text-muted-foreground">اضغط على أي سؤال عشان نجيبلك إجابته فوراً</p>
            </div>
            <Button size="sm" variant="ghost" onClick={clearPhotoState} className="rounded-xl text-xs font-bold">
              إلغاء
            </Button>
          </div>
          <div className="space-y-2">
            {detectedQuestions.map((dq, idx) => {
              const isEn = dq.language === "en" || isPrimarilyEnglish(dq.text);
              return (
                <button
                  key={idx}
                  type="button"
                  disabled={photoLoading}
                  onClick={() =>
                    void submitPhotoSearch({
                      selectedQuestionText: dq.text,
                      selectedOptions: dq.options,
                    })
                  }
                  className="w-full rounded-2xl border border-border hover:border-[#2563EB] bg-muted/30 hover:bg-[#EFF6FF]/60 dark:hover:bg-[#2563EB]/15 p-3.5 flex items-start gap-3 transition text-right"
                >
                  <span className="h-7 w-7 rounded-lg bg-[#2563EB] text-white text-xs font-black grid place-items-center shrink-0">
                    {idx + 1}
                  </span>
                  <div
                    dir={isEn ? "ltr" : "rtl"}
                    className={`flex-1 min-w-0 text-xs sm:text-sm font-bold text-foreground ${
                      isEn ? "text-left" : "text-right"
                    }`}
                  >
                    <BidiStatement text={dq.text} />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Photo Extracted Banner + Hybrid AI Solution Card */}
      {photoExtractedText && (
        <div className="space-y-3">
          <div className="rounded-2xl border border-border bg-card p-3.5 flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 rounded-full bg-[#EFF6FF] dark:bg-[#2563EB]/20 text-[#2563EB] dark:text-blue-300 px-2.5 py-0.5 text-[10px] font-black">
                  <Camera className="h-3 w-3" />
                  السؤال المقروء من الصورة
                </span>
                {photoMatchSource === "platform_bank" && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 px-2.5 py-0.5 text-[10px] font-black">
                    <CheckCircle2 className="h-3 w-3" />
                    موجود في بنك المنصة الرسمي
                  </span>
                )}
              </div>
              <div
                dir={isPrimarilyEnglish(photoExtractedText) ? "ltr" : "rtl"}
                className={`text-xs sm:text-sm font-bold text-foreground ${
                  isPrimarilyEnglish(photoExtractedText) ? "text-left" : "text-right"
                }`}
              >
                <BidiStatement text={photoExtractedText} />
              </div>
            </div>
            <Button size="sm" variant="ghost" onClick={clearPhotoState} className="shrink-0 rounded-xl text-xs font-bold">
              مسح
            </Button>
          </div>

          {aiSolution && (
            <div className="rounded-3xl border-2 border-indigo-300/60 dark:border-indigo-500/40 bg-gradient-to-bl from-indigo-50/70 to-white dark:from-indigo-500/10 dark:to-card p-5 space-y-3 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-600 text-white px-3 py-1 text-[11px] font-black">
                  <Sparkles className="h-3.5 w-3.5" />
                  حل وشرح مساعد من المنهج
                </span>
                <span className="text-[11px] font-bold text-muted-foreground">
                  السؤال غير مطابق حرفياً في البنك — تم حله فورياً
                </span>
              </div>

              <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-black text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>{aiSolution.language === "en" ? "Answer" : "الإجابة"}</span>
                </div>
                <div
                  dir={aiSolution.language === "en" ? "ltr" : "rtl"}
                  className={`text-sm font-extrabold text-foreground leading-relaxed ${
                    aiSolution.language === "en" ? "text-left" : "text-right"
                  }`}
                >
                  <BidiStatement text={aiSolution.answer} />
                </div>
              </div>

              {aiSolution.explanation && (
                <div className="rounded-2xl border border-border bg-card p-3.5 space-y-2">
                  <div
                    dir={aiSolution.language === "en" ? "ltr" : "rtl"}
                    className={`flex items-center gap-1.5 text-xs font-black text-[#2563EB] dark:text-blue-300 ${
                      aiSolution.language === "en" ? "text-left" : "text-right"
                    }`}
                  >
                    <Lightbulb className="h-4 w-4 shrink-0" />
                    <span>{aiSolution.language === "en" ? "Explanation" : "الشرح والتوضيح"}</span>
                  </div>
                  <div
                    dir={aiSolution.language === "en" ? "ltr" : "rtl"}
                    className={`text-xs sm:text-sm font-semibold text-foreground/90 leading-relaxed ${
                      aiSolution.language === "en" ? "text-left" : "text-right"
                    }`}
                  >
                    <BidiStatement text={aiSolution.explanation} />
                  </div>
                  {aiSolution.arabicTranslation && (
                    <div
                      dir="rtl"
                      className="pt-2 border-t border-border text-right text-xs sm:text-sm font-semibold text-foreground/85 leading-relaxed"
                    >
                      <span className="font-extrabold text-[#2563EB] dark:text-blue-300 ml-1">الترجمة العربية:</span>
                      <BidiStatement text={aiSolution.arabicTranslation} />
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Results Area */}
      {photoLoading ? (
        <div className="rounded-3xl border-2 border-[#2563EB]/30 bg-card p-5 sm:p-6 shadow-md space-y-4 overflow-hidden">
          {/* Animated Laser Scanner over the actual cropped photo */}
          {scanningPreviewUrl && (
            <div className="relative mx-auto max-w-md rounded-2xl overflow-hidden border border-[#2563EB]/40 bg-slate-950 shadow-inner">
              <img
                src={scanningPreviewUrl}
                alt="جاري مسح السؤال"
                className="w-full max-h-52 object-contain opacity-85"
              />
              {/* Glowing Animated Laser Sweep */}
              <motion.div
                initial={{ top: "0%" }}
                animate={{ top: ["4%", "92%", "4%"] }}
                transition={{ duration: 1.9, repeat: Infinity, ease: "easeInOut" }}
                className="pointer-events-none absolute inset-x-0 h-1 bg-gradient-to-r from-transparent via-[#38BDF8] to-transparent shadow-[0_0_18px_4px_rgba(37,99,235,0.85)]"
              />
              <motion.div
                initial={{ opacity: 0.15 }}
                animate={{ opacity: [0.12, 0.28, 0.12] }}
                transition={{ duration: 1.9, repeat: Infinity, ease: "easeInOut" }}
                className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#2563EB]/25 via-transparent to-[#2563EB]/25"
              />
              <span className="absolute top-2.5 right-2.5 inline-flex items-center gap-1.5 rounded-full bg-slate-950/80 border border-blue-400/40 text-blue-200 px-2.5 py-1 text-[10px] font-black">
                <span className="h-2 w-2 rounded-full bg-sky-400 animate-ping" />
                جاري المسح الذكي...
              </span>
            </div>
          )}

          {/* Live 3-Step Scan Progress */}
          <div className="max-w-md mx-auto space-y-2.5">
            <div className="flex items-center justify-center gap-2 text-sm font-black text-foreground">
              <Sparkles className="h-4 w-4 text-[#2563EB] animate-pulse" />
              <span>
                {scanStageIdx === 0
                  ? "بنقرأ السؤال من الصورة بدقة..."
                  : scanStageIdx === 1
                    ? "بندوّر عليه في بنك المنصة والتقييمات..."
                    : "بنجهّزلك الإجابة الصحيحة والشرح..."}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {["قراءة الصورة", "بحث في البنك", "تجهيز الحل"].map((label, idx) => {
                const active = idx <= scanStageIdx;
                return (
                  <div
                    key={label}
                    className={`rounded-xl px-2 py-1.5 text-center text-[11px] font-extrabold transition-all ${
                      active
                        ? "bg-[#EFF6FF] dark:bg-[#2563EB]/20 text-[#2563EB] dark:text-blue-300 border border-[#2563EB]/30"
                        : "bg-muted/50 text-muted-foreground border border-transparent"
                    }`}
                  >
                    {label}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ) : loading ? (
        <div className="grid place-items-center py-16">
          <div className="flex flex-col items-center gap-2.5 text-muted-foreground">
            <Loader2 className="h-7 w-7 animate-spin text-primary" />
            <span className="text-xs font-bold">جارٍ البحث في بنك الأسئلة...</span>
          </div>
        </div>
      ) : !hasSearched && !aiSolution ? (
        <div className="rounded-2xl border border-dashed border-border bg-card/50 p-10 text-center space-y-2">
          <HelpCircle className="h-9 w-9 text-primary/60 mx-auto" />
          <p className="text-sm font-extrabold text-foreground">ابدأ بكتابة كلمتين أو أكثر للبحث</p>
          <p className="text-xs text-muted-foreground">
            البحث يشمل جميع أسئلة المنهج وتقييمات الوزارة الرسمية (اختياري، صح وخطأ، ومقالي) مع الإجابة النموذجية والشرح.
          </p>
        </div>
      ) : items.length === 0 && !aiSolution ? (
        <div className="rounded-2xl border border-dashed border-border bg-card p-10 text-center space-y-2">
          <Search className="h-9 w-9 text-muted-foreground/50 mx-auto" />
          <p className="text-sm font-extrabold text-foreground">لم نجد نتائج مطابقة لـ «{debouncedQuery}»</p>
          <p className="text-xs text-muted-foreground">
            جرّب كلمات أقصر أو مختلفة، أو اختر «الكل» من فلاتر النوع والوحدة.
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          <div className="flex items-center justify-between px-1 text-xs font-bold text-muted-foreground">
            <span>
              تم العثور على <strong className="text-primary font-mono">{totalMatched}</strong> سؤال مطابق
              {totalMatched > items.length ? ` (عرض أفضل ${items.length} نتيجة)` : ""}
            </span>
          </div>

          {items.map((item, idx) => {
            const isEnglish = isPrimarilyEnglish(item.prompt);
            const isRevealed = showAnswersImmediately || Boolean(revealedIds[item.id]);
            const typeLabel =
              item.sourceType === "essay"
                ? "سؤال مقالي"
                : item.sourceType === "true_false"
                  ? "صح وخطأ"
                  : "اختيار من متعدد";
            const typeColor =
              item.sourceType === "essay"
                ? "bg-violet-500/10 text-violet-700 dark:text-violet-300 border-violet-500/25"
                : item.sourceType === "true_false"
                  ? "bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/25"
                  : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25";

            return (
              <div
                key={item.id}
                className="rounded-2xl border border-border bg-card p-4 sm:p-5 shadow-2xs space-y-3"
              >
                {/* Top Meta Row */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-lg bg-primary/10 px-2 text-[11px] font-black text-primary font-mono">
                      #{idx + 1}
                    </span>
                    <span className={`inline-flex items-center rounded-lg border px-2 py-0.5 text-[10.5px] font-extrabold ${typeColor}`}>
                      {typeLabel}
                    </span>
                    {item.assessmentBadge && (
                      <span className="inline-flex items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-500/10 px-2 py-0.5 text-[10.5px] font-extrabold text-amber-700 dark:text-amber-300">
                        <Sparkles className="h-3 w-3" />
                        {item.assessmentBadge}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {item.translation && (
                      <button
                        type="button"
                        onClick={() =>
                          setShowTransMap((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-border bg-muted/40 px-2 py-1 text-[11px] font-bold text-muted-foreground hover:text-foreground cursor-pointer"
                      >
                        <Languages className="h-3.5 w-3.5" />
                        <span>{showTransMap[item.id] ? "إخفاء الترجمة" : "ترجمة"}</span>
                      </button>
                    )}

                    {onOpenLessonInKholasa && item.lesson && (
                      <button
                        type="button"
                        onClick={() => onOpenLessonInKholasa(item.unit, item.lesson)}
                        className="inline-flex items-center gap-1 rounded-lg border border-primary/25 bg-primary/5 px-2.5 py-1 text-[11px] font-bold text-primary hover:bg-primary/10 transition cursor-pointer"
                        title="فتح الدرس في الخلاصة"
                      >
                        <BookOpen className="h-3 w-3" />
                        <span className="max-w-[180px] truncate">{item.lesson}</span>
                        <ArrowUpLeft className="h-3 w-3 shrink-0" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Unit breadcrumb */}
                {item.unit && (
                  <div className="text-[11px] font-bold text-muted-foreground">
                    {item.unit} {item.lesson ? `← ${item.lesson}` : ""}
                  </div>
                )}

                {/* Question Statement */}
                <div className="text-sm sm:text-base font-extrabold text-foreground leading-relaxed">
                  <BidiStatement text={item.prompt} />
                </div>

                {showTransMap[item.id] && item.translation && (
                  <div className="rounded-xl border border-sky-500/20 bg-sky-500/5 p-3 text-xs font-semibold text-foreground leading-relaxed">
                    {item.translation}
                  </div>
                )}

                {/* MCQ / True-False Options */}
                {item.sourceType !== "essay" && item.options.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    {item.options.map((opt, optIdx) => {
                      const isCorrect = isRevealed && item.correctIndex === optIdx;
                      const letter = isEnglish
                        ? ENGLISH_LETTERS[optIdx] || String.fromCharCode(65 + optIdx)
                        : ARABIC_LETTERS[optIdx] || String(optIdx + 1);
                      return (
                        <div
                          key={optIdx}
                          dir={isEnglish ? "ltr" : "rtl"}
                          className={`flex items-start gap-2 rounded-xl border px-3 py-2.5 text-xs sm:text-sm font-semibold transition ${
                            isCorrect
                              ? "border-emerald-500 bg-emerald-500/15 text-emerald-900 dark:text-emerald-200 ring-1 ring-emerald-500/30"
                              : "border-border bg-muted/30 text-foreground/85"
                          }`}
                        >
                          <span
                            className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[11px] font-black ${
                              isCorrect
                                ? "bg-emerald-600 text-white"
                                : "bg-background border border-border text-muted-foreground"
                            }`}
                          >
                            {letter}
                          </span>
                          <span className="flex-1 leading-relaxed">
                            <BidiStatement text={opt} />
                          </span>
                          {isCorrect && <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Toggle reveal when "hide answers" mode is active */}
                {!showAnswersImmediately && (
                  <div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setRevealedIds((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                      }
                      className="h-8 rounded-xl text-xs font-bold gap-1.5 cursor-pointer"
                    >
                      {isRevealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      <span>{isRevealed ? "إخفاء الإجابة" : "إظهار الإجابة الصحيحة"}</span>
                    </Button>
                  </div>
                )}

                {/* Direct Correct Answer Box (Essay or MCQ summary) */}
                {isRevealed && item.sourceType === "essay" && item.modelAnswer && (
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 space-y-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-black text-emerald-700 dark:text-emerald-300">
                      <CheckCircle2 className="h-4 w-4" />
                      <span>الإجابة النموذجية</span>
                    </div>
                    <div className="text-xs sm:text-sm font-semibold text-foreground leading-relaxed">
                      <StructuredModelAnswer text={item.modelAnswer} />
                    </div>
                  </div>
                )}

                {isRevealed && item.sourceType !== "essay" && item.correctAnswer && (
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 flex items-start gap-2 text-xs sm:text-sm">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <div className="font-bold text-emerald-900 dark:text-emerald-200 flex-1 min-w-0 space-y-1">
                      <span className="block">الإجابة الصحيحة:</span>
                      <BilingualTextBlock text={item.correctAnswer} />
                    </div>
                  </div>
                )}

                {/* Explanation */}
                {isRevealed && item.explanation && (
                  <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-3.5 py-2.5 text-xs font-semibold text-foreground leading-relaxed space-y-1">
                    <span className="block font-black text-amber-700 dark:text-amber-300">التوضيح:</span>
                    <BilingualTextBlock text={item.explanation} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
