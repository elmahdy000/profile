import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import QRCode from "qrcode";
import { formatModelAnswerBulletsHtml } from "@/components/kholasa/StructuredModelAnswer";
import {
  MEMO_GOOGLE_FONTS_URL,
  PREMIUM_FONT_OPTIONS,
  ensureMemoGoogleFontsLoaded,
  seededShuffle,
  buildCoverPageHtml,
  buildTocPageHtml,
  formatBidiSectionTitleHtml,
  renderBidiLinesHtml,
  buildExamMetaBarHtml,
  buildBubbleSheetPagesHtml,
  buildWatermarkLayerHtml,
  parseDefinitionsText,
  buildLessonDefHeaderHtml,
  buildLessonDefRowHtml,
  buildEssayAnswerSpaceHtml,
  buildTasmeeHeaderHtml,
  buildTasmeeRowHtml,
  type TasmeeStyle,
  type LessonDefinitionItem,
  type TocEntry,
} from "./memoStudioExtras";
import {
  Printer,
  Sparkles,
  BookOpen,
  FileText,
  Upload,
  Download,
  Eye,
  Trash2,
  RefreshCw,
  Layers,
  Type,
  FileCheck2,
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Maximize2,
  FileSpreadsheet,
  GraduationCap,
  Shuffle,
  ClipboardList,
  CheckSquare,
  Square,
  Sliders,
  Palette,
  FileQuestion,
  HelpCircle,
  Award,
  Edit3,
  Plus,
  X,
  Check,
  Settings as SettingsIcon,
  User,
  CheckCircle,
  ListOrdered,
  MoveUp,
  MoveDown,
  Target,
  Search,
  Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { compareUnitLesson, parseLessonSortOrder, parseUnitSortOrder, pickDiverseQuestions } from "./test-bank/types";

interface QuizQuestion {
  id?: string;
  type?: string;
  prompt?: string;
  statement?: string;
  question?: string;
  questionText?: string;
  options?: any[];
  choices?: any[];
  correctIndex?: number;
  answer?: string;
  correctAnswer?: string;
  explanation?: string;
  translation?: string;
  _source?: number;
}

interface NormalizedQuestion {
  id?: string | number;
  type: "MCQ" | "TRUE_FALSE" | "ESSAY" | "DEFINITION" | "TEXT";
  statement: string;
  prompt?: string;
  options: { text: string; isCorrect: boolean; id?: string | number }[];
  answer: string;
  correctAnswer?: string;
  modelAnswer?: string;
  explanation: string;
  translation: string;
  unit?: string;
  lesson?: string;
  customEssayLines?: number;
  enabled: boolean;
  _source?: number;
}

interface MemoSettings {
  templateStyle: "royal" | "exam" | "tech" | "emerald" | "minimal" | "booklet" | "sheet_classic" | "modern_cards" | "quiz_pro" | "english_ed" | "custom";
  fitMode: "fill" | "contain" | "cover";
  topMm: number; // For page 1
  continuationTopMm: number; // For page 2+
  bottomMm: number;
  rightMm: number;
  leftMm: number;
  headerEnabled: boolean; // First page header
  continuationHeader: "minimal" | "none" | "full"; // Continuation pages header
  headerText: string;
  subHeaderText: string;
  guideView: boolean;
  showAnswers: boolean;
  showExplain: boolean;
  showTranslations: boolean;
  optionLayout: "auto" | "four" | "two" | "one";
  cardStyle: "none" | "lines" | "cards" | "dashed";
  layoutColumns?: 1 | 2;
  density: "compact" | "balanced" | "comfortable";
  showQuestionType: boolean;
  fontSelect: string;
  fontSize: number;
  lineHeight: number;
  contentDir: "rtl" | "ltr";
  questionStart: number;
  pageStart: number;
  maxQuestions: number;
  footerText: string;
  showTotalPages: boolean;
  numPosition: "left" | "right" | "center";
  studentFields: boolean;
  showWatermark: boolean;
  watermarkType?: "text" | "logo" | "both";
  watermarkText: string;
  watermarkLogoUrl?: string;
  watermarkLogoSizeMm?: number;
  watermarkOpacity: number;
  numberingStyle?: "continuous" | "per_type";
  essayLines?: number;
  essaySpaceStyle?: "box_lines" | "lined" | "open_box";
  showAnswerSummary?: boolean;
  showTopBrandLine?: boolean;
  showDocTypeBadge?: boolean;
  showMainTitle?: boolean;
  showSubHeader?: boolean;
  showFooter?: boolean;
  showPageNumbers?: boolean;
  groupByLesson?: boolean;
  showCoverPage?: boolean;
  coverImageDataUrl?: string;
  coverImageFit?: "cover" | "contain";
  coverStageText?: string;
  coverAcademicYear?: string;
  coverContactText?: string;
  showTableOfContents?: boolean;
  showExamMetaBar?: boolean;
  examDurationText?: string;
  showQuestionPoints?: boolean;
  pointsPerQuestion?: number;
  showBubbleSheet?: boolean;
  examModelVariant?: "none" | "A" | "B" | "C" | "D" | "E";
  showQrCode?: boolean;
  qrUrl?: string;
  showLessonDefinitions?: boolean;
  tasmeeEnabled?: boolean;
  tasmeeStyle?: TasmeeStyle;
  tasmeePlacement?: "dedicated_end" | "dedicated_start" | "per_lesson";
  tasmeeMaxPerLesson?: number;
  tasmeeLinesPerDef?: number;
  tasmeeShuffle?: boolean;
  _v2Margins?: boolean;
  _v3Editorial?: boolean;
  _v4ExamFeatures?: boolean;
}

const FONT_OPTIONS = PREMIUM_FONT_OPTIONS;

const DEFAULT_SETTINGS: MemoSettings = {
  templateStyle: "minimal",
  fitMode: "fill",
  topMm: 12,
  continuationTopMm: 10,
  bottomMm: 12,
  rightMm: 13,
  leftMm: 13,
  headerEnabled: true,
  continuationHeader: "minimal",
  headerText: "مذكرة التدريبات الشاملة وبنك الأسئلة",
  subHeaderText: "د. محمود المهدي | الحاسب الآلي والذكاء الاصطناعي",
  guideView: false,
  showAnswers: false,
  showExplain: false,
  showTranslations: true,
  optionLayout: "auto",
  cardStyle: "none",
  layoutColumns: 1,
  density: "balanced",
  showQuestionType: false,
  fontSelect: "'Cairo', 'Tahoma', sans-serif",
  fontSize: 10.5,
  lineHeight: 1.52,
  contentDir: "rtl",
  questionStart: 1,
  pageStart: 1,
  maxQuestions: 0,
  footerText: "د. محمود المهدي | الحاسب الآلي والذكاء الاصطناعي",
  showTotalPages: true,
  numPosition: "left",
  studentFields: true,
  showWatermark: false,
  watermarkType: "logo",
  watermarkText: "د. محمود المهدي — الحاسب الآلي والذكاء الاصطناعي",
  watermarkLogoUrl: "/logo.webp",
  watermarkLogoSizeMm: 95,
  watermarkOpacity: 0.07,
  numberingStyle: "continuous",
  essayLines: 4,
  essaySpaceStyle: "box_lines",
  showAnswerSummary: false,
  showTopBrandLine: true,
  showDocTypeBadge: true,
  showMainTitle: true,
  showSubHeader: true,
  showFooter: true,
  showPageNumbers: true,
  groupByLesson: true,
  showCoverPage: false,
  coverStageText: "الصف الثاني الثانوي — البكالوريا المصرية",
  coverAcademicYear: "2025 / 2026",
  coverContactText: "منصة د. محمود المهدي التعليمية",
  showTableOfContents: false,
  showExamMetaBar: false,
  examDurationText: "45 دقيقة",
  showQuestionPoints: false,
  pointsPerQuestion: 1,
  showBubbleSheet: false,
  examModelVariant: "none",
  showQrCode: true,
  qrUrl: "https://drelmahdy.com",
  showLessonDefinitions: false,
  tasmeeEnabled: false,
  tasmeeStyle: "mixed",
  tasmeePlacement: "dedicated_end",
  tasmeeMaxPerLesson: 4,
  tasmeeLinesPerDef: 2,
  tasmeeShuffle: true,
  _v2Margins: true,
  _v3Editorial: true,
  _v4ExamFeatures: true,
};

const escapeMemoHtml = (val: string) =>
  String(val || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const resolveWordFontFamily = (fontSelect: string): string => {
  const found = FONT_OPTIONS.find((f) => f.value === fontSelect);
  return found ? found.wordFamily : "Tahoma, Arial, sans-serif";
};

const normalizeQuestionKey = (text: string): string =>
  String(text || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");

const isUnusableMatchingQuestion = (rawType: unknown, statement: unknown): boolean => {
  const t = String(rawType || "").trim().toLowerCase();
  if (t === "matching" || t === "match") return true;
  const s = String(statement || "").trim();
  if (/^(صل|طابق)\s+(كل|المصطلحات|ما\s+في\s+العمود)/i.test(s)) return true;
  if (/^match\s+(each|the\s+following|column)/i.test(s)) return true;
  return false;
};

const dedupeNormalizedQuestions = (list: NormalizedQuestion[]): NormalizedQuestion[] => {
  const seen = new Set<string>();
  const out: NormalizedQuestion[] = [];
  for (const item of list) {
    const key = normalizeQuestionKey(item.statement);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
};

// Global sanitizer to purge any "أكاديمية", "[ للمعلم]", or legacy titles from strings
export const sanitizeMemoText = (txt: string) => {
  return (txt || "")
    .replace(/(\s*\[\s*(نموذج الإجابة للمعلم|نموذج الإجابة|نسخة المعلم|نسخة الطالب|للمعلم|للطالب|معلم|طالب|Model Answer|Teacher Copy|Student Copy)\s*\])+/gi, "")
    .replace(/(\s*\(\s*(نموذج الإجابة للمعلم|نموذج الإجابة|نسخة المعلم|نسخة الطالب|للمعلم|للطالب|معلم|طالب|Model Answer|Teacher Copy|Student Copy)\s*\))+/gi, "")
    .replace(/(\s*(نموذج الإجابة للمعلم|نسخة المعلم|نسخة الطالب|\[\s*للمعلم\s*\]|\(\s*للمعلم\s*\)|للمعلم|للطالب))+/gi, "")
    .replace(/أكاديمية\s*/g, "")
    .replace(/خبير وموجه[^•|]+/g, "")
    .trim();
};

interface ThemeConfig {
  accentColor: string;
  secondaryAccent: string;
  softTint: string;
  cardBorderColor: string;
  cardBorderRight: string;
  numBadgeBg: string;
  numBadgeColor: string;
  numBadgeBorder: string;
  headerBorder: string;
  headerTopAccent: string;
  badgeBg: string;
  badgeColor: string;
  badgeBorder: string;
  sealBg: string;
  sealBorder: string;
  sealShadow: string;
  crestBg: string;
  crestBorder: string;
  crestColor: string;
  drTextColor: string;
  drSubTextColor: string;
  drPillBg: string;
  drPillColor: string;
  drPillBorder: string;
  pageNumberBg: string;
  pageNumberColor: string;
  pageNumberBorder: string;
}

const getThemeConfig = (style: MemoSettings["templateStyle"]): ThemeConfig => {
  switch (style) {
    case "modern_cards":
      return {
        accentColor: "#1e3a8a",
        secondaryAccent: "#2563eb",
        softTint: "#eff6ff",
        cardBorderColor: "#bfdbfe",
        cardBorderRight: "3px solid #1e3a8a",
        numBadgeBg: "#eff6ff",
        numBadgeColor: "#1e3a8a",
        numBadgeBorder: "1px solid #93c5fd",
        headerBorder: "2px solid #1e3a8a",
        headerTopAccent: "#1e3a8a",
        badgeBg: "#1e3a8a",
        badgeColor: "#ffffff",
        badgeBorder: "1px solid #1e3a8a",
        sealBg: "#ffffff",
        sealBorder: "1px solid #1e3a8a",
        sealShadow: "none",
        crestBg: "#eff6ff",
        crestBorder: "1px solid #93c5fd",
        crestColor: "#1e3a8a",
        drTextColor: "#1e3a8a",
        drSubTextColor: "#2563eb",
        drPillBg: "#eff6ff",
        drPillColor: "#1e3a8a",
        drPillBorder: "1px solid #bfdbfe",
        pageNumberBg: "#eff6ff",
        pageNumberColor: "#1e3a8a",
        pageNumberBorder: "1px solid #bfdbfe",
      };
    case "quiz_pro":
      return {
        accentColor: "#111827",
        secondaryAccent: "#b45309",
        softTint: "#fffbeb",
        cardBorderColor: "#d1d5db",
        cardBorderRight: "2.5px solid #b45309",
        numBadgeBg: "#111827",
        numBadgeColor: "#ffffff",
        numBadgeBorder: "1px solid #111827",
        headerBorder: "2px double #111827",
        headerTopAccent: "#b45309",
        badgeBg: "#fffbeb",
        badgeColor: "#92400e",
        badgeBorder: "1px solid #fcd34d",
        sealBg: "#ffffff",
        sealBorder: "1.5px solid #111827",
        sealShadow: "none",
        crestBg: "#fffbeb",
        crestBorder: "1px solid #f59e0b",
        crestColor: "#92400e",
        drTextColor: "#111827",
        drSubTextColor: "#b45309",
        drPillBg: "#fffbeb",
        drPillColor: "#92400e",
        drPillBorder: "1px solid #fcd34d",
        pageNumberBg: "#f3f4f6",
        pageNumberColor: "#111827",
        pageNumberBorder: "1px solid #d1d5db",
      };
    case "english_ed":
      return {
        accentColor: "#0f766e",
        secondaryAccent: "#0d9488",
        softTint: "#f0fdfa",
        cardBorderColor: "#99f6e4",
        cardBorderRight: "2.5px solid #0f766e",
        numBadgeBg: "#f0fdfa",
        numBadgeColor: "#0f766e",
        numBadgeBorder: "1px solid #5eead4",
        headerBorder: "1.5px solid #0f766e",
        headerTopAccent: "#0f766e",
        badgeBg: "#0f766e",
        badgeColor: "#ffffff",
        badgeBorder: "1px solid #0f766e",
        sealBg: "#ffffff",
        sealBorder: "1px solid #0f766e",
        sealShadow: "none",
        crestBg: "#f0fdfa",
        crestBorder: "1px solid #5eead4",
        crestColor: "#0f766e",
        drTextColor: "#0f172a",
        drSubTextColor: "#0f766e",
        drPillBg: "#f0fdfa",
        drPillColor: "#0f766e",
        drPillBorder: "1px solid #99f6e4",
        pageNumberBg: "#f0fdfa",
        pageNumberColor: "#0f766e",
        pageNumberBorder: "1px solid #99f6e4",
      };
    case "sheet_classic":
      return {
        accentColor: "#7f3f38",
        secondaryAccent: "#9b564d",
        softTint: "#faf5f4",
        cardBorderColor: "#d6b8b3",
        cardBorderRight: "2px solid #7f3f38",
        numBadgeBg: "#7f3f38",
        numBadgeColor: "#ffffff",
        numBadgeBorder: "1px solid #7f3f38",
        headerBorder: "1.5px solid #7f3f38",
        headerTopAccent: "#7f3f38",
        badgeBg: "#7f3f38",
        badgeColor: "#ffffff",
        badgeBorder: "1px solid #7f3f38",
        sealBg: "#ffffff",
        sealBorder: "1.5px solid #7f3f38",
        sealShadow: "none",
        crestBg: "#faf5f4",
        crestBorder: "1px solid #7f3f38",
        crestColor: "#7f3f38",
        drTextColor: "#7f3f38",
        drSubTextColor: "#7f3f38",
        drPillBg: "#faf5f4",
        drPillColor: "#7f3f38",
        drPillBorder: "1px solid #d6b8b3",
        pageNumberBg: "#faf5f4",
        pageNumberColor: "#7f3f38",
        pageNumberBorder: "1px solid #d6b8b3",
      };
    case "booklet":
      return {
        accentColor: "#0f2952",
        secondaryAccent: "#1e3a8a",
        softTint: "#f1f5f9",
        cardBorderColor: "#cbd5e1",
        cardBorderRight: "2px solid #0f2952",
        numBadgeBg: "#0f2952",
        numBadgeColor: "#ffffff",
        numBadgeBorder: "1px solid #0f2952",
        headerBorder: "2px solid #0f2952",
        headerTopAccent: "#0f2952",
        badgeBg: "#0f2952",
        badgeColor: "#ffffff",
        badgeBorder: "1px solid #0f2952",
        sealBg: "#ffffff",
        sealBorder: "1px solid #0f2952",
        sealShadow: "none",
        crestBg: "#f1f5f9",
        crestBorder: "1px solid #0f2952",
        crestColor: "#0f2952",
        drTextColor: "#0f2952",
        drSubTextColor: "#1e3a8a",
        drPillBg: "#f1f5f9",
        drPillColor: "#0f2952",
        drPillBorder: "1px solid #cbd5e1",
        pageNumberBg: "#f1f5f9",
        pageNumberColor: "#0f2952",
        pageNumberBorder: "1px solid #cbd5e1",
      };
    case "exam":
      return {
        accentColor: "#0f172a",
        secondaryAccent: "#475569",
        softTint: "#f8fafc",
        cardBorderColor: "#cbd5e1",
        cardBorderRight: "2px solid #0f172a",
        numBadgeBg: "#ffffff",
        numBadgeColor: "#0f172a",
        numBadgeBorder: "1.2px solid #0f172a",
        headerBorder: "1.5px solid #0f172a",
        headerTopAccent: "#0f172a",
        badgeBg: "#f8fafc",
        badgeColor: "#0f172a",
        badgeBorder: "1px solid #0f172a",
        sealBg: "#ffffff",
        sealBorder: "1px solid #334155",
        sealShadow: "none",
        crestBg: "#f8fafc",
        crestBorder: "1px solid #0f172a",
        crestColor: "#0f172a",
        drTextColor: "#0f172a",
        drSubTextColor: "#475569",
        drPillBg: "#f8fafc",
        drPillColor: "#0f172a",
        drPillBorder: "1px solid #cbd5e1",
        pageNumberBg: "#f8fafc",
        pageNumberColor: "#0f172a",
        pageNumberBorder: "1px solid #cbd5e1",
      };
    case "tech":
      return {
        accentColor: "#0369a1",
        secondaryAccent: "#0284c7",
        softTint: "#f0f9ff",
        cardBorderColor: "#dbeafe",
        cardBorderRight: "2px solid #0284c7",
        numBadgeBg: "#f0f9ff",
        numBadgeColor: "#0369a1",
        numBadgeBorder: "1px solid #bae6fd",
        headerBorder: "1.5px solid #0284c7",
        headerTopAccent: "#0284c7",
        badgeBg: "#f0f9ff",
        badgeColor: "#0369a1",
        badgeBorder: "1px solid #bae6fd",
        sealBg: "#ffffff",
        sealBorder: "1px solid #bae6fd",
        sealShadow: "none",
        crestBg: "#f0f9ff",
        crestBorder: "1px solid #7dd3fc",
        crestColor: "#0369a1",
        drTextColor: "#0f172a",
        drSubTextColor: "#0369a1",
        drPillBg: "#f0f9ff",
        drPillColor: "#0369a1",
        drPillBorder: "1px solid #bae6fd",
        pageNumberBg: "#f0f9ff",
        pageNumberColor: "#0369a1",
        pageNumberBorder: "1px solid #bae6fd",
      };
    case "emerald":
      return {
        accentColor: "#047857",
        secondaryAccent: "#059669",
        softTint: "#ecfdf5",
        cardBorderColor: "#d1fae5",
        cardBorderRight: "2px solid #059669",
        numBadgeBg: "#ecfdf5",
        numBadgeColor: "#047857",
        numBadgeBorder: "1px solid #a7f3d0",
        headerBorder: "1.5px solid #059669",
        headerTopAccent: "#059669",
        badgeBg: "#ecfdf5",
        badgeColor: "#047857",
        badgeBorder: "1px solid #a7f3d0",
        sealBg: "#ffffff",
        sealBorder: "1px solid #a7f3d0",
        sealShadow: "none",
        crestBg: "#ecfdf5",
        crestBorder: "1px solid #6ee7b7",
        crestColor: "#047857",
        drTextColor: "#0f172a",
        drSubTextColor: "#047857",
        drPillBg: "#ecfdf5",
        drPillColor: "#047857",
        drPillBorder: "1px solid #a7f3d0",
        pageNumberBg: "#ecfdf5",
        pageNumberColor: "#047857",
        pageNumberBorder: "1px solid #a7f3d0",
      };
    case "royal":
      return {
        accentColor: "#92400e",
        secondaryAccent: "#b45309",
        softTint: "#fffbeb",
        cardBorderColor: "#fde68a",
        cardBorderRight: "2px solid #b45309",
        numBadgeBg: "#fffbeb",
        numBadgeColor: "#92400e",
        numBadgeBorder: "1px solid #fcd34d",
        headerBorder: "1.5px solid #b45309",
        headerTopAccent: "#b45309",
        badgeBg: "#fffbeb",
        badgeColor: "#92400e",
        badgeBorder: "1px solid #fcd34d",
        sealBg: "#ffffff",
        sealBorder: "1px solid #fde68a",
        sealShadow: "none",
        crestBg: "#fffbeb",
        crestBorder: "1px solid #fcd34d",
        crestColor: "#92400e",
        drTextColor: "#0f172a",
        drSubTextColor: "#92400e",
        drPillBg: "#fffbeb",
        drPillColor: "#92400e",
        drPillBorder: "1px solid #fde68a",
        pageNumberBg: "#fffbeb",
        pageNumberColor: "#92400e",
        pageNumberBorder: "1px solid #fcd34d",
      };
    case "minimal":
    default:
      return {
        accentColor: "#334155",
        secondaryAccent: "#64748b",
        softTint: "#f8fafc",
        cardBorderColor: "#e2e8f0",
        cardBorderRight: "2px solid #94a3b8",
        numBadgeBg: "#f8fafc",
        numBadgeColor: "#1e293b",
        numBadgeBorder: "1px solid #cbd5e1",
        headerBorder: "1.2px solid #cbd5e1",
        headerTopAccent: "#475569",
        badgeBg: "#f8fafc",
        badgeColor: "#334155",
        badgeBorder: "1px solid #cbd5e1",
        sealBg: "#ffffff",
        sealBorder: "1px solid #e2e8f0",
        sealShadow: "none",
        crestBg: "#f8fafc",
        crestBorder: "1px solid #cbd5e1",
        crestColor: "#334155",
        drTextColor: "#0f172a",
        drSubTextColor: "#64748b",
        drPillBg: "#f8fafc",
        drPillColor: "#334155",
        drPillBorder: "1px solid #e2e8f0",
        pageNumberBg: "#f8fafc",
        pageNumberColor: "#334155",
        pageNumberBorder: "1px solid #e2e8f0",
      };
  }
};

const ARABIC_LETTERS = ["أ", "ب", "ج", "د", "هـ", "و", "ز", "ح"];
const ENGLISH_LETTERS = ["A", "B", "C", "D", "E", "F", "G", "H"];

const SAMPLE_QUESTIONS: QuizQuestion[] = [
  {
    statement: "ما هو المفهوم الأساسي للذكاء الاصطناعي التوليدي (Generative AI)؟",
    options: [
      { text: "توليد محتوى جديد مثل النصوص والصور والأكواد البرمجية", isCorrect: true },
      { text: "البحث في قواعد البيانات التقليدية فقط", isCorrect: false },
      { text: "ضغط الملفات الرقمية وتسريع نقلها", isCorrect: false },
      { text: "حماية الأجهزة من الفيروسات والبرمجيات الخبيثة", isCorrect: false },
    ],
    answer: "توليد محتوى جديد مثل النصوص والصور والأكواد البرمجية",
    explanation: "الذكاء الاصطناعي التوليدي قادر على إنشاء محتوى أصلي وجديد بناءً على البيانات التي تم تدريبه عليها.",
    translation: "What is the primary concept of Generative AI?",
  },
  {
    statement: "تُعد الخوارزميات الجينية أحد نماذج التعلم الآلي المستوحاة من التطور البيولوجي الطبيعي.",
    options: [
      { text: "صواب", isCorrect: true },
      { text: "خطأ", isCorrect: false },
    ],
    answer: "صواب",
    explanation: "الخوارزميات الجينية تحاكي عملية الانتقاء الطبيعي والوراثة للوصول إلى الحلول المثلى.",
    translation: "Genetic algorithms are machine learning models inspired by biological evolution.",
  },
  {
    statement: "اذكر باختصار مع التوضيح ثلاثة استخدامات رئيسية للذكاء الاصطناعي في قطاع التعليم الحديث.",
    options: [],
    answer: "1. تخصيص مسارات التعلم لكل طالب وفق قدراته الفردية.\n2. التصحيح الآلي للواجبات والتقييم الفوري.\n3. توفير معلمين افتراضيين ومساعدين أذكياء متاحين على مدار الساعة.",
    explanation: "يسهم الذكاء الاصطناعي في تحسين كفاءة التعليم ومراعاة الفروق الفردية بين المتعلمين.",
    translation: "Briefly state and explain three major applications of AI in modern education.",
  },
];

function textValue(val: any): string {
  if (val == null) return "";
  if (typeof val === "string") return val.trim();
  if (typeof val === "object") {
    return textValue(val.statement || val.prompt || val.text || val.question || val.definition || val.value || "");
  }
  return String(val).trim();
}

function normalizeType(raw: string | undefined): "MCQ" | "TRUE_FALSE" | "ESSAY" | "DEFINITION" | "TEXT" {
  if (!raw) return "MCQ";
  const s = String(raw).toUpperCase().trim();
  if (s.includes("TF") || s.includes("TRUE") || s.includes("FALSE") || s.includes("صواب") || s.includes("خطأ") || s === "BOOLEAN") {
    return "TRUE_FALSE";
  }
  if (s.includes("ESSAY") || s.includes("مقال") || s.includes("OPEN") || s.includes("WRITTEN") || s.includes("SUBJECTIVE")) {
    return "ESSAY";
  }
  if (s.includes("DEF") || s.includes("تعريف") || s.includes("TERM") || s.includes("CONCEPT")) {
    return "DEFINITION";
  }
  if (s.includes("TEXT") || s.includes("NOTE") || s.includes("ملاحظة")) {
    return "TEXT";
  }
  return "MCQ";
}

function normalizeQuestion(raw: any, i: number = 0): NormalizedQuestion {
  const statement = textValue(
    raw.statement ?? raw.prompt ?? raw.question ?? raw.questionText ?? raw.text ?? raw.definition ?? "",
  );
  let opt = raw.options ?? raw.choices ?? raw.answers ?? [];
  if (!Array.isArray(opt)) {
    opt = Object.entries(opt).map(([k, v]) => ({ label: k, text: textValue(v) }));
  }

  const explicitType =
    raw.questionType ??
    raw.question?.questionType ??
    raw.type ??
    raw.question?.type ??
    raw.question_type ??
    raw.category;

  let type: "MCQ" | "TRUE_FALSE" | "ESSAY" | "DEFINITION" | "TEXT";

  if (explicitType) {
    type = normalizeType(explicitType);
  } else if (raw.definition) {
    type = "DEFINITION";
  } else if (raw.modelAnswer || raw.model_answer || raw.answerTranslation || raw.answer_translation) {
    type = "ESSAY";
  } else if (opt && opt.length > 0) {
    type = opt.length === 2 ? "TRUE_FALSE" : "MCQ";
  } else {
    type = "ESSAY";
  }

  if (type === "MCQ" && (!opt || opt.length === 0) && (raw.answer || raw.modelAnswer || raw.model_answer)) {
    type = "ESSAY";
  }

  const options = opt.map((o: any, idx: number) => ({
    text: textValue(o),
    isCorrect: Boolean(o?.isCorrect || (typeof raw.correctIndex === "number" && raw.correctIndex === idx)),
    id: o?.id ?? idx,
  }));

  let ans = textValue(raw.answer ?? raw.correctAnswer ?? raw.modelAnswer ?? raw.model_answer ?? "");
  if (!ans && typeof raw.correctIndex === "number" && options[raw.correctIndex]) {
    ans = options[raw.correctIndex].text;
  }

  let translation = textValue(
    raw.translation ?? raw.arabicTranslation ?? raw.translation_ar ?? raw.promptTranslation ?? "",
  );
  if (raw.answerTranslation && type === "ESSAY") {
    translation = translation
      ? `${translation}\n[ترجمة الإجابة]: ${raw.answerTranslation}`
      : `[ترجمة الإجابة]: ${raw.answerTranslation}`;
  }

  return {
    id: raw.id ?? `q-${Date.now()}-${i}`,
    type,
    statement,
    options,
    answer: String(ans),
    explanation: textValue(raw.explanation ?? raw.reason ?? raw.justification ?? ""),
    translation,
    unit: textValue(raw.unit ?? raw._unit ?? raw.unit_title ?? raw.question?.unit ?? "").trim() || undefined,
    lesson: textValue(raw.lesson ?? raw._lesson ?? raw.lesson_title ?? raw.question?.lesson ?? "").trim() || undefined,
    enabled: raw.enabled !== false,
    _source: i,
  };
}

interface ParsedJsonSection {
  id: string;
  title: string;
  path: string;
  count: number;
  questions: any[];
}

function parseJsonSections(data: any): ParsedJsonSection[] {
  const sections: ParsedJsonSection[] = [];

  function walk(node: any, path: string = "", name: string = "") {
    if (!node) return;

    if (Array.isArray(node.essayQuestions) && node.essayQuestions.length > 0) {
      const parentTitle =
        node.lesson || node.lessonName || node.unit || node.unitName || node.title || name || "أسئلة مقالية";
      sections.push({
        id: `sec-${sections.length}-${Math.random().toString(36).substring(2, 7)}`,
        title: `${parentTitle} (مقالي / Essay)`,
        path: path ? `${path} > ${parentTitle} (مقالي)` : `${parentTitle} (مقالي)`,
        count: node.essayQuestions.length,
        questions: node.essayQuestions.map((q: any) => ({ ...q, type: "ESSAY" })),
      });
    }

    if (Array.isArray(node.mcqQuestions) && node.mcqQuestions.length > 0) {
      const parentTitle =
        node.lesson || node.lessonName || node.unit || node.unitName || node.title || name || "اختيار من متعدد";
      sections.push({
        id: `sec-${sections.length}-${Math.random().toString(36).substring(2, 7)}`,
        title: `${parentTitle} (MCQ)`,
        path: path ? `${path} > ${parentTitle} (MCQ)` : `${parentTitle} (MCQ)`,
        count: node.mcqQuestions.length,
        questions: node.mcqQuestions.map((q: any) => ({ ...q, type: "MCQ" })),
      });
    }

    const qList =
      node.questions ||
      node.items ||
      node.questionsList ||
      node.questions_list ||
      node.allQuestions;
    if (Array.isArray(qList) && qList.length > 0) {
      const title =
        node.title ||
        node.name ||
        node.unit ||
        node.unitName ||
        node.lesson ||
        node.lessonName ||
        name ||
        `قسم ${sections.length + 1}`;
      sections.push({
        id: `sec-${sections.length}-${Math.random().toString(36).substring(2, 7)}`,
        title,
        path: path ? `${path} > ${title}` : title,
        count: qList.length,
        questions: qList,
      });
      return;
    }

    if (Array.isArray(node)) {
      if (!node.length) return;
      const isQuestionArray = node.some(
        (x) =>
          x &&
          (x.prompt ||
            x.statement ||
            x.question ||
            x.options ||
            x.modelAnswer),
      );
      if (isQuestionArray) {
        const title = name || `مجموعة أسئلة (${node.length})`;
        sections.push({
          id: `sec-${sections.length}-${Math.random().toString(36).substring(2, 7)}`,
          title,
          path: path ? `${path} > ${title}` : title,
          count: node.length,
          questions: node,
        });
        return;
      }
      node.forEach((item, idx) => {
        walk(item, path ? `${path}[${idx}]` : `[${idx}]`, `${name || "عنصر"} ${idx + 1}`);
      });
      return;
    }

    if (typeof node === "object") {
      Object.keys(node).forEach((key) => {
        if (key === "essayQuestions" || key === "mcqQuestions") return;
        const val = node[key];
        const nextPath = path ? `${path} > ${key}` : key;
        walk(val, nextPath, key);
      });
    }
  }

  walk(data);
  return sections;
}

interface MemoStudioTabProps {
  quizzes?: any[];
  learningCourses?: any[];
  adminApi: <T>(endpoint: string, options?: any) => Promise<T>;
  onNavigateToQuizzes?: () => void;
}

export const MemoStudioTab: React.FC<MemoStudioTabProps> = ({
  quizzes = [],
  learningCourses = [],
  adminApi,
  onNavigateToQuizzes,
}) => {
  const { toast } = useToast();

  // 4 Main Configuration Steps
  const [activeStep, setActiveStep] = useState<"step1_source" | "step2_distribute" | "step3_design" | "step4_questions">("step1_source");
  const [contentSourceTab, setContentSourceTab] = useState<"curriculum" | "quizzes" | "external">("curriculum");

  // Step 1: Hierarchical Stage & Track Selectors
  const [stageGradeFilter, setStageGradeFilter] = useState<"2nd" | "1st" | "other">("2nd");
  const [stageTrackFilter, setStageTrackFilter] = useState<"ar" | "en">("ar");

  // Step 2: Multi-Type Selection & Distribution
  const [selectedQuestionTypes, setSelectedQuestionTypes] = useState<("MCQ" | "TRUE_FALSE" | "ESSAY")[]>([
    "MCQ",
    "TRUE_FALSE",
    "ESSAY",
  ]);
  const [lessonAllocations, setLessonAllocations] = useState<Record<string, { mcq: number; tf: number; essay: number }>>({});
  const [targetBatchCount, setTargetBatchCount] = useState<number>(20);
  const [isPrinting, setIsPrinting] = useState<boolean>(false);

  // Settings State
  const [settings, setSettings] = useState<MemoSettings>(() => {
    try {
      const saved = localStorage.getItem("drelmahdy_memo_settings");
      if (saved) {
        const parsed = JSON.parse(saved);
        parsed.showWatermark = false;
        if (parsed.subHeaderText) parsed.subHeaderText = sanitizeMemoText(parsed.subHeaderText);
        if (parsed.headerText) parsed.headerText = sanitizeMemoText(parsed.headerText);
        if (parsed.watermarkText) parsed.watermarkText = sanitizeMemoText(parsed.watermarkText);
        if (parsed.footerText) parsed.footerText = sanitizeMemoText(parsed.footerText);
        // Migrate legacy saved defaults cleanly so the crisp publication layout applies right away
        if (!parsed._v3Editorial) {
          if (parsed.topMm === 34 || parsed.topMm === undefined) parsed.topMm = 12;
          if (parsed.continuationTopMm === 12 || parsed.continuationTopMm === undefined) parsed.continuationTopMm = 10;
          if (parsed.bottomMm === 10 || parsed.bottomMm === undefined) parsed.bottomMm = 12;
          if (parsed.rightMm === 12 || parsed.rightMm === undefined) parsed.rightMm = 13;
          if (parsed.leftMm === 12 || parsed.leftMm === undefined) parsed.leftMm = 13;
          if (parsed.fontSize === 11.5 || parsed.fontSize === undefined) parsed.fontSize = 10.5;
          if (parsed.lineHeight === 1.55 || parsed.lineHeight === 1.5 || parsed.lineHeight === undefined) parsed.lineHeight = 1.52;
          if (parsed.templateStyle === "royal" || !parsed.templateStyle) parsed.templateStyle = "minimal";
          if (parsed.cardStyle === "lines" || !parsed.cardStyle) parsed.cardStyle = "none";
          if (!parsed.layoutColumns) parsed.layoutColumns = 1;
          parsed._v2Margins = true;
          parsed._v3Editorial = true;
        }
        if (!parsed._v4ExamFeatures) {
          if (!parsed.essayLines || parsed.essayLines === 0) parsed.essayLines = 4;
          if (!parsed.essaySpaceStyle) parsed.essaySpaceStyle = "box_lines";
          parsed._v4ExamFeatures = true;
        }
        return { ...DEFAULT_SETTINGS, ...parsed };
      }
      return DEFAULT_SETTINGS;
    } catch {
      return DEFAULT_SETTINGS;
    }
  });

  const [questions, setQuestions] = useState<NormalizedQuestion[]>(() =>
    SAMPLE_QUESTIONS.map(normalizeQuestion),
  );
  const [isEditingDocTitle, setIsEditingDocTitle] = useState<boolean>(false);
  const [mobileWorkspaceTab, setMobileWorkspaceTab] = useState<"config" | "preview">("config");

  // Multi-level JSON Import State
  const [jsonInput, setJsonInput] = useState<string>("");
  const [detectedJsonSections, setDetectedJsonSections] = useState<ParsedJsonSection[]>([]);
  const [selectedSectionIds, setSelectedSectionIds] = useState<string[]>([]);
  const [showJsonSectionPicker, setShowJsonSectionPicker] = useState<boolean>(false);

  // Curriculum Bank tree
  const [treeData, setTreeData] = useState<any[]>([]);
  const [loadingTree, setLoadingTree] = useState(false);
  const [selectedStageName, setSelectedStageName] = useState<string>("");
  const [selectedLessons, setSelectedLessons] = useState<Array<{
    unit: string;
    lesson: string;
    totalQuestions?: number;
    mcqCount?: number;
    tfCount?: number;
    totalEssays?: number;
  }>>([]);
  const [expandedUnits, setExpandedUnits] = useState<Record<string, boolean>>({});
  const [isLoadingQuestions, setIsLoadingQuestions] = useState(false);

  // Multi-Model Disjoint Exam Generator State
  const [genUnit, setGenUnit] = useState<string>("");
  const [genModelCount, setGenModelCount] = useState<number>(5);
  const [genMcqCount, setGenMcqCount] = useState<number>(50);
  const [genTfCount, setGenTfCount] = useState<number>(0);
  const [genEssayCount, setGenEssayCount] = useState<number>(10);
  const [genPreferOptimal, setGenPreferOptimal] = useState<boolean>(true);
  const [generatingModels, setGeneratingModels] = useState<boolean>(false);
  const [generatedModels, setGeneratedModels] = useState<Array<{
    modelIndex: number;
    title: string;
    questions: NormalizedQuestion[];
    counts: { mcq: number; tf: number; essay: number; total: number };
    warnings?: string[];
  }>>([]);
  const [activeModelIdx, setActiveModelIdx] = useState<number>(0);

  // Question editing modal & creation
  const [editingQuestion, setEditingQuestion] = useState<{
    index: number;
    data: NormalizedQuestion;
  } | null>(null);
  const [showAddQuestionModal, setShowAddQuestionModal] = useState<boolean>(false);

  // Pagination and view state
  const [pageIndex, setPageIndex] = useState<number>(0);
  const [showAllPages, setShowAllPages] = useState<boolean>(true);
  const [scale, setScale] = useState<number>(0.72);
  const [autoScale, setAutoScale] = useState<boolean>(true);
  const [warnings, setWarnings] = useState<string[]>([]);

  const paperAreaRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [lessonDefinitionsMap, setLessonDefinitionsMap] = useState<Record<string, LessonDefinitionItem[]>>({});
  const [editingDefLessonKey, setEditingDefLessonKey] = useState<string | null>(null);
  const [defDraftText, setDefDraftText] = useState<string>("");
  const [loadingKholasaDefs, setLoadingKholasaDefs] = useState<boolean>(false);
  const [editingSingleDef, setEditingSingleDef] = useState<{
    lessonKey: string;
    defIndex: number;
    term: string;
    definition: string;
    translation: string;
  } | null>(null);

  // Question Swapper / Bank Picker state (swap OR append questions from same lesson / unit / bank)
  const [swappingQuestionIndex, setSwappingQuestionIndex] = useState<number | null>(null);
  const [swapModalMode, setSwapModalMode] = useState<"replace" | "append">("replace");
  const [swapScope, setSwapScope] = useState<"lesson" | "unit" | "selected_lessons">("lesson");
  const [swapTypeFilter, setSwapTypeFilter] = useState<"SAME" | "ALL" | "MCQ" | "TRUE_FALSE" | "ESSAY">("SAME");
  const [swapSearch, setSwapSearch] = useState<string>("");
  const [swapCandidates, setSwapCandidates] = useState<NormalizedQuestion[]>([]);
  const [loadingSwapCandidates, setLoadingSwapCandidates] = useState<boolean>(false);
  const [quickSwappingIndex, setQuickSwappingIndex] = useState<number | null>(null);
  const bankPoolCacheRef = useRef<Map<string, NormalizedQuestion[]>>(new Map());

  useEffect(() => {
    ensureMemoGoogleFontsLoaded();
  }, []);

  useEffect(() => {
    const targetUrl = (settings.qrUrl || "https://drelmahdy.com").trim();
    if (!targetUrl || (!settings.showQrCode && !settings.showCoverPage)) {
      setQrDataUrl("");
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(targetUrl, { width: 180, margin: 1, color: { dark: "#0f172a", light: "#ffffff" } })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl("");
      });
    return () => {
      cancelled = true;
    };
  }, [settings.qrUrl, settings.showQrCode, settings.showCoverPage]);

  const isArabicText = (text: string) => /[\u0600-\u06FF]/.test(text || "");

  // Save settings locally
  useEffect(() => {
    try {
      localStorage.setItem("drelmahdy_memo_settings", JSON.stringify(settings));
    } catch (e) {
      console.warn("Storage error", e);
    }
  }, [settings]);

  // Load Question Bank Tree
  const loadTree = async () => {
    try {
      setLoadingTree(true);
      const res = await adminApi<any>("/api/admin/learning/test-bank/tree");
      if (res && Array.isArray(res.tree) && res.tree.length > 0) {
        setTreeData(res.tree);
      }
    } catch (err) {
      console.warn("Could not load question bank tree", err);
    } finally {
      setLoadingTree(false);
    }
  };

  useEffect(() => {
    loadTree();
  }, []);

  // Hierarchical Stage Selector logic: isolates Arabic vs Languages cleanly!
  useEffect(() => {
    if (!treeData.length) return;

    const matched = treeData.filter((st) => {
      const name = String(st.stage || "").toLowerCase();
      const isLang = name.includes("لغات") || name.includes("languages") || name.includes("language");
      if (stageTrackFilter === "en" && !isLang) return false;
      if (stageTrackFilter === "ar" && isLang) return false;

      if (stageGradeFilter === "2nd") {
        return name.includes("ثاني") || name.includes("تانية") || name.includes("2nd") || name.includes("second");
      }
      if (stageGradeFilter === "1st") {
        return name.includes("أول") || name.includes("أولى") || name.includes("1st") || name.includes("first");
      }
      return true;
    });

    if (matched.length > 0) {
      if (!selectedStageName || !matched.some((m) => m.stage === selectedStageName)) {
        setSelectedStageName(matched[0].stage);
      }
    } else if (treeData.length > 0 && !selectedStageName) {
      setSelectedStageName(treeData[0].stage);
    }
  }, [treeData, stageGradeFilter, stageTrackFilter]);

  // Active stage and units in tree (always sorted sequentially by Unit -> Lesson order)
  const activeTreeStage = treeData.find((st) => st.stage === selectedStageName);
  const stageUnits = useMemo(() => {
    const rawUnits = activeTreeStage?.units || [];
    return [...rawUnits]
      .sort((a: any, b: any) => {
        const diff = parseUnitSortOrder(a.unit || "") - parseUnitSortOrder(b.unit || "");
        return diff !== 0 ? diff : (a.unit || "").localeCompare(b.unit || "", "ar");
      })
      .map((u: any) => ({
        ...u,
        lessons: Array.isArray(u.lessons)
          ? [...u.lessons].sort((a: any, b: any) => {
              const diff = parseLessonSortOrder(a.lesson || "") - parseLessonSortOrder(b.lesson || "");
              return diff !== 0 ? diff : (a.lesson || "").localeCompare(b.lesson || "", "ar");
            })
          : [],
      }));
  }, [activeTreeStage]);

  // Auto-expand first unit when stage changes
  useEffect(() => {
    if (stageUnits.length > 0) {
      setExpandedUnits((prev) => {
        if (Object.keys(prev).length === 0) {
          return { [stageUnits[0].unit]: true };
        }
        return prev;
      });
    }
  }, [stageUnits]);

  useEffect(() => {
    if (stageUnits.length > 0 && (!genUnit || !stageUnits.some((u: any) => u.unit === genUnit))) {
      setGenUnit(stageUnits[0].unit);
    }
  }, [stageUnits, genUnit]);

  const handleGenerateModels = async () => {
    const unitToUse = genUnit || stageUnits[0]?.unit || "";
    if (!unitToUse) {
      toast({ title: "اختر الوحدة أولاً", variant: "destructive" });
      return;
    }
    if (genMcqCount + genTfCount + genEssayCount === 0) {
      toast({ title: "حدد عدد الأسئلة لنوع واحد على الأقل", variant: "destructive" });
      return;
    }
    setGeneratingModels(true);
    try {
      const res = await adminApi<{
        unit: string;
        available: { mcq: number; tf: number; essay: number };
        models: Array<{
          modelIndex: number;
          title: string;
          questions: any[];
          counts: { mcq: number; tf: number; essay: number; total: number };
          warnings?: string[];
        }>;
      }>("/api/admin/learning/test-bank/generate-models", {
        method: "POST",
        body: JSON.stringify({
          unit: unitToUse,
          stage: selectedStageName || undefined,
          modelCount: genModelCount,
          mcqCount: genMcqCount,
          tfCount: genTfCount,
          essayCount: genEssayCount,
          preferOptimal: genPreferOptimal,
        }),
      });
      const normalizedModels = (res.models || []).map((m) => ({
        ...m,
        questions: (m.questions || []).map(normalizeQuestion),
      }));
      if (normalizedModels.length === 0 || normalizedModels[0].questions.length === 0) {
        toast({ title: "لا توجد أسئلة كافية في هذه الوحدة", variant: "destructive" });
        return;
      }
      setGeneratedModels(normalizedModels);
      setActiveModelIdx(0);
      setQuestions(normalizedModels[0].questions);
      setSettings((s) => ({
        ...s,
        examModelVariant: "none",
        subHeaderText: `${unitToUse} — ${normalizedModels[0].title}`,
      }));
      setPageIndex(0);
      setMobileWorkspaceTab("preview");
      const warnCount = normalizedModels.reduce((acc, m) => acc + (m.warnings?.length || 0), 0);
      toast({
        title: `تم توليد ${normalizedModels.length} نماذج مختلفة كلياً ✅`,
        description: warnCount > 0
          ? `متاح بالبنك: ${res.available.mcq} اختياري • ${res.available.tf} صح/خطأ • ${res.available.essay} مقالي`
          : `كل نموذج يحتوي ${normalizedModels[0].questions.length} سؤال بدون أي تكرار بين النماذج`,
      });
    } catch (err: any) {
      toast({
        title: "تعذر توليد النماذج",
        description: err?.message || "حدث خطأ أثناء التوليد",
        variant: "destructive",
      });
    } finally {
      setGeneratingModels(false);
    }
  };

  const handleSwitchGeneratedModel = (targetIdx: number) => {
    if (targetIdx < 0 || targetIdx >= generatedModels.length || targetIdx === activeModelIdx) return;
    const updatedModels = generatedModels.map((m, idx) =>
      idx === activeModelIdx
        ? {
            ...m,
            questions: [...questions],
            counts: {
              mcq: questions.filter((q) => q.type === "MCQ").length,
              tf: questions.filter((q) => q.type === "TRUE_FALSE").length,
              essay: questions.filter((q) => q.type === "ESSAY").length,
              total: questions.length,
            },
          }
        : m
    );
    setGeneratedModels(updatedModels);
    setActiveModelIdx(targetIdx);
    const nextModel = updatedModels[targetIdx];
    setQuestions(nextModel.questions);
    const unitLabel = genUnit || nextModel.questions[0]?.unit || "";
    setSettings((s) => ({
      ...s,
      subHeaderText: unitLabel ? `${unitLabel} — ${nextModel.title}` : nextModel.title,
    }));
    setPageIndex(0);
  };

  // Sync lessonAllocations with selectedLessons
  useEffect(() => {
    setLessonAllocations((prev) => {
      const next = { ...prev };
      selectedLessons.forEach((item) => {
        const key = `${item.unit}:::${item.lesson}`;
        if (!next[key]) {
          next[key] = { mcq: 0, tf: 0, essay: 0 };
        }
      });
      return next;
    });
  }, [selectedLessons]);

  // Printable region in mm (Page 1 & Continuation pages respect exact user margins)
  const region = useMemo(() => {
    const top = Math.max(6, Math.min(80, settings.topMm || 12));
    const contTop = Math.max(6, Math.min(80, settings.continuationTopMm ?? 10));
    const bottom = Math.max(8, Math.min(60, settings.bottomMm || 12));
    const right = Math.max(6, Math.min(45, settings.rightMm || 13));
    const left = Math.max(6, Math.min(45, settings.leftMm || 13));
    return {
      top,
      contTop,
      bottom,
      right,
      left,
      width: 210 - right - left,
      height: 297 - top - bottom,
    };
  }, [settings.topMm, settings.continuationTopMm, settings.bottomMm, settings.rightMm, settings.leftMm]);

  // Auto-scale preview canvas
  useEffect(() => {
    if (!autoScale) return;
    const updateScale = () => {
      if (paperAreaRef.current) {
        const availableW = paperAreaRef.current.clientWidth - 32;
        const a4PxW = (210 * 96) / 25.4;
        const calc = Math.min(1.0, Math.max(0.45, availableW / a4PxW));
        setScale(parseFloat(calc.toFixed(2)));
      }
    };
    updateScale();
    window.addEventListener("resize", updateScale);
    return () => window.removeEventListener("resize", updateScale);
  }, [autoScale]);

  // Offscreen measurement engine (includes exact top/bottom margins so pagination never overflows footer)
  const measureHeight = (html: string, widthMm: number): number => {
    if (!measureRef.current) return 30;
    const holder = measureRef.current;
    holder.style.width = `${widthMm}mm`;
    holder.style.display = "flow-root";
    holder.style.padding = "0";
    holder.style.border = "0";
    holder.style.boxSizing = "border-box";
    holder.style.direction = settings.contentDir;
    holder.style.fontFamily = settings.fontSelect;
    holder.style.fontSize = `${settings.fontSize}pt`;
    holder.style.lineHeight = `${settings.lineHeight}`;
    holder.innerHTML = html;
    const el = holder.firstElementChild as HTMLElement;
    if (!el) return 30;
    const style = window.getComputedStyle(el);
    const mt = parseFloat(style.marginTop) || 0;
    const mb = parseFloat(style.marginBottom) || 0;
    const px = Math.max(holder.getBoundingClientRect().height, el.getBoundingClientRect().height + mt + mb);
    return px / (96 / 25.4);
  };

  // Student header strip HTML (clean, editorial, zero heavy boxes)
  const studentStripHtml = useMemo(() => {
    const theme = getThemeConfig(settings.templateStyle);
    const isRtl = settings.contentDir === "rtl";
    if (settings.templateStyle === "exam" || settings.templateStyle === "booklet" || settings.templateStyle === "quiz_pro") {
      return `<div style="border-bottom:1px solid ${theme.cardBorderColor};padding:1.2mm 0 2mm;display:grid;grid-template-columns:1.5fr 1fr 1fr 0.9fr;gap:2.5mm;font-size:8.5pt;color:#0f172a;margin-bottom:3.2mm;font-weight:600;">
        <div>${isRtl ? "الاسم:" : "Name:"} <span style="display:inline-block;width:28mm;border-bottom:1px dotted #64748b;"></span></div>
        <div>${isRtl ? "المجموعة:" : "Group:"} <span style="display:inline-block;width:18mm;border-bottom:1px dotted #64748b;"></span></div>
        <div>${isRtl ? "التاريخ:" : "Date:"} <span style="display:inline-block;width:18mm;border-bottom:1px dotted #64748b;"></span></div>
        <div style="text-align:${isRtl ? "left" : "right"};">${isRtl ? "الدرجة: [ &nbsp; / &nbsp; ]" : "Score: [ &nbsp; / &nbsp; ]"}</div>
      </div>`;
    }
    return `<div style="border-bottom:1px solid ${theme.cardBorderColor};padding:1mm 0 1.8mm;display:flex;gap:4mm;justify-content:space-between;flex-wrap:wrap;font-size:8.4pt;color:#334155;margin-bottom:3mm;">
      <span style="white-space:nowrap;flex:1.4;min-width:30mm;"><strong>${isRtl ? "اسم الطالب:" : "Student:"}</strong> <span style="display:inline-block;width:28mm;border-bottom:1px dotted #94a3b8;"></span></span>
      <span style="white-space:nowrap;flex:1;min-width:24mm;"><strong>${isRtl ? "المجموعة:" : "Group:"}</strong> <span style="display:inline-block;width:20mm;border-bottom:1px dotted #94a3b8;"></span></span>
      <span style="white-space:nowrap;flex:1;min-width:24mm;"><strong>${isRtl ? "التاريخ:" : "Date:"}</strong> <span style="display:inline-block;width:18mm;border-bottom:1px dotted #94a3b8;"></span></span>
    </div>`;
  }, [settings.templateStyle, settings.contentDir]);

  const getDensityMetrics = (density: MemoSettings["density"]) =>
  ({
    compact: { pad: "1.1mm 0", gap: "0.9mm 2.5mm", qGap: 1.8 },
    balanced: { pad: "1.6mm 0", gap: "1.2mm 3.5mm", qGap: 3.0 },
    comfortable: { pad: "2.2mm 0", gap: "1.8mm 4.5mm", qGap: 4.5 },
  }[density || "balanced"]);

  const computeOptionColCount = (
    opts: Array<{ text: string }>,
    optionLayout: MemoSettings["optionLayout"],
    columnsMode: 1 | 2 = 1,
  ): 1 | 2 | 4 => {
    if (optionLayout === "four") return columnsMode === 2 ? 2 : opts.length <= 2 ? 2 : 4;
    if (optionLayout === "two") return 2;
    if (optionLayout === "one") return 1;
    const maxLen = Math.max(...opts.map((o) => (o.text || "").trim().length), 0);
    if (columnsMode === 2) {
      return maxLen <= 22 ? 2 : 1;
    }
    if (maxLen <= 20 && opts.length <= 4) return opts.length <= 2 ? 2 : 4;
    if (maxLen <= 54) return 2;
    return 1;
  };

  const getSectionHeading = (type: NormalizedQuestion["type"], indexOrder: number): string => {
    const ordinalsAr = ["أولاً", "ثانياً", "ثالثاً", "رابعاً", "خامساً"];
    const ordinalsEn = ["First", "Second", "Third", "Fourth", "Fifth"];
    const isRtlDoc = settings.contentDir === "rtl";
    const ord = isRtlDoc
      ? (ordinalsAr[indexOrder] || `${indexOrder + 1}`)
      : (ordinalsEn[indexOrder] || `Part ${indexOrder + 1}`);
    const labels: Record<NormalizedQuestion["type"], { ar: string; en: string }> = {
      MCQ: { ar: "اختر الإجابة الصحيحة مما يلي", en: "Choose the correct answer" },
      TRUE_FALSE: { ar: "ضع علامة (✓) أمام العبارة الصحيحة أو (✗) أمام العبارة الخاطئة", en: "Mark True or False" },
      ESSAY: { ar: "أجب عن الأسئلة المقالية التالية", en: "Answer the following essay questions" },
      DEFINITION: { ar: "المصطلحات والتعريفات", en: "Key Terms & Definitions" },
      TEXT: { ar: "ملاحظات وإرشادات", en: "Notes & Instructions" },
    };
    const l = labels[type] || labels.MCQ;
    return isRtlDoc ? `${ord}: ${l.ar}` : `${ord}: ${l.en}`;
  };

  // Publication-grade card HTML generator: clean editorial hanging-indent numbering, no circles or box clutter
  const getCardHtml = (q: NormalizedQuestion, qNumber: number, sectionHeader?: string) => {
    const theme = getThemeConfig(settings.templateStyle);
    const stmtIsArabic = isArabicText(q.statement);
    const stmtDir = stmtIsArabic ? "rtl" : "ltr";
    const stmtAlign = stmtIsArabic ? "right" : "left";
    const isTwoCol = settings.layoutColumns === 2;

    const typeLabel = {
      MCQ: stmtIsArabic ? "اختيار من متعدد" : "Multiple Choice",
      TRUE_FALSE: stmtIsArabic ? "صواب أم خطأ" : "True / False",
      ESSAY: stmtIsArabic ? "سؤال مقالي" : "Essay",
      DEFINITION: stmtIsArabic ? "تعريف ومصطلح" : "Definition",
      TEXT: stmtIsArabic ? "ملاحظة هامة" : "Note",
    }[q.type];

    const densityConfig = getDensityMetrics(settings.density);

    const isBooklet = settings.templateStyle === "booklet";
    const isSheetClassic = settings.templateStyle === "sheet_classic";

    const sectionBannerHtml = sectionHeader
      ? isSheetClassic
        ? `<div style="margin-top:1.8mm;margin-bottom:${Math.max(1.2, densityConfig.qGap)}mm;padding:1.2mm 3mm;background:#7f3f38;border-radius:999px;font-size:0.92em;font-weight:800;color:#ffffff;direction:${settings.contentDir};text-align:center;break-after:avoid;page-break-after:avoid;line-height:1.35;">${formatBidiSectionTitleHtml(sectionHeader, true)}</div>`
        : isBooklet
          ? `<div style="margin-top:2.2mm;margin-bottom:${Math.max(1.2, densityConfig.qGap - 0.3)}mm;padding:1.4mm 3mm;background:#0f2952;border-radius:1.4mm;font-size:0.95em;font-weight:800;color:#ffffff;direction:${settings.contentDir};text-align:${settings.contentDir === "rtl" ? "right" : "left"};break-after:avoid;page-break-after:avoid;display:flex;align-items:center;justify-content:space-between;gap:2mm;"><span style="min-width:0;line-height:1.35;">${formatBidiSectionTitleHtml(sectionHeader, true)}</span><span style="font-size:0.78em;font-weight:600;color:#e2e8f0;white-space:nowrap;">${settings.contentDir === "rtl" ? "د. محمود المهدي" : "Dr. Mahmoud Elmahdy"}</span></div>`
          : `<div style="margin-top:2.5mm;margin-bottom:${densityConfig.qGap}mm;padding:1.4mm 2.8mm;background:${theme.accentColor}12;border-${settings.contentDir === "rtl" ? "right" : "left"}:3px solid ${theme.accentColor};border-radius:1mm;font-size:0.96em;font-weight:800;color:${theme.accentColor};direction:${settings.contentDir};text-align:${settings.contentDir === "rtl" ? "right" : "left"};break-after:avoid;page-break-after:avoid;line-height:1.35;">${formatBidiSectionTitleHtml(sectionHeader, true)}</div>`
      : "";

    if (q.type === "TEXT") {
      return `<div style="break-inside:avoid;margin-bottom:${densityConfig.qGap}mm;">${sectionBannerHtml}<div style="border-${stmtIsArabic ? "right" : "left"}:2.5px solid ${theme.accentColor};padding:1.2mm 2.5mm;white-space:pre-wrap;line-height:inherit;direction:${stmtDir};text-align:${stmtAlign};">${escapeMemoHtml(q.statement)}</div></div>`;
    }

    if (q.type === "DEFINITION") {
      const defAnsIsArabic = isArabicText(q.answer);
      return `<div style="break-inside:avoid;margin-bottom:${densityConfig.qGap}mm;">${sectionBannerHtml}<div style="border-${stmtIsArabic ? "right" : "left"}:2px solid ${theme.accentColor};padding:1mm 2.5mm;direction:${stmtDir};text-align:${stmtAlign};">
        <div style="font-weight:700;color:#0f172a;">${escapeMemoHtml(q.statement)}</div>
        ${settings.showAnswers && q.answer ? `<div style="margin-top:1mm;white-space:pre-wrap;color:#334155;direction:${defAnsIsArabic ? "rtl" : "ltr"};text-align:${defAnsIsArabic ? "right" : "left"};">${escapeMemoHtml(q.answer)}</div>` : ""}
      </div></div>`;
    }

    const opts =
      q.options && q.options.length
        ? q.options
        : q.type === "TRUE_FALSE"
          ? [{ text: stmtIsArabic ? "صواب" : "True" }, { text: stmtIsArabic ? "خطأ" : "False" }]
          : [];

    const colCount = computeOptionColCount(opts, settings.optionLayout, isTwoCol ? 2 : 1);
    const colStyle =
      colCount === 4
        ? "grid-template-columns: repeat(4, minmax(0, 1fr));"
        : colCount === 2
          ? "grid-template-columns: repeat(2, minmax(0, 1fr));"
          : "grid-template-columns: 1fr;";

    const optionsHtml = opts.length
      ? isBooklet && q.type === "TRUE_FALSE"
        ? `<div style="margin-top:0.9mm;font-size:0.84em;color:#475569;direction:${stmtDir};text-align:${stmtAlign};display:flex;align-items:center;justify-content:space-between;gap:2mm;">
            ${!settings.showAnswers ? `<span style="white-space:nowrap;">${stmtIsArabic ? "التصحيح / التبرير:" : "Reason:"}</span><span style="flex:1;border-bottom:0.75px dotted #94a3b8;height:3.2mm;"></span>` : ""}
            <span style="font-weight:700;color:#0f2952;white-space:nowrap;">( &nbsp;&nbsp;&nbsp; )</span>
          </div>`
        : isBooklet && q.type === "MCQ"
          ? `<div style="display:grid;${colStyle}border:0.75px solid #cbd5e1;border-radius:0.8mm;overflow:hidden;margin-top:1mm;width:100%;direction:${stmtDir};background:#ffffff;">
              ${opts
                .map((o, i) => {
                  const cleanOptText = String(o.text || "").trim();
                  const letter = stmtIsArabic
                    ? (ARABIC_LETTERS[i] ?? i + 1)
                    : (ENGLISH_LETTERS[i] ?? String.fromCharCode(65 + i));
                  return `
                    <div style="display:flex;gap:1.3mm;align-items:baseline;break-inside:avoid;direction:${stmtDir};text-align:${stmtAlign};width:100%;padding:0.85mm 2mm;border:0.4px solid #e2e8f0;box-sizing:border-box;">
                      <span style="font:700 0.9em Tahoma,Arial,sans-serif;color:#0f2952;flex-shrink:0;">${letter})</span>
                      <span style="flex:1;white-space:pre-wrap;overflow-wrap:anywhere;font-weight:500;line-height:1.35;unicode-bidi:plaintext;text-align:${stmtAlign};">${escapeMemoHtml(cleanOptText)}</span>
                    </div>`;
                })
                .join("")}
            </div>`
          : `<div style="display:grid;${colStyle}gap:${densityConfig.gap};margin-top:1.4mm;width:100%;direction:${stmtDir};">
              ${opts
                .map((o, i) => {
                  const cleanOptText = String(o.text || "").trim();
                  const letter = stmtIsArabic
                    ? (ARABIC_LETTERS[i] ?? i + 1)
                    : (ENGLISH_LETTERS[i] ?? String.fromCharCode(65 + i));
                  return `
                    <div style="display:flex;gap:1.4mm;align-items:baseline;break-inside:avoid;direction:${stmtDir};text-align:${stmtAlign};width:100%;">
                      <span style="font:700 0.92em Tahoma,Arial,sans-serif;color:${theme.accentColor};flex-shrink:0;">${isSheetClassic ? `(${letter})` : `${letter})`}</span>
                      <span style="flex:1;white-space:pre-wrap;overflow-wrap:anywhere;font-weight:400;line-height:1.48;unicode-bidi:plaintext;text-align:${stmtAlign};">${escapeMemoHtml(cleanOptText)}</span>
                    </div>`;
                })
                .join("")}
            </div>`
      : "";

    const effectiveEssayLines = q.customEssayLines ?? settings.essayLines ?? 4;
    const essayRuledLinesHtml =
      q.type === "ESSAY" && !settings.showAnswers && effectiveEssayLines > 0
        ? buildEssayAnswerSpaceHtml({
          lines: effectiveEssayLines,
          style: settings.essaySpaceStyle || "box_lines",
          isArabic: stmtIsArabic,
          accentColor: theme.accentColor,
          softTint: theme.softTint,
          borderColor: theme.cardBorderColor,
          showPoints: settings.showQuestionPoints,
          points: settings.pointsPerQuestion || 1,
        })
        : "";

    let containerStyle = "";
    if (settings.cardStyle === "lines") {
      containerStyle = `border-bottom: 1px solid ${theme.cardBorderColor}; padding: ${densityConfig.pad}; background: transparent;`;
    } else if (settings.cardStyle === "dashed") {
      containerStyle = `border-bottom: 1px dashed #cbd5e1; padding: ${densityConfig.pad}; background: transparent;`;
    } else if (settings.cardStyle === "cards") {
      containerStyle = `border: 1px solid ${theme.cardBorderColor}; border-${stmtIsArabic ? "right" : "left"}: ${theme.cardBorderRight}; border-radius: 1.2mm; padding: ${isTwoCol ? "1.6mm 2mm" : "2mm 2.4mm"}; background: #ffffff;`;
    } else {
      containerStyle = `padding: ${densityConfig.pad}; background: transparent;`;
    }

    const transIsArabic = isArabicText(q.translation);
    const transDir = transIsArabic ? "rtl" : "ltr";
    const transAlign = transIsArabic ? "right" : "left";

    const ansIsArabic = isArabicText(q.answer);
    const ansDir = ansIsArabic ? "rtl" : "ltr";
    const ansAlign = ansIsArabic ? "right" : "left";

    const expIsArabic = isArabicText(q.explanation);
    const expDir = expIsArabic ? "rtl" : "ltr";
    const expAlign = expIsArabic ? "right" : "left";

    const cleanStatement = String(q.statement || "—").trim();
    const cleanTranslation = String(q.translation || "").trim();
    const cleanAnswer = String(q.answer || "").trim();
    const cleanExplanation = String(q.explanation || "").trim();

    return `<div style="break-inside:avoid;page-break-inside:avoid;margin-bottom:${densityConfig.qGap}mm;">${sectionBannerHtml}<article style="box-sizing:border-box;width:100%;max-width:100%;${containerStyle}position:relative;word-break:normal;overflow-wrap:anywhere;direction:${stmtDir};text-align:${stmtAlign};">
      <div style="display:flex;align-items:flex-start;gap:2mm;min-width:0;width:100%;box-sizing:border-box;direction:${stmtDir};">
        ${isSheetClassic ? `<span style="flex:0 0 auto;width:5.4mm;height:5.4mm;border-radius:50%;background:#7f3f38;color:#ffffff;font:800 0.8em Tahoma,Arial,sans-serif;display:inline-flex;align-items:center;justify-content:center;margin-top:0.4mm;">${qNumber}</span>` : settings.templateStyle === "modern_cards" || settings.templateStyle === "quiz_pro" ? `<span style="flex:0 0 auto;min-width:5.8mm;height:5.4mm;padding:0 1.2mm;border-radius:1.2mm;background:${theme.numBadgeBg};color:${theme.numBadgeColor};border:${theme.numBadgeBorder};font:800 0.82em Tahoma,Arial,sans-serif;display:inline-flex;align-items:center;justify-content:center;margin-top:0.3mm;">${qNumber}</span>` : `<span style="flex:0 0 auto;color:${theme.accentColor};font:700 0.98em Tahoma,Arial,sans-serif;min-width:7.8mm;text-align:${stmtAlign};line-height:inherit;">${qNumber}.</span>`}
        <div style="min-width:0;flex:1;box-sizing:border-box;text-align:${stmtAlign};direction:${stmtDir};">
          <div>
            ${settings.showQuestionType ? `<span style="display:inline-block;color:${theme.secondaryAccent};font-size:0.75em;font-weight:700;margin-inline-end:1.5mm;">[${typeLabel}]</span>` : ""}
            <span style="white-space:pre-wrap;font-weight:600;line-height:inherit;overflow-wrap:anywhere;unicode-bidi:plaintext;text-align:${stmtAlign};">${escapeMemoHtml(cleanStatement)}</span>
            ${settings.showQuestionPoints ? `<span style="display:inline-block;margin-inline-start:1.8mm;padding:0.2mm 1.6mm;border-radius:1mm;background:${theme.softTint};border:0.8px solid ${theme.cardBorderColor};color:${theme.accentColor};font-size:0.74em;font-weight:700;vertical-align:middle;">[${settings.pointsPerQuestion || 1} ${stmtIsArabic ? ((settings.pointsPerQuestion || 1) === 1 ? "درجة" : "درجات") : "pt"}]</span>` : ""}
          </div>
          ${settings.showTranslations && cleanTranslation ? `<div style="color:#475569;border-${stmtIsArabic ? "right" : "left"}:1.5px solid #cbd5e1;padding-${stmtIsArabic ? "right" : "left"}:2mm;margin-top:1mm;font-size:0.9em;font-weight:400;overflow-wrap:anywhere;">${renderBidiLinesHtml(cleanTranslation, transDir, escapeMemoHtml)}</div>` : ""}
          ${optionsHtml}
          ${essayRuledLinesHtml}
          ${settings.showAnswers && cleanAnswer ? `<div style="box-sizing:border-box;border-${stmtIsArabic ? "right" : "left"}:2px solid #16a34a;margin-top:1.3mm;padding:0.6mm 2mm;font-size:0.88em;color:#166534;overflow-wrap:anywhere;"><div style="font-weight:700;direction:${ansDir};text-align:${ansAlign};margin-bottom:0.3mm;">${ansIsArabic ? "الإجابة:" : "Answer:"}</div>${q.type === "ESSAY" ? renderBidiLinesHtml(cleanAnswer, ansDir, escapeMemoHtml) : `<div dir="${ansDir}" style="direction:${ansDir};text-align:${ansAlign};unicode-bidi:isolate;">${escapeMemoHtml(cleanAnswer)}</div>`}</div>` : ""}
          ${settings.showExplain && cleanExplanation ? `<div style="box-sizing:border-box;border-${stmtIsArabic ? "right" : "left"}:2px solid #d97706;margin-top:0.8mm;padding:0.5mm 2mm;font-size:0.84em;color:#78350f;overflow-wrap:anywhere;"><div style="font-weight:700;direction:${expDir};text-align:${expAlign};margin-bottom:0.3mm;">${expIsArabic ? "التوضيح:" : "Explanation:"}</div>${renderBidiLinesHtml(cleanExplanation, expDir, escapeMemoHtml)}</div>` : ""}
        </div>
      </div>
    </article></div>`;
  };

  // Compile active enabled questions + deterministic Model A/B shuffle when selected
  const activeQuestions = useMemo(() => {
    const enabled = questions
      .map((q, rawIndex) => ({ q, rawIndex }))
      .filter((x) => x.q.enabled);

    const variant = settings.examModelVariant || "none";
    if (variant === "none") return enabled;

    const variantSeeds: Record<"A" | "B" | "C" | "D" | "E", number> = {
      A: 1013,
      B: 2027,
      C: 3049,
      D: 4093,
      E: 5119,
    };
    const seed = variantSeeds[variant as "A" | "B" | "C" | "D" | "E"] ?? 1013;
    const shuffled = seededShuffle(enabled, seed);
    return shuffled.map((entry, idx) => {
      if (entry.q.type === "MCQ" && entry.q.options && entry.q.options.length > 1) {
        const shuffledOpts = seededShuffle(entry.q.options, seed + idx * 31 + 7);
        return {
          rawIndex: entry.rawIndex,
          q: {
            ...entry.q,
            options: shuffledOpts,
          },
        };
      }
      return entry;
    });
  }, [questions, settings.examModelVariant]);

  const modelBadgeText = useMemo(() => {
    if (generatedModels.length > 0 && generatedModels[activeModelIdx]) {
      return settings.contentDir === "rtl"
        ? generatedModels[activeModelIdx].title
        : `Model (${generatedModels[activeModelIdx].modelIndex})`;
    }
    const v = settings.examModelVariant || "none";
    if (v === "none") return "";
    const isRtl = settings.contentDir === "rtl";
    const arLabels: Record<string, string> = {
      A: "نموذج (أ)",
      B: "نموذج (ب)",
      C: "نموذج (ج)",
      D: "نموذج (د)",
      E: "نموذج (هـ)",
    };
    return isRtl ? (arLabels[v] ?? `نموذج (${v})`) : `Model ${v}`;
  }, [generatedModels, activeModelIdx, settings.examModelVariant, settings.contentDir]);

  const arrangedQuestions = useMemo(() => {
    const shouldGroupByLesson = settings.groupByLesson !== false && (settings.examModelVariant || "none") === "none";
    const distinctLessonKeys = new Set(
      activeQuestions
        .map(({ q }) => {
          const u = (q.unit || "").trim();
          const l = (q.lesson || "").trim();
          return u || l ? `${u}|||${l}` : "";
        })
        .filter(Boolean),
    );
    const hasMultipleLessons = shouldGroupByLesson && distinctLessonKeys.size > 1;

    if (hasMultipleLessons) {
      // Group questions cleanly by (Unit -> Lesson) strictly sorted in curriculum order
      const groups = new Map<string, { unit: string; lesson: string; items: Array<{ q: NormalizedQuestion; rawIndex: number }> }>();

      activeQuestions.forEach(({ q, rawIndex }) => {
        const u = (q.unit || "").trim();
        const l = (q.lesson || "").trim();
        const key = u || l ? `${u}|||${l}` : "__OTHER__";
        if (!groups.has(key)) {
          groups.set(key, { unit: u, lesson: l, items: [] });
        }
        groups.get(key)!.items.push({ q, rawIndex });
      });

      const groupOrder = Array.from(groups.keys()).sort((keyA, keyB) => {
        if (keyA === "__OTHER__") return 1;
        if (keyB === "__OTHER__") return -1;
        return compareUnitLesson(groups.get(keyA)!, groups.get(keyB)!);
      });

      const grouped: Array<{ q: NormalizedQuestion; qNumber: number; rawIndex: number; sectionHeader?: string }> = [];
      let runningNumber = settings.questionStart;
      const isRtlDoc = settings.contentDir === "rtl";

      groupOrder.forEach((key) => {
        const g = groups.get(key)!;
        const countLabel = isRtlDoc ? `(${g.items.length} سؤال)` : `(${g.items.length} Qs)`;
        const bannerText =
          g.unit && g.lesson
            ? `${g.unit} — ${g.lesson} ${countLabel}`
            : g.lesson || g.unit || (isRtlDoc ? `أسئلة عامة ${countLabel}` : `General Questions ${countLabel}`);

        if (settings.numberingStyle === "per_type") {
          const typeOrder: Array<NormalizedQuestion["type"]> = ["MCQ", "TRUE_FALSE", "ESSAY", "DEFINITION", "TEXT"];
          let firstInLesson = true;
          typeOrder.forEach((t) => {
            const subItems = g.items.filter((x) => x.q.type === t);
            subItems.forEach((item, subIdx) => {
              grouped.push({
                q: item.q,
                qNumber: subIdx + 1,
                rawIndex: item.rawIndex,
                sectionHeader: firstInLesson ? bannerText : undefined,
              });
              firstInLesson = false;
            });
          });
        } else {
          g.items.forEach((item, subIdx) => {
            grouped.push({
              q: item.q,
              qNumber: runningNumber++,
              rawIndex: item.rawIndex,
              sectionHeader: subIdx === 0 ? bannerText : undefined,
            });
          });
        }
      });

      return grouped;
    }

    if (settings.numberingStyle !== "per_type") {
      return activeQuestions.map(({ q, rawIndex }, idx) => ({
        q,
        qNumber: settings.questionStart + idx,
        rawIndex,
        sectionHeader: undefined as string | undefined,
      }));
    }
    const typeOrder: Array<NormalizedQuestion["type"]> = ["MCQ", "TRUE_FALSE", "ESSAY", "DEFINITION", "TEXT"];
    const grouped: Array<{ q: NormalizedQuestion; qNumber: number; rawIndex: number; sectionHeader?: string }> = [];
    let sectionIdx = 0;
    typeOrder.forEach((t) => {
      const items = activeQuestions.filter((x) => x.q.type === t);
      if (items.length === 0) return;
      const header = getSectionHeading(t, sectionIdx);
      sectionIdx += 1;
      items.forEach((item, subIdx) => {
        grouped.push({
          q: item.q,
          qNumber: subIdx + 1,
          rawIndex: item.rawIndex,
          sectionHeader: subIdx === 0 ? header : undefined,
        });
      });
    });
    return grouped;
  }, [activeQuestions, settings.numberingStyle, settings.questionStart, settings.contentDir, settings.groupByLesson, settings.examModelVariant]);

  // Quick Answer Summary cells for the end of the sheet (paginated across A4 pages cleanly)
  const answerSummaryCells = useMemo(() => {
    if (!settings.showAnswerSummary || arrangedQuestions.length === 0) return [] as string[];
    const theme = getThemeConfig(settings.templateStyle);
    const max = settings.maxQuestions || 99999;
    const objectiveItems = arrangedQuestions
      .slice(0, max)
      .filter((item) => item.q.type === "MCQ" || item.q.type === "TRUE_FALSE");
    if (objectiveItems.length === 0) return [] as string[];

    return objectiveItems.map((item) => {
      const idx = item.q.options?.findIndex((o) => o.isCorrect) ?? -1;
      const optText = idx >= 0 ? item.q.options[idx]?.text || "" : item.q.answer || "";
      const stmtIsArabic = isArabicText(item.q.statement);
      const letter =
        idx >= 0
          ? stmtIsArabic
            ? (ARABIC_LETTERS[idx] ?? String(idx + 1))
            : (ENGLISH_LETTERS[idx] ?? String.fromCharCode(65 + idx))
          : optText.slice(0, 14);
      return `<div style="border:1px solid ${theme.cardBorderColor};border-radius:1mm;padding:1mm 1.5mm;font-size:8pt;display:flex;justify-content:space-between;gap:1.5mm;background:#ffffff;box-sizing:border-box;">
        <strong style="color:${theme.accentColor};">${item.qNumber}</strong>
        <span style="color:#0f172a;font-weight:700;">${escapeMemoHtml(letter || "—")}</span>
      </div>`;
    });
  }, [settings.showAnswerSummary, settings.maxQuestions, arrangedQuestions, settings.templateStyle]);

  const buildAnswerSummaryBlock = useCallback(
    (cells: string[], isContinuation: boolean, isOwnPage: boolean) => {
      const theme = getThemeConfig(settings.templateStyle);
      const isRtl = settings.contentDir === "rtl";
      const title = isContinuation
        ? isRtl
          ? "مفتاح الإجابات السريع (تابع)"
          : "Quick Answer Key (Continued)"
        : isRtl
          ? "مفتاح الإجابات السريع (للمراجعة الذاتية)"
          : "Quick Answer Key";
      return `<div style="break-inside:avoid;margin-top:${isOwnPage ? "0mm" : "3mm"};padding:2.5mm 3mm;background:${theme.softTint};border:1px solid ${theme.cardBorderColor};border-radius:1.5mm;direction:${settings.contentDir};box-sizing:border-box;">
        <div style="font-size:9pt;font-weight:800;color:${theme.accentColor};margin-bottom:2mm;">${title}</div>
        <div style="display:grid;grid-template-columns:repeat(6, minmax(0, 1fr));gap:1.4mm;">${cells.join("")}</div>
      </div>`;
    },
    [settings.templateStyle, settings.contentDir],
  );

  // Dynamic height measurements matching exact Clean Editorial Masthead
  const p1HeaderMeasuredH = useMemo(() => {
    if (!settings.headerEnabled) return 0;
    const badgeText =
      settings.templateStyle === "sheet_classic"
        ? "ورقة أسئلة ثنائية الأعمدة"
        : settings.templateStyle === "modern_cards"
          ? "مذكرة مراجعة منظمة"
          : settings.templateStyle === "quiz_pro"
            ? "اختبار تقييم سريع"
            : settings.templateStyle === "english_ed"
              ? "International Edition"
              : settings.templateStyle === "booklet"
                ? "بوكلت اختبار مضغوط"
        : settings.templateStyle === "exam"
          ? "ورقة اختبار رسمي"
          : settings.templateStyle === "tech"
            ? "بنك الأسئلة والتقييمات"
            : settings.templateStyle === "emerald"
              ? "التقييم الشامل والتدريبات"
              : "مذكرة تدريبات وبنك أسئلة";
    const cleanTitle = escapeMemoHtml(sanitizeMemoText(settings.headerText));
    const cleanSub = escapeMemoHtml(sanitizeMemoText(settings.subHeaderText));

    const showBrand = settings.showTopBrandLine !== false;
    const showBadge = settings.showDocTypeBadge !== false;
    const showTitle = settings.showMainTitle !== false;
    const showSub = settings.showSubHeader !== false;

    const testHtml = `
      <div style="width:100%;margin-bottom:3mm;padding-bottom:2mm;border-bottom:1.5px solid #000;box-sizing:border-box;">
        ${showBrand || showBadge ? `<div style="display:flex;align-items:center;justify-content:space-between;width:100%;margin-bottom:1.4mm;font-size:7.8pt;font-weight:700;">
          <span>${showBrand ? "د. محمود المهدي • الحاسب الآلي والذكاء الاصطناعي" : ""}</span>
          <span>${showBadge ? badgeText : ""}</span>
        </div>` : ""}
        ${showTitle || (showSub && cleanSub) ? `<div style="width:100%;padding:0 1mm;text-align:center;">
          ${showTitle ? `<div style="font-size:12.5pt;font-weight:800;line-height:1.35;word-break:normal;overflow-wrap:anywhere;">${cleanTitle}</div>` : ""}
          ${showSub && cleanSub ? `<div style="font-size:8.4pt;font-weight:500;margin-top:0.8mm;line-height:1.35;word-break:normal;overflow-wrap:anywhere;">${cleanSub}</div>` : ""}
        </div>` : ""}
      </div>
    `;
    return measureHeight(testHtml, region.width);
  }, [settings.headerEnabled, settings.showTopBrandLine, settings.showDocTypeBadge, settings.showMainTitle, settings.showSubHeader, settings.templateStyle, settings.headerText, settings.subHeaderText, region.width, settings.fontSelect, settings.fontSize]);

  const contHeaderMeasuredH = useMemo(() => {
    if (settings.continuationHeader !== "minimal") return 0;
    const cleanTitle = escapeMemoHtml(sanitizeMemoText(settings.headerText));
    const testHtml = `
      <div style="width:100%;display:flex;align-items:center;justify-content:space-between;padding-bottom:1.2mm;margin-bottom:2.8mm;border-bottom:1px solid #000;box-sizing:border-box;">
        <span style="font-size:7.8pt;font-weight:700;">${cleanTitle}</span>
        <span style="font-size:7.5pt;font-weight:600;">د. محمود المهدي</span>
      </div>
    `;
    return measureHeight(testHtml, region.width);
  }, [settings.continuationHeader, settings.headerText, region.width, settings.fontSelect, settings.fontSize]);

  // Distinct lessons present in current memo (for per-lesson Definitions upload / auto-pull)
  const distinctMemoLessons = useMemo(() => {
    const map = new Map<string, { key: string; unit: string; lesson: string; label: string }>();
    for (const item of arrangedQuestions) {
      const u = (item.q.unit || "").trim();
      const l = (item.q.lesson || "").trim();
      const key = u || l ? `${u}|||${l}` : "__GLOBAL__";
      if (!map.has(key)) {
        const label =
          u && l
            ? `${u} — ${l}`
            : l || u || "تعريفات المذكرة (قبل الأسئلة)";
        map.set(key, { key, unit: u, lesson: l, label });
      }
    }
    if (map.size === 0) {
      map.set("__GLOBAL__", { key: "__GLOBAL__", unit: "", lesson: "", label: "تعريفات المذكرة (قبل الأسئلة)" });
    }
    return Array.from(map.values());
  }, [arrangedQuestions]);

  const handleAutoPullKholasaDefinitions = async (opts?: {
    enableShowDefs?: boolean;
    lessonsOverride?: Array<{ unit: string; lesson: string }>;
  }): Promise<Record<string, LessonDefinitionItem[]> | null> => {
    try {
      setLoadingKholasaDefs(true);
      const res = await adminApi<{ materials?: Array<{ unit?: string; lesson?: string; summaryData?: any }> }>(
        "/api/admin/learning/kholasa/materials",
      );
      const mats = Array.isArray(res?.materials) ? res.materials : [];
      const norm = (s: string) =>
        String(s || "")
          .trim()
          .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
          .replace(/[أإآا]/g, "ا")
          .replace(/ة/g, "ه")
          .replace(/ى/g, "ي")
          .replace(/\s+/g, " ")
          .toLowerCase();

      const targetMap = new Map<string, { key: string; unit: string; lesson: string }>();
      for (const dl of distinctMemoLessons) {
        if (dl.lesson || dl.unit) targetMap.set(dl.key, { key: dl.key, unit: dl.unit, lesson: dl.lesson });
      }
      for (const sl of opts?.lessonsOverride ?? selectedLessons) {
        const u = (sl.unit || "").trim();
        const l = (sl.lesson || "").trim();
        if (u || l) {
          const key = `${u}|||${l}`;
          if (!targetMap.has(key)) targetMap.set(key, { key, unit: u, lesson: l });
        }
      }
      const combinedTargets = Array.from(targetMap.values());

      const nextMap: Record<string, LessonDefinitionItem[]> = { ...lessonDefinitionsMap };
      let matchedLessons = 0;
      let totalTerms = 0;

      for (const dl of combinedTargets) {
        const targetLesson = norm(dl.lesson);
        const targetUnit = norm(dl.unit);
        const mat = mats.find((m) => {
          const ml = norm(m.lesson || "");
          const mu = norm(m.unit || "");
          if (targetLesson && ml && (ml === targetLesson || ml.includes(targetLesson) || targetLesson.includes(ml))) {
            return !targetUnit || !mu || mu === targetUnit || mu.includes(targetUnit) || targetUnit.includes(mu);
          }
          return false;
        });
        if (!mat?.summaryData) continue;

        const defs: LessonDefinitionItem[] = [];
        const rawDefs = Array.isArray(mat.summaryData.definitions) ? mat.summaryData.definitions : [];
        const rawConcepts = Array.isArray(mat.summaryData.keyConcepts) ? mat.summaryData.keyConcepts : [];
        for (const d of rawDefs) {
          const term = String(d?.term || d?.title || d?.name || "").trim();
          const definition = String(
            d?.definition || d?.meaning || d?.description || d?.explanation || d?.text || "",
          ).trim();
          const translation = String(d?.translation || d?.arabicTranslation || "").trim() || undefined;
          if (term || definition) {
            defs.push({ term, definition, translation });
          }
        }
        for (const c of rawConcepts) {
          const term = String(c?.title || c?.term || c?.name || "").trim();
          const definition = String(
            c?.description || c?.meaning || c?.definition || c?.details || c?.text || "",
          ).trim();
          const translation = String(c?.translation || c?.arabicTranslation || "").trim() || undefined;
          if ((term || definition) && !defs.some((x) => norm(x.term) === norm(term))) {
            defs.push({ term, definition, translation });
          }
        }
        if (defs.length > 0) {
          nextMap[dl.key] = defs;
          matchedLessons += 1;
          totalTerms += defs.length;
        }
      }

      setLessonDefinitionsMap(nextMap);
      if (matchedLessons > 0) {
        if (opts?.enableShowDefs !== false) {
          setSettings((s) => ({ ...s, showLessonDefinitions: true }));
        }
        toast({
          title: `تم جلب ${totalTerms} تعريف تلقائياً لـ ${matchedLessons} درس ✅`,
          description:
            opts?.enableShowDefs === false
              ? "أصبحت التعريفات جاهزة الآن في قسم «التسميع للطالب»."
              : "ظهرت التعريفات الآن قبل أسئلة كل درس في المعاينة والطباعة.",
        });
      } else {
        toast({
          variant: "destructive",
          title: "لم يتم العثور على تعريفات مطابقة في الخلاصة",
          description: "يمكنك رفع ملف تعريفات (.txt / .json) أو لصقها يدوياً لكل درس.",
        });
      }
      return nextMap;
    } catch (err: any) {
      toast({
        variant: "destructive",
        title: "تعذر جلب التعريفات من الخلاصة",
        description: err?.message || "حدث خطأ أثناء الاتصال بالخادم",
      });
      return null;
    } finally {
      setLoadingKholasaDefs(false);
    }
  };

  // Map bank API row into NormalizedQuestion preserving type/unit/lesson cleanly
  const mapBankRowToNormalized = useCallback((item: any, idx: number, fallbackUnit?: string, fallbackLesson?: string): NormalizedQuestion => {
    const qObj = item.question || item;
    return normalizeQuestion(
      {
        ...item,
        ...qObj,
        id: item.id || `q-swap-${Date.now()}-${idx}`,
        statement: qObj.prompt || qObj.statement || item.prompt || item.statement || "",
        options: qObj.options || item.options || [],
        answer: qObj.correctAnswer ?? qObj.answer ?? item.answer ?? item.modelAnswer ?? "",
        explanation: qObj.explanation || item.explanation || "",
        translation: qObj.translation || item.translation || "",
        unit: item.unit || qObj.unit || fallbackUnit,
        lesson: item.lesson || qObj.lesson || fallbackLesson,
        enabled: true,
      },
      idx,
    );
  }, []);

  const fetchSwapPool = useCallback(
    async (
      baseQ: NormalizedQuestion,
      scope: "lesson" | "unit" | "selected_lessons",
      typeFilter: "SAME" | "ALL" | "MCQ" | "TRUE_FALSE" | "ESSAY",
    ): Promise<NormalizedQuestion[]> => {
      const effectiveType = typeFilter === "SAME" ? baseQ.type : typeFilter;
      const apiTypeParam =
        effectiveType === "MCQ" || effectiveType === "TRUE_FALSE" || effectiveType === "ESSAY"
          ? effectiveType
          : "ALL";

      const tasks: Array<{ unit?: string; lesson?: string }> = [];
      if (scope === "lesson") {
        if (baseQ.unit || baseQ.lesson) {
          tasks.push({ unit: baseQ.unit, lesson: baseQ.lesson });
        } else if (selectedLessons.length > 0) {
          for (const sl of selectedLessons) tasks.push({ unit: sl.unit, lesson: sl.lesson });
        }
      } else if (scope === "unit") {
        if (baseQ.unit) {
          tasks.push({ unit: baseQ.unit });
        } else if (selectedLessons.length > 0) {
          const uniqUnits = Array.from(new Set(selectedLessons.map((sl) => sl.unit).filter(Boolean)));
          for (const u of uniqUnits) tasks.push({ unit: u });
        }
      } else {
        if (selectedLessons.length > 0) {
          for (const sl of selectedLessons) tasks.push({ unit: sl.unit, lesson: sl.lesson });
        } else if (baseQ.unit) {
          tasks.push({ unit: baseQ.unit });
        } else {
          tasks.push({});
        }
      }
      if (tasks.length === 0) tasks.push({});

      const collected: NormalizedQuestion[] = [];
      const seenStmts = new Set<string>();

      for (const task of tasks) {
        const cacheKey = `${selectedStageName || "all"}|${task.unit || "all"}|${task.lesson || "all"}|${apiTypeParam}`;
        let mapped = bankPoolCacheRef.current.get(cacheKey);
        if (!mapped) {
          const params = new URLSearchParams();
          if (selectedStageName) params.set("stage", selectedStageName);
          if (task.unit) params.set("unit", task.unit);
          if (task.lesson) params.set("lesson", task.lesson);
          if (apiTypeParam !== "ALL") params.set("type", apiTypeParam);
          const rows = await adminApi<any[]>(`/api/admin/learning/test-bank/questions?${params.toString()}`);
          mapped = (Array.isArray(rows) ? rows : [])
            .filter((r) => {
              const qObj = r?.question || r || {};
              const rawType = qObj.type ?? r?.type ?? qObj.questionType ?? r?.questionType ?? "";
              const stmt = qObj.statement ?? qObj.prompt ?? qObj.text ?? r?.statement ?? r?.prompt ?? "";
              return !isUnusableMatchingQuestion(rawType, stmt);
            })
            .map((r, i) => mapBankRowToNormalized(r, i, task.unit, task.lesson));
          bankPoolCacheRef.current.set(cacheKey, mapped);
        }
        for (const qItem of mapped) {
          if (apiTypeParam !== "ALL" && qItem.type !== apiTypeParam) continue;
          const key = normalizeQuestionKey(qItem.statement);
          if (!key || seenStmts.has(key)) continue;
          seenStmts.add(key);
          collected.push(qItem);
        }
      }
      return collected;
    },
    [selectedStageName, selectedLessons, mapBankRowToNormalized],
  );

  const handleOpenSwapModal = useCallback(
    async (rawIndex: number) => {
      const targetQ = questions[rawIndex];
      if (!targetQ) return;
      const initialScope: "lesson" | "unit" | "selected_lessons" =
        targetQ.lesson ? "lesson" : targetQ.unit ? "unit" : "selected_lessons";
      setSwappingQuestionIndex(rawIndex);
      setSwapModalMode("replace");
      setSwapScope(initialScope);
      setSwapTypeFilter("SAME");
      setSwapSearch("");
      setLoadingSwapCandidates(true);
      try {
        const pool = await fetchSwapPool(targetQ, initialScope, "SAME");
        setSwapCandidates(pool);
      } catch (err: any) {
        setSwapCandidates([]);
        toast({
          variant: "destructive",
          title: "تعذر تحميل أسئلة الاستبدال",
          description: err?.message || "حاول مرة أخرى",
        });
      } finally {
        setLoadingSwapCandidates(false);
      }
    },
    [questions, fetchSwapPool, toast],
  );

  const handleOpenAppendFromBankModal = useCallback(async () => {
    const baseQ: NormalizedQuestion = questions[0] || {
      id: "__append_base__",
      type: "MCQ",
      statement: "",
      options: [],
      answer: "",
      explanation: "",
      unit: selectedLessons[0]?.unit || "",
      lesson: selectedLessons[0]?.lesson || "",
      enabled: true,
    };
    const initialScope: "lesson" | "unit" | "selected_lessons" =
      selectedLessons.length > 0 ? "selected_lessons" : baseQ.unit ? "unit" : "selected_lessons";
    setSwapModalMode("append");
    setSwappingQuestionIndex(-1);
    setSwapScope(initialScope);
    setSwapTypeFilter("ALL");
    setSwapSearch("");
    setLoadingSwapCandidates(true);
    try {
      const pool = await fetchSwapPool(baseQ, initialScope, "ALL");
      setSwapCandidates(pool);
    } catch (err: any) {
      setSwapCandidates([]);
      toast({
        variant: "destructive",
        title: "تعذر تحميل أسئلة البنك",
        description: err?.message || "حاول مرة أخرى",
      });
    } finally {
      setLoadingSwapCandidates(false);
    }
  }, [questions, selectedLessons, fetchSwapPool, toast]);

  const handleChangeSwapFilters = useCallback(
    async (nextScope: "lesson" | "unit" | "selected_lessons", nextType: "SAME" | "ALL" | "MCQ" | "TRUE_FALSE" | "ESSAY") => {
      setSwapScope(nextScope);
      setSwapTypeFilter(nextType);
      if (swappingQuestionIndex === null) return;
      const targetQ =
        swappingQuestionIndex >= 0
          ? questions[swappingQuestionIndex]
          : questions[0] || {
              id: "__append_base__",
              type: "MCQ" as const,
              statement: "",
              options: [],
              answer: "",
              explanation: "",
              unit: selectedLessons[0]?.unit || "",
              lesson: selectedLessons[0]?.lesson || "",
              enabled: true,
            };
      if (!targetQ) return;
      setLoadingSwapCandidates(true);
      try {
        const pool = await fetchSwapPool(targetQ, nextScope, nextType);
        setSwapCandidates(pool);
      } catch {
        setSwapCandidates([]);
      } finally {
        setLoadingSwapCandidates(false);
      }
    },
    [swappingQuestionIndex, questions, fetchSwapPool],
  );

  const handleApplySwapReplacement = useCallback(
    (replacement: NormalizedQuestion) => {
      if (swappingQuestionIndex === null) return;
      const idx = swappingQuestionIndex;
      const repKey = normalizeQuestionKey(replacement.statement);
      if (
        repKey &&
        questions.some((x, i) => i !== idx && x.enabled && normalizeQuestionKey(x.statement) === repKey)
      ) {
        toast({
          variant: "destructive",
          title: "هذا السؤال موجود بالفعل في الورقة",
          description: "اختر سؤالاً بديلاً غير مكرر.",
        });
        return;
      }
      setQuestions((prev) => {
        const cur = prev[idx];
        if (!cur) return prev;
        if (
          repKey &&
          prev.some((x, i) => i !== idx && x.enabled && normalizeQuestionKey(x.statement) === repKey)
        ) {
          return prev;
        }
        const next = [...prev];
        next[idx] = {
          ...replacement,
          unit: replacement.unit || cur.unit,
          lesson: replacement.lesson || cur.lesson,
          enabled: true,
        };
        return next;
      });
      setSwappingQuestionIndex(null);
      toast({ title: `تم استبدال السؤال #${idx + 1} بنجاح ✅` });
    },
    [swappingQuestionIndex, questions, toast],
  );

  const handleAppendQuestionToPaper = useCallback(
    (candidate: NormalizedQuestion) => {
      const key = normalizeQuestionKey(candidate.statement);
      if (
        key &&
        questions.some((x) => x.enabled && normalizeQuestionKey(x.statement) === key)
      ) {
        toast({
          variant: "destructive",
          title: "هذا السؤال موجود بالفعل في النموذج",
          description: "اختر سؤالاً آخر غير مكرر.",
        });
        return;
      }
      setQuestions((prev) => {
        if (key && prev.some((x) => x.enabled && normalizeQuestionKey(x.statement) === key)) {
          return prev;
        }
        return [
          ...prev,
          {
            ...candidate,
            enabled: true,
          },
        ];
      });
      toast({ title: "تمت إضافة السؤال إلى النموذج ✅" });
    },
    [questions, toast],
  );

  const handleQuickSwapQuestion = useCallback(
    async (rawIndex: number) => {
      const targetQ = questions[rawIndex];
      if (!targetQ || quickSwappingIndex !== null) return;
      setQuickSwappingIndex(rawIndex);
      try {
        const activeSet = new Set(
          questions.filter((x) => x.enabled).map((x) => normalizeQuestionKey(x.statement)),
        );
        let pool = await fetchSwapPool(targetQ, targetQ.lesson ? "lesson" : "unit", "SAME");
        let freshPool = pool.filter((c) => !activeSet.has(normalizeQuestionKey(c.statement)));
        let usedUnitFallback = false;
        if (freshPool.length === 0 && targetQ.lesson) {
          pool = await fetchSwapPool(targetQ, "unit", "SAME");
          freshPool = pool.filter((c) => !activeSet.has(normalizeQuestionKey(c.statement)));
          usedUnitFallback = freshPool.length > 0;
        }
        if (freshPool.length === 0) {
          toast({
            title: "لا توجد أسئلة بديلة غير مستخدمة هنا",
            description: "جرب فتح نافذة الاستبدال واختر من باقي دروس المذكرة.",
          });
          return;
        }
        const picked = freshPool[Math.floor(Math.random() * freshPool.length)];
        const pickedKey = normalizeQuestionKey(picked.statement);
        setQuestions((prev) => {
          if (
            pickedKey &&
            prev.some((x, i) => i !== rawIndex && x.enabled && normalizeQuestionKey(x.statement) === pickedKey)
          ) {
            return prev;
          }
          const next = [...prev];
          next[rawIndex] = {
            ...picked,
            unit: picked.unit || targetQ.unit,
            lesson: picked.lesson || targetQ.lesson,
            enabled: true,
          };
          return next;
        });
        toast({
          title: "تم تغيير السؤال بنجاح 🎲",
          description: usedUnitFallback
            ? "تم السحب من نفس الوحدة لعدم وجود أسئلة متبقية بنفس الدرس."
            : "تم استبدال السؤال من نفس الدرس بدون تكرار.",
        });
      } catch (err: any) {
        toast({
          variant: "destructive",
          title: "تعذر استبدال السؤال",
          description: err?.message || "حاول مرة أخرى",
        });
      } finally {
        setQuickSwappingIndex(null);
      }
    },
    [questions, quickSwappingIndex, fetchSwapPool, toast],
  );

  // Exam Meta Bar HTML (Duration, Question Count, Total Score, Model Badge)
  const examMetaBarHtml = useMemo(() => {
    if (!settings.showExamMetaBar) return "";
    const theme = getThemeConfig(settings.templateStyle);
    const max = settings.maxQuestions || 99999;
    const count = Math.min(arrangedQuestions.length, max);
    const pts = Math.max(1, settings.pointsPerQuestion || 1);
    return buildExamMetaBarHtml({
      durationText: settings.examDurationText || "45 دقيقة",
      totalScore: count * pts,
      questionCount: count,
      accentColor: theme.accentColor,
      softTint: theme.softTint,
      borderColor: theme.cardBorderColor,
      isRtl: settings.contentDir === "rtl",
      modelBadge: modelBadgeText || undefined,
    });
  }, [
    settings.showExamMetaBar,
    settings.templateStyle,
    settings.maxQuestions,
    settings.pointsPerQuestion,
    settings.examDurationText,
    settings.contentDir,
    arrangedQuestions.length,
    modelBadgeText,
  ]);

  // Content-Aware A4 Pagination Engine supporting 1-Col, 2-Col, Cover Page, Auto TOC, Answer Key, and Bubble Sheet
  type PageCardItem = {
    html: string;
    h: number;
    qNumber: number;
    rawQuestion?: any;
    qIndex?: number;
    sectionHeader?: string;
    defMeta?: { lessonKey: string; defIndex: number };
  };
  type StudioPage = {
    pageKind?: "cover" | "toc" | "questions" | "answer-key" | "bubble-sheet";
    col1: PageCardItem[];
    col2: PageCardItem[];
    trailerHtml?: string;
    rawHtml?: string;
  };

  const pages = useMemo<StudioPage[]>(() => {
    const warns: string[] = [];
    const max = settings.maxQuestions || 99999;
    const isTwoCol = settings.layoutColumns === 2;
    const colWidthMm = isTwoCol ? (region.width - 6) / 2 : region.width;
    const theme = getThemeConfig(settings.templateStyle);
    const isRtlDoc = settings.contentDir === "rtl";

    const studentH = settings.studentFields ? measureHeight(studentStripHtml, region.width) : 0;
    const examMetaH = examMetaBarHtml ? measureHeight(examMetaBarHtml, region.width) : 0;
    const safetyBuffer = 2.5;
    const footerReserveMm = settings.showFooter !== false ? 7.0 : 0;
    const effectiveBottom = Math.max(region.bottom, 8) + footerReserveMm;

    const p1Top = region.top;
    const p1AvailableH =
      297 -
      p1Top -
      (settings.headerEnabled ? p1HeaderMeasuredH + 3.0 : 0) -
      (settings.studentFields ? studentH + 3.2 : 0) -
      (examMetaBarHtml ? examMetaH + 2.8 : 0) -
      effectiveBottom -
      safetyBuffer;

    const contTop = region.contTop;
    const contAvailableH =
      297 -
      contTop -
      (settings.continuationHeader === "minimal" ? contHeaderMeasuredH + 2.8 : 0) -
      effectiveBottom -
      safetyBuffer;

    const all: StudioPage[] = [];
    let currentCol1: PageCardItem[] = [];
    let currentCol2: PageCardItem[] = [];
    let col1UsedH = 0;
    let col2UsedH = 0;
    let activeCol: 1 | 2 = 1;
    let count = 0;

    const pushFlowItem = (item: PageCardItem) => {
      const targetAvailableH = all.length === 0 ? p1AvailableH : contAvailableH;
      if (isTwoCol) {
        if (activeCol === 1 && currentCol1.length > 0 && col1UsedH + item.h > targetAvailableH) {
          activeCol = 2;
        }
        if (activeCol === 2 && currentCol2.length > 0 && col2UsedH + item.h > targetAvailableH) {
          all.push({ col1: currentCol1, col2: currentCol2 });
          currentCol1 = [];
          currentCol2 = [];
          col1UsedH = 0;
          col2UsedH = 0;
          activeCol = 1;
        }
      } else {
        if (currentCol1.length > 0 && col1UsedH + item.h > targetAvailableH) {
          all.push({ col1: currentCol1, col2: [] });
          currentCol1 = [];
          col1UsedH = 0;
        }
      }

      if (isTwoCol && activeCol === 2) {
        currentCol2.push(item);
        col2UsedH += item.h;
      } else {
        currentCol1.push(item);
        col1UsedH += item.h;
      }
    };

    const injectedDefLessons = new Set<string>();
    const injectedTasmeeLessons = new Set<string>();
    const tasmeePlacement = settings.tasmeePlacement || "dedicated_end";
    const tasmeeStyle: TasmeeStyle = settings.tasmeeStyle || "mixed";
    const tasmeeMax = settings.tasmeeMaxPerLesson ?? 4;
    const tasmeeLinesPerDef = settings.tasmeeLinesPerDef ?? 2;

    const getOrderedTasmeeItems = (defs: LessonDefinitionItem[], seedOffset: number) => {
      if (!defs || defs.length === 0) return [];
      const baseList = settings.tasmeeShuffle
        ? seededShuffle(
          defs,
          (settings.examModelVariant === "B" ? 3079 : 1499) + seedOffset,
        )
        : defs;
      return tasmeeMax > 0 ? baseList.slice(0, tasmeeMax) : baseList;
    };

    const pushTasmeeBlock = (
      titleLabel: string,
      entries: Array<{ lessonKey: string; defIndex: number; item: LessonDefinitionItem }>,
    ) => {
      if (entries.length === 0) return;
      const headHtml = buildTasmeeHeaderHtml({
        title: titleLabel,
        count: entries.length,
        style: tasmeeStyle,
        accentColor: theme.accentColor,
        softTint: theme.softTint,
        borderColor: theme.cardBorderColor,
        isRtl: isRtlDoc,
      });
      pushFlowItem({
        html: headHtml,
        h: measureHeight(headHtml, colWidthMm),
        qNumber: 0,
      });
      entries.forEach((entry, idx) => {
        const rowHtml = buildTasmeeRowHtml({
          item: entry.item,
          index: idx + 1,
          style: tasmeeStyle,
          accentColor: theme.accentColor,
          borderColor: theme.cardBorderColor,
          showAnswers: settings.showAnswers,
          showTranslation: settings.showTranslations,
          linesPerDef: tasmeeLinesPerDef,
        });
        pushFlowItem({
          html: rowHtml,
          h: measureHeight(rowHtml, colWidthMm),
          qNumber: 0,
          defMeta: { lessonKey: entry.lessonKey, defIndex: entry.defIndex },
        });
      });
    };

    const buildCombinedTasmeeEntries = () => {
      const combined: Array<{ lessonKey: string; defIndex: number; item: LessonDefinitionItem }> = [];
      distinctMemoLessons.forEach((dl, dlIdx) => {
        const rawDefs = lessonDefinitionsMap[dl.key] || [];
        if (rawDefs.length === 0) return;
        const indexed = rawDefs.map((item, origIdx) => ({ item, origIdx }));
        const ordered = settings.tasmeeShuffle
          ? seededShuffle(indexed, (settings.examModelVariant === "B" ? 3079 : 1499) + dlIdx * 17)
          : indexed;
        const sliced = tasmeeMax > 0 ? ordered.slice(0, tasmeeMax) : ordered;
        for (const s of sliced) {
          combined.push({ lessonKey: dl.key, defIndex: s.origIdx, item: s.item });
        }
      });
      return combined;
    };

    if (settings.tasmeeEnabled && tasmeePlacement === "dedicated_start") {
      const combined = buildCombinedTasmeeEntries();
      pushTasmeeBlock(
        isRtlDoc ? "سؤال التسميع للطالب" : "Student Recitation & Terms",
        combined,
      );
    }

    for (let idx = 0; idx < arrangedQuestions.length; idx++) {
      const { q, qNumber, rawIndex, sectionHeader } = arrangedQuestions[idx];
      if (count >= max) break;

      const u = (q.unit || "").trim();
      const l = (q.lesson || "").trim();
      const lessonKey = u || l ? `${u}|||${l}` : "__GLOBAL__";
      const lessonDefs = settings.showLessonDefinitions ? lessonDefinitionsMap[lessonKey] : undefined;
      let effectiveSectionHeader = sectionHeader;

      if (lessonDefs && lessonDefs.length > 0 && !injectedDefLessons.has(lessonKey)) {
        injectedDefLessons.add(lessonKey);
        const lessonDisplayTitle = l || u || (isRtlDoc ? "المذكرة" : "Lesson");
        const bannerHtml = effectiveSectionHeader
          ? `<div style="margin-top:2.5mm;margin-bottom:1.8mm;padding:1.4mm 2.8mm;background:${theme.accentColor}12;border-${isRtlDoc ? "right" : "left"}:3px solid ${theme.accentColor};border-radius:1mm;font-size:0.96em;font-weight:800;color:${theme.accentColor};direction:${settings.contentDir};text-align:${isRtlDoc ? "right" : "left"};break-after:avoid;page-break-after:avoid;line-height:1.35;">${formatBidiSectionTitleHtml(effectiveSectionHeader, true)}</div>`
          : "";
        const defHeadHtml =
          bannerHtml +
          buildLessonDefHeaderHtml({
            lessonTitle: lessonDisplayTitle,
            count: lessonDefs.length,
            accentColor: theme.accentColor,
            softTint: theme.softTint,
            borderColor: theme.cardBorderColor,
            isRtl: isRtlDoc,
          });
        pushFlowItem({
          html: defHeadHtml,
          h: measureHeight(defHeadHtml, colWidthMm),
          qNumber: 0,
          sectionHeader: effectiveSectionHeader,
        });
        effectiveSectionHeader = undefined;

        lessonDefs.forEach((defItem, defIdx) => {
          const rowHtml = buildLessonDefRowHtml({
            item: defItem,
            index: defIdx + 1,
            accentColor: theme.accentColor,
            borderColor: theme.cardBorderColor,
            isRtl: isRtlDoc,
            showTranslation: settings.showTranslations,
          });
          pushFlowItem({
            html: rowHtml,
            h: measureHeight(rowHtml, colWidthMm),
            qNumber: 0,
            defMeta: { lessonKey, defIndex: defIdx },
          });
        });
      }

      const tasmeeRawDefs =
        settings.tasmeeEnabled && tasmeePlacement === "per_lesson" ? lessonDefinitionsMap[lessonKey] : undefined;
      if (tasmeeRawDefs && tasmeeRawDefs.length > 0 && !injectedTasmeeLessons.has(lessonKey)) {
        injectedTasmeeLessons.add(lessonKey);
        const lessonDisplayTitle = l || u || (isRtlDoc ? "المذكرة" : "Lesson");
        if (effectiveSectionHeader) {
          const bannerHtml = `<div style="margin-top:2.5mm;margin-bottom:1.8mm;padding:1.4mm 2.8mm;background:${theme.accentColor}12;border-${isRtlDoc ? "right" : "left"}:3px solid ${theme.accentColor};border-radius:1mm;font-size:0.96em;font-weight:800;color:${theme.accentColor};direction:${settings.contentDir};text-align:${isRtlDoc ? "right" : "left"};break-after:avoid;page-break-after:avoid;line-height:1.35;">${formatBidiSectionTitleHtml(effectiveSectionHeader, true)}</div>`;
          pushFlowItem({
            html: bannerHtml,
            h: measureHeight(bannerHtml, colWidthMm),
            qNumber: 0,
            sectionHeader: effectiveSectionHeader,
          });
          effectiveSectionHeader = undefined;
        }
        const orderedTasmee = getOrderedTasmeeItems(
          tasmeeRawDefs.map((it, i) => ({ ...it, _orig: i })) as any,
          idx * 13,
        ) as Array<LessonDefinitionItem & { _orig: number }>;
        pushTasmeeBlock(
          isRtlDoc ? `التسميع: ${lessonDisplayTitle}` : `Recitation: ${lessonDisplayTitle}`,
          orderedTasmee.map((it) => ({ lessonKey, defIndex: it._orig, item: it })),
        );
      }

      const html = getCardHtml(q, qNumber, effectiveSectionHeader);
      const h = measureHeight(html, colWidthMm);

      const effectiveTargetH = all.length === 0 ? p1AvailableH : contAvailableH;
      if (h > effectiveTargetH) {
        warns.push(
          `السؤال #${qNumber} طويل جداً (${Math.round(h)}mm) وقد يستهلك مساحة الصفحة بمفرده. يُنصح بتقليل طول الفقرة أو تصغير حجم الخط.`,
        );
      }

      pushFlowItem({ html, h, qNumber, rawQuestion: q, qIndex: rawIndex, sectionHeader: effectiveSectionHeader });
      count++;
    }

    if (settings.tasmeeEnabled && tasmeePlacement === "dedicated_end") {
      const combined = buildCombinedTasmeeEntries();
      pushTasmeeBlock(
        isRtlDoc ? "سؤال التسميع للطالب" : "Student Recitation & Terms",
        combined,
      );
    }

    if (answerSummaryCells.length > 0) {
      const fullSummaryHtml = buildAnswerSummaryBlock(answerSummaryCells, false, false);
      const fullSummaryH = measureHeight(fullSummaryHtml, region.width);
      const targetAvailableH = all.length === 0 ? p1AvailableH : contAvailableH;
      const maxColUsed = Math.max(col1UsedH, col2UsedH);

      if ((currentCol1.length > 0 || currentCol2.length > 0) && maxColUsed + fullSummaryH + 4 <= targetAvailableH) {
        all.push({ col1: currentCol1, col2: currentCol2, trailerHtml: fullSummaryHtml });
        currentCol1 = [];
        currentCol2 = [];
      } else {
        if (currentCol1.length > 0 || currentCol2.length > 0) {
          all.push({ col1: currentCol1, col2: currentCol2 });
          currentCol1 = [];
          currentCol2 = [];
        }

        // Paginate Answer Key cleanly across A4 pages so it never overlaps the footer
        const COLS = 6;
        const pageLimitH = Math.max(40, (all.length === 0 ? p1AvailableH : contAvailableH) - 4);
        const sample1 = buildAnswerSummaryBlock(answerSummaryCells.slice(0, Math.min(COLS, answerSummaryCells.length)), false, true);
        const sample2 =
          answerSummaryCells.length > COLS
            ? buildAnswerSummaryBlock(answerSummaryCells.slice(0, Math.min(COLS * 2, answerSummaryCells.length)), false, true)
            : sample1;
        const h1 = measureHeight(sample1, region.width);
        const h2 = measureHeight(sample2, region.width);
        const rowH = Math.max(5.5, h2 - h1 || 7.5);
        const headerAndPadH = Math.max(8, h1 - rowH);
        const estRowsPerPage = Math.max(1, Math.floor((pageLimitH - headerAndPadH) / rowH));

        let offset = 0;
        let chunkIdx = 0;
        while (offset < answerSummaryCells.length) {
          const curPageLimitH = Math.max(40, (all.length === 0 ? p1AvailableH : contAvailableH) - 4);
          let rows = Math.min(estRowsPerPage, Math.ceil((answerSummaryCells.length - offset) / COLS));
          let slice = answerSummaryCells.slice(offset, offset + rows * COLS);
          let chunkHtml = buildAnswerSummaryBlock(slice, chunkIdx > 0, true);

          while (rows > 1 && measureHeight(chunkHtml, region.width) > curPageLimitH) {
            rows -= 1;
            slice = answerSummaryCells.slice(offset, offset + rows * COLS);
            chunkHtml = buildAnswerSummaryBlock(slice, chunkIdx > 0, true);
          }

          while (offset + rows * COLS < answerSummaryCells.length) {
            const nextSlice = answerSummaryCells.slice(offset, offset + (rows + 1) * COLS);
            const nextHtml = buildAnswerSummaryBlock(nextSlice, chunkIdx > 0, true);
            if (measureHeight(nextHtml, region.width) <= curPageLimitH) {
              rows += 1;
              slice = nextSlice;
              chunkHtml = nextHtml;
            } else {
              break;
            }
          }

          all.push({ col1: [], col2: [], trailerHtml: chunkHtml });
          offset += slice.length;
          chunkIdx += 1;
        }
      }
    }

    if (currentCol1.length > 0 || currentCol2.length > 0) {
      all.push({ pageKind: "questions", col1: currentCol1, col2: currentCol2 });
    }

    // Append paginated Bubble Sheet (OMR) pages if enabled
    if (settings.showBubbleSheet) {
      const objectiveNums = arrangedQuestions
        .slice(0, max)
        .filter((x) => x.q.type === "MCQ" || x.q.type === "TRUE_FALSE")
        .map((x) => ({ qNumber: x.qNumber, isTrueFalse: x.q.type === "TRUE_FALSE" }));
      const omrPages = buildBubbleSheetPagesHtml({
        questionNumbers: objectiveNums,
        isRtl: isRtlDoc,
        accentColor: theme.accentColor,
        softTint: theme.softTint,
        borderColor: theme.cardBorderColor,
        title: sanitizeMemoText(settings.headerText),
        modelBadge: modelBadgeText || undefined,
      });
      for (const omrHtml of omrPages) {
        all.push({ pageKind: "bubble-sheet", col1: [], col2: [], rawHtml: omrHtml });
      }
    }

    // Build final pages array with optional Cover Page + Auto Table of Contents (with real page numbers!)
    const finalPages: StudioPage[] = [];
    const hasCover = Boolean(settings.showCoverPage || settings.coverImageDataUrl);
    const hasToc = Boolean(settings.showTableOfContents);
    const contentStartOffset = (hasCover ? 1 : 0) + (hasToc ? 1 : 0);

    if (hasCover) {
      if (settings.coverImageDataUrl) {
        const fitMode = settings.coverImageFit === "contain" ? "contain" : "cover";
        const coverImgHtml = `
          <div style="width:100%;height:100%;margin:0;padding:0;overflow:hidden;background:#ffffff;display:flex;align-items:center;justify-content:center;">
            <img src="${settings.coverImageDataUrl}" alt="Memo Cover" style="width:100%;height:100%;object-fit:${fitMode};display:block;" />
          </div>
        `;
        finalPages.push({ pageKind: "cover", col1: [], col2: [], rawHtml: coverImgHtml });
      } else {
        const sliceQs = arrangedQuestions.slice(0, max);
        const unitMap = new Map<string, { lessons: Set<string>; count: number }>();
        let mcqCount = 0;
        let tfCount = 0;
        let essayCount = 0;
        for (const item of sliceQs) {
          if (item.q.type === "MCQ") mcqCount++;
          else if (item.q.type === "TRUE_FALSE") tfCount++;
          else if (item.q.type === "ESSAY") essayCount++;
          const uName = (item.q.unit || "").trim() || (isRtlDoc ? "تدريبات وبنك أسئلة" : "Practice Question Bank");
          if (!unitMap.has(uName)) unitMap.set(uName, { lessons: new Set(), count: 0 });
          const entry = unitMap.get(uName)!;
          if (item.q.lesson) entry.lessons.add(item.q.lesson);
          entry.count++;
        }
        const coverHtml = buildCoverPageHtml({
          title: sanitizeMemoText(settings.headerText) || (isRtlDoc ? "مذكرة التدريبات الشاملة" : "Comprehensive Workbook"),
          subtitle: sanitizeMemoText(settings.subHeaderText),
          stageText: settings.coverStageText || "الصف الثاني الثانوي — البكالوريا المصرية",
          academicYear: settings.coverAcademicYear || "2025 / 2026",
          contactText: settings.coverContactText || "منصة د. محمود المهدي التعليمية",
          accentColor: theme.accentColor,
          softTint: theme.softTint,
          borderColor: theme.cardBorderColor,
          isRtl: isRtlDoc,
          totalQuestions: sliceQs.length,
          mcqCount,
          tfCount,
          essayCount,
          unitList: Array.from(unitMap.entries()).map(([unit, v]) => ({
            unit,
            lessonCount: v.lessons.size,
            questionCount: v.count,
          })),
          qrDataUrl: settings.showQrCode !== false ? qrDataUrl : undefined,
          qrUrl: settings.showQrCode !== false ? settings.qrUrl || "https://drelmahdy.com" : undefined,
          modelBadge: modelBadgeText || undefined,
        });
        finalPages.push({ pageKind: "cover", col1: [], col2: [], rawHtml: coverHtml });
      }
    }

    if (hasToc) {
      const tocEntries: TocEntry[] = [];
      const pageStartNum = settings.pageStart || 1;
      all.forEach((p, idx) => {
        const realPageNo = pageStartNum + contentStartOffset + idx;
        const pageItems = [...p.col1, ...p.col2];
        for (const it of pageItems) {
          if (it.sectionHeader) {
            const matchCount = it.sectionHeader.match(/\((\d+)/);
            const cleanTitle = it.sectionHeader.replace(/\s*\(\d+\s*(?:سؤال|Qs)\)\s*$/i, "").trim();
            tocEntries.push({
              title: cleanTitle,
              count: matchCount ? Number(matchCount[1]) : 1,
              pageNumber: realPageNo,
            });
          }
        }
      });
      if (tocEntries.length === 0 && all.length > 0) {
        tocEntries.push({
          title: sanitizeMemoText(settings.headerText) || (isRtlDoc ? "الأسئلة والتدريبات" : "Questions"),
          count: Math.min(arrangedQuestions.length, max),
          pageNumber: pageStartNum + contentStartOffset,
        });
      }
      if (settings.showAnswerSummary) {
        const akIdx = all.findIndex((p) => p.col1.length === 0 && p.col2.length === 0 && p.trailerHtml);
        if (akIdx >= 0) {
          tocEntries.push({
            title: isRtlDoc ? "مفتاح الإجابات السريع" : "Quick Answer Key",
            count: answerSummaryCells.length,
            pageNumber: pageStartNum + contentStartOffset + akIdx,
          });
        }
      }
      if (settings.showBubbleSheet) {
        const omrIdx = all.findIndex((p) => p.pageKind === "bubble-sheet");
        if (omrIdx >= 0) {
          tocEntries.push({
            title: isRtlDoc ? "ورقة إجابة البابل شيت (OMR)" : "Bubble Sheet (OMR)",
            count: arrangedQuestions.slice(0, max).filter((x) => x.q.type === "MCQ" || x.q.type === "TRUE_FALSE").length,
            pageNumber: pageStartNum + contentStartOffset + omrIdx,
          });
        }
      }
      const tocHtml = buildTocPageHtml({
        entries: tocEntries,
        accentColor: theme.accentColor,
        softTint: theme.softTint,
        borderColor: theme.cardBorderColor,
        isRtl: isRtlDoc,
        title: sanitizeMemoText(settings.headerText),
      });
      finalPages.push({ pageKind: "toc", col1: [], col2: [], rawHtml: tocHtml });
    }

    finalPages.push(...all);
    setWarnings(warns);
    return finalPages;
  }, [
    arrangedQuestions,
    answerSummaryCells,
    buildAnswerSummaryBlock,
    examMetaBarHtml,
    modelBadgeText,
    qrDataUrl,
    lessonDefinitionsMap,
    settings,
    region,
    p1HeaderMeasuredH,
    contHeaderMeasuredH,
    studentStripHtml,
  ]);

  // Clean Header Text
  const cleanHeaderText = (text: string) => {
    return (text || "")
      .replace(/(\s*\[\s*(نموذج الإجابة للمعلم|نموذج الإجابة|نسخة المعلم|نسخة الطالب|للمعلم|للطالب|معلم|طالب|Model Answer|Teacher Copy|Student Copy)\s*\])+/gi, "")
      .replace(/(\s*\(\s*(نموذج الإجابة للمعلم|نموذج الإجابة|نسخة المعلم|نسخة الطالب|للمعلم|للطالب|معلم|طالب|Model Answer|Teacher Copy|Student Copy)\s*\))+/gi, "")
      .replace(/(\s*(نموذج الإجابة للمعلم|نموذج الإجابة|نسخة المعلم|نسخة الطالب|للمعلم|للطالب))+/gi, "")
      .replace(/أكاديمية\s*/g, "")
      .trim();
  };

  // Student vs Teacher Modes
  const setStudentMode = () => {
    setSettings((prev) => ({
      ...prev,
      showAnswers: false,
      showExplain: false,
      headerText: cleanHeaderText(prev.headerText),
    }));
    toast({
      title: "تم تفعيل نسخة الطالب 👨‍🎓",
      description: "المستند الآن بدون حلول جاهزة، مع أسطر مسطرة لكتابة إجابة الأسئلة المقالية يدوياً.",
    });
  };

  const setTeacherMode = () => {
    setSettings((prev) => ({
      ...prev,
      showAnswers: true,
      showExplain: true,
      headerText: cleanHeaderText(prev.headerText),
    }));
    toast({
      title: "تم تفعيل نسخة المعلم 👨‍🏫",
      description: "المستند يحتوي الآن على الإجابات النموذجية والشرح، مع الحفاظ الكامل على عنوانك كما كتبته.",
    });
  };

  // Print via iframe (matches Clean Editorial Masthead + 1-col / 2-col layout verbatim, optimized for large memos)
  const executeIframePrint = () => {
    if (!pages || pages.length === 0) {
      toast({ variant: "destructive", description: "لا توجد صفحات جاهزة للطباعة." });
      return;
    }
    if (isPrinting) return;

    setIsPrinting(true);
    if (pages.length >= 60) {
      toast({ description: `جاري تجهيز ${pages.length} صفحة للطباعة... يُرجى الانتظار لحظات.` });
    }

    requestAnimationFrame(() => {
      try {
        const oldIframe = document.getElementById("memo-print-iframe");
        if (oldIframe && document.body.contains(oldIframe)) {
          document.body.removeChild(oldIframe);
        }

        const iframe = document.createElement("iframe");
        iframe.id = "memo-print-iframe";
        iframe.style.position = "fixed";
        iframe.style.right = "0";
        iframe.style.bottom = "0";
        iframe.style.width = "0";
        iframe.style.height = "0";
        iframe.style.border = "0";
        document.body.appendChild(iframe);

        const doc = iframe.contentWindow?.document;
        if (!doc) {
          setIsPrinting(false);
          toast({ variant: "destructive", description: "تعذر فتح نافذة الطباعة." });
          return;
        }

        const cleanTitle = escapeMemoHtml(sanitizeMemoText(settings.headerText) || "مذكرة تدريبات وبنك أسئلة A4");
        const cleanSub = escapeMemoHtml(sanitizeMemoText(settings.subHeaderText) || "");
        const theme = getThemeConfig(settings.templateStyle);
        const isTwoCol = settings.layoutColumns === 2;
        const isRtlDoc = settings.contentDir === "rtl";
        const badgeText =
          settings.templateStyle === "booklet"
            ? "بوكلت اختبار مضغوط"
            : settings.templateStyle === "exam"
              ? "ورقة اختبار رسمي"
              : settings.templateStyle === "tech"
                ? "بنك الأسئلة والتقييمات"
                : settings.templateStyle === "emerald"
                  ? "التقييم الشامل والتدريبات"
                  : "مذكرة تدريبات وبنك أسئلة";

        const firstContentPageIdx = pages.findIndex((p) => p.pageKind !== "cover" && p.pageKind !== "toc");
        const rawWmLogo = (settings.watermarkLogoUrl || "/logo.webp").trim();
        const resolvedWmLogo = rawWmLogo.startsWith("/") ? `${window.location.origin}${rawWmLogo}` : rawWmLogo;
        const watermarkHtml = settings.showWatermark
          ? buildWatermarkLayerHtml({
            type: settings.watermarkType || "logo",
            text: settings.watermarkText,
            logoUrl: resolvedWmLogo,
            opacity: settings.watermarkOpacity,
            logoSizeMm: settings.watermarkLogoSizeMm || 95,
          })
          : "";

        const cleanFooter = escapeMemoHtml(sanitizeMemoText(settings.footerText || "د. محمود المهدي | الحاسب الآلي والذكاء الاصطناعي"));
        const footerJustify = settings.numPosition === "center" ? "center" : "space-between";
        const footerQrHtml = settings.showQrCode && qrDataUrl && !settings.showCoverPage
          ? `<img src="${qrDataUrl}" alt="QR" class="p-qr" />`
          : "";
        const footerLeftSpan = `<span class="p-foot-left">${footerQrHtml}${cleanFooter}</span>`;
        const minimalContHeader = `<div class="p-cont-head"><span class="p-cont-t">${cleanTitle}${modelBadgeText ? ` (${escapeMemoHtml(modelBadgeText)})` : ""}</span><span class="p-cont-b">د. محمود المهدي</span></div>`;
        const effectiveBadge = modelBadgeText
          ? `${settings.showAnswers ? "نموذج إجابة المعلم" : badgeText} — ${modelBadgeText}`
          : settings.showAnswers
            ? "نموذج إجابة المعلم"
            : badgeText;

        let p1HeaderHtml = "";
        if (settings.headerEnabled) {
          const showBrand = settings.showTopBrandLine !== false;
          const showBadge = settings.showDocTypeBadge !== false;
          const showTitle = settings.showMainTitle !== false;
          const showSub = settings.showSubHeader !== false;
          if (settings.templateStyle === "sheet_classic") {
            p1HeaderHtml = `<div class="p1-head" style="border-bottom:1.5px solid #7f3f38;padding-bottom:2.2mm;">
              <div style="display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:2mm;margin-bottom:1.2mm;">
                <span style="font-size:8.4pt;font-weight:800;color:#7f3f38;text-align:start;">${showBrand ? "د. محمود المهدي" : ""}</span>
                <img src="/logo.webp" alt="" style="width:11mm;height:11mm;border-radius:50%;object-fit:cover;border:1.5px solid #7f3f38;display:block;justify-self:center;" />
                <span style="font-size:7.6pt;font-weight:700;color:#64748b;text-align:end;">${showBrand ? "الحاسب الآلي والذكاء الاصطناعي" : ""}</span>
              </div>
              ${showTitle ? `<div class="p1-title" style="color:#0f172a;font-size:13pt;">${cleanTitle}</div>` : ""}
              ${showSub && cleanSub ? `<div class="p1-sub" style="color:#475569;">${cleanSub}</div>` : ""}
              ${showBadge ? `<div style="text-align:center;margin-top:1.4mm;"><span style="display:inline-block;padding:0.7mm 4mm;border-radius:999px;background:#7f3f38;color:#ffffff;font-size:7.6pt;font-weight:800;">${effectiveBadge}</span></div>` : ""}
            </div>`;
          } else {
            p1HeaderHtml = `<div class="p1-head">${showBrand || showBadge ? `<div class="p1-top"><span>${showBrand ? "د. محمود المهدي • الحاسب الآلي والذكاء الاصطناعي" : ""}</span><span style="color:${settings.showAnswers ? "#92400e" : theme.accentColor};">${showBadge ? effectiveBadge : modelBadgeText}</span></div>` : ""}${showTitle || (showSub && cleanSub) ? `<div class="p1-titles">${showTitle ? `<div class="p1-title">${cleanTitle}</div>` : ""}${showSub && cleanSub ? `<div class="p1-sub">${cleanSub}</div>` : ""}</div>` : ""}</div>`;
          }
        }

        const htmlChunks: string[] = [];
        const displayTotalPages = (settings.pageStart || 1) + pages.length - 1;
        const pageStartNum = settings.pageStart || 1;

        for (let pageIdx = 0; pageIdx < pages.length; pageIdx++) {
          const pageData = pages[pageIdx];
          if (pageData.pageKind === "cover" && pageData.rawHtml) {
            const coverPad = settings.coverImageDataUrl ? "0mm" : "12mm";
            htmlChunks.push(`<div class="print-page print-cover" style="padding:${coverPad};">${pageData.rawHtml}</div>`);
            continue;
          }

          const isP1 = pageIdx === firstContentPageIdx;
          const pHeader = isP1
            ? p1HeaderHtml
            : settings.continuationHeader === "minimal"
              ? minimalContHeader
              : "";

          const pStudent = isP1 && settings.studentFields ? studentStripHtml : "";
          const pExamMeta = isP1 && examMetaBarHtml ? examMetaBarHtml : "";
          const col1Html = pageData.col1.map((item) => item.html).join("");
          const col2Html = pageData.col2.map((item) => item.html).join("");
          const questionsBody = pageData.rawHtml
            ? pageData.rawHtml
            : isTwoCol
              ? `<div class="p-2col"><div class="p-col">${col1Html}</div><div class="p-col${pageData.col2.length > 0 ? " p-col-sep" : ""}">${col2Html}</div></div>`
              : col1Html;

          const displayPageNo = pageStartNum + pageIdx;
          const pageNumStr = settings.showTotalPages
            ? `صفحة ${displayPageNo} من ${displayTotalPages}`
            : `صفحة ${displayPageNo}`;
          const pageNumHtml = settings.showPageNumbers !== false ? `<span class="p-num">${pageNumStr}</span>` : "";
          const footerInner =
            settings.numPosition === "right"
              ? `${pageNumHtml}${footerLeftSpan}`
              : settings.numPosition === "center"
                ? `<div class="p-foot-center">${footerLeftSpan}${pageNumHtml}</div>`
                : `${footerLeftSpan}${pageNumHtml}`;

          const footerBlock = settings.showFooter !== false
            ? `<div class="p-foot">${footerInner}</div>`
            : "";

          htmlChunks.push(
            `<div class="print-page${isP1 ? " print-page-p1" : ""}" style="${settings.templateStyle === "sheet_classic" ? "outline:1.5px solid #7f3f38;outline-offset:-4mm;border-radius:2mm;" : ""}">${watermarkHtml}<div class="p-head">${pHeader}${pStudent}${pExamMeta}</div><div class="p-body">${questionsBody}${pageData.trailerHtml || ""}</div>${footerBlock}</div>`
          );
        }

        const sepSide = isRtlDoc ? "right" : "left";
        const bottomPadMm = Math.max(region.bottom, 8);
        const resetTimer = window.setTimeout(() => setIsPrinting(false), 8000);
        if (iframe.contentWindow) {
          iframe.contentWindow.onafterprint = () => {
            window.clearTimeout(resetTimer);
            setIsPrinting(false);
          };
        }

        doc.open();
        doc.write(`<!DOCTYPE html>
<html dir="${settings.contentDir}">
<head>
<title>${cleanTitle}</title>
<link rel="stylesheet" href="${MEMO_GOOGLE_FONTS_URL}" />
<style>
@page { size: A4 portrait; margin: 0; }
* { box-sizing: border-box; }
body { margin: 0; padding: 0; font-family: ${settings.fontSelect}; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.print-page { width: 210mm; height: 297mm; position: relative; display: flex; flex-direction: column; page-break-after: always; break-after: page; padding: ${region.contTop}mm ${region.right}mm ${bottomPadMm}mm ${region.left}mm; overflow: hidden; background: #ffffff; font-size: ${settings.fontSize}pt; line-height: ${settings.lineHeight}; }
.print-page-p1 { padding-top: ${region.top}mm; }
.print-cover { display: block; }
.print-page:last-child { page-break-after: avoid; break-after: avoid; }
.p-head { flex-shrink: 0; position: relative; z-index: 1; }
.p-body { flex: 1 1 auto; min-height: 0; overflow: hidden; width: 100%; position: relative; z-index: 1; }
.p-foot { flex-shrink: 0; margin-top: 2mm; display: flex; justify-content: ${footerJustify}; align-items: center; font-size: 7.6pt; font-weight: 600; color: #64748b; border-top: 1px solid #cbd5e1; padding-top: 1.2mm; background: #ffffff; position: relative; z-index: 1; }
.p-foot-left { display: inline-flex; align-items: center; }
.p-foot-center { display: flex; flex-direction: column; align-items: center; gap: 0.5mm; }
.p-num { font-weight: 700; color: ${theme.accentColor}; }
.p-qr { width: 7.5mm; height: 7.5mm; display: inline-block; vertical-align: middle; margin-inline-end: 1.5mm; border-radius: 0.8mm; }
.p-2col { display: grid; grid-template-columns: minmax(0,1fr) minmax(0,1fr); gap: 6mm; align-items: start; width: 100%; position: relative; }
.p-col { min-width: 0; }
.p-col-sep { border-${sepSide}: 1px solid #e2e8f0; padding-${sepSide}: 3mm; }
.p-cont-head { width: 100%; display: flex; align-items: center; justify-content: space-between; padding-bottom: 1.2mm; margin-bottom: 2.8mm; border-bottom: 1px solid ${theme.cardBorderColor}; color: #475569; }
.p-cont-t { font-size: 7.8pt; font-weight: 700; }
.p-cont-b { font-size: 7.5pt; font-weight: 600; }
.p1-head { width: 100%; margin-bottom: 3mm; padding-bottom: 2mm; border-bottom: ${theme.headerBorder}; color: #0f172a; }
.p1-top { display: flex; align-items: center; justify-content: space-between; width: 100%; margin-bottom: 1.4mm; font-size: 7.8pt; font-weight: 700; color: ${theme.drSubTextColor}; }
.p1-titles { width: 100%; padding: 0 1mm; text-align: center; }
.p1-title { font-size: 12.5pt; font-weight: 800; line-height: 1.35; color: #0f172a; word-break: normal; overflow-wrap: anywhere; }
.p1-sub { font-size: 8.4pt; font-weight: 500; margin-top: 0.8mm; color: #475569; line-height: 1.35; word-break: normal; overflow-wrap: anywhere; }
</style>
</head>
<body>
${htmlChunks.join("")}
<script>
(function(){
  var printed = false;
  function doPrint() {
    if (printed) return;
    printed = true;
    window.focus();
    window.print();
  }
  window.onload = function() {
    var fallback = setTimeout(doPrint, 1500);
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function() { clearTimeout(fallback); setTimeout(doPrint, 120); }, function() { clearTimeout(fallback); doPrint(); });
    } else {
      clearTimeout(fallback);
      setTimeout(doPrint, 150);
    }
  };
})();
</script>
</body>
</html>`);
        doc.close();
      } catch (err) {
        console.error("Print iframe error:", err);
        setIsPrinting(false);
        toast({ variant: "destructive", description: "حدث خطأ أثناء تجهيز الطباعة." });
      }
    });
  };

  const handlePrint = () => {
    executeIframePrint();
  };

  // Export to Microsoft Word (.doc) honoring Theme, Fonts, Margins, Option Layout, RTL/LTR, & Translations
  const handleExportWord = () => {
    if (arrangedQuestions.length === 0) {
      toast({ variant: "destructive", description: "لا توجد أسئلة نشطة لتصديرها إلى ملف Word" });
      return;
    }

    const isRtl = settings.contentDir === "rtl";
    const theme = getThemeConfig(settings.templateStyle);
    const wordFont = resolveWordFontFamily(settings.fontSelect);
    const fontSizePt = settings.fontSize || 10.5;
    const lineH = settings.lineHeight || 1.5;
    const title = escapeMemoHtml(sanitizeMemoText(settings.headerText) || "مذكرة تدريبات وبنك أسئلة");
    const subTitle = escapeMemoHtml(sanitizeMemoText(settings.subHeaderText) || "");
    const cleanFooter = escapeMemoHtml(sanitizeMemoText(settings.footerText || "د. محمود المهدي | الحاسب الآلي والذكاء الاصطناعي"));
    const badgeLabel = settings.showAnswers
      ? isRtl ? "نموذج إجابة المعلم" : "Teacher Answer Key"
      : settings.templateStyle === "exam"
        ? isRtl ? "ورقة اختبار رسمي" : "Official Exam Paper"
        : isRtl ? "مذكرة تدريبات وبنك أسئلة" : "Study Sheet & Question Bank";

    const wordSpaceAfter =
      settings.density === "compact" ? "6pt" : settings.density === "comfortable" ? "13pt" : "9pt";
    const wordPaddingBottom =
      settings.density === "compact" ? "5pt" : settings.density === "comfortable" ? "10pt" : "7pt";
    const itemBorderRule =
      settings.cardStyle === "cards"
        ? `border: 1px solid ${theme.cardBorderColor}; padding: 7pt 9pt; background-color: #ffffff;`
        : settings.cardStyle === "dashed"
          ? `border-bottom: 1px dashed #cbd5e1; padding-bottom: ${wordPaddingBottom};`
          : settings.cardStyle === "lines"
            ? `border-bottom: 1px solid #e2e8f0; padding-bottom: ${wordPaddingBottom};`
            : `padding-bottom: 3pt;`;

    const maxToExport = settings.maxQuestions > 0 ? settings.maxQuestions : arrangedQuestions.length;
    const exportList = arrangedQuestions.slice(0, maxToExport);
    const isTwoCol = settings.layoutColumns === 2;

    let wordContent = `
      <html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
      <head>
        <meta charset='utf-8'>
        <!--[if gte mso 9]>
        <xml>
          <w:WordDocument>
            <w:View>Print</w:View>
            <w:Zoom>100</w:Zoom>
            <w:DoNotOptimizeForBrowser/>
          </w:WordDocument>
        </xml>
        <![endif]-->
        <style>
          @page Section1 {
            size: 21.0cm 29.7cm;
            margin: ${region.top}mm ${region.right}mm ${region.bottom + 4}mm ${region.left}mm;
            mso-header-margin: 6mm;
            mso-footer-margin: 6mm;
            mso-header: url("#h1");
            mso-footer: url("#f1");
            mso-title-page: yes;
            mso-page-orientation: portrait;
          }
          div.Section1 { page: Section1; }
          @page SectionCols {
            size: 21.0cm 29.7cm;
            margin: ${region.top}mm ${region.right}mm ${region.bottom + 4}mm ${region.left}mm;
            mso-columns: ${isTwoCol ? "2 not-even 6mm" : "1"};
          }
          table#hrdftrtbl { margin: 0in 0in 0in 900in; width: 1px; height: 1px; overflow: hidden; }
          body {
            font-family: ${wordFont};
            direction: ${isRtl ? "rtl" : "ltr"};
            text-align: ${isRtl ? "right" : "left"};
            font-size: ${fontSizePt}pt;
            line-height: ${lineH};
            color: #0f172a;
          }
          p { margin: 0 0 3pt 0; }
          .doc-header-table {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 4pt;
          }
          .doc-header-table td {
            padding-bottom: 3pt;
            font-size: 8.5pt;
            color: ${theme.drSubTextColor};
          }
          .doc-title-block {
            border-bottom: 1.5pt solid ${theme.accentColor};
            padding-bottom: 6pt;
            margin-bottom: 8pt;
            text-align: center;
          }
          .doc-title {
            font-size: ${Math.min(16, fontSizePt + 3.5)}pt;
            font-weight: bold;
            color: #0f172a;
            margin: 2pt 0;
            text-align: center;
          }
          .doc-subtitle {
            font-size: ${Math.max(8.5, fontSizePt - 1.5)}pt;
            color: #475569;
            margin: 0;
            text-align: center;
          }
          .student-box {
            width: 100%;
            border: 1px solid #cbd5e1;
            background-color: #ffffff;
            margin-bottom: 10pt;
            border-collapse: collapse;
          }
          .student-box td {
            padding: 5pt 8pt;
            font-size: 9pt;
            border: 1px solid #cbd5e1;
            color: #1e293b;
          }
          .section-banner {
            margin: 10pt 0 6pt 0;
            padding: 3pt 0;
            border-bottom: 1.5pt solid ${theme.accentColor};
            font-size: ${fontSizePt}pt;
            font-weight: bold;
            color: ${theme.accentColor};
          }
          .question-item {
            margin-bottom: ${wordSpaceAfter};
            ${itemBorderRule}
            page-break-inside: avoid;
          }
          .question-statement {
            font-size: ${fontSizePt}pt;
            font-weight: bold;
            color: #0f172a;
            margin-bottom: 3pt;
          }
          .question-num {
            color: ${theme.accentColor};
            font-weight: bold;
          }
          .translation-line {
            margin-top: 2pt;
            margin-bottom: 3pt;
            font-size: ${Math.max(8.5, fontSizePt - 1)}pt;
            color: #64748b;
          }
          .options-table {
            width: 100%;
            border-collapse: collapse;
            margin-top: 2pt;
          }
          .options-table td {
            padding: 2pt 6pt;
            font-size: ${Math.max(9, fontSizePt - 0.5)}pt;
            vertical-align: top;
            color: #1e293b;
          }
          .opt-badge {
            font-weight: bold;
            color: ${theme.accentColor};
          }
          .answer-box {
            margin-top: 4pt;
            padding: 4pt 8pt;
            background-color: #f8fafc;
            border: 1px solid #86efac;
            font-size: ${Math.max(8.5, fontSizePt - 1)}pt;
            color: #166534;
          }
          .explanation-box {
            margin-top: 3pt;
            padding: 4pt 8pt;
            background-color: #fffbeb;
            border: 1px solid #fde68a;
            font-size: ${Math.max(8, fontSizePt - 1.2)}pt;
            color: #78350f;
          }
          .ruled-line {
            border-bottom: 1px dashed #94a3b8;
            height: 18pt;
            margin-bottom: 4pt;
          }
        </style>
      </head>
      <body>
        <div class="Section1">
          ${settings.headerEnabled ? `
            <div class="doc-title-block" dir="${isRtl ? "rtl" : "ltr"}">
              <table class="doc-header-table" dir="${isRtl ? "rtl" : "ltr"}">
                <tr>
                  <td style="text-align: ${isRtl ? "right" : "left"};">
                    <strong>د. محمود المهدي • الحاسب الآلي والذكاء الاصطناعي</strong>
                  </td>
                  <td style="text-align: ${isRtl ? "left" : "right"}; font-weight: bold; color: ${theme.accentColor};">
                    ${badgeLabel}
                  </td>
                </tr>
              </table>
              <div class="doc-title">${title}</div>
              ${subTitle ? `<div class="doc-subtitle">${subTitle}</div>` : ""}
            </div>
          ` : ""}

          ${settings.studentFields ? `
            <table class="student-box" dir="${isRtl ? "rtl" : "ltr"}">
              <tr>
                <td style="width: 44%;"><strong>${isRtl ? "اسم الطالب:" : "Student Name:"}</strong> ...............................</td>
                <td style="width: 28%;"><strong>${isRtl ? "المجموعة:" : "Group:"}</strong> ..................</td>
                <td style="width: 28%;"><strong>${isRtl ? "التاريخ / الدرجة:" : "Date / Score:"}</strong> ...........</td>
              </tr>
            </table>
          ` : ""}

          <div class="questions-list">
    `;

    exportList.forEach(({ q, qNumber, sectionHeader }) => {
      const qIsArabic = isArabicText(q.statement);
      const qDir = qIsArabic ? "rtl" : "ltr";
      const qAlign = qIsArabic ? "right" : "left";
      const typeTag = settings.showQuestionType
        ? `<span style="font-size:8pt;color:${theme.secondaryAccent};">[${escapeMemoHtml(
          q.type === "MCQ"
            ? qIsArabic ? "اختيار من متعدد" : "Multiple Choice"
            : q.type === "TRUE_FALSE"
              ? qIsArabic ? "صواب أم خطأ" : "True / False"
              : q.type === "ESSAY"
                ? qIsArabic ? "سؤال مقالي" : "Essay"
                : qIsArabic ? "تعريف ومصطلح" : "Definition"
        )}]</span> `
        : "";

      if (sectionHeader) {
        wordContent += `<div class="section-banner" dir="${isRtl ? "rtl" : "ltr"}" style="text-align:${isRtl ? "right" : "left"};">${escapeMemoHtml(sectionHeader)}</div>`;
      }

      wordContent += `
        <div class="question-item" dir="${qDir}" style="text-align:${qAlign};">
          <div class="question-statement">
            <span class="question-num">${qNumber}.</span>&nbsp;${typeTag}${escapeMemoHtml(q.statement || q.prompt || "")}
          </div>
      `;

      if (settings.showTranslations && q.translation) {
        const trDir = isArabicText(q.translation) ? "rtl" : "ltr";
        wordContent += `<div class="translation-line" dir="${trDir}" style="text-align:${trDir === "rtl" ? "right" : "left"};">${escapeMemoHtml(q.translation)}</div>`;
      }

      const opts =
        q.options && q.options.length > 0
          ? q.options
          : q.type === "TRUE_FALSE"
            ? [{ text: qIsArabic ? "صواب" : "True" }, { text: qIsArabic ? "خطأ" : "False" }]
            : [];

      if (opts.length > 0) {
        const colCount = computeOptionColCount(opts, settings.optionLayout, isTwoCol ? 2 : 1);
        const colPct = colCount === 4 ? "25%" : colCount === 2 ? "50%" : "100%";
        wordContent += `<table class="options-table" dir="${qDir}">`;
        for (let i = 0; i < opts.length; i += colCount) {
          wordContent += `<tr>`;
          for (let c = 0; c < colCount; c++) {
            const opt = opts[i + c];
            if (opt) {
              const optIsAr = isArabicText(opt.text);
              const letter = optIsAr ? (ARABIC_LETTERS[i + c] ?? i + c + 1) : (ENGLISH_LETTERS[i + c] ?? String.fromCharCode(65 + i + c));
              wordContent += `<td style="width:${colPct};text-align:${optIsAr ? "right" : "left"};" dir="${optIsAr ? "rtl" : "ltr"}"><span class="opt-badge">${letter})</span> ${escapeMemoHtml(opt.text || "")}</td>`;
            } else {
              wordContent += `<td style="width:${colPct};"></td>`;
            }
          }
          wordContent += `</tr>`;
        }
        wordContent += `</table>`;
      }

      const wordEssayLines = q.customEssayLines ?? settings.essayLines ?? 4;
      if (q.type === "ESSAY" && !settings.showAnswers && wordEssayLines > 0) {
        wordContent += buildEssayAnswerSpaceHtml({
          lines: wordEssayLines,
          style: settings.essaySpaceStyle || "box_lines",
          isArabic: qIsArabic,
          accentColor: theme.accentColor,
          softTint: theme.softTint,
          borderColor: theme.cardBorderColor,
          showPoints: settings.showQuestionPoints,
          points: settings.pointsPerQuestion || 1,
        });
      }

      if (settings.showAnswers && q.answer) {
        const ansDir = isArabicText(q.answer) ? "rtl" : "ltr";
        const formattedWordAns =
          q.type === "ESSAY"
            ? formatModelAnswerBulletsHtml(q.answer, {
              dir: ansDir,
              bulletColor: "#16a34a",
              escapeHtml: escapeMemoHtml,
            })
            : escapeMemoHtml(q.answer);
        wordContent += `<div class="answer-box" dir="${ansDir}" style="text-align:${ansDir === "rtl" ? "right" : "left"};"><strong>${ansDir === "rtl" ? "الإجابة النموذجية:" : "Model Answer:"}</strong> ${formattedWordAns}</div>`;
      }

      if (settings.showExplain && q.explanation) {
        const expDir = isArabicText(q.explanation) ? "rtl" : "ltr";
        wordContent += `<div class="explanation-box" dir="${expDir}" style="text-align:${expDir === "rtl" ? "right" : "left"};"><strong>${expDir === "rtl" ? "التوضيح:" : "Explanation:"}</strong> ${escapeMemoHtml(q.explanation)}</div>`;
      }

      wordContent += `</div>`;
    });

    if (settings.tasmeeEnabled) {
      const tasmeeEntries: Array<{ item: LessonDefinitionItem }> = [];
      const tasmeeMaxWord = settings.tasmeeMaxPerLesson ?? 4;
      distinctMemoLessons.forEach((dl, dlIdx) => {
        const rawDefs = lessonDefinitionsMap[dl.key] || [];
        if (rawDefs.length === 0) return;
        const ordered = settings.tasmeeShuffle
          ? seededShuffle(rawDefs, (settings.examModelVariant === "B" ? 3079 : 1499) + dlIdx * 17)
          : rawDefs;
        const sliced = tasmeeMaxWord > 0 ? ordered.slice(0, tasmeeMaxWord) : ordered;
        for (const it of sliced) tasmeeEntries.push({ item: it });
      });
      if (tasmeeEntries.length > 0) {
        wordContent += buildTasmeeHeaderHtml({
          title: isRtl ? "سؤال التسميع للطالب (تعريفات الدروس)" : "Student Recitation & Terms",
          count: tasmeeEntries.length,
          style: settings.tasmeeStyle || "mixed",
          accentColor: theme.accentColor,
          softTint: theme.softTint,
          borderColor: theme.cardBorderColor,
          isRtl,
        });
        tasmeeEntries.forEach((entry, idx) => {
          wordContent += buildTasmeeRowHtml({
            item: entry.item,
            index: idx + 1,
            style: settings.tasmeeStyle || "mixed",
            accentColor: theme.accentColor,
            borderColor: theme.cardBorderColor,
            showAnswers: settings.showAnswers,
            showTranslation: settings.showTranslations,
            linesPerDef: settings.tasmeeLinesPerDef ?? 2,
          });
        });
      }
    }

    if (settings.showAnswerSummary) {
      const objItems = exportList.filter((item) => item.q.type === "MCQ" || item.q.type === "TRUE_FALSE");
      if (objItems.length > 0) {
        wordContent += `<div style="margin-top:12pt;padding:8pt;background-color:${theme.softTint};border:1px solid ${theme.cardBorderColor};page-break-inside:avoid;" dir="${isRtl ? "rtl" : "ltr"}">
          <div style="font-weight:bold;color:${theme.accentColor};margin-bottom:6pt;">${isRtl ? "مفتاح الإجابات السريع" : "Quick Answer Key"}</div>
          <table style="width:100%;border-collapse:collapse;font-size:9pt;">`;
        for (let i = 0; i < objItems.length; i += 5) {
          wordContent += `<tr>`;
          for (let c = 0; c < 5; c++) {
            const it = objItems[i + c];
            if (it) {
              const idx = it.q.options?.findIndex((o) => o.isCorrect) ?? -1;
              const optText = idx >= 0 ? it.q.options[idx]?.text || "" : it.q.answer || "";
              const stmtIsAr = isArabicText(it.q.statement);
              const letter = idx >= 0
                ? stmtIsAr ? (ARABIC_LETTERS[idx] ?? String(idx + 1)) : (ENGLISH_LETTERS[idx] ?? String.fromCharCode(65 + idx))
                : optText.slice(0, 12);
              wordContent += `<td style="width:20%;border:1px solid ${theme.cardBorderColor};padding:3pt 5pt;background:#fff;text-align:center;"><strong>${it.qNumber}:</strong> ${escapeMemoHtml(letter || "—")}</td>`;
            } else {
              wordContent += `<td style="width:20%;"></td>`;
            }
          }
          wordContent += `</tr>`;
        }
        wordContent += `</table></div>`;
      }
    }

    wordContent += `
          </div>

          <table id="hrdftrtbl" border="0" cellspacing="0" cellpadding="0">
            <tr>
              <td>
                <div style="mso-element:header" id="h1">
                  ${settings.continuationHeader === "minimal" ? `
                    <table style="width:100%;border-bottom:1px solid ${theme.cardBorderColor};font-size:8.5pt;color:#64748b;" dir="${isRtl ? "rtl" : "ltr"}">
                      <tr>
                        <td style="text-align:${isRtl ? "right" : "left"};">${title}</td>
                        <td style="text-align:${isRtl ? "left" : "right"};">د. محمود المهدي • Dr / Elmahdy</td>
                      </tr>
                    </table>
                  ` : `<p></p>`}
                </div>
              </td>
              <td>
                <div style="mso-element:footer" id="f1">
                  <table style="width:100%;border-top:1px solid #cbd5e1;font-size:8.5pt;color:#64748b;" dir="${isRtl ? "rtl" : "ltr"}">
                    <tr>
                      <td style="text-align:${settings.numPosition === "center" ? "center" : isRtl ? "right" : "left"};padding-top:3pt;">
                        ${cleanFooter} &nbsp;|&nbsp; ${isRtl ? "صفحة" : "Page"} <span style="mso-field-code:' PAGE '">1</span> ${settings.showTotalPages ? `${isRtl ? "من" : "of"} <span style="mso-field-code:' NUMPAGES '">1</span>` : ""}
                      </td>
                    </tr>
                  </table>
                </div>
              </td>
            </tr>
          </table>
        </div>
      </body>
      </html>
    `;

    const blob = new Blob(["\ufeff", wordContent], {
      type: "application/msword;charset=utf-8",
    });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    const cleanName = (settings.headerText || "مذكرة_أسئلة_A4").replace(/[/\\?%*:|"<>]/g, "_").slice(0, 45);
    link.download = `${cleanName}.doc`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(link.href), 1500);

    toast({
      title: "تم تصدير ملف Word بنجاح 📄",
      description: "تم تطبيق القالب والخط والهوامش وتوزيع الأعمدة والترجمة بنجاح.",
    });
  };

  // Step 2 Batch Handlers
  const handleBalancedDistribution = () => {
    if (selectedLessons.length === 0 || selectedQuestionTypes.length === 0) return;
    const target = targetBatchCount > 0 ? targetBatchCount : 20;
    const totalSlots = selectedLessons.length * selectedQuestionTypes.length;
    const perSlotBase = Math.floor(target / Math.max(1, totalSlots));
    let remainder = target % Math.max(1, totalSlots);

    const nextAlloc: Record<string, { mcq: number; tf: number; essay: number }> = {};
    selectedLessons.forEach((l) => {
      const key = `${l.unit}:::${l.lesson}`;
      nextAlloc[key] = { mcq: 0, tf: 0, essay: 0 };

      if (selectedQuestionTypes.includes("MCQ")) {
        const extra = remainder > 0 ? 1 : 0;
        remainder = Math.max(0, remainder - extra);
        nextAlloc[key].mcq = Math.min(l.mcqCount ?? l.totalQuestions ?? 0, perSlotBase + extra);
      }
      if (selectedQuestionTypes.includes("TRUE_FALSE")) {
        const extra = remainder > 0 ? 1 : 0;
        remainder = Math.max(0, remainder - extra);
        nextAlloc[key].tf = Math.min(l.tfCount ?? 0, perSlotBase + extra);
      }
      if (selectedQuestionTypes.includes("ESSAY")) {
        const extra = remainder > 0 ? 1 : 0;
        remainder = Math.max(0, remainder - extra);
        nextAlloc[key].essay = Math.min(l.totalEssays ?? 0, perSlotBase + extra);
      }
    });

    setLessonAllocations(nextAlloc);
    toast({ title: "تم التوزيع المتوازن للأسئلة بنجاح ✓" });
  };

  const handleMaximizeAll = () => {
    if (selectedLessons.length === 0) return;
    const nextAlloc: Record<string, { mcq: number; tf: number; essay: number }> = {};
    selectedLessons.forEach((l) => {
      const key = `${l.unit}:::${l.lesson}`;
      nextAlloc[key] = {
        mcq: selectedQuestionTypes.includes("MCQ") ? l.mcqCount ?? l.totalQuestions ?? 0 : 0,
        tf: selectedQuestionTypes.includes("TRUE_FALSE") ? l.tfCount ?? 0 : 0,
        essay: selectedQuestionTypes.includes("ESSAY") ? l.totalEssays ?? 0 : 0,
      };
    });
    setLessonAllocations(nextAlloc);
    toast({ title: "تم تحديد كامل الأسئلة المتوفرة في الدروس ✓" });
  };

  const handleClearAllAllocations = () => {
    const nextAlloc: Record<string, { mcq: number; tf: number; essay: number }> = {};
    selectedLessons.forEach((l) => {
      const key = `${l.unit}:::${l.lesson}`;
      nextAlloc[key] = { mcq: 0, tf: 0, essay: 0 };
    });
    setLessonAllocations(nextAlloc);
  };

  // Compile & Fetch Real Questions from Database based on Exact Allocations
  const totalRequested = useMemo(() => {
    return Object.values(lessonAllocations).reduce(
      (sum, a) => sum + (a.mcq || 0) + (a.tf || 0) + (a.essay || 0),
      0,
    );
  }, [lessonAllocations]);

  const handleCompileAllocations = async () => {
    if (selectedLessons.length === 0) {
      toast({ variant: "destructive", description: "يرجى تحديد درس واحد على الأقل من الخطوة 1." });
      return;
    }
    if (totalRequested === 0) {
      toast({ variant: "destructive", description: "يرجى تحديد عدد الأسئلة المطلوبة (العدد الحالي 0)." });
      return;
    }

    try {
      setIsLoadingQuestions(true);
      const fetchTasks: Array<{ unit: string; lesson: string; type: "MCQ" | "TRUE_FALSE" | "ESSAY"; count: number }> = [];

      const orderedSelectedLessons = [...selectedLessons].sort(compareUnitLesson);

      for (const item of orderedSelectedLessons) {
        const key = `${item.unit}:::${item.lesson}`;
        const alloc = lessonAllocations[key] || { mcq: 0, tf: 0, essay: 0 };
        if (selectedQuestionTypes.includes("MCQ") && alloc.mcq > 0) {
          fetchTasks.push({ unit: item.unit, lesson: item.lesson, type: "MCQ", count: alloc.mcq });
        }
        if (selectedQuestionTypes.includes("TRUE_FALSE") && alloc.tf > 0) {
          fetchTasks.push({ unit: item.unit, lesson: item.lesson, type: "TRUE_FALSE", count: alloc.tf });
        }
        if (selectedQuestionTypes.includes("ESSAY") && alloc.essay > 0) {
          fetchTasks.push({ unit: item.unit, lesson: item.lesson, type: "ESSAY", count: alloc.essay });
        }
      }

      const fetchedQuestions: any[] = [];
      const seenTexts = new Set<string>();
      const globalConceptCounts = new Map<string, number>();
      const globalTokenSets: Array<Set<string>> = [];
      const shortfalls: string[] = [];

      // Fetch all requested (lesson × type) batches in parallel to eliminate request waterfall
      const batchResults = await Promise.all(
        fetchTasks.map(async (task) => {
          const params = new URLSearchParams({
            stage: selectedStageName,
            unit: task.unit,
            lesson: task.lesson,
            type: task.type,
          });
          const rows = await adminApi<any[]>(`/api/admin/learning/test-bank/questions?${params.toString()}`);
          return { task, rows };
        }),
      );

      // Process results in strict curriculum order (same order as fetchTasks)
      for (const { task, rows } of batchResults) {
        let pickedForTask = 0;
        if (Array.isArray(rows) && rows.length > 0) {
          const matching = rows.filter((r) => {
            const qObj = r.question || r;
            const rawType = qObj.type ?? r.type ?? qObj.questionType ?? r.questionType ?? "";
            const rawStmt = qObj.statement || qObj.prompt || qObj.text || r.statement || r.prompt || "";
            if (isUnusableMatchingQuestion(rawType, rawStmt)) return false;
            const detected = normalizeType(
              rawType ||
                (qObj.definition
                  ? "DEFINITION"
                  : qObj.modelAnswer || r.modelAnswer
                    ? "ESSAY"
                    : qObj.options?.length === 2 || r.options?.length === 2
                      ? "TRUE_FALSE"
                      : qObj.options?.length > 2 || r.options?.length > 2
                        ? "MCQ"
                        : "ESSAY"),
            );
            return detected === task.type;
          });

          const getItemText = (item: any) => {
            const qObj = item.question || item;
            return (
              qObj.statement ||
              qObj.prompt ||
              qObj.text ||
              item.statement ||
              item.prompt ||
              ""
            ).trim();
          };

          const getNumericId = (item: any): number => {
            const raw = String(item?.id ?? item?.question?.id ?? "");
            const m = raw.match(/\d+/);
            return m ? parseInt(m[0], 10) : Number.MAX_SAFE_INTEGER;
          };

          let picked: any[];
          if (task.count >= matching.length) {
            // Full lesson/unit booklet mode: keep exact deterministic DB order (NO shuffle!)
            const ordered = [...matching].sort((a, b) => getNumericId(a) - getNumericId(b));
            picked = [];
            for (const item of ordered) {
              if (picked.length >= task.count) break;
              const textKey = normalizeQuestionKey(getItemText(item));
              if (textKey && !seenTexts.has(textKey)) {
                seenTexts.add(textKey);
                picked.push(item);
              }
            }
          } else {
            // Subset / exam mode: pick semantically diverse questions spread across concepts
            picked = pickDiverseQuestions(matching, task.count, {
              getText: getItemText,
              getConcept: (item) => {
                const qObj = item.question || item;
                return String(qObj.concept || item.concept || "").trim();
              },
              seenTexts,
              normalizeTextKey: normalizeQuestionKey,
              globalConceptCounts,
              globalTokenSets,
              similarityThreshold: 0.45,
            });
          }
          pickedForTask = picked.length;
          fetchedQuestions.push(...picked);
        }
        if (pickedForTask < task.count) {
          const typeLabel =
            task.type === "MCQ" ? "اختياري" : task.type === "TRUE_FALSE" ? "صح/غلط" : "مقالي";
          shortfalls.push(`${task.lesson} (${typeLabel}: ${pickedForTask}/${task.count})`);
        }
      }

      if (!fetchedQuestions.length) {
        toast({
          variant: "destructive",
          description: "لم يتم العثور على أسئلة تطابق التوزيع المطلوب في بنك الأسئلة.",
        });
        return;
      }

      if (shortfalls.length > 0) {
        toast({
          title: "تنبيه: بعض الدروس بها عدد أقل من المطلوب",
          description: `تم جلب المتاح فقط في: ${shortfalls.slice(0, 4).join("، ")}${shortfalls.length > 4 ? ` (+${shortfalls.length - 4})` : ""}`,
        });
      }

      const normalized = fetchedQuestions.map((item, idx) => {
        const qObj = item.question || item;
        return normalizeQuestion(
          {
            ...item,
            ...qObj,
            id: item.id || `q-${idx}`,
            statement: qObj.prompt || qObj.statement || item.prompt || "",
            options: qObj.options || item.options || [],
            answer: qObj.correctAnswer ?? qObj.answer ?? item.answer ?? item.modelAnswer ?? "",
            explanation: qObj.explanation || item.explanation || "",
            translation: qObj.translation || item.translation || "",
            enabled: true,
          },
          idx,
        );
      });

      const deduped = dedupeNormalizedQuestions(normalized);
      setQuestions(deduped);
      if (settings.tasmeeEnabled) {
        void handleAutoPullKholasaDefinitions({
          enableShowDefs: false,
          lessonsOverride: selectedLessons.map((sl) => ({ unit: sl.unit, lesson: sl.lesson })),
        });
      }
      toast({
        title: "تم استخراج وتجميع الأسئلة بنجاح ✨",
        description: `تم توليد ${deduped.length} سؤال في المستند حسب التوزيع الدقيق بدون تكرار.`,
      });
      setActiveStep("step4_questions");
      setMobileWorkspaceTab("preview");
    } catch (err: any) {
      toast({
        variant: "destructive",
        title: "خطأ في التجميع",
        description: err.message || "تعذر جلب الأسئلة حالياً.",
      });
    } finally {
      setIsLoadingQuestions(false);
    }
  };

  // Step 4 Reordering and Editing
  const moveQuestion = (fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= questions.length) return;
    setQuestions((prev) => {
      const next = [...prev];
      const [item] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, item);
      return next;
    });
  };

  const removeQuestion = (idx: number) => {
    setQuestions((prev) => prev.filter((_, i) => i !== idx));
    toast({ title: "تم حذف السؤال من المذكرة" });
  };

  return (
    <div className="space-y-4" dir="rtl">
      {/* Off-screen measurement holder */}
      <div
        ref={measureRef}
        aria-hidden="true"
        style={{
          position: "fixed",
          left: 0,
          top: 0,
          visibility: "hidden",
          pointerEvents: "none",
          zIndex: -100,
        }}
      />

      {/* Slim Modern Header Bar */}
      <header className="no-print rounded-2xl bg-gradient-to-l from-slate-900 via-slate-950 to-slate-900 border border-slate-800 p-3.5 text-white shadow-lg flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30 shadow-inner">
            <Printer className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-black truncate">استوديو المذكرات والطباعة A4</h2>
              <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300 border border-emerald-500/30">
                {questions.length} سؤال • {pages.length} صفحة A4
              </span>
            </div>
            {/* Direct Editable Document Title */}
            <div className="flex items-center gap-1.5 mt-1 flex-wrap sm:flex-nowrap">
              <span className="text-[10px] font-bold text-slate-400 shrink-0">عنوان الورقة:</span>
              <div className="relative flex-1 min-w-[200px] max-w-xs sm:max-w-md">
                <input
                  type="text"
                  value={settings.headerText}
                  onChange={(e) => setSettings((s) => ({ ...s, headerText: e.target.value }))}
                  placeholder="اكتب عنوان ورقة الامتحان / المذكرة بحرية هنا..."
                  className="h-6.5 pr-2 pl-6 text-xs font-black rounded border border-slate-700 bg-slate-900/90 text-amber-300 focus:outline-none focus:border-amber-400 focus:ring-1 focus:ring-amber-400 w-full transition-all"
                  title="اكتب أو عدل اسم المستند بحرية تامة"
                />
                {settings.headerText && (
                  <button
                    type="button"
                    onClick={() => setSettings((s) => ({ ...s, headerText: "" }))}
                    className="absolute left-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-rose-400 text-xs font-bold cursor-pointer px-1"
                    title="تفريغ العنوان لكتابته بنفسك بحرية"
                  >
                    ✕
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSettings((s) => ({ ...s, headerText: "" }))}
                className="text-[10px] text-amber-300/80 hover:text-amber-200 hover:underline font-bold shrink-0 cursor-pointer bg-slate-800 px-2 py-0.5 rounded border border-slate-700"
              >
                مسح وكتابة عنواني ✍️
              </button>
            </div>
          </div>
        </div>

        {/* Header Action Bar */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Mode Switcher */}
          <div className="flex items-center p-0.5 rounded-xl bg-slate-800 border border-slate-700">
            <button
              type="button"
              onClick={setStudentMode}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${!settings.showAnswers
                  ? "bg-primary text-white shadow-xs font-black"
                  : "text-slate-300 hover:text-white"
                }`}
            >
              <User className="h-3.5 w-3.5" />
              <span>نسخة الطالب</span>
            </button>
            <button
              type="button"
              onClick={setTeacherMode}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${settings.showAnswers
                  ? "bg-amber-500 text-slate-950 shadow-xs font-black"
                  : "text-slate-300 hover:text-white"
                }`}
            >
              <CheckCircle className="h-3.5 w-3.5 text-slate-950" />
              <span>نموذج المعلم</span>
            </button>
          </div>

          <Button
            type="button"
            onClick={handleExportWord}
            className="bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs flex items-center gap-1.5 h-8 px-3 cursor-pointer"
          >
            <FileText className="h-3.5 w-3.5" />
            <span>Word (.doc)</span>
          </Button>

          <Button
            type="button"
            onClick={handlePrint}
            disabled={isPrinting}
            className="bg-primary hover:bg-primary/90 text-white font-black text-xs flex items-center gap-1.5 h-8 px-3.5 cursor-pointer shadow-md shadow-primary/20 disabled:opacity-70"
          >
            {isPrinting ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Printer className="h-3.5 w-3.5" />}
            <span>{isPrinting ? `جاري تجهيز ${pages.length} صفحة...` : "طباعة / PDF (A4)"}</span>
          </Button>

          <Button
            type="button"
            onClick={() => {
              if (!questions.length) {
                toast({ variant: "destructive", description: "لا توجد أسئلة لنشرها كاختبار." });
                return;
              }
              const quizPayload = {
                title: settings.headerText || "اختبار جديد من استوديو المذكرات",
                questions: questions
                  .filter((q) => q.enabled)
                  .map((q) => {
                    const isEssay = q.type === "ESSAY" || (!q.options || q.options.length === 0);
                    const isTrueFalse = q.type === "TRUE_FALSE";
                    return {
                      prompt: q.statement || q.prompt || "",
                      options: isEssay ? [] : q.options?.map((o) => o.text) || [],
                      correctIndex: isEssay ? -1 : Math.max(0, q.options?.findIndex((o) => o.isCorrect) ?? 0),
                      explanation: q.explanation || "",
                      questionType: isEssay ? "essay" : isTrueFalse ? "true_false" : "mcq",
                    };
                  }),
              };
              sessionStorage.setItem("exam_wizard_import_payload", JSON.stringify(quizPayload));
              if (onNavigateToQuizzes) {
                onNavigateToQuizzes();
              } else {
                window.location.href = "/admin/quizzes";
              }
            }}
            className="bg-violet-600 hover:bg-violet-700 text-white font-black text-xs flex items-center gap-1.5 h-8 px-3 cursor-pointer"
            title="نشر هذا المحتوى كاختبار إلكتروني للطلاب على المنصة"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>نشر إلكتروني 🚀</span>
          </Button>
        </div>
      </header>

      {/* Mobile/Tablet Segment Switcher */}
      <div className="lg:hidden flex rounded-xl bg-slate-200/80 dark:bg-slate-800 p-1">
        <button
          type="button"
          onClick={() => setMobileWorkspaceTab("config")}
          className={`flex-1 py-2 text-xs font-black rounded-lg transition flex items-center justify-center gap-1.5 cursor-pointer ${mobileWorkspaceTab === "config"
              ? "bg-white dark:bg-slate-900 text-primary shadow-xs font-black"
              : "text-muted-foreground"
            }`}
        >
          <SettingsIcon className="h-3.5 w-3.5" />
          <span>إعدادات وتوزيع الأسئلة</span>
        </button>
        <button
          type="button"
          onClick={() => setMobileWorkspaceTab("preview")}
          className={`flex-1 py-2 text-xs font-black rounded-lg transition flex items-center justify-center gap-1.5 cursor-pointer ${mobileWorkspaceTab === "preview"
              ? "bg-white dark:bg-slate-900 text-primary shadow-xs font-black"
              : "text-muted-foreground"
            }`}
        >
          <Eye className="h-3.5 w-3.5 text-emerald-600" />
          <span>معاينة المستند A4 ({pages.length} صفحة)</span>
        </button>
      </div>

      {/* Main Two-Panel Layout */}
      <div className="flex flex-col lg:flex-row gap-5 items-start">
        {/* RIGHT PANEL: Configuration Workspace (~34% width on desktop) */}
        <aside
          className={`no-print w-full lg:w-[36%] xl:w-[34%] shrink-0 space-y-4 ${mobileWorkspaceTab === "preview" ? "hidden lg:block" : ""
            }`}
        >
          {/* 4 Steps Stepper */}
          <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-slate-200/80 dark:bg-slate-800 border border-slate-300/60 dark:border-slate-700/60">
            <button
              type="button"
              onClick={() => setActiveStep("step1_source")}
              className={`py-2 px-1 text-[11px] font-black rounded-lg transition flex flex-col sm:flex-row items-center justify-center gap-1 cursor-pointer ${activeStep === "step1_source"
                  ? "bg-white dark:bg-slate-900 text-primary shadow-xs font-black"
                  : "text-slate-600 dark:text-slate-400 hover:text-foreground"
                }`}
            >
              <BookOpen className="h-3.5 w-3.5 shrink-0" />
              <span>١. المنهج</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveStep("step2_distribute")}
              className={`py-2 px-1 text-[11px] font-black rounded-lg transition flex flex-col sm:flex-row items-center justify-center gap-1 cursor-pointer ${activeStep === "step2_distribute"
                  ? "bg-white dark:bg-slate-900 text-primary shadow-xs font-black"
                  : "text-slate-600 dark:text-slate-400 hover:text-foreground"
                }`}
            >
              <Shuffle className="h-3.5 w-3.5 shrink-0" />
              <span>٢. التوزيع</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveStep("step3_design")}
              className={`py-2 px-1 text-[11px] font-black rounded-lg transition flex flex-col sm:flex-row items-center justify-center gap-1 cursor-pointer ${activeStep === "step3_design"
                  ? "bg-white dark:bg-slate-900 text-primary shadow-xs font-black"
                  : "text-slate-600 dark:text-slate-400 hover:text-foreground"
                }`}
            >
              <Palette className="h-3.5 w-3.5 shrink-0" />
              <span>٣. التنسيق</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveStep("step4_questions")}
              className={`py-2 px-1 text-[11px] font-black rounded-lg transition flex flex-col sm:flex-row items-center justify-center gap-1 cursor-pointer ${activeStep === "step4_questions"
                  ? "bg-white dark:bg-slate-900 text-primary shadow-xs font-black"
                  : "text-slate-600 dark:text-slate-400 hover:text-foreground"
                }`}
            >
              <ListOrdered className="h-3.5 w-3.5 shrink-0" />
              <span>٤. المراجعة ({questions.length})</span>
            </button>
          </div>

          {/* STEP 1: SOURCE AND CURRICULUM */}
          {activeStep === "step1_source" && (
            <div className="rounded-2xl border border-border bg-card p-4 shadow-xs space-y-4">
              {/* Source Tabs */}
              <div className="flex border-b border-border pb-2 gap-2">
                <button
                  type="button"
                  onClick={() => setContentSourceTab("curriculum")}
                  className={`text-xs font-bold pb-1 px-2 border-b-2 transition flex items-center gap-1.5 cursor-pointer ${contentSourceTab === "curriculum"
                      ? "border-primary text-primary font-black"
                      : "border-transparent text-muted-foreground hover:text-foreground"
                    }`}
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  <span>بنك المنهج</span>
                </button>
                <button
                  type="button"
                  onClick={() => setContentSourceTab("quizzes")}
                  className={`text-xs font-bold pb-1 px-2 border-b-2 transition flex items-center gap-1.5 cursor-pointer ${contentSourceTab === "quizzes"
                      ? "border-primary text-primary font-black"
                      : "border-transparent text-muted-foreground hover:text-foreground"
                    }`}
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>اختبارات المنصة ({quizzes.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setContentSourceTab("external")}
                  className={`text-xs font-bold pb-1 px-2 border-b-2 transition flex items-center gap-1.5 cursor-pointer ${contentSourceTab === "external"
                      ? "border-primary text-primary font-black"
                      : "border-transparent text-muted-foreground hover:text-foreground"
                    }`}
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>استيراد JSON</span>
                </button>
              </div>

              {/* Source A: CURRICULUM QUESTION BANK */}
              {contentSourceTab === "curriculum" && (
                <div className="space-y-3.5">
                  {/* Fast Multi-Model Disjoint Exam Generator */}
                  <div className="p-3 rounded-xl border border-amber-500/35 bg-gradient-to-br from-amber-500/10 via-background to-primary/5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <Sparkles className="h-4 w-4 text-amber-500 shrink-0" />
                        <span className="text-xs font-black text-foreground">توليد نماذج امتحانات مختلفة كلياً</span>
                      </div>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300">
                        بدون أي تكرار
                      </span>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-muted-foreground block">اختر الوحدة</label>
                      <select
                        value={genUnit}
                        onChange={(e) => setGenUnit(e.target.value)}
                        className="w-full h-8 px-2.5 rounded-lg border border-border bg-background text-xs font-bold text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
                      >
                        {stageUnits.length === 0 ? (
                          <option value="">جاري تحميل الوحدات...</option>
                        ) : (
                          stageUnits.map((u: any) => (
                            <option key={u.unit} value={u.unit}>
                              {u.unit} ({u.totalQuestions || 0} أسئلة + {u.totalEssays || 0} مقالي)
                            </option>
                          ))
                        )}
                      </select>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <div>
                        <label className="text-[10px] font-bold text-muted-foreground block mb-0.5">عدد النماذج</label>
                        <input
                          type="number"
                          min={1}
                          max={10}
                          value={genModelCount}
                          onChange={(e) => setGenModelCount(Math.max(1, Math.min(10, Number(e.target.value) || 1)))}
                          className="w-full h-8 px-2 rounded-lg border border-border bg-background text-xs font-mono font-bold text-center"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-muted-foreground block mb-0.5">اختياري</label>
                        <input
                          type="number"
                          min={0}
                          max={150}
                          value={genMcqCount}
                          onChange={(e) => setGenMcqCount(Math.max(0, Math.min(150, Number(e.target.value) || 0)))}
                          className="w-full h-8 px-2 rounded-lg border border-border bg-background text-xs font-mono font-bold text-center"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-muted-foreground block mb-0.5">صح / خطأ</label>
                        <input
                          type="number"
                          min={0}
                          max={150}
                          value={genTfCount}
                          onChange={(e) => setGenTfCount(Math.max(0, Math.min(150, Number(e.target.value) || 0)))}
                          className="w-full h-8 px-2 rounded-lg border border-border bg-background text-xs font-mono font-bold text-center"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-muted-foreground block mb-0.5">مقالي</label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={genEssayCount}
                          onChange={(e) => setGenEssayCount(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
                          className="w-full h-8 px-2 rounded-lg border border-border bg-background text-xs font-mono font-bold text-center"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-foreground cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={genPreferOptimal}
                          onChange={(e) => setGenPreferOptimal(e.target.checked)}
                          className="rounded border-border accent-amber-500"
                        />
                        <span>أولوية أسئلة الاختيار الأمثل (إجابات متقاربة)</span>
                      </label>
                      <button
                        type="button"
                        disabled={generatingModels || !genUnit}
                        onClick={handleGenerateModels}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-black shadow-sm transition cursor-pointer shrink-0"
                      >
                        {generatingModels ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="h-3.5 w-3.5" />
                        )}
                        <span>{generatingModels ? "جاري التوليد..." : "توليد النماذج الآن"}</span>
                      </button>
                    </div>
                  </div>

                  {/* Compact Hierarchical Filter Controls */}
                  <div className="space-y-2 p-3 bg-muted/40 rounded-xl border border-border">
                    {/* Grade Selector */}
                    <div>
                      <label className="text-[11px] font-black text-foreground mb-1 block">
                        الصف الدراسي (البكالوريا):
                      </label>
                      <div className="grid grid-cols-3 gap-1.5">
                        <button
                          type="button"
                          onClick={() => setStageGradeFilter("2nd")}
                          className={`py-1.5 px-2 rounded-lg text-xs font-bold transition cursor-pointer text-center ${stageGradeFilter === "2nd"
                              ? "bg-primary text-white font-black shadow-xs"
                              : "bg-background border border-border text-muted-foreground hover:text-foreground"
                            }`}
                        >
                          تانية بكالوريا (الصف 2)
                        </button>
                        <button
                          type="button"
                          onClick={() => setStageGradeFilter("1st")}
                          className={`py-1.5 px-2 rounded-lg text-xs font-bold transition cursor-pointer text-center ${stageGradeFilter === "1st"
                              ? "bg-primary text-white font-black shadow-xs"
                              : "bg-background border border-border text-muted-foreground hover:text-foreground"
                            }`}
                        >
                          أولى بكالوريا (الصف 1)
                        </button>
                        <button
                          type="button"
                          onClick={() => setStageGradeFilter("other")}
                          className={`py-1.5 px-2 rounded-lg text-xs font-bold transition cursor-pointer text-center ${stageGradeFilter === "other"
                              ? "bg-primary text-white font-black shadow-xs"
                              : "bg-background border border-border text-muted-foreground hover:text-foreground"
                            }`}
                        >
                          مراحل أخرى
                        </button>
                      </div>
                    </div>

                    {/* Track Selector (Arabic vs Languages - completely isolated) */}
                    <div>
                      <label className="text-[11px] font-black text-foreground mb-1 block">
                        المسار التعليمي (عربي / لغات):
                      </label>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => setStageTrackFilter("ar")}
                          className={`py-1.5 px-2 rounded-lg text-xs font-bold transition cursor-pointer text-center ${stageTrackFilter === "ar"
                              ? "bg-amber-600 text-white font-black shadow-xs"
                              : "bg-background border border-border text-muted-foreground hover:text-foreground"
                            }`}
                        >
                          مدارس عربي (عام)
                        </button>
                        <button
                          type="button"
                          onClick={() => setStageTrackFilter("en")}
                          className={`py-1.5 px-2 rounded-lg text-xs font-bold transition cursor-pointer text-center ${stageTrackFilter === "en"
                              ? "bg-blue-600 text-white font-black shadow-xs"
                              : "bg-background border border-border text-muted-foreground hover:text-foreground"
                            }`}
                        >
                          مدارس لغات (English)
                        </button>
                      </div>
                    </div>

                    {/* Stage Name Summary Badge */}
                    <div className="flex items-center justify-between pt-1 border-t border-border/60 text-[11px]">
                      <span className="font-bold text-muted-foreground">المرحلة المحددة:</span>
                      <span className="font-extrabold text-primary truncate max-w-[200px]">
                        {selectedStageName || "جاري التحميل..."}
                      </span>
                    </div>
                  </div>

                  {/* Units and Lessons Compact Accordions */}
                  <div className="space-y-2 max-h-[360px] overflow-y-auto pr-1">
                    {loadingTree && (
                      <div className="text-center py-6 text-xs text-muted-foreground">
                        جاري تحميل وحدات ودروس بنك الأسئلة...
                      </div>
                    )}
                    {!loadingTree && stageUnits.length === 0 && (
                      <div className="text-center py-6 text-xs text-muted-foreground bg-muted/20 rounded-xl">
                        لا توجد وحدات متوفرة لهذه المرحلة حالياً.
                      </div>
                    )}
                    {stageUnits.map((u: any) => {
                      const isExpanded = Boolean(expandedUnits[u.unit]);
                      const allLessonsSelected =
                        u.lessons &&
                        u.lessons.length > 0 &&
                        u.lessons.every((les: any) =>
                          selectedLessons.some((x) => x.unit === u.unit && x.lesson === les.lesson),
                        );

                      const toggleAllUnitLessons = () => {
                        if (!u.lessons) return;
                        if (allLessonsSelected) {
                          setSelectedLessons((prev) => prev.filter((x) => x.unit !== u.unit));
                        } else {
                          const newToAdd = u.lessons
                            .filter(
                              (les: any) =>
                                !selectedLessons.some(
                                  (x) => x.unit === u.unit && x.lesson === les.lesson,
                                ),
                            )
                            .map((les: any) => ({
                              unit: u.unit,
                              lesson: les.lesson,
                              totalQuestions: les.totalQuestions,
                              mcqCount: les.mcqCount ?? les.totalQuestions,
                              tfCount: les.tfCount ?? 0,
                              totalEssays: les.totalEssays ?? 0,
                            }));
                          setSelectedLessons((prev) => [...prev, ...newToAdd]);
                        }
                      };

                      return (
                        <div
                          key={u.unit}
                          className="rounded-xl border border-border bg-card overflow-hidden transition"
                        >
                          <div className="p-2.5 flex items-center justify-between gap-2 bg-muted/30">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedUnits((prev) => ({ ...prev, [u.unit]: !prev[u.unit] }))
                              }
                              className="flex items-center gap-2 min-w-0 flex-1 text-right cursor-pointer"
                            >
                              <ChevronDown
                                className={`h-4 w-4 text-muted-foreground transition-transform shrink-0 ${isExpanded ? "rotate-180" : ""
                                  }`}
                              />
                              <span className="text-xs font-black text-foreground truncate">
                                {u.unit}
                              </span>
                              <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-muted text-muted-foreground shrink-0">
                                {u.totalQuestions || 0} سؤال
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={toggleAllUnitLessons}
                              className={`text-[10px] font-bold px-2 py-0.5 rounded transition cursor-pointer shrink-0 ${allLessonsSelected
                                  ? "bg-primary text-white"
                                  : "bg-background border border-border text-foreground hover:bg-muted"
                                }`}
                            >
                              {allLessonsSelected ? "إلغاء الوحدة" : "تحديد الوحدة"}
                            </button>
                          </div>

                          {isExpanded && (
                            <div className="p-2 space-y-1.5 bg-background border-t border-border">
                              {u.lessons?.map((les: any) => {
                                const isLessonSelected = selectedLessons.some(
                                  (x) => x.unit === u.unit && x.lesson === les.lesson,
                                );

                                const toggleLesson = () => {
                                  if (isLessonSelected) {
                                    setSelectedLessons((prev) =>
                                      prev.filter(
                                        (x) => !(x.unit === u.unit && x.lesson === les.lesson),
                                      ),
                                    );
                                  } else {
                                    setSelectedLessons((prev) => [
                                      ...prev,
                                      {
                                        unit: u.unit,
                                        lesson: les.lesson,
                                        totalQuestions: les.totalQuestions,
                                        mcqCount: les.mcqCount ?? les.totalQuestions,
                                        tfCount: les.tfCount ?? 0,
                                        totalEssays: les.totalEssays ?? 0,
                                      },
                                    ]);
                                  }
                                };

                                return (
                                  <div
                                    key={les.lesson}
                                    onClick={toggleLesson}
                                    className={`p-2 rounded-lg border text-xs flex items-center justify-between gap-2 cursor-pointer transition ${isLessonSelected
                                        ? "bg-primary/10 border-primary/40 text-primary font-bold"
                                        : "bg-muted/10 border-border hover:bg-muted/40 text-foreground"
                                      }`}
                                  >
                                    <div className="flex items-center gap-2 min-w-0">
                                      <input
                                        type="checkbox"
                                        checked={isLessonSelected}
                                        readOnly
                                        className="h-3.5 w-3.5 accent-primary pointer-events-none rounded"
                                      />
                                      <span className="truncate">{les.lesson}</span>
                                    </div>
                                    <div className="flex items-center gap-1 shrink-0 text-[10px] font-mono">
                                      <span className="px-1 py-0.2 rounded bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200" title="اختيار من متعدد">
                                        MCQ:{les.mcqCount || 0}
                                      </span>
                                      <span className="px-1 py-0.2 rounded bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200" title="صواب وخطأ">
                                        T/F:{les.tfCount || 0}
                                      </span>
                                      <span className="px-1 py-0.2 rounded bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-200" title="أسئلة مقالية">
                                        مقالي:{les.totalEssays || 0}
                                      </span>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Step 1 Sticky Bottom Bar */}
                  <div className="p-2.5 rounded-xl bg-slate-900 text-white flex items-center justify-between gap-2">
                    <span className="text-xs font-bold">
                      تم تحديد <strong>{selectedLessons.length}</strong> دروس
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      disabled={selectedLessons.length === 0}
                      onClick={() => setActiveStep("step2_distribute")}
                      className="bg-primary hover:bg-primary/90 text-white font-black text-xs h-7 px-3 cursor-pointer"
                    >
                      <span>الانتقال لتوزيع الأسئلة ⬅</span>
                    </Button>
                  </div>
                </div>
              )}

              {/* Source B: PLATFORM QUIZZES */}
              {contentSourceTab === "quizzes" && (
                <div className="space-y-2 max-h-[380px] overflow-y-auto">
                  {quizzes.length === 0 ? (
                    <div className="text-center py-8 text-xs text-muted-foreground">
                      لا توجد اختبارات منشأة مسبقاً على المنصة.
                    </div>
                  ) : (
                    quizzes.map((qz) => (
                      <div
                        key={qz.id}
                        className="p-2.5 rounded-xl border border-border bg-card flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <h5 className="text-xs font-black text-foreground truncate">{qz.title}</h5>
                          <span className="text-[10px] text-muted-foreground">
                            {qz.questions?.length || 0} سؤال • {qz.stage || "عام"}
                          </span>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => {
                            if (!qz.questions || !qz.questions.length) {
                              toast({ variant: "destructive", description: "هذا الاختبار لا يحتوي على أسئلة." });
                              return;
                            }
                            const mapped = qz.questions.map(normalizeQuestion);
                            const cleanQuizTitle = sanitizeMemoText(qz.title);
                            setQuestions(mapped);
                            setSettings((s) => ({
                              ...s,
                              headerText: s.headerText && s.headerText !== DEFAULT_SETTINGS.headerText ? s.headerText : cleanQuizTitle,
                            }));
                            toast({ title: `تم تحميل ${mapped.length} سؤال من اختبار (${cleanQuizTitle})` });
                            setActiveStep("step4_questions");
                          }}
                          className="h-7 text-xs font-bold cursor-pointer"
                        >
                          تحميل
                        </Button>
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* Source C: EXTERNAL JSON IMPORT */}
              {contentSourceTab === "external" && (
                <div className="space-y-3">
                  <p className="text-xs text-muted-foreground">
                    الصق مصفوفة JSON تحتوي على أسئلة (MCQ أو صواب وخطأ أو مقالي):
                  </p>
                  <textarea
                    rows={6}
                    value={jsonInput}
                    onChange={(e) => setJsonInput(e.target.value)}
                    placeholder="[ { statement: '...', options: [...], answer: '...' } ]"
                    className="w-full p-2.5 rounded-xl border border-border bg-background font-mono text-xs text-foreground focus:outline-none"
                  />
                  <Button
                    type="button"
                    onClick={() => {
                      try {
                        const parsed = JSON.parse(jsonInput);
                        const sections = parseJsonSections(parsed);
                        if (sections.length > 0) {
                          setDetectedJsonSections(sections);
                          setSelectedSectionIds(sections.map((s) => s.id));
                          setShowJsonSectionPicker(true);
                        } else if (Array.isArray(parsed)) {
                          const mapped = parsed.map(normalizeQuestion);
                          setQuestions(mapped);
                          toast({ title: `تم استيراد ${mapped.length} سؤال بنجاح` });
                          setActiveStep("step4_questions");
                        } else {
                          toast({ variant: "destructive", description: "تنسيق JSON غير مدعوم." });
                        }
                      } catch (err: any) {
                        toast({ variant: "destructive", title: "خطأ JSON", description: err.message });
                      }
                    }}
                    className="w-full text-xs font-bold cursor-pointer"
                  >
                    معالجة واستيراد الأسئلة
                  </Button>
                </div>
              )}
            </div>
          )}

          {/* STEP 2: MULTI-TYPE SELECTION AND CUSTOM DISTRIBUTION [CRITICAL REQUIREMENT] */}
          {activeStep === "step2_distribute" && (
            <div className="rounded-2xl border border-border bg-card p-4 shadow-xs space-y-4">
              <div>
                <h4 className="text-xs font-black text-foreground flex items-center gap-1.5">
                  <Target className="h-4 w-4 text-primary" />
                  <span>أنواع الأسئلة وتوزيعها الدقيق على الدروس</span>
                </h4>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  حدد أنواع الأسئلة المطلوبة بالتزامن (MCQ + صواب وخطأ + مقالي)، وحدد الكميات لكل درس:
                </p>
              </div>

              {/* Independent Multi-Select Question Types Checkboxes */}
              <div className="p-3 bg-muted/40 rounded-xl border border-border space-y-2">
                <label className="text-[11px] font-black text-foreground block">
                  الأنواع المطلوبة في المستند (يمكن اختيار أكثر من نوع معاً):
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <label
                    className={`flex items-center gap-2 p-2 rounded-lg border text-xs font-bold cursor-pointer transition ${selectedQuestionTypes.includes("MCQ")
                        ? "bg-blue-500/10 border-blue-500 text-blue-700 dark:text-blue-300"
                        : "bg-background border-border text-muted-foreground"
                      }`}
                  >
                    <input
                      type="checkbox"
                      checked={selectedQuestionTypes.includes("MCQ")}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedQuestionTypes((prev) => [...prev, "MCQ"]);
                        } else {
                          setSelectedQuestionTypes((prev) => prev.filter((t) => t !== "MCQ"));
                        }
                      }}
                      className="h-3.5 w-3.5 accent-blue-600 rounded"
                    />
                    <span>اختيار من متعدد</span>
                  </label>

                  <label
                    className={`flex items-center gap-2 p-2 rounded-lg border text-xs font-bold cursor-pointer transition ${selectedQuestionTypes.includes("TRUE_FALSE")
                        ? "bg-amber-500/10 border-amber-500 text-amber-700 dark:text-amber-300"
                        : "bg-background border-border text-muted-foreground"
                      }`}
                  >
                    <input
                      type="checkbox"
                      checked={selectedQuestionTypes.includes("TRUE_FALSE")}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedQuestionTypes((prev) => [...prev, "TRUE_FALSE"]);
                        } else {
                          setSelectedQuestionTypes((prev) => prev.filter((t) => t !== "TRUE_FALSE"));
                        }
                      }}
                      className="h-3.5 w-3.5 accent-amber-600 rounded"
                    />
                    <span>صواب أم خطأ</span>
                  </label>

                  <label
                    className={`flex items-center gap-2 p-2 rounded-lg border text-xs font-bold cursor-pointer transition ${selectedQuestionTypes.includes("ESSAY")
                        ? "bg-violet-500/10 border-violet-500 text-violet-700 dark:text-violet-300"
                        : "bg-background border-border text-muted-foreground"
                      }`}
                  >
                    <input
                      type="checkbox"
                      checked={selectedQuestionTypes.includes("ESSAY")}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedQuestionTypes((prev) => [...prev, "ESSAY"]);
                        } else {
                          setSelectedQuestionTypes((prev) => prev.filter((t) => t !== "ESSAY"));
                        }
                      }}
                      className="h-3.5 w-3.5 accent-violet-600 rounded"
                    />
                    <span>أسئلة مقالية ✍️</span>
                  </label>
                </div>

                <label
                  className={`flex items-center justify-between gap-2 p-2 rounded-lg border text-xs font-bold cursor-pointer transition ${settings.tasmeeEnabled
                      ? "bg-indigo-500/10 border-indigo-500 text-indigo-700 dark:text-indigo-300"
                      : "bg-background border-border text-muted-foreground"
                    }`}
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={Boolean(settings.tasmeeEnabled)}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setSettings((s) => ({ ...s, tasmeeEnabled: checked }));
                        if (checked) {
                          void handleAutoPullKholasaDefinitions({
                            enableShowDefs: false,
                            lessonsOverride: selectedLessons.map((sl) => ({ unit: sl.unit, lesson: sl.lesson })),
                          });
                        }
                      }}
                      className="h-3.5 w-3.5 accent-indigo-600 rounded"
                    />
                    <span>📝 إضافة تسميع للطالب (امتحان تعريفات الدروس المختارة)</span>
                  </div>
                  {settings.tasmeeEnabled && (
                    <span className="text-[10px] font-extrabold text-indigo-600 dark:text-indigo-300">
                      مُفعّل ✓
                    </span>
                  )}
                </label>

                {/* Pool Availability Summary */}
                <div className="flex items-center justify-between text-[11px] font-bold text-muted-foreground pt-1 border-t border-border/60 flex-wrap gap-1">
                  <span>المتوفر في الدروس المحددة:</span>
                  <div className="flex items-center gap-2 font-mono">
                    {selectedQuestionTypes.includes("MCQ") && (
                      <span className="text-blue-600 dark:text-blue-400">
                        MCQ: {selectedLessons.reduce((s, l) => s + (l.mcqCount ?? l.totalQuestions ?? 0), 0)}
                      </span>
                    )}
                    {selectedQuestionTypes.includes("TRUE_FALSE") && (
                      <span className="text-amber-600 dark:text-amber-400">
                        صواب/خطأ: {selectedLessons.reduce((s, l) => s + (l.tfCount ?? 0), 0)}
                      </span>
                    )}
                    {selectedQuestionTypes.includes("ESSAY") && (
                      <span className="text-violet-600 dark:text-violet-400">
                        مقالي: {selectedLessons.reduce((s, l) => s + (l.totalEssays ?? 0), 0)}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Quick Batch Distribution Bar */}
              <div className="flex items-center justify-between gap-2 p-2.5 bg-muted/20 rounded-xl border border-border flex-wrap">
                <div className="flex items-center gap-1.5 text-xs font-bold">
                  <span>العدد المستهدف:</span>
                  <input
                    type="number"
                    min={1}
                    max={150}
                    value={targetBatchCount}
                    onChange={(e) => setTargetBatchCount(Number(e.target.value))}
                    className="w-14 h-7 text-center rounded border border-border bg-background font-mono text-xs font-bold"
                  />
                  <span>سؤال</span>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleBalancedDistribution}
                    className="h-7 text-[11px] font-bold cursor-pointer"
                  >
                    توزيع متوازن
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleMaximizeAll}
                    className="h-7 text-[11px] font-bold cursor-pointer"
                  >
                    سحب كل المتاح
                  </Button>
                  <button
                    type="button"
                    onClick={handleClearAllAllocations}
                    className="text-[11px] text-muted-foreground hover:text-foreground underline px-1 cursor-pointer"
                  >
                    تصفير
                  </button>
                </div>
              </div>

              {/* Per-Lesson Custom Allocation List */}
              {selectedLessons.length === 0 ? (
                <div className="text-center py-6 text-xs text-muted-foreground border border-dashed rounded-xl p-4">
                  لم تقم بتحديد أي دروس بعد.
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setActiveStep("step1_source")}
                    className="mt-2 block mx-auto text-xs font-bold cursor-pointer"
                  >
                    الرجوع لتحديد الدروس من المنهج
                  </Button>
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-1">
                  {selectedLessons.map((les) => {
                    const key = `${les.unit}:::${les.lesson}`;
                    const alloc = lessonAllocations[key] || { mcq: 0, tf: 0, essay: 0 };
                    const lesTotal = alloc.mcq + alloc.tf + alloc.essay;

                    const updateAlloc = (type: "mcq" | "tf" | "essay", val: number) => {
                      const cleanVal = Math.max(0, val);
                      setLessonAllocations((prev) => ({
                        ...prev,
                        [key]: {
                          ...alloc,
                          [type]: cleanVal,
                        },
                      }));
                    };

                    return (
                      <div
                        key={key}
                        className="p-2.5 rounded-xl border border-border bg-card space-y-2"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-black text-foreground truncate max-w-[200px]">
                            {les.lesson}
                          </span>
                          <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-primary/10 text-primary">
                            مجموع الدرس: {lesTotal} س
                          </span>
                        </div>

                        <div className="grid grid-cols-3 gap-2 text-[11px]">
                          {selectedQuestionTypes.includes("MCQ") && (
                            <div className="space-y-0.5">
                              <div className="flex justify-between text-[10px] text-muted-foreground font-mono">
                                <span>MCQ</span>
                                <span>(متاح:{les.mcqCount || 0})</span>
                              </div>
                              <input
                                type="number"
                                min={0}
                                max={les.mcqCount || 0}
                                value={alloc.mcq}
                                onChange={(e) => updateAlloc("mcq", Number(e.target.value))}
                                className={`w-full h-7 text-center rounded border font-mono text-xs font-bold ${alloc.mcq > (les.mcqCount || 0)
                                    ? "border-rose-500 bg-rose-50 text-rose-700"
                                    : "border-border bg-background"
                                  }`}
                              />
                            </div>
                          )}

                          {selectedQuestionTypes.includes("TRUE_FALSE") && (
                            <div className="space-y-0.5">
                              <div className="flex justify-between text-[10px] text-muted-foreground font-mono">
                                <span>صواب/خطأ</span>
                                <span>(متاح:{les.tfCount || 0})</span>
                              </div>
                              <input
                                type="number"
                                min={0}
                                max={les.tfCount || 0}
                                value={alloc.tf}
                                onChange={(e) => updateAlloc("tf", Number(e.target.value))}
                                className={`w-full h-7 text-center rounded border font-mono text-xs font-bold ${alloc.tf > (les.tfCount || 0)
                                    ? "border-rose-500 bg-rose-50 text-rose-700"
                                    : "border-border bg-background"
                                  }`}
                              />
                            </div>
                          )}

                          {selectedQuestionTypes.includes("ESSAY") && (
                            <div className="space-y-0.5">
                              <div className="flex justify-between text-[10px] text-muted-foreground font-mono">
                                <span>مقالي</span>
                                <span>(متاح:{les.totalEssays || 0})</span>
                              </div>
                              <input
                                type="number"
                                min={0}
                                max={les.totalEssays || 0}
                                value={alloc.essay}
                                onChange={(e) => updateAlloc("essay", Number(e.target.value))}
                                className={`w-full h-7 text-center rounded border font-mono text-xs font-bold ${alloc.essay > (les.totalEssays || 0)
                                    ? "border-rose-500 bg-rose-50 text-rose-700"
                                    : "border-border bg-background"
                                  }`}
                              />
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Step 2 Execution Button */}
              <div className="pt-2 border-t border-border">
                <Button
                  type="button"
                  disabled={isLoadingQuestions || totalRequested === 0}
                  onClick={handleCompileAllocations}
                  className="w-full bg-primary hover:bg-primary/90 text-white font-black text-xs py-2.5 flex items-center justify-center gap-2 cursor-pointer shadow-md shadow-primary/20"
                >
                  <Sparkles className="h-4 w-4" />
                  <span>توليد وتجميع الأسئلة في المستند ({totalRequested} سؤال) ✨</span>
                </Button>
              </div>
            </div>
          )}

          {/* STEP 3: DESIGN AND FORMATTING */}
          {activeStep === "step3_design" && (
            <div className="rounded-2xl border border-border bg-card p-4 shadow-xs space-y-4">
              <div>
                <h4 className="text-xs font-black text-foreground flex items-center gap-1.5">
                  <Palette className="h-4 w-4 text-primary" />
                  <span>تنسيق المستند وعناوين وهوامش الطباعة</span>
                </h4>
              </div>

              {/* Document Header & Custom Titles */}
              <div className="space-y-3 p-3.5 bg-blue-50/60 dark:bg-blue-950/20 rounded-xl border border-blue-200 dark:border-blue-900/40">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-black text-blue-900 dark:text-blue-300 flex items-center gap-1.5">
                    <FileText className="h-4 w-4 text-blue-600" />
                    <span>عنوان وترويسة المستند المطبوع:</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setSettings((s) => ({ ...s, headerText: "" }))}
                    className="text-[10px] text-muted-foreground hover:text-rose-600 font-bold cursor-pointer"
                  >
                    تفريغ العنوان ✕
                  </button>
                </div>

                <div>
                  <span className="text-[11px] font-bold text-foreground block mb-1">
                    العنوان الرئيسي للورقة (اكتب ماتريده بحرية تامة):
                  </span>
                  <input
                    type="text"
                    value={settings.headerText}
                    onChange={(e) => setSettings((s) => ({ ...s, headerText: e.target.value }))}
                    placeholder="اكتب العنوان المخصص هنا مثلاً: واجب منزلي شامل أو اختبار شهر نوفمبر..."
                    className="w-full h-8.5 px-3 rounded-lg border border-border bg-background text-xs font-bold text-foreground focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                  <div className="flex flex-wrap gap-1 mt-1.5 items-center">
                    <span className="text-[10px] text-muted-foreground font-medium">اقتراحات سريعة:</span>
                    <button
                      type="button"
                      onClick={() => setSettings((s) => ({ ...s, headerText: "" }))}
                      className="text-[10px] px-2 py-0.5 rounded bg-rose-500/10 text-rose-600 border border-rose-300 font-bold cursor-pointer hover:bg-rose-500 hover:text-white transition shadow-2xs"
                    >
                      مسح العنوان وكتابته بنفسي ✍️
                    </button>
                    {[
                      "واجب منزلي",
                      "اختبار تقييمي دوري",
                      "ورقة تدريبات وبنك أسئلة",
                      "مراجعة ليلة الامتحان",
                    ].map((sug) => (
                      <button
                        key={sug}
                        type="button"
                        onClick={() => setSettings((s) => ({ ...s, headerText: sug }))}
                        className="text-[10px] px-2 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-primary hover:text-white font-bold cursor-pointer transition shadow-2xs"
                      >
                        {sug}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="text-[11px] font-bold text-foreground block mb-1">
                    العنوان الفرعي وتفاصيل المنهج:
                  </span>
                  <input
                    type="text"
                    value={settings.subHeaderText}
                    onChange={(e) => setSettings((s) => ({ ...s, subHeaderText: e.target.value }))}
                    placeholder="مثال: د. محمود المهدي | الحاسب الآلي والذكاء الاصطناعي"
                    className="w-full h-8.5 px-3 rounded-lg border border-border bg-background text-xs font-medium text-foreground focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                </div>
              </div>

              {/* Quick Clean Preset Reset */}
              <div className="flex items-center justify-between gap-2 pb-1">
                <span className="text-[11px] font-bold text-muted-foreground">تصميم مطبوع هادئ (A4 + Word)</span>
                <button
                  type="button"
                  onClick={() =>
                    setSettings((s) => ({
                      ...s,
                      templateStyle: "minimal",
                      cardStyle: "none",
                      layoutColumns: 1,
                      fontSelect: DEFAULT_SETTINGS.fontSelect,
                      fontSize: 10.5,
                      lineHeight: 1.52,
                      density: "balanced",
                      topMm: 12,
                      continuationTopMm: 10,
                      bottomMm: 12,
                      rightMm: 13,
                      leftMm: 13,
                      _v2Margins: true,
                      _v3Editorial: true,
                    }))
                  }
                  className="text-[10px] px-2.5 py-1 rounded-lg border border-border bg-muted/60 hover:bg-primary hover:text-white font-bold cursor-pointer transition"
                >
                  استعادة التصميم النظيف ↺
                </button>
              </div>

              {/* Layout Columns Quick Switcher */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-foreground">تخطيط الأعمدة في صفحة A4:</label>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSettings((s) => ({ ...s, layoutColumns: 1 }))}
                    className={`py-1.5 px-2.5 rounded-lg text-xs font-bold border transition cursor-pointer ${(settings.layoutColumns ?? 1) === 1
                        ? "bg-primary text-white border-primary font-black"
                        : "bg-muted/40 border-border text-muted-foreground hover:text-foreground"
                      }`}
                  >
                    عمود واحد (رسمي للامتحان)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSettings((s) => ({ ...s, layoutColumns: 2 }))}
                    className={`py-1.5 px-2.5 rounded-lg text-xs font-bold border transition cursor-pointer ${settings.layoutColumns === 2
                        ? "bg-primary text-white border-primary font-black"
                        : "bg-muted/40 border-border text-muted-foreground hover:text-foreground"
                      }`}
                  >
                    عمودان (مذكرة مراجعة مكثفة)
                  </button>
                </div>
              </div>

              {/* Template Style */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-foreground">قالب وشكل الورقة (ينطبق على A4 وWord):</label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: "minimal", label: "بسيط وأنيق" },
                      { id: "sheet_classic", label: "الورقة المصرية (عمودين)" },
                      { id: "modern_cards", label: "المذكرة الحديثة" },
                      { id: "quiz_pro", label: "ورقة اختبار سريعة" },
                      { id: "english_ed", label: "تنسيق اللغات" },
                      { id: "booklet", label: "بوكلت مضغوط" },
                      { id: "exam", label: "اختبار رسمي" },
                      { id: "tech", label: "أزرق هادئ" },
                      { id: "emerald", label: "أخضر أكاديمي" },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() =>
                        setSettings((s) => {
                          if (t.id === "sheet_classic") {
                            return {
                              ...s,
                              templateStyle: t.id,
                              layoutColumns: 2,
                              optionLayout: "two",
                              density: "compact",
                              cardStyle: "none",
                            };
                          }
                          if (t.id === "modern_cards") {
                            return {
                              ...s,
                              templateStyle: t.id,
                              layoutColumns: 1,
                              optionLayout: "two",
                              density: "comfortable",
                              cardStyle: "cards",
                            };
                          }
                          if (t.id === "quiz_pro") {
                            return {
                              ...s,
                              templateStyle: t.id,
                              layoutColumns: 1,
                              optionLayout: "two",
                              density: "compact",
                              cardStyle: "lines",
                              studentFields: true,
                            };
                          }
                          if (t.id === "english_ed") {
                            return {
                              ...s,
                              templateStyle: t.id,
                              layoutColumns: 1,
                              optionLayout: "auto",
                              density: "comfortable",
                              cardStyle: "none",
                            };
                          }
                          return { ...s, templateStyle: t.id };
                        })
                      }
                      className={`py-1.5 px-2 rounded-lg text-xs font-bold transition cursor-pointer text-center ${settings.templateStyle === t.id
                          ? "bg-primary text-white font-black shadow-xs"
                          : "bg-muted/40 border border-border text-muted-foreground hover:text-foreground"
                        }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Typography & Fonts */}
              <div className="space-y-2 p-3 bg-muted/30 rounded-xl border border-border">
                <label className="text-[11px] font-black text-foreground flex items-center gap-1.5">
                  <Type className="h-3.5 w-3.5 text-primary" />
                  <span>الخط وتباعد الأسطر (A4 + Word):</span>
                </label>

                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="shrink-0">نوع الخط:</span>
                  <select
                    value={settings.fontSelect}
                    onChange={(e) => setSettings((s) => ({ ...s, fontSelect: e.target.value }))}
                    className="h-7 max-w-[195px] px-2 rounded border border-border bg-background text-xs font-bold cursor-pointer"
                  >
                    {FONT_OPTIONS.map((f) => (
                      <option key={f.value} value={f.value}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="flex items-center justify-between gap-1.5">
                    <span>حجم الخط:</span>
                    <select
                      value={settings.fontSize}
                      onChange={(e) => setSettings((s) => ({ ...s, fontSize: Number(e.target.value) }))}
                      className="h-7 px-2 rounded border border-border bg-background text-xs font-mono font-bold cursor-pointer"
                    >
                      {[9.5, 10, 10.5, 11, 11.5, 12, 12.5, 13].map((sz) => (
                        <option key={sz} value={sz}>
                          {sz} pt
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-center justify-between gap-1.5">
                    <span>تباعد الأسطر:</span>
                    <select
                      value={settings.lineHeight}
                      onChange={(e) => setSettings((s) => ({ ...s, lineHeight: Number(e.target.value) }))}
                      className="h-7 px-2 rounded border border-border bg-background text-xs font-mono font-bold cursor-pointer"
                    >
                      {[1.35, 1.45, 1.5, 1.6, 1.75].map((lh) => (
                        <option key={lh} value={lh}>
                          {lh}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs">
                  <span>شكل الفاصل بين الأسئلة:</span>
                  <select
                    value={settings.cardStyle}
                    onChange={(e) => setSettings((s) => ({ ...s, cardStyle: e.target.value as any }))}
                    className="h-7 px-2 rounded border border-border bg-background text-xs font-bold cursor-pointer"
                  >
                    <option value="none">بدون خطوط — أسلوب الكتب (موصى به)</option>
                    <option value="lines">خط فاصل خفيف</option>
                    <option value="dashed">خط متقطع خفيف</option>
                    <option value="cards">بطاقة بإطار وصندوق رقم</option>
                  </select>
                </div>

                <div className="flex items-center justify-between text-xs">
                  <span>اتجاه الورقة الافتراضي:</span>
                  <select
                    value={settings.contentDir}
                    onChange={(e) => setSettings((s) => ({ ...s, contentDir: e.target.value as any }))}
                    className="h-7 px-2 rounded border border-border bg-background text-xs font-bold cursor-pointer"
                  >
                    <option value="rtl">عربي (يمين ← يسار RTL)</option>
                    <option value="ltr">لغات (يسار ← يمين LTR)</option>
                  </select>
                </div>
              </div>

              {/* Question Presentation Settings */}
              <div className="space-y-2 p-3 bg-muted/30 rounded-xl border border-border">
                <label className="text-[11px] font-black text-foreground block">
                  خيارات عرض الأسئلة والفراغات:
                </label>

                {/* Numbering Style */}
                <div className="flex items-center justify-between text-xs">
                  <span>نمط ترقيم الأسئلة:</span>
                  <select
                    value={settings.numberingStyle || "continuous"}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, numberingStyle: e.target.value as any }))
                    }
                    className="h-7 px-2 rounded border border-border bg-background text-xs font-bold cursor-pointer"
                  >
                    <option value="continuous">ترقيم مستمر (1..N)</option>
                    <option value="per_type">تجميع وترقيم لكل نوع (أولاً..ثانياً)</option>
                  </select>
                </div>

                {/* MCQ Columns */}
                <div className="flex items-center justify-between text-xs">
                  <span>توزيع خيارات MCQ:</span>
                  <select
                    value={settings.optionLayout}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, optionLayout: e.target.value as any }))
                    }
                    className="h-7 px-2 rounded border border-border bg-background text-xs font-bold cursor-pointer"
                  >
                    <option value="auto">توزيع تلقائي ذكي</option>
                    <option value="two">عمودين متجاورين</option>
                    <option value="four">4 أعمدة أفقية</option>
                    <option value="one">كل خيار في سطر مستقل</option>
                  </select>
                </div>

                {/* Essay Student Answer Area (Styled Box + Ruled Lines) */}
                <div className="space-y-1.5 rounded-lg border border-border/70 bg-background/60 p-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold">شكل مساحة حل الطالب (للمقالي):</span>
                    <select
                      value={settings.essaySpaceStyle || "box_lines"}
                      onChange={(e) =>
                        setSettings((s) => ({ ...s, essaySpaceStyle: e.target.value as any }))
                      }
                      className="h-7 px-2 rounded border border-border bg-background text-xs font-bold cursor-pointer"
                    >
                      <option value="box_lines">إطار مميز بأسطر مسطرة (موصى به)</option>
                      <option value="lined">أسطر مسطرة بعنون الإجابة</option>
                      <option value="open_box">صندوق كتابة حر بدون سطور</option>
                    </select>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span>عدد أسطر إجابة الأسئلة المقالية:</span>
                    <select
                      value={settings.essayLines ?? 4}
                      onChange={(e) =>
                        setSettings((s) => ({ ...s, essayLines: Number(e.target.value) }))
                      }
                      className="h-7 px-2 rounded border border-border bg-background text-xs font-bold cursor-pointer"
                    >
                      <option value="0">بدون مساحة حل (نص فقط)</option>
                      <option value="2">سطرين</option>
                      <option value="3">3 أسطر</option>
                      <option value="4">4 أسطر (موصى به)</option>
                      <option value="5">5 أسطر</option>
                      <option value="6">6 أسطر</option>
                      <option value="8">8 أسطر (للأسئلة الطويلة)</option>
                    </select>
                  </div>
                </div>

                {/* Density */}
                <div className="flex items-center justify-between text-xs">
                  <span>المسافة بين الأسئلة:</span>
                  <select
                    value={settings.density}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, density: e.target.value as any }))
                    }
                    className="h-7 px-2 rounded border border-border bg-background text-xs font-bold cursor-pointer"
                  >
                    <option value="compact">مضغوط (أقصى استيعاب)</option>
                    <option value="balanced">متوازن (الافتراضي الموصى به)</option>
                    <option value="comfortable">مريح ومتباعد</option>
                  </select>
                </div>

                <div className="flex items-center justify-between text-xs">
                  <span>بداية ترقيم الأسئلة من:</span>
                  <input
                    type="number"
                    min={1}
                    max={999}
                    value={settings.questionStart}
                    onChange={(e) => setSettings((s) => ({ ...s, questionStart: Math.max(1, Number(e.target.value) || 1) }))}
                    className="w-20 h-7 text-center rounded border border-border bg-background font-mono font-bold"
                  />
                </div>
              </div>

              {/* Margins */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-foreground">
                  هوامش الصفحة (بالمليمتر):
                </label>
                <div className="grid grid-cols-5 gap-1.5 text-center text-xs">
                  <div>
                    <span className="text-[10px] text-muted-foreground block">أعلى ص1</span>
                    <input
                      type="number"
                      min={6}
                      max={80}
                      value={settings.topMm}
                      onChange={(e) => setSettings((s) => ({ ...s, topMm: Number(e.target.value) }))}
                      className="w-full h-7 text-center rounded border border-border bg-background font-mono font-bold"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-muted-foreground block">أعلى ص2+</span>
                    <input
                      type="number"
                      min={6}
                      max={80}
                      value={settings.continuationTopMm}
                      onChange={(e) => setSettings((s) => ({ ...s, continuationTopMm: Number(e.target.value) }))}
                      className="w-full h-7 text-center rounded border border-border bg-background font-mono font-bold"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-muted-foreground block">أسفل</span>
                    <input
                      type="number"
                      min={8}
                      max={60}
                      value={settings.bottomMm}
                      onChange={(e) =>
                        setSettings((s) => ({ ...s, bottomMm: Number(e.target.value) }))
                      }
                      className="w-full h-7 text-center rounded border border-border bg-background font-mono font-bold"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-muted-foreground block">يمين</span>
                    <input
                      type="number"
                      min={6}
                      max={45}
                      value={settings.rightMm}
                      onChange={(e) =>
                        setSettings((s) => ({ ...s, rightMm: Number(e.target.value) }))
                      }
                      className="w-full h-7 text-center rounded border border-border bg-background font-mono font-bold"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-muted-foreground block">يسار</span>
                    <input
                      type="number"
                      min={6}
                      max={45}
                      value={settings.leftMm}
                      onChange={(e) =>
                        setSettings((s) => ({ ...s, leftMm: Number(e.target.value) }))
                      }
                      className="w-full h-7 text-center rounded border border-border bg-background font-mono font-bold"
                    />
                  </div>
                </div>
              </div>

              {/* Footer & Page Num */}
              <div className="space-y-2 pt-2 border-t border-border">
                <div>
                  <span className="text-[11px] font-bold text-foreground block mb-1">نص التذييل (أسفل الورقة):</span>
                  <input
                    type="text"
                    value={settings.footerText}
                    onChange={(e) => setSettings((s) => ({ ...s, footerText: e.target.value }))}
                    className="w-full h-7 px-2.5 rounded border border-border bg-background text-xs"
                  />
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span>ترويسة الصفحات التالية (ص2+):</span>
                  <select
                    value={settings.continuationHeader}
                    onChange={(e) => setSettings((s) => ({ ...s, continuationHeader: e.target.value as any }))}
                    className="h-7 px-2 rounded border border-border bg-background text-xs font-bold cursor-pointer"
                  >
                    <option value="minimal">شريط مختصر</option>
                    <option value="none">بدون ترويسة</option>
                  </select>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span>موضع ترقيم الصفحات:</span>
                  <select
                    value={settings.numPosition}
                    onChange={(e) => setSettings((s) => ({ ...s, numPosition: e.target.value as any }))}
                    className="h-7 px-2 rounded border border-border bg-background text-xs font-bold cursor-pointer"
                  >
                    <option value="left">يسار</option>
                    <option value="center">وسط</option>
                    <option value="right">يمين</option>
                  </select>
                </div>
              </div>

              {/* Quick Presets: Memo vs Exam */}
              <div className="space-y-2 pt-2 border-t border-border">
                <div className="grid grid-cols-2 gap-1.5 pb-1">
                  <button
                    type="button"
                    onClick={() =>
                      setSettings((s) => ({
                        ...s,
                        templateStyle: "minimal",
                        studentFields: false,
                        showDocTypeBadge: false,
                        showTopBrandLine: true,
                        showMainTitle: true,
                        showSubHeader: true,
                        showFooter: true,
                      }))
                    }
                    className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-extrabold transition-all ${!settings.studentFields && settings.templateStyle !== "booklet"
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background text-foreground hover:border-primary/50"
                      }`}
                  >
                    وضع مذكرة نظيفة
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setSettings((s) => ({
                        ...s,
                        templateStyle: "exam",
                        studentFields: true,
                        showDocTypeBadge: true,
                        showTopBrandLine: true,
                        showMainTitle: true,
                        showSubHeader: true,
                        showFooter: true,
                      }))
                    }
                    className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-extrabold transition-all ${settings.studentFields && settings.templateStyle !== "booklet"
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background text-foreground hover:border-primary/50"
                      }`}
                  >
                    وضع ورقة اختبار
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setSettings((s) => ({
                        ...s,
                        templateStyle: "booklet",
                        groupByLesson: false,
                        numberingStyle: "per_type",
                        density: "compact",
                        optionLayout: "two",
                        essayLines: 3,
                        fontSize: 9.8,
                        lineHeight: 1.38,
                        topMm: 9,
                        continuationTopMm: 8,
                        bottomMm: 9,
                        rightMm: 10,
                        leftMm: 10,
                        studentFields: true,
                        showDocTypeBadge: true,
                        showTopBrandLine: true,
                        showMainTitle: true,
                        showSubHeader: true,
                        showFooter: true,
                        _v2Margins: true,
                      }))
                    }
                    className={`col-span-2 rounded-lg border px-2.5 py-2 text-[11px] font-black transition-all cursor-pointer ${settings.templateStyle === "booklet"
                        ? "border-[#0f2952] bg-[#0f2952] text-white shadow-xs"
                        : "border-[#0f2952]/35 bg-[#0f2952]/5 text-[#0f2952] dark:text-blue-200 dark:border-blue-400/40 hover:bg-[#0f2952]/10"
                      }`}
                  >
                    بوكلت مضغوط (فصل الاختياري / صح وغلط / المقالي بدون فراغات)
                  </button>
                </div>

                {/* Granular Visibility Toggles */}
                <label className="flex items-center justify-between text-xs cursor-pointer">
                  <span>ترويسة أول صفحة بالكامل:</span>
                  <input
                    type="checkbox"
                    checked={settings.headerEnabled}
                    onChange={(e) => setSettings((s) => ({ ...s, headerEnabled: e.target.checked }))}
                    className="h-4 w-4 accent-primary rounded cursor-pointer"
                  />
                </label>
                {settings.headerEnabled && (
                  <div className="pr-3 border-r-2 border-border space-y-1.5">
                    <label className="flex items-center justify-between text-[11px] text-muted-foreground cursor-pointer">
                      <span>سطر اسم الدكتور والمادة:</span>
                      <input
                        type="checkbox"
                        checked={settings.showTopBrandLine !== false}
                        onChange={(e) => setSettings((s) => ({ ...s, showTopBrandLine: e.target.checked }))}
                        className="h-3.5 w-3.5 accent-primary rounded cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center justify-between text-[11px] text-muted-foreground cursor-pointer">
                      <span>شارة نوع الورقة (اختبار / مذكرة):</span>
                      <input
                        type="checkbox"
                        checked={settings.showDocTypeBadge !== false}
                        onChange={(e) => setSettings((s) => ({ ...s, showDocTypeBadge: e.target.checked }))}
                        className="h-3.5 w-3.5 accent-primary rounded cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center justify-between text-[11px] text-muted-foreground cursor-pointer">
                      <span>العنوان الرئيسي:</span>
                      <input
                        type="checkbox"
                        checked={settings.showMainTitle !== false}
                        onChange={(e) => setSettings((s) => ({ ...s, showMainTitle: e.target.checked }))}
                        className="h-3.5 w-3.5 accent-primary rounded cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center justify-between text-[11px] text-muted-foreground cursor-pointer">
                      <span>العنوان الفرعي / التفاصيل:</span>
                      <input
                        type="checkbox"
                        checked={settings.showSubHeader !== false}
                        onChange={(e) => setSettings((s) => ({ ...s, showSubHeader: e.target.checked }))}
                        className="h-3.5 w-3.5 accent-primary rounded cursor-pointer"
                      />
                    </label>
                  </div>
                )}
                <label className="flex items-center justify-between text-xs cursor-pointer">
                  <span>بيانات الطالب (الاسم / المجموعة / الدرجة):</span>
                  <input
                    type="checkbox"
                    checked={settings.studentFields}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, studentFields: e.target.checked }))
                    }
                    className="h-4 w-4 accent-primary rounded cursor-pointer"
                  />
                </label>
                <label className="flex items-center justify-between text-xs cursor-pointer">
                  <span>تذييل الصفحة (أسفل الورقة):</span>
                  <input
                    type="checkbox"
                    checked={settings.showFooter !== false}
                    onChange={(e) => setSettings((s) => ({ ...s, showFooter: e.target.checked }))}
                    className="h-4 w-4 accent-primary rounded cursor-pointer"
                  />
                </label>
                <label className="flex items-center justify-between text-xs cursor-pointer">
                  <span>تقسيم الأسئلة بعناوين الوحدات والدروس:</span>
                  <input
                    type="checkbox"
                    checked={settings.groupByLesson !== false}
                    onChange={(e) => setSettings((s) => ({ ...s, groupByLesson: e.target.checked }))}
                    className="h-4 w-4 accent-primary rounded cursor-pointer"
                  />
                </label>
                <label className="flex items-center justify-between text-xs cursor-pointer">
                  <span>ترقيم الصفحات:</span>
                  <input
                    type="checkbox"
                    checked={settings.showPageNumbers !== false}
                    onChange={(e) => setSettings((s) => ({ ...s, showPageNumbers: e.target.checked }))}
                    className="h-4 w-4 accent-primary rounded cursor-pointer"
                  />
                </label>
                <label className="flex items-center justify-between text-xs cursor-pointer">
                  <span>إظهار الترجمة العربية تحت أسئلة اللغات:</span>
                  <input
                    type="checkbox"
                    checked={settings.showTranslations}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, showTranslations: e.target.checked }))
                    }
                    className="h-4 w-4 accent-primary rounded cursor-pointer"
                  />
                </label>
                <label className="flex items-center justify-between text-xs cursor-pointer">
                  <span>إظهار شارة نوع السؤال (MCQ / مقالي):</span>
                  <input
                    type="checkbox"
                    checked={settings.showQuestionType}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, showQuestionType: e.target.checked }))
                    }
                    className="h-4 w-4 accent-primary rounded cursor-pointer"
                  />
                </label>
                <label className="flex items-center justify-between text-xs cursor-pointer rounded-lg bg-amber-500/10 border border-amber-500/30 px-2.5 py-2">
                  <span className="font-bold text-foreground">إظهار الإجابات النموذجية تحت الأسئلة (اختياري):</span>
                  <input
                    type="checkbox"
                    checked={Boolean(settings.showAnswers)}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, showAnswers: e.target.checked }))
                    }
                    className="h-4 w-4 accent-amber-600 rounded cursor-pointer"
                  />
                </label>
                <label className="flex items-center justify-between text-xs cursor-pointer">
                  <span>إظهار التفسير وسبب الإجابة:</span>
                  <input
                    type="checkbox"
                    checked={settings.showExplain}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, showExplain: e.target.checked }))
                    }
                    className="h-4 w-4 accent-primary rounded cursor-pointer"
                  />
                </label>
                <label className="flex items-center justify-between text-xs cursor-pointer">
                  <span>جدول مفتاح الإجابات السريع في نهاية المذكرة:</span>
                  <input
                    type="checkbox"
                    checked={Boolean(settings.showAnswerSummary)}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, showAnswerSummary: e.target.checked }))
                    }
                    className="h-4 w-4 accent-primary rounded cursor-pointer"
                  />
                </label>
              </div>

              {/* Publication-Grade Pro Extras: Cover, TOC, Exam Meta, Bubble Sheet, Model A/B, Watermark, QR */}
              <div className="space-y-2.5 pt-3 border-t border-border">
                <div className="flex items-center gap-1.5 text-[11px] font-black text-primary">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>إضافات التميّز والطباعة الاحترافية:</span>
                </div>

                {/* 1. Custom Cover Image Upload OR Auto Cover Page */}
                <label className="flex items-center justify-between text-xs cursor-pointer">
                  <span className="font-bold">صفحة غلاف A4 في أول المذكرة (صورة مخصصة أو تلقائي):</span>
                  <input
                    type="checkbox"
                    checked={Boolean(settings.showCoverPage || settings.coverImageDataUrl)}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        showCoverPage: e.target.checked,
                        coverImageDataUrl: e.target.checked ? s.coverImageDataUrl : undefined,
                      }))
                    }
                    className="h-4 w-4 accent-primary rounded cursor-pointer"
                  />
                </label>

                <div className="rounded-xl border border-dashed border-primary/40 bg-primary/5 p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-extrabold text-foreground">
                      رفع صورة غلاف للمذكرة (للغات / عام):
                    </span>
                    {settings.coverImageDataUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setSettings((s) => ({ ...s, coverImageDataUrl: undefined }))
                        }
                        className="text-[10px] font-bold text-rose-600 hover:underline cursor-pointer"
                      >
                        حذف الصورة
                      </button>
                    )}
                  </div>
                  <label className="flex items-center justify-center gap-1.5 w-full h-8 rounded-lg bg-primary hover:bg-primary/90 text-white text-[11px] font-bold cursor-pointer transition">
                    <span>{settings.coverImageDataUrl ? "تغيير صورة الغلاف" : "اختيار صورة غلاف من جهازك (JPG / PNG)"}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const reader = new FileReader();
                        reader.onload = () => {
                          const rawDataUrl = typeof reader.result === "string" ? reader.result : "";
                          if (!rawDataUrl) return;
                          const applyCover = (finalUrl: string) =>
                            setSettings((s) => ({
                              ...s,
                              showCoverPage: true,
                              coverImageDataUrl: finalUrl,
                              coverImageFit: s.coverImageFit || "cover",
                            }));
                          // Auto-compress large cover images to crisp 200-DPI A4 JPEG so PDF export stays fast
                          const img = new Image();
                          img.onload = () => {
                            try {
                              const maxW = 1654;
                              const maxH = 2339;
                              const scale = Math.min(1, maxW / img.naturalWidth, maxH / img.naturalHeight);
                              const canvas = document.createElement("canvas");
                              canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
                              canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
                              const ctx = canvas.getContext("2d");
                              if (!ctx) return applyCover(rawDataUrl);
                              ctx.fillStyle = "#ffffff";
                              ctx.fillRect(0, 0, canvas.width, canvas.height);
                              ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                              const compressed = canvas.toDataURL("image/jpeg", 0.86);
                              applyCover(compressed.length < rawDataUrl.length ? compressed : rawDataUrl);
                            } catch {
                              applyCover(rawDataUrl);
                            }
                          };
                          img.onerror = () => applyCover(rawDataUrl);
                          img.src = rawDataUrl;
                        };
                        reader.readAsDataURL(file);
                        e.target.value = "";
                      }}
                    />
                  </label>
                  {settings.coverImageDataUrl && (
                    <div className="space-y-1.5">
                      <img
                        src={settings.coverImageDataUrl}
                        alt="معاينة الغلاف"
                        className="w-full h-28 object-cover rounded-lg border border-border"
                      />
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSettings((s) => ({ ...s, coverImageFit: "cover" }))}
                          className={`h-7 rounded-lg text-[10px] font-bold border cursor-pointer ${(settings.coverImageFit || "cover") === "cover"
                              ? "bg-primary text-white border-primary"
                              : "bg-background text-muted-foreground border-border"
                            }`}
                        >
                          ملء صفحة A4 بالكامل
                        </button>
                        <button
                          type="button"
                          onClick={() => setSettings((s) => ({ ...s, coverImageFit: "contain" }))}
                          className={`h-7 rounded-lg text-[10px] font-bold border cursor-pointer ${settings.coverImageFit === "contain"
                              ? "bg-primary text-white border-primary"
                              : "bg-background text-muted-foreground border-border"
                            }`}
                        >
                          احتواء كامل بدون قص
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {settings.showCoverPage && !settings.coverImageDataUrl && (
                  <div className="pr-3 border-r-2 border-primary/30 space-y-1.5">
                    <input
                      type="text"
                      value={settings.coverStageText || ""}
                      onChange={(e) => setSettings((s) => ({ ...s, coverStageText: e.target.value }))}
                      placeholder="الصف / المرحلة (مثال: تانية ثانوي بكالوريا)"
                      className="w-full h-7 px-2 rounded border border-border bg-background text-[11px]"
                    />
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        type="text"
                        value={settings.coverAcademicYear || ""}
                        onChange={(e) => setSettings((s) => ({ ...s, coverAcademicYear: e.target.value }))}
                        placeholder="العام الدراسي"
                        className="h-7 px-2 rounded border border-border bg-background text-[11px]"
                      />
                      <input
                        type="text"
                        value={settings.coverContactText || ""}
                        onChange={(e) => setSettings((s) => ({ ...s, coverContactText: e.target.value }))}
                        placeholder="رقم التواصل / السنتر"
                        className="h-7 px-2 rounded border border-border bg-background text-[11px]"
                      />
                    </div>
                  </div>
                )}

                {/* 2. Auto Table of Contents */}
                <label className="flex items-center justify-between text-xs cursor-pointer">
                  <span className="font-bold">فهرس تلقائي بأرقام الصفحات الحقيقية:</span>
                  <input
                    type="checkbox"
                    checked={Boolean(settings.showTableOfContents)}
                    onChange={(e) => setSettings((s) => ({ ...s, showTableOfContents: e.target.checked }))}
                    className="h-4 w-4 accent-primary rounded cursor-pointer"
                  />
                </label>

                {/* 3. Exam Meta Bar & Points */}
                <label className="flex items-center justify-between text-xs cursor-pointer">
                  <span className="font-bold">شريط بيانات الامتحان (الزمن والدرجة):</span>
                  <input
                    type="checkbox"
                    checked={Boolean(settings.showExamMetaBar)}
                    onChange={(e) => setSettings((s) => ({ ...s, showExamMetaBar: e.target.checked }))}
                    className="h-4 w-4 accent-primary rounded cursor-pointer"
                  />
                </label>
                {settings.showExamMetaBar && (
                  <div className="pr-3 border-r-2 border-primary/30 space-y-1.5">
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        type="text"
                        value={settings.examDurationText || ""}
                        onChange={(e) => setSettings((s) => ({ ...s, examDurationText: e.target.value }))}
                        placeholder="الزمن (45 دقيقة)"
                        className="h-7 px-2 rounded border border-border bg-background text-[11px]"
                      />
                      <select
                        value={settings.pointsPerQuestion || 1}
                        onChange={(e) => setSettings((s) => ({ ...s, pointsPerQuestion: Number(e.target.value) }))}
                        className="h-7 px-2 rounded border border-border bg-background text-[11px] font-bold"
                      >
                        <option value={1}>1 درجة / سؤال</option>
                        <option value={2}>2 درجة / سؤال</option>
                        <option value={3}>3 درجات / سؤال</option>
                        <option value={5}>5 درجات / سؤال</option>
                      </select>
                    </div>
                    <label className="flex items-center justify-between text-[11px] text-muted-foreground cursor-pointer">
                      <span>إظهار شارة الدرجة بجانب كل سؤال:</span>
                      <input
                        type="checkbox"
                        checked={Boolean(settings.showQuestionPoints)}
                        onChange={(e) => setSettings((s) => ({ ...s, showQuestionPoints: e.target.checked }))}
                        className="h-3.5 w-3.5 accent-primary rounded cursor-pointer"
                      />
                    </label>
                  </div>
                )}

                {/* 4. Auto Bubble Sheet (OMR) */}
                <label className="flex items-center justify-between text-xs cursor-pointer">
                  <span className="font-bold">ورقة بابل شيت (Bubble Sheet) في النهاية:</span>
                  <input
                    type="checkbox"
                    checked={Boolean(settings.showBubbleSheet)}
                    onChange={(e) => setSettings((s) => ({ ...s, showBubbleSheet: e.target.checked }))}
                    className="h-4 w-4 accent-primary rounded cursor-pointer"
                  />
                </label>

                {/* 5. 5 Exam Variants (A..E) to prevent cheating */}
                <div className="space-y-1">
                  <span className="text-[11px] font-bold text-foreground block">
                    توليد نماذج امتحان لمنع الغش (٥ نماذج — خلط الأسئلة والاختيارات):
                  </span>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        { id: "none", label: "الترتيب العادي" },
                        { id: "A", label: "نموذج (أ)" },
                        { id: "B", label: "نموذج (ب)" },
                        { id: "C", label: "نموذج (ج)" },
                        { id: "D", label: "نموذج (د)" },
                        { id: "E", label: "نموذج (هـ)" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setSettings((s) => ({ ...s, examModelVariant: opt.id }))}
                        className={`rounded-lg border py-1 text-[11px] font-extrabold transition cursor-pointer ${(settings.examModelVariant || "none") === opt.id
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border bg-background text-muted-foreground hover:text-foreground"
                          }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 6. Light Watermark (Logo / Text / Both) */}
                <label className="flex items-center justify-between text-xs cursor-pointer">
                  <span className="font-bold">علامة مائية في منتصف الصفحة (لوجو / نص):</span>
                  <input
                    type="checkbox"
                    checked={Boolean(settings.showWatermark)}
                    onChange={(e) => setSettings((s) => ({ ...s, showWatermark: e.target.checked }))}
                    className="h-4 w-4 accent-primary rounded cursor-pointer"
                  />
                </label>
                {settings.showWatermark && (
                  <div className="pr-3 border-r-2 border-primary/30 space-y-2">
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          { id: "logo", label: "لوجو فقط" },
                          { id: "both", label: "لوجو + نص" },
                          { id: "text", label: "نص فقط" },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setSettings((s) => ({ ...s, watermarkType: opt.id }))}
                          className={`rounded-lg border py-1 text-[10.5px] font-extrabold transition cursor-pointer ${(settings.watermarkType || "logo") === opt.id
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border bg-background text-muted-foreground hover:text-foreground"
                            }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    {(settings.watermarkType || "logo") !== "text" && (
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-1.5">
                          <label className="flex-1 inline-flex items-center justify-center gap-1 h-7 px-2 rounded border border-dashed border-primary/50 bg-primary/5 text-[11px] font-bold text-primary hover:bg-primary/10 cursor-pointer">
                            <Upload className="h-3 w-3" />
                            <span>رفع لوجو مخصص</span>
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp,image/svg+xml"
                              className="hidden"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (!file) return;
                                const reader = new FileReader();
                                reader.onload = () => {
                                  if (typeof reader.result === "string") {
                                    setSettings((s) => ({ ...s, watermarkLogoUrl: reader.result as string }));
                                    toast({ title: "تم تعيين اللوجو كعلامة مائية في منتصف الصفحة ✅" });
                                  }
                                };
                                reader.readAsDataURL(file);
                                e.target.value = "";
                              }}
                            />
                          </label>
                          {settings.watermarkLogoUrl && settings.watermarkLogoUrl !== "/logo.webp" && (
                            <button
                              type="button"
                              onClick={() => setSettings((s) => ({ ...s, watermarkLogoUrl: "/logo.webp" }))}
                              className="h-7 px-2 rounded border border-border bg-background text-[10.5px] font-bold text-muted-foreground hover:text-foreground cursor-pointer"
                              title="استعادة لوجو المنصة الرسمي"
                            >
                              لوجو المنصة
                            </button>
                          )}
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                          <span>حجم اللوجو: {settings.watermarkLogoSizeMm || 95} مم</span>
                          <input
                            type="range"
                            min={45}
                            max={150}
                            step={5}
                            value={settings.watermarkLogoSizeMm || 95}
                            onChange={(e) => setSettings((s) => ({ ...s, watermarkLogoSizeMm: Number(e.target.value) }))}
                            className="w-28 accent-primary"
                          />
                        </div>
                      </div>
                    )}

                    {(settings.watermarkType || "logo") !== "logo" && (
                      <input
                        type="text"
                        value={settings.watermarkText}
                        onChange={(e) => setSettings((s) => ({ ...s, watermarkText: e.target.value }))}
                        placeholder="نص العلامة المائية..."
                        className="w-full h-7 px-2 rounded border border-border bg-background text-[11px]"
                      />
                    )}

                    <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                      <span>الشفافية: {Math.round((settings.watermarkOpacity || 0.07) * 100)}%</span>
                      <input
                        type="range"
                        min={0.02}
                        max={0.22}
                        step={0.01}
                        value={settings.watermarkOpacity || 0.07}
                        onChange={(e) => setSettings((s) => ({ ...s, watermarkOpacity: Number(e.target.value) }))}
                        className="w-28 accent-primary"
                      />
                    </div>
                  </div>
                )}

                {/* 7b. Student Dictation / Tasmee Section (اختبار الطالب في تعريفات الدروس) */}
                <div className="rounded-xl border border-indigo-200 dark:border-indigo-500/35 bg-indigo-50/45 dark:bg-indigo-500/10 p-2.5 space-y-2">
                  <label className="flex items-center justify-between text-xs cursor-pointer">
                    <span className="font-black text-indigo-900 dark:text-indigo-200">
                      📝 إضافة «تسميع للطالب» (امتحان تعريفات الدروس):
                    </span>
                    <input
                      type="checkbox"
                      checked={Boolean(settings.tasmeeEnabled)}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setSettings((s) => ({ ...s, tasmeeEnabled: checked }));
                        if (checked) {
                          const hasAnyDefs = distinctMemoLessons.some(
                            (dl) => (lessonDefinitionsMap[dl.key] || []).length > 0,
                          );
                          if (!hasAnyDefs) {
                            void handleAutoPullKholasaDefinitions({ enableShowDefs: false });
                          }
                        }
                      }}
                      className="h-4 w-4 accent-indigo-600 rounded cursor-pointer"
                    />
                  </label>
                  {settings.tasmeeEnabled && (
                    <div className="space-y-1.5 pt-1 border-t border-indigo-200/70 dark:border-indigo-500/30">
                      <button
                        type="button"
                        disabled={loadingKholasaDefs}
                        onClick={() => void handleAutoPullKholasaDefinitions({ enableShowDefs: false })}
                        className="w-full h-7 px-2 rounded-lg border border-indigo-400/50 bg-indigo-500/10 text-[11px] font-extrabold text-indigo-800 dark:text-indigo-200 hover:bg-indigo-500/20 transition cursor-pointer disabled:opacity-50"
                      >
                        {loadingKholasaDefs ? "جارٍ سحب تعريفات الدروس..." : "⚡ سحب تعريفات الدروس تلقائياً للتسميع"}
                      </button>
                      <div className="flex items-center justify-between text-[11px]">
                        <span>نوع أسئلة التسميع:</span>
                        <select
                          value={settings.tasmeeStyle || "mixed"}
                          onChange={(e) => setSettings((s) => ({ ...s, tasmeeStyle: e.target.value as TasmeeStyle }))}
                          className="h-6 px-1.5 rounded border border-border bg-background text-[11px] font-bold cursor-pointer"
                        >
                          <option value="mixed">متنوع (اكتب المصطلح + عرّف)</option>
                          <option value="write_term">اكتب المصطلح العلمي</option>
                          <option value="write_def">عرّف المصطلحات الآتية</option>
                        </select>
                      </div>
                      <div className="flex items-center justify-between text-[11px]">
                        <span>موضع التسميع في الورقة:</span>
                        <select
                          value={settings.tasmeePlacement || "dedicated_end"}
                          onChange={(e) => setSettings((s) => ({ ...s, tasmeePlacement: e.target.value as any }))}
                          className="h-6 px-1.5 rounded border border-border bg-background text-[11px] font-bold cursor-pointer"
                        >
                          <option value="dedicated_end">قسم مستقل في نهاية الاختبار</option>
                          <option value="dedicated_start">قسم مستقل في بداية الاختبار</option>
                          <option value="per_lesson">قبل أسئلة كل درس</option>
                        </select>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                        <div className="flex items-center justify-between gap-1">
                          <span>لكل درس:</span>
                          <select
                            value={settings.tasmeeMaxPerLesson ?? 4}
                            onChange={(e) => setSettings((s) => ({ ...s, tasmeeMaxPerLesson: Number(e.target.value) }))}
                            className="h-6 px-1 rounded border border-border bg-background text-[10.5px] font-bold cursor-pointer"
                          >
                            <option value="3">3 بنود</option>
                            <option value="4">4 بنود</option>
                            <option value="6">6 بنود</option>
                            <option value="8">8 بنود</option>
                            <option value="0">الكل</option>
                          </select>
                        </div>
                        <div className="flex items-center justify-between gap-1">
                          <span>أسطر التعريف:</span>
                          <select
                            value={settings.tasmeeLinesPerDef ?? 2}
                            onChange={(e) => setSettings((s) => ({ ...s, tasmeeLinesPerDef: Number(e.target.value) }))}
                            className="h-6 px-1 rounded border border-border bg-background text-[10.5px] font-bold cursor-pointer"
                          >
                            <option value="1">سطر</option>
                            <option value="2">سطرين</option>
                            <option value="3">3 أسطر</option>
                          </select>
                        </div>
                      </div>
                      <label className="flex items-center justify-between text-[11px] cursor-pointer">
                        <span>تبديل ترتيب التعريفات عشوائياً:</span>
                        <input
                          type="checkbox"
                          checked={settings.tasmeeShuffle !== false}
                          onChange={(e) => setSettings((s) => ({ ...s, tasmeeShuffle: e.target.checked }))}
                          className="h-3.5 w-3.5 accent-indigo-600 rounded cursor-pointer"
                        />
                      </label>
                    </div>
                  )}
                </div>

                {/* 8. Per-Lesson Definitions Upload / Auto-Pull (قبل أسئلة كل درس) */}
                <label className="flex items-center justify-between text-xs cursor-pointer pt-1">
                  <span className="font-bold">إظهار تعريفات كل درس قبل أسئلته:</span>
                  <input
                    type="checkbox"
                    checked={Boolean(settings.showLessonDefinitions)}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setSettings((s) => ({ ...s, showLessonDefinitions: checked }));
                      if (checked && Object.keys(lessonDefinitionsMap).length === 0) {
                        void handleAutoPullKholasaDefinitions();
                      }
                    }}
                    className="h-4 w-4 accent-primary rounded cursor-pointer"
                  />
                </label>
                {(settings.showLessonDefinitions || settings.tasmeeEnabled) && (
                  <div className="pr-3 border-r-2 border-primary/30 space-y-2">
                    <button
                      type="button"
                      disabled={loadingKholasaDefs}
                      onClick={() =>
                        void handleAutoPullKholasaDefinitions({
                          enableShowDefs: Boolean(settings.showLessonDefinitions),
                        })
                      }
                      className="w-full h-7 px-2.5 rounded-lg border border-primary/40 bg-primary/10 text-[11px] font-extrabold text-primary hover:bg-primary/15 transition cursor-pointer disabled:opacity-50"
                    >
                      {loadingKholasaDefs ? "جارٍ جلب التعريفات..." : "⚡ جلب تعريفات الدروس تلقائياً من الخلاصة"}
                    </button>

                    <div className="space-y-1.5 max-h-56 overflow-y-auto pl-0.5">
                      {distinctMemoLessons.map((dl) => {
                        const defs = lessonDefinitionsMap[dl.key] || [];
                        const isEditing = editingDefLessonKey === dl.key;
                        return (
                          <div key={dl.key} className="rounded-lg border border-border bg-background/80 p-2 space-y-1.5">
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="text-[10.5px] font-bold text-foreground truncate flex-1" title={dl.label}>
                                {dl.label}
                              </span>
                              <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-muted text-muted-foreground shrink-0">
                                {defs.length} تعريف
                              </span>
                            </div>
                            <div className="flex items-center gap-1">
                              <label className="flex-1 inline-flex items-center justify-center gap-1 h-6 px-1.5 rounded border border-dashed border-primary/50 bg-primary/5 text-[10px] font-bold text-primary hover:bg-primary/10 cursor-pointer">
                                <Upload className="h-3 w-3" />
                                <span>رفع ملف (.txt/.json)</span>
                                <input
                                  type="file"
                                  accept=".txt,.md,.json,text/plain,application/json"
                                  className="hidden"
                                  onChange={(e) => {
                                    const file = e.target.files?.[0];
                                    if (!file) return;
                                    const reader = new FileReader();
                                    reader.onload = () => {
                                      const parsed = parseDefinitionsText(String(reader.result || ""));
                                      if (parsed.length === 0) {
                                        toast({
                                          variant: "destructive",
                                          title: "الملف فارغ أو غير مفهوم",
                                          description: "اكتب كل تعريف في سطر بصيغة: المصطلح: التعريف أو ملف JSON.",
                                        });
                                        return;
                                      }
                                      setLessonDefinitionsMap((prev) => ({ ...prev, [dl.key]: parsed }));
                                      toast({ title: `تم رفع ${parsed.length} تعريف قبل «${dl.lesson || dl.label}» ✅` });
                                    };
                                    reader.readAsText(file, "UTF-8");
                                    e.target.value = "";
                                  }}
                                />
                              </label>
                              <button
                                type="button"
                                onClick={() => {
                                  if (isEditing) {
                                    setEditingDefLessonKey(null);
                                  } else {
                                    setEditingDefLessonKey(dl.key);
                                    setDefDraftText(
                                      defs
                                        .map((d) => (d.definition ? `${d.term}: ${d.definition}` : d.term))
                                        .join("\n"),
                                    );
                                  }
                                }}
                                className="h-6 px-2 rounded border border-border bg-muted/40 text-[10px] font-bold text-foreground hover:bg-muted cursor-pointer"
                              >
                                {isEditing ? "إغلاق" : "لصق / تعديل"}
                              </button>
                              {defs.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setLessonDefinitionsMap((prev) => {
                                      const copy = { ...prev };
                                      delete copy[dl.key];
                                      return copy;
                                    })
                                  }
                                  className="h-6 px-1.5 rounded border border-rose-500/30 text-rose-600 hover:bg-rose-500/10 cursor-pointer"
                                  title="مسح تعريفات هذا الدرس"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              )}
                            </div>

                            {isEditing && (
                              <div className="space-y-1 pt-1">
                                <textarea
                                  rows={4}
                                  value={defDraftText}
                                  onChange={(e) => setDefDraftText(e.target.value)}
                                  placeholder={"اكتب كل تعريف في سطر:\nالواجهة الأمامية: الطبقة المسؤولة عن العرض...\nقاعدة البيانات: الطبقة المسؤولة عن التخزين..."}
                                  className="w-full p-1.5 rounded border border-border bg-background text-[10.5px] leading-relaxed"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    const parsed = parseDefinitionsText(defDraftText);
                                    setLessonDefinitionsMap((prev) => ({ ...prev, [dl.key]: parsed }));
                                    setEditingDefLessonKey(null);
                                    toast({ title: `تم حفظ ${parsed.length} تعريف للدرس ✅` });
                                  }}
                                  className="w-full h-6 rounded bg-primary text-primary-foreground text-[10.5px] font-extrabold cursor-pointer"
                                >
                                  حفظ التعريفات
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 7. QR Code */}
                <label className="flex items-center justify-between text-xs cursor-pointer">
                  <span className="font-bold">رمز QR للمنصة (في الغلاف أو التذييل):</span>
                  <input
                    type="checkbox"
                    checked={settings.showQrCode !== false}
                    onChange={(e) => setSettings((s) => ({ ...s, showQrCode: e.target.checked }))}
                    className="h-4 w-4 accent-primary rounded cursor-pointer"
                  />
                </label>
                {settings.showQrCode !== false && (
                  <div className="pr-3 border-r-2 border-primary/30">
                    <input
                      type="text"
                      dir="ltr"
                      value={settings.qrUrl || "https://drelmahdy.com"}
                      onChange={(e) => setSettings((s) => ({ ...s, qrUrl: e.target.value }))}
                      placeholder="https://drelmahdy.com"
                      className="w-full h-7 px-2 rounded border border-border bg-background text-[11px] font-mono"
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* STEP 4: QUESTIONS MANAGEMENT AND REORDERING */}
          {activeStep === "step4_questions" && (
            <div className="rounded-2xl border border-border bg-card p-4 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-xs font-black text-foreground">
                    إدارة وترتيب الأسئلة ({questions.length})
                  </h4>
                  <span className="text-[11px] text-muted-foreground">
                    الأسئلة النشطة في الطباعة: {activeQuestions.length}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => void handleOpenAppendFromBankModal()}
                    className="h-7 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>من البنك</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setShowAddQuestionModal(true)}
                    className="h-7 text-xs font-bold bg-primary hover:bg-primary/90 text-white flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>سؤال يدوي</span>
                  </Button>
                </div>
              </div>

              {/* Bulk actions */}
              <div className="flex items-center justify-between gap-2 text-xs border-b border-border pb-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setQuestions((prev) => prev.map((q) => ({ ...q, enabled: true })))}
                    className="text-primary hover:underline font-bold cursor-pointer"
                  >
                    تفعيل الكل
                  </button>
                  <span>•</span>
                  <button
                    type="button"
                    onClick={() => setQuestions((prev) => prev.map((q) => ({ ...q, enabled: false })))}
                    className="text-muted-foreground hover:underline cursor-pointer"
                  >
                    تعطيل الكل
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm("هل أنت متأكد من مسح جميع الأسئلة؟")) {
                      setQuestions([]);
                    }
                  }}
                  className="text-rose-600 hover:underline cursor-pointer"
                >
                  مسح الكل
                </button>
              </div>

              {/* Questions List */}
              <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
                {questions.length === 0 ? (
                  <div className="text-center py-8 text-xs text-muted-foreground">
                    لا توجد أسئلة حالياً. استخدم الخطوة 1 و 2 لإضافة أسئلة.
                  </div>
                ) : (
                  questions.map((q, idx) => (
                    <div
                      key={q.id || idx}
                      className={`p-2.5 rounded-xl border text-xs space-y-1.5 transition ${q.enabled
                          ? "bg-card border-border"
                          : "bg-muted/40 border-dashed border-border opacity-60"
                        }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={q.enabled}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setQuestions((prev) =>
                                prev.map((x, i) => (i === idx ? { ...x, enabled: checked } : x)),
                              );
                            }}
                            className="h-3.5 w-3.5 accent-primary rounded cursor-pointer"
                          />
                          <span className="font-bold text-foreground">#{idx + 1}</span>
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.2 rounded ${q.type === "MCQ"
                                ? "bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200"
                                : q.type === "TRUE_FALSE"
                                  ? "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200"
                                  : "bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-200"
                              }`}
                          >
                            {q.type === "MCQ" ? "MCQ" : q.type === "TRUE_FALSE" ? "صواب/خطأ" : "مقالي"}
                          </span>
                        </div>

                        {/* Actions */}
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={quickSwappingIndex === idx}
                            onClick={() => void handleQuickSwapQuestion(idx)}
                            className="p-1 rounded hover:bg-amber-100 text-muted-foreground hover:text-amber-700 disabled:opacity-40 cursor-pointer"
                            title="تبديل سريع بسؤال آخر من نفس الدرس/الوحدة"
                          >
                            <Shuffle className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleOpenSwapModal(idx)}
                            className="p-1 rounded hover:bg-blue-100 text-muted-foreground hover:text-blue-700 cursor-pointer"
                            title="اختيار سؤال بديل من بنك الأسئلة"
                          >
                            <RefreshCw className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveQuestion(idx, idx - 1)}
                            className="p-1 rounded hover:bg-muted text-muted-foreground disabled:opacity-30 cursor-pointer"
                            title="تقديم"
                          >
                            <MoveUp className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === questions.length - 1}
                            onClick={() => moveQuestion(idx, idx + 1)}
                            className="p-1 rounded hover:bg-muted text-muted-foreground disabled:opacity-30 cursor-pointer"
                            title="تأخير"
                          >
                            <MoveDown className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setEditingQuestion({
                                index: idx,
                                data: {
                                  ...q,
                                  options: q.options ? [...q.options.map((o) => ({ ...o }))] : [],
                                },
                              })
                            }
                            className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-primary cursor-pointer"
                            title="تعديل السؤال"
                          >
                            <Edit3 className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeQuestion(idx)}
                            className="p-1 rounded hover:bg-rose-100 text-muted-foreground hover:text-rose-600 cursor-pointer"
                            title="حذف"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>

                      <p className="text-foreground line-clamp-2 leading-relaxed">
                        {q.statement}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Warnings box */}
          {warnings.length > 0 && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 space-y-1">
              <div className="font-bold flex items-center gap-1 text-amber-800">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>ملاحظات التقسيم الذاتي:</span>
              </div>
              <ul className="list-disc pr-4 space-y-0.5 text-[11px]">
                {warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          )}
        </aside>

        {/* LEFT PANEL: Live Document Preview (~66% width on desktop) */}
        <main
          className={`flex-1 min-w-0 w-full space-y-4 ${mobileWorkspaceTab === "config" ? "hidden lg:block" : ""
            }`}
        >
          {/* Live Preview Control Toolbar */}
          <div className="no-print flex flex-wrap items-center justify-between gap-2 p-3 rounded-2xl border border-border bg-card shadow-xs">
            <div className="flex items-center gap-3 text-xs font-bold text-foreground">
              <span className="flex items-center gap-1.5">
                <FileText className="h-4 w-4 text-primary" />
                <span>
                  الصفحات: <strong className="font-mono">{pages.length}</strong>
                </span>
              </span>
              <span className="text-muted-foreground">•</span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                <span>
                  الأسئلة المعروضة: <strong className="font-mono">{activeQuestions.length}</strong>
                </span>
              </span>
            </div>

            {/* Pagination & Zoom Controls */}
            <div className="flex items-center gap-2 flex-wrap">
              {/* Page Navigator */}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setShowAllPages(true)}
                  className={`px-2.5 py-1 text-xs font-bold rounded-lg transition cursor-pointer ${showAllPages
                      ? "bg-primary text-white"
                      : "bg-muted text-muted-foreground hover:text-foreground"
                    }`}
                >
                  عرض الكل متتالي
                </button>
                <button
                  type="button"
                  onClick={() => setShowAllPages(false)}
                  className={`px-2.5 py-1 text-xs font-bold rounded-lg transition cursor-pointer ${!showAllPages
                      ? "bg-primary text-white"
                      : "bg-muted text-muted-foreground hover:text-foreground"
                    }`}
                >
                  صفحة صفحة
                </button>
              </div>

              {!showAllPages && pages.length > 1 && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={pageIndex === 0}
                    onClick={() => setPageIndex((p) => Math.max(0, p - 1))}
                    className="p-1 rounded bg-muted hover:bg-muted/80 disabled:opacity-30 cursor-pointer"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                  <span className="text-xs font-mono font-bold px-1.5">
                    {pageIndex + 1} / {pages.length}
                  </span>
                  <button
                    type="button"
                    disabled={pageIndex >= pages.length - 1}
                    onClick={() => setPageIndex((p) => Math.min(pages.length - 1, p + 1))}
                    className="p-1 rounded bg-muted hover:bg-muted/80 disabled:opacity-30 cursor-pointer"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {/* Zoom Controls */}
              <div className="flex items-center gap-1.5 pl-2 border-r border-border mr-1">
                <input
                  type="range"
                  min="0.45"
                  max="1.2"
                  step="0.05"
                  value={scale}
                  onChange={(e) => {
                    setAutoScale(false);
                    setScale(parseFloat(e.target.value));
                  }}
                  className="w-16 h-1 accent-primary cursor-pointer"
                  title="التحكم في تكبير المعاينة"
                />
                <span className="text-[11px] font-mono text-muted-foreground min-w-[32px]">
                  {Math.round(scale * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setAutoScale(true);
                  }}
                  className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-muted hover:text-primary cursor-pointer"
                  title="ملاءمة تلقائية لعرض الشاشة"
                >
                  ملاءمة
                </button>
              </div>
            </div>
          </div>

          {/* Multi-Model Switcher Bar (when disjoint models were generated) */}
          {generatedModels.length > 0 && (
            <div className="bg-amber-500/10 border border-amber-500/30 px-3 py-2 rounded-xl space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[11px] font-black text-amber-800 dark:text-amber-300 ml-1">
                    النماذج المولّدة:
                  </span>
                  {generatedModels.map((m, idx) => {
                    const isActive = idx === activeModelIdx;
                    return (
                      <button
                        key={m.modelIndex}
                        type="button"
                        onClick={() => handleSwitchGeneratedModel(idx)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-black transition cursor-pointer ${
                          isActive
                            ? "bg-amber-600 text-white shadow-sm"
                            : "bg-background text-foreground border border-border hover:border-amber-500/60"
                        }`}
                      >
                        {m.title} ({isActive ? questions.length : m.questions.length})
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setActiveStep("step4_questions")}
                    className="px-2.5 py-1 rounded-lg bg-primary/10 text-primary hover:bg-primary/20 text-[11px] font-black transition cursor-pointer"
                  >
                    تعديل / تبديل الأسئلة
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setGeneratedModels([]);
                      setActiveModelIdx(0);
                    }}
                    className="px-2 py-1 rounded-lg bg-muted hover:bg-destructive/10 hover:text-destructive text-[11px] font-bold text-muted-foreground transition cursor-pointer"
                    title="إخفاء شريط النماذج"
                  >
                    إغلاق
                  </button>
                </div>
              </div>
              {generatedModels[activeModelIdx]?.warnings && generatedModels[activeModelIdx].warnings!.length > 0 && (
                <div className="text-[11px] font-bold text-amber-700 dark:text-amber-300 flex flex-wrap gap-2">
                  <span>تنبيه سعة البنك:</span>
                  {generatedModels[activeModelIdx].warnings!.map((w, wi) => (
                    <span key={wi} className="px-2 py-0.5 rounded bg-amber-500/15">
                      {w}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Rendered Scaled A4 Document Canvas */}
          <div
            ref={paperAreaRef}
            className="w-full bg-slate-100 dark:bg-slate-950 p-4 sm:p-6 rounded-2xl flex flex-col items-center justify-start overflow-auto border border-border min-h-[600px]"
          >
            {pages.length === 0 ? (
              <div className="text-center py-24 text-slate-400">
                <FileQuestion className="h-12 w-12 mx-auto mb-2 opacity-40" />
                <p className="text-sm font-bold">لا توجد أسئلة معروضة في المستند حالياً.</p>
              </div>
            ) : (
              (showAllPages ? pages : [pages[pageIndex] || { col1: [], col2: [] }]).map((pageData, pageOffset) => {
                const actualPageIdx = showAllPages ? pageOffset : pageIndex;
                const pageNumber = actualPageIdx + 1;
                const firstContentPageIdx = pages.findIndex((p) => p.pageKind !== "cover" && p.pageKind !== "toc");
                const isCoverPage = pageData.pageKind === "cover";
                const isP1 = actualPageIdx === firstContentPageIdx;
                const isTwoCol = settings.layoutColumns === 2;
                const theme = getThemeConfig(settings.templateStyle);
                const badgeText =
                  settings.templateStyle === "booklet"
                    ? "بوكلت اختبار مضغوط"
                    : settings.templateStyle === "exam"
                      ? "ورقة اختبار رسمي"
                      : settings.templateStyle === "tech"
                        ? "بنك الأسئلة والتقييمات"
                        : settings.templateStyle === "emerald"
                          ? "التقييم الشامل والتدريبات"
                          : "مذكرة تدريبات وبنك أسئلة";

                const topPaddingMm = isCoverPage ? 12 : isP1 ? region.top : region.contTop;

                const a4PixelW = Math.round((210 * 96) / 25.4);
                const a4PixelH = Math.round((297 * 96) / 25.4);
                const displayPageNo = (settings.pageStart || 1) + actualPageIdx;
                const displayTotalPages = (settings.pageStart || 1) + pages.length - 1;
                const pageNumLabel = settings.showTotalPages
                  ? `صفحة ${displayPageNo} من ${displayTotalPages}`
                  : `صفحة ${displayPageNo}`;

                return (
                  <div key={actualPageIdx} className="flex flex-col items-center gap-2 mb-8 last:mb-0">
                    <div className="no-print text-[11px] font-bold text-slate-400">
                      ورقة A4 — صفحة {pageNumber} من {pages.length}
                    </div>

                    {/* Scaled Wrapper */}
                    <div
                      className="shadow-2xl rounded-sm transition-all overflow-hidden"
                      style={{
                        width: `${Math.round(a4PixelW * scale)}px`,
                        height: `${Math.round(a4PixelH * scale)}px`,
                        direction: "ltr",
                      }}
                    >
                      <div
                        style={{
                          width: "210mm",
                          height: "297mm",
                          transform: `scale(${scale})`,
                          transformOrigin: "top left",
                          direction: settings.contentDir,
                          boxSizing: "border-box",
                          backgroundColor: "#ffffff",
                          color: "#0f172a",
                          fontFamily: settings.fontSelect,
                          fontSize: `${settings.fontSize}pt`,
                          lineHeight: `${settings.lineHeight}`,
                          padding: isCoverPage
                            ? settings.coverImageDataUrl
                              ? "0mm"
                              : "12mm"
                            : `${topPaddingMm}mm ${region.right}mm ${Math.max(region.bottom, 8)}mm ${region.left}mm`,
                          position: "relative",
                          display: "flex",
                          flexDirection: "column",
                          ...(settings.templateStyle === "sheet_classic" && !isCoverPage
                            ? { outline: "1.5px solid #7f3f38", outlineOffset: "-4mm", borderRadius: "2mm" }
                            : {}),
                        }}
                      >
                        {isCoverPage && pageData.rawHtml ? (
                          <div
                            style={{ width: "100%", height: "100%" }}
                            dangerouslySetInnerHTML={{ __html: pageData.rawHtml }}
                          />
                        ) : (
                          <>
                            {/* Subtle Centered Watermark Layer (Logo / Text / Both) */}
                            {settings.showWatermark && (
                              <div
                                dangerouslySetInnerHTML={{
                                  __html: buildWatermarkLayerHtml({
                                    type: settings.watermarkType || "logo",
                                    text: settings.watermarkText,
                                    logoUrl: settings.watermarkLogoUrl || "/logo.webp",
                                    opacity: settings.watermarkOpacity,
                                    logoSizeMm: settings.watermarkLogoSizeMm || 95,
                                  }),
                                }}
                              />
                            )}
                            {/* Clean Editorial Page 1 Masthead */}
                            {isP1 && settings.headerEnabled && (
                              <div
                                style={{
                                  width: "100%",
                                  marginBottom: "3mm",
                                  paddingBottom: "2mm",
                                  borderBottom: theme.headerBorder,
                                  boxSizing: "border-box",
                                  color: "#0f172a",
                                }}
                              >
                                {(settings.showTopBrandLine !== false || settings.showDocTypeBadge !== false) && (
                                  <div
                                    style={
                                      settings.templateStyle === "sheet_classic"
                                        ? {
                                            display: "grid",
                                            gridTemplateColumns: "1fr auto 1fr",
                                            alignItems: "center",
                                            gap: "2mm",
                                            width: "100%",
                                            marginBottom: "1.4mm",
                                            fontSize: "7.8pt",
                                            fontWeight: 700,
                                            color: theme.drSubTextColor,
                                          }
                                        : {
                                            display: "flex",
                                            alignItems: "center",
                                            justifyContent: "space-between",
                                            width: "100%",
                                            marginBottom: "1.4mm",
                                            fontSize: "7.8pt",
                                            fontWeight: 700,
                                            color: theme.drSubTextColor,
                                          }
                                    }
                                  >
                                    {settings.templateStyle === "sheet_classic" ? (
                                      <>
                                        <span style={{ textAlign: "start", fontWeight: 800 }}>
                                          {settings.showTopBrandLine !== false ? "د. محمود المهدي" : ""}
                                        </span>
                                        <img
                                          src="/logo.webp"
                                          alt=""
                                          style={{
                                            width: "11mm",
                                            height: "11mm",
                                            borderRadius: "50%",
                                            objectFit: "cover",
                                            border: "1.5px solid #7f3f38",
                                            justifySelf: "center",
                                          }}
                                        />
                                        <span style={{ textAlign: "end", color: "#64748b" }}>
                                          {settings.showTopBrandLine !== false ? "الحاسب الآلي والذكاء الاصطناعي" : ""}
                                        </span>
                                      </>
                                    ) : (
                                      <>
                                        <span>
                                          {settings.showTopBrandLine !== false
                                            ? "د. محمود المهدي • الحاسب الآلي والذكاء الاصطناعي"
                                            : ""}
                                        </span>
                                        <span style={{ color: settings.showAnswers ? "#92400e" : theme.accentColor }}>
                                          {settings.showDocTypeBadge !== false
                                            ? settings.showAnswers
                                              ? "نموذج إجابة المعلم"
                                              : badgeText
                                            : ""}
                                        </span>
                                      </>
                                    )}
                                  </div>
                                )}
                                {(settings.showMainTitle !== false || settings.showSubHeader !== false) && (
                                  <div style={{ width: "100%", padding: "0 1mm", textAlign: "center" }}>
                                    {settings.showMainTitle !== false && (
                                      <div
                                        contentEditable
                                        suppressContentEditableWarning
                                        onFocus={(e) => {
                                          if (e.currentTarget.textContent?.includes("انقر هنا لكتابة عنوان الورقة")) {
                                            e.currentTarget.textContent = "";
                                          }
                                        }}
                                        onBlur={(e) => {
                                          const text = (e.currentTarget.textContent || "").trim();
                                          if (!text || text.includes("انقر هنا لكتابة عنوان الورقة")) {
                                            setSettings((s) => ({ ...s, headerText: "" }));
                                          } else {
                                            setSettings((s) => ({ ...s, headerText: sanitizeMemoText(text) }));
                                          }
                                        }}
                                        title="انقر هنا للكتابة وتعديل العنوان بحرية تامة مباشرة على الورقة"
                                        style={{
                                          fontSize: "12.5pt",
                                          fontWeight: 800,
                                          lineHeight: 1.35,
                                          wordBreak: "normal",
                                          overflowWrap: "anywhere",
                                          cursor: "text",
                                          outline: "none",
                                          minHeight: "18px",
                                          textAlign: "center",
                                          color: sanitizeMemoText(settings.headerText) ? "#0f172a" : "#94a3b8",
                                          fontStyle: sanitizeMemoText(settings.headerText) ? "normal" : "italic",
                                        }}
                                        className="hover:bg-amber-500/10 focus:bg-amber-500/10 rounded px-1 -mx-1 transition-colors"
                                      >
                                        {sanitizeMemoText(settings.headerText) || "انقر هنا لكتابة عنوان الورقة بنفسك بحرية... ✍️"}
                                      </div>
                                    )}
                                    {settings.showSubHeader !== false && (
                                      <div
                                        contentEditable
                                        suppressContentEditableWarning
                                        onFocus={(e) => {
                                          if (e.currentTarget.textContent?.includes("انقر هنا لكتابة العنوان الفرعي")) {
                                            e.currentTarget.textContent = "";
                                          }
                                        }}
                                        onBlur={(e) => {
                                          const text = (e.currentTarget.textContent || "").trim();
                                          if (!text || text.includes("انقر هنا لكتابة العنوان الفرعي")) {
                                            setSettings((s) => ({ ...s, subHeaderText: "" }));
                                          } else {
                                            setSettings((s) => ({ ...s, subHeaderText: text }));
                                          }
                                        }}
                                        title="انقر هنا لتعديل العنوان الفرعي / المرحلة مباشرة على الورقة"
                                        style={{
                                          fontSize: "8pt",
                                          fontWeight: 600,
                                          marginTop: "0.8mm",
                                          color: sanitizeMemoText(settings.subHeaderText) ? "#475569" : "#94a3b8",
                                          lineHeight: 1.35,
                                          wordBreak: "normal",
                                          overflowWrap: "anywhere",
                                          cursor: "text",
                                          outline: "none",
                                          textAlign: "center",
                                        }}
                                        className="hover:bg-amber-500/10 focus:bg-amber-500/10 rounded px-1 -mx-1 transition-colors"
                                      >
                                        {sanitizeMemoText(settings.subHeaderText) || "انقر هنا لكتابة العنوان الفرعي / تفاصيل المذكرة"}
                                      </div>
                                    )}
                                    {settings.templateStyle === "sheet_classic" && settings.showDocTypeBadge !== false && (
                                      <div style={{ textAlign: "center", marginTop: "1.4mm" }}>
                                        <span
                                          style={{
                                            display: "inline-block",
                                            padding: "0.7mm 4mm",
                                            borderRadius: "999px",
                                            background: "#7f3f38",
                                            color: "#ffffff",
                                            fontSize: "7.6pt",
                                            fontWeight: 800,
                                          }}
                                        >
                                          {settings.showAnswers ? "نموذج إجابة المعلم" : badgeText}
                                        </span>
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            )}

                            {/* Continuation Header */}
                            {!isP1 && settings.continuationHeader === "minimal" && (
                              <div
                                style={{
                                  width: "100%",
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "space-between",
                                  paddingBottom: "1.2mm",
                                  marginBottom: "2.5mm",
                                  borderBottom: `1px solid ${theme.cardBorderColor}`,
                                  color: "#475569",
                                  boxSizing: "border-box",
                                }}
                              >
                                <span style={{ fontSize: "8pt", fontWeight: 700 }}>
                                  {sanitizeMemoText(settings.headerText)}
                                </span>
                                <span style={{ fontSize: "7.6pt", fontWeight: 700 }}>
                                  د. محمود المهدي • Dr / Elmahdy
                                </span>
                              </div>
                            )}

                            {/* Student Strip */}
                            {isP1 && settings.studentFields && (
                              <div style={{ flexShrink: 0, position: "relative", zIndex: 1 }} dangerouslySetInnerHTML={{ __html: studentStripHtml }} />
                            )}

                            {/* Exam Meta Bar (Duration, Questions, Total Score, Model Badge) */}
                            {isP1 && examMetaBarHtml && (
                              <div style={{ flexShrink: 0, position: "relative", zIndex: 1 }} dangerouslySetInnerHTML={{ __html: examMetaBarHtml }} />
                            )}

                            {/* Dedicated flex content zone — physically cannot overlap the footer */}
                            <div style={{ flex: "1 1 auto", minHeight: 0, overflow: "hidden", width: "100%", boxSizing: "border-box", position: "relative", zIndex: 1 }}>
                              {(() => {
                                const renderHoverControls = (item: PageCardItem) => (
                                  <>
                                    {typeof item.qIndex === "number" && (
                                      <div className="no-print opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity absolute top-0.5 left-0.5 z-10 inline-flex items-center gap-1">
                                        <button
                                          type="button"
                                          disabled={quickSwappingIndex === item.qIndex}
                                          onClick={() => void handleQuickSwapQuestion(item.qIndex!)}
                                          title="تبديل سريع بسؤال بديل من نفس الدرس/الوحدة"
                                          className="inline-flex items-center gap-0.5 rounded-md bg-amber-600 hover:bg-amber-700 text-white px-1.5 py-0.5 text-[10px] font-bold shadow cursor-pointer disabled:opacity-50"
                                        >
                                          <Shuffle className="h-3 w-3" />
                                          بدّل
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => void handleOpenSwapModal(item.qIndex!)}
                                          title="اختيار سؤال بديل من بنك الأسئلة (نفس الدرس أو الوحدة)"
                                          className="inline-flex items-center gap-0.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white px-1.5 py-0.5 text-[10px] font-bold shadow cursor-pointer"
                                        >
                                          <RefreshCw className="h-3 w-3" />
                                          من البنك
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            const targetIdx = item.qIndex!;
                                            const curQ = questions[targetIdx];
                                            if (!curQ) return;
                                            setEditingQuestion({
                                              index: targetIdx,
                                              data: {
                                                ...curQ,
                                                options: curQ.options ? [...curQ.options.map((o) => ({ ...o }))] : [],
                                              },
                                            });
                                          }}
                                          title="تعديل السؤال"
                                          className="inline-flex items-center gap-0.5 rounded-md bg-slate-700 hover:bg-slate-800 text-white px-1.5 py-0.5 text-[10px] font-bold shadow cursor-pointer"
                                        >
                                          <Edit3 className="h-3 w-3" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            const targetIdx = item.qIndex!;
                                            setQuestions((prev) =>
                                              prev.map((qItem, idx) =>
                                                idx === targetIdx ? { ...qItem, enabled: false } : qItem,
                                              ),
                                            );
                                            toast({ title: `تم حذف السؤال #${item.qNumber} من المذكرة` });
                                          }}
                                          title="حذف هذا السؤال من المذكرة"
                                          className="inline-flex items-center gap-0.5 rounded-md bg-rose-600 hover:bg-rose-700 text-white px-1.5 py-0.5 text-[10px] font-bold shadow cursor-pointer"
                                        >
                                          <Trash2 className="h-3 w-3" />
                                        </button>
                                      </div>
                                    )}
                                    {item.defMeta && (
                                      <div className="no-print opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity absolute top-0.5 left-0.5 z-10 inline-flex items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            const dm = item.defMeta!;
                                            const cur = (lessonDefinitionsMap[dm.lessonKey] || [])[dm.defIndex];
                                            if (!cur) return;
                                            setEditingSingleDef({
                                              lessonKey: dm.lessonKey,
                                              defIndex: dm.defIndex,
                                              term: cur.term || "",
                                              definition: cur.definition || "",
                                              translation: cur.translation || "",
                                            });
                                          }}
                                          className="inline-flex items-center gap-0.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white px-2 py-0.5 text-[10px] font-bold shadow cursor-pointer"
                                        >
                                          <Edit3 className="h-3 w-3" />
                                          تعديل
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            const dm = item.defMeta!;
                                            setLessonDefinitionsMap((prev) => ({
                                              ...prev,
                                              [dm.lessonKey]: (prev[dm.lessonKey] || []).filter((_, i) => i !== dm.defIndex),
                                            }));
                                            toast({ title: "تم حذف البند من المذكرة" });
                                          }}
                                          className="inline-flex items-center gap-0.5 rounded-md bg-rose-600 hover:bg-rose-700 text-white px-2 py-0.5 text-[10px] font-bold shadow cursor-pointer"
                                        >
                                          <Trash2 className="h-3 w-3" />
                                          حذف
                                        </button>
                                      </div>
                                    )}
                                  </>
                                );

                                if (pageData.rawHtml) {
                                  return <div dangerouslySetInnerHTML={{ __html: pageData.rawHtml }} />;
                                }
                                if (isTwoCol) {
                                  return (
                                    <div
                                      style={{
                                        display: "grid",
                                        gridTemplateColumns: "1fr 1fr",
                                        gap: "6mm",
                                        alignItems: "start",
                                        width: "100%",
                                        boxSizing: "border-box",
                                      }}
                                    >
                                      <div style={{ minWidth: 0 }}>
                                        {pageData.col1.map((item, itemIdx) => (
                                          <div key={itemIdx} className="group relative rounded hover:bg-blue-50/40 transition-colors">
                                            {renderHoverControls(item)}
                                            <div dangerouslySetInnerHTML={{ __html: item.html }} />
                                          </div>
                                        ))}
                                      </div>
                                      <div
                                        style={{
                                          minWidth: 0,
                                          borderInlineStart: pageData.col2.length > 0 ? "1px solid #e2e8f0" : undefined,
                                          paddingInlineStart: pageData.col2.length > 0 ? "3mm" : undefined,
                                        }}
                                      >
                                        {pageData.col2.map((item, itemIdx) => (
                                          <div key={itemIdx} className="group relative rounded hover:bg-blue-50/40 transition-colors">
                                            {renderHoverControls(item)}
                                            <div dangerouslySetInnerHTML={{ __html: item.html }} />
                                          </div>
                                        ))}
                                      </div>
                                    </div>
                                  );
                                }
                                return (
                                  <div style={{ width: "100%", boxSizing: "border-box" }}>
                                    {pageData.col1.map((item, itemIdx) => (
                                      <div
                                        key={itemIdx}
                                        className="group relative rounded hover:bg-blue-50/40 transition-colors"
                                        style={{ width: "100%", boxSizing: "border-box" }}
                                      >
                                        {renderHoverControls(item)}
                                        <div
                                          dangerouslySetInnerHTML={{ __html: item.html }}
                                          style={{ width: "100%", boxSizing: "border-box" }}
                                        />
                                      </div>
                                    ))}
                                  </div>
                                );
                              })()}

                              {pageData.trailerHtml && (
                                <div dangerouslySetInnerHTML={{ __html: pageData.trailerHtml }} />
                              )}
                            </div>

                            {/* Page Footer (dedicated flex slot — never overlapped by content) */}
                            {settings.showFooter !== false && (
                              <div
                                style={{
                                  flexShrink: 0,
                                  marginTop: "2mm",
                                  display: "flex",
                                  justifyContent: settings.numPosition === "center" ? "center" : "space-between",
                                  alignItems: "center",
                                  fontSize: "7.5pt",
                                  fontWeight: 600,
                                  color: "#64748b",
                                  borderTop: "1px solid #e2e8f0",
                                  paddingTop: "1.2mm",
                                  backgroundColor: "#ffffff",
                                }}
                              >
                                {settings.numPosition === "right" ? (
                                  <>
                                    <span style={{ color: theme.accentColor, fontWeight: 700 }}>
                                      {settings.showPageNumbers !== false ? pageNumLabel : ""}
                                    </span>
                                    <span>
                                      {sanitizeMemoText(
                                        settings.footerText || "د. محمود المهدي | الحاسب الآلي والذكاء الاصطناعي",
                                      )}
                                    </span>
                                  </>
                                ) : settings.numPosition === "center" ? (
                                  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "0.4mm" }}>
                                    <span>
                                      {sanitizeMemoText(
                                        settings.footerText || "د. محمود المهدي | الحاسب الآلي والذكاء الاصطناعي",
                                      )}
                                    </span>
                                    {settings.showPageNumbers !== false && (
                                      <span style={{ color: theme.accentColor, fontWeight: 700 }}>{pageNumLabel}</span>
                                    )}
                                  </div>
                                ) : (
                                  <>
                                    <span style={{ display: "inline-flex", alignItems: "center" }}>
                                      {settings.showQrCode && qrDataUrl && !settings.showCoverPage && (
                                        <img
                                          src={qrDataUrl}
                                          alt="QR"
                                          style={{ width: "7.5mm", height: "7.5mm", marginInlineEnd: "1.5mm", borderRadius: "0.8mm" }}
                                        />
                                      )}
                                      {sanitizeMemoText(
                                        settings.footerText || "د. محمود المهدي | الحاسب الآلي والذكاء الاصطناعي",
                                      )}
                                    </span>
                                    <span style={{ color: theme.accentColor, fontWeight: 700 }}>
                                      {settings.showPageNumbers !== false ? pageNumLabel : ""}
                                    </span>
                                  </>
                                )}
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </main>
      </div>

      {/* MODAL: Question Editor */}
      {editingQuestion && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-card text-foreground rounded-2xl max-w-xl w-full p-5 shadow-2xl border border-border space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <h3 className="text-sm font-black flex items-center gap-2">
                <Edit3 className="h-4 w-4 text-primary" />
                <span>تعديل السؤال #{editingQuestion.index + 1}</span>
              </h3>
              <button
                type="button"
                onClick={() => setEditingQuestion(null)}
                className="p-1 rounded-lg text-muted-foreground hover:bg-muted cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold mb-1">نوع السؤال:</label>
                <select
                  value={editingQuestion.data.type}
                  onChange={(e) =>
                    setEditingQuestion({
                      ...editingQuestion,
                      data: { ...editingQuestion.data, type: e.target.value as any },
                    })
                  }
                  className="w-full h-8 px-2 rounded-lg border border-border bg-background text-xs font-bold cursor-pointer"
                >
                  <option value="MCQ">اختيار من متعدد (MCQ)</option>
                  <option value="TRUE_FALSE">صواب أم خطأ (True/False)</option>
                  <option value="ESSAY">سؤال مقالي (Essay)</option>
                  <option value="DEFINITION">تعريف ومصطلح</option>
                  <option value="TEXT">ملاحظة / نص حر</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">نص السؤال / المطلوب:</label>
                <textarea
                  rows={3}
                  value={editingQuestion.data.statement}
                  onChange={(e) =>
                    setEditingQuestion({
                      ...editingQuestion,
                      data: { ...editingQuestion.data, statement: e.target.value },
                    })
                  }
                  className="w-full p-2.5 rounded-lg border border-border bg-background text-xs font-bold focus:outline-none"
                />
              </div>

              {/* Options for MCQ */}
              {editingQuestion.data.type === "MCQ" && (
                <div className="space-y-2">
                  <label className="block text-xs font-bold">خيارات الإجابة:</label>
                  {(editingQuestion.data.options || []).map((opt, optIdx) => (
                    <div key={optIdx} className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-muted-foreground w-6 text-center">
                        {ARABIC_LETTERS[optIdx] ?? optIdx + 1}
                      </span>
                      <input
                        type="text"
                        value={opt.text}
                        onChange={(e) => {
                          const nextOpts = [...(editingQuestion.data.options || [])];
                          nextOpts[optIdx] = { ...opt, text: e.target.value };
                          setEditingQuestion({
                            ...editingQuestion,
                            data: { ...editingQuestion.data, options: nextOpts },
                          });
                        }}
                        className="flex-1 h-8 px-2 rounded border border-border bg-background text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const nextOpts = (editingQuestion.data.options || []).filter(
                            (_, i) => i !== optIdx,
                          );
                          setEditingQuestion({
                            ...editingQuestion,
                            data: { ...editingQuestion.data, options: nextOpts },
                          });
                        }}
                        className="p-1 text-rose-500 hover:bg-rose-50 rounded cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      const nextOpts = [
                        ...(editingQuestion.data.options || []),
                        { text: "", isCorrect: false, id: Date.now() },
                      ];
                      setEditingQuestion({
                        ...editingQuestion,
                        data: { ...editingQuestion.data, options: nextOpts },
                      });
                    }}
                    className="text-xs font-bold text-primary hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="h-3 w-3" />
                    <span>إضافة خيار إضافي</span>
                  </button>
                </div>
              )}

              {editingQuestion.data.type === "ESSAY" && (
                <div>
                  <label className="block text-xs font-bold mb-1">
                    عدد أسطر مساحة إجابة الطالب لهذا السؤال:
                  </label>
                  <select
                    value={editingQuestion.data.customEssayLines ?? ""}
                    onChange={(e) =>
                      setEditingQuestion({
                        ...editingQuestion,
                        data: {
                          ...editingQuestion.data,
                          customEssayLines: e.target.value ? Number(e.target.value) : undefined,
                        },
                      })
                    }
                    className="w-full h-8 px-2 rounded-lg border border-border bg-background text-xs font-bold"
                  >
                    <option value="">افتراضي الورقة ({settings.essayLines ?? 4} أسطر)</option>
                    <option value="2">سطرين</option>
                    <option value="3">3 أسطر</option>
                    <option value="4">4 أسطر</option>
                    <option value="5">5 أسطر</option>
                    <option value="6">6 أسطر</option>
                    <option value="8">8 أسطر (مساحة كبيرة)</option>
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold mb-1">
                  {editingQuestion.data.type === "ESSAY"
                    ? "الإجابة النموذجية المقالية:"
                    : "الإجابة الصحيحة:"}
                </label>
                <textarea
                  rows={2}
                  value={editingQuestion.data.answer}
                  onChange={(e) =>
                    setEditingQuestion({
                      ...editingQuestion,
                      data: { ...editingQuestion.data, answer: e.target.value },
                    })
                  }
                  className="w-full p-2 rounded-lg border border-border bg-background text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">التفسير والتعليل العلمي:</label>
                <textarea
                  rows={2}
                  value={editingQuestion.data.explanation}
                  onChange={(e) =>
                    setEditingQuestion({
                      ...editingQuestion,
                      data: { ...editingQuestion.data, explanation: e.target.value },
                    })
                  }
                  className="w-full p-2 rounded-lg border border-border bg-background text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">الترجمة الإنجليزية (إن وجدت):</label>
                <input
                  type="text"
                  value={editingQuestion.data.translation}
                  onChange={(e) =>
                    setEditingQuestion({
                      ...editingQuestion,
                      data: { ...editingQuestion.data, translation: e.target.value },
                    })
                  }
                  className="w-full h-8 px-2 rounded-lg border border-border bg-background text-xs font-sans"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setEditingQuestion(null)}
                className="cursor-pointer"
              >
                إلغاء
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  const idx = editingQuestion.index;
                  const editedKey = normalizeQuestionKey(editingQuestion.data.statement);
                  if (!editedKey) {
                    toast({ variant: "destructive", title: "نص السؤال مطلوب" });
                    return;
                  }
                  if (
                    questions.some(
                      (x, i) => i !== idx && x.enabled && normalizeQuestionKey(x.statement) === editedKey,
                    )
                  ) {
                    toast({
                      variant: "destructive",
                      title: "هذا السؤال مكرر وموجود بالفعل في الورقة!",
                      description: "عدّل صياغة السؤال أو احذف النسخة المكررة لمنع التكرار.",
                    });
                    return;
                  }
                  setQuestions((prev) => {
                    const next = [...prev];
                    next[idx] = { ...editingQuestion.data };
                    return next;
                  });
                  setEditingQuestion(null);
                  toast({ title: "تم حفظ تعديلات السؤال بنجاح ✓" });
                }}
                className="cursor-pointer"
              >
                حفظ التعديلات
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Add New Custom Question */}
      {showAddQuestionModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-card text-foreground rounded-2xl max-w-lg w-full p-5 shadow-2xl border border-border space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <h3 className="text-sm font-black flex items-center gap-2">
                <Plus className="h-4 w-4 text-primary" />
                <span>إضافة سؤال جديد للمذكرة</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowAddQuestionModal(false)}
                className="p-1 rounded text-muted-foreground hover:bg-muted cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.target as any;
                const qType = form.qtype.value as any;
                const statement = form.statement.value.trim();
                const answer = form.answer.value.trim();
                const explanation = form.explanation.value.trim();

                let options: any[] = [];
                if (qType === "MCQ") {
                  options = [
                    { text: form.opt1?.value?.trim() || "", isCorrect: true },
                    { text: form.opt2?.value?.trim() || "", isCorrect: false },
                    { text: form.opt3?.value?.trim() || "", isCorrect: false },
                    { text: form.opt4?.value?.trim() || "", isCorrect: false },
                  ].filter((o) => o.text);
                } else if (qType === "TRUE_FALSE") {
                  options = [
                    { text: "صواب", isCorrect: answer.includes("صواب") },
                    { text: "خطأ", isCorrect: answer.includes("خطأ") },
                  ];
                }

                const newQ: NormalizedQuestion = {
                  id: `custom-${Date.now()}`,
                  type: qType,
                  statement,
                  options,
                  answer: answer || (options[0]?.text ?? ""),
                  explanation,
                  translation: "",
                  enabled: true,
                };

                const newKey = normalizeQuestionKey(statement);
                if (
                  newKey &&
                  questions.some((x) => x.enabled && normalizeQuestionKey(x.statement) === newKey)
                ) {
                  toast({
                    variant: "destructive",
                    title: "هذا السؤال موجود بالفعل في الورقة!",
                    description: "اكتب سؤالاً مختلفاً لمنع التكرار.",
                  });
                  return;
                }

                setQuestions((prev) => [...prev, newQ]);
                setShowAddQuestionModal(false);
                toast({ title: "تمت إضافة السؤال بنجاح ✓" });
              }}
              className="space-y-3"
            >
              <div>
                <label className="block text-xs font-bold mb-1">نوع السؤال:</label>
                <select
                  name="qtype"
                  defaultValue="MCQ"
                  className="w-full h-8 px-2 rounded-lg border border-border bg-background text-xs font-bold cursor-pointer"
                >
                  <option value="MCQ">اختيار من متعدد (MCQ)</option>
                  <option value="TRUE_FALSE">صواب أم خطأ (True/False)</option>
                  <option value="ESSAY">سؤال مقالي (Essay ✍️)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">نص السؤال *:</label>
                <textarea
                  name="statement"
                  required
                  rows={3}
                  className="w-full p-2 rounded-lg border border-border bg-background text-xs font-bold focus:outline-none"
                  placeholder="اكتب صيغة السؤال هنا..."
                />
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">خيارات الاختيار من متعدد (إن وجد):</label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    name="opt1"
                    placeholder="الخيار الصحيح (أ)"
                    className="h-8 px-2 rounded border border-border bg-background text-xs"
                  />
                  <input
                    type="text"
                    name="opt2"
                    placeholder="الخيار الثاني (ب)"
                    className="h-8 px-2 rounded border border-border bg-background text-xs"
                  />
                  <input
                    type="text"
                    name="opt3"
                    placeholder="الخيار الثالث (ج)"
                    className="h-8 px-2 rounded border border-border bg-background text-xs"
                  />
                  <input
                    type="text"
                    name="opt4"
                    placeholder="الخيار الرابع (د)"
                    className="h-8 px-2 rounded border border-border bg-background text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">الإجابة النموذجية:</label>
                <input
                  type="text"
                  name="answer"
                  placeholder="نص الإجابة النموذجية..."
                  className="w-full h-8 px-2 rounded border border-border bg-background text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">التفسير أو التعليل العلمي:</label>
                <textarea
                  name="explanation"
                  rows={2}
                  placeholder="سبب صحة الإجابة..."
                  className="w-full p-2 rounded border border-border bg-background text-xs"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowAddQuestionModal(false)}
                  className="cursor-pointer"
                >
                  إلغاء
                </Button>
                <Button type="submit" size="sm" className="bg-primary text-white cursor-pointer">
                  إضافة السؤال للمستند
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Swap OR Append Question From Question Bank (Same Lesson / Unit / Selected Lessons) */}
      {swappingQuestionIndex !== null && (swapModalMode === "append" || Boolean(questions[swappingQuestionIndex])) && (() => {
        const isAppendMode = swapModalMode === "append";
        const curSwapQ = isAppendMode ? null : questions[swappingQuestionIndex];
        const activeStatementsSet = new Set(
          questions
            .filter((x, i) => x.enabled && (isAppendMode || i !== swappingQuestionIndex))
            .map((x) => normalizeQuestionKey(x.statement)),
        );
        const curStmtKey = curSwapQ ? normalizeQuestionKey(curSwapQ.statement) : "";
        const searchNeedle = swapSearch.trim().toLowerCase();
        const filteredCandidates = swapCandidates.filter((c) => {
          const stmt = normalizeQuestionKey(c.statement);
          if (!stmt || stmt === curStmtKey || activeStatementsSet.has(stmt)) return false;
          if (!searchNeedle) return true;
          const optsText = (c.options || []).map((o) => o.text).join(" ").toLowerCase();
          return (
            stmt.includes(searchNeedle) ||
            optsText.includes(searchNeedle) ||
            (c.answer || "").toLowerCase().includes(searchNeedle) ||
            (c.lesson || "").toLowerCase().includes(searchNeedle)
          );
        });

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4" dir="rtl">
            <div className="w-full max-w-2xl rounded-2xl border border-border bg-card shadow-2xl flex flex-col max-h-[88vh] overflow-hidden">
              <div className="flex items-center justify-between px-5 py-3.5 border-b border-border bg-muted/30">
                <div>
                  <h3 className="text-sm font-black text-foreground flex items-center gap-1.5">
                    {isAppendMode ? (
                      <>
                        <Plus className="h-4 w-4 text-emerald-600" />
                        إضافة أسئلة من بنك الأسئلة إلى النموذج
                      </>
                    ) : (
                      <>
                        <RefreshCw className="h-4 w-4 text-primary" />
                        تغيير السؤال #{swappingQuestionIndex + 1} من بنك الأسئلة
                      </>
                    )}
                  </h3>
                  <p className="text-[11px] text-muted-foreground mt-0.5 truncate max-w-md">
                    {isAppendMode
                      ? `يتم إخفاء الأسئلة الموجودة بالفعل في النموذج (${activeStatementsSet.size} سؤال)`
                      : curSwapQ?.lesson || curSwapQ?.unit || "بنك الأسئلة"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSwappingQuestionIndex(null)}
                  className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="p-4 space-y-3 border-b border-border bg-background/60">
                {/* Current question preview (only in replace mode) */}
                {!isAppendMode && curSwapQ && (
                  <div className="rounded-xl border border-border bg-muted/35 p-2.5 space-y-1">
                    <span className="text-[10px] font-black text-muted-foreground">السؤال الحالي في الورقة:</span>
                    <p className="text-xs font-bold text-foreground line-clamp-2" dir="auto" style={{ unicodeBidi: "plaintext" }}>
                      {curSwapQ.statement}
                    </p>
                  </div>
                )}

                {/* Scope & Type filters */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1 flex-wrap">
                    {(
                      [
                        { id: "lesson", label: "نفس الدرس" },
                        { id: "unit", label: "نفس الوحدة" },
                        { id: "selected_lessons", label: "كل دروس المذكرة" },
                      ] as const
                    ).map((sc) => (
                      <button
                        key={sc.id}
                        type="button"
                        onClick={() => void handleChangeSwapFilters(sc.id, swapTypeFilter)}
                        className={`h-7 px-2.5 rounded-lg text-[11px] font-extrabold border transition cursor-pointer ${swapScope === sc.id
                            ? "bg-primary text-primary-foreground border-primary"
                            : "bg-card text-muted-foreground border-border hover:text-foreground"
                          }`}
                      >
                        {sc.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <select
                      value={swapTypeFilter}
                      onChange={(e) => void handleChangeSwapFilters(swapScope, e.target.value as any)}
                      className="h-7 px-2 rounded-lg border border-border bg-background text-[11px] font-bold cursor-pointer"
                    >
                      {!isAppendMode && curSwapQ && (
                        <option value="SAME">
                          نفس النوع ({curSwapQ.type === "MCQ" ? "اختياري" : curSwapQ.type === "TRUE_FALSE" ? "صواب/خطأ" : "مقالي"})
                        </option>
                      )}
                      <option value="ALL">كل الأنواع</option>
                      <option value="MCQ">اختيار من متعدد</option>
                      <option value="TRUE_FALSE">صواب وخطأ</option>
                      <option value="ESSAY">مقالي</option>
                    </select>
                    {!isAppendMode && (
                      <button
                        type="button"
                        disabled={quickSwappingIndex === swappingQuestionIndex}
                        onClick={() => {
                          const targetI = swappingQuestionIndex;
                          setSwappingQuestionIndex(null);
                          void handleQuickSwapQuestion(targetI);
                        }}
                        className="h-7 px-2.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-black inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Shuffle className="h-3 w-3" />
                        اختيار عشوائي
                      </button>
                    )}
                  </div>
                </div>

                {/* Search box */}
                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-muted-foreground absolute right-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={swapSearch}
                    onChange={(e) => setSwapSearch(e.target.value)}
                    placeholder="ابحث داخل بنك الأسئلة عن سؤال معين..."
                    className="w-full h-8 pr-8 pl-3 rounded-lg border border-border bg-background text-xs focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
                {loadingSwapCandidates ? (
                  <div className="py-10 flex flex-col items-center justify-center gap-2 text-muted-foreground">
                    <Loader2 className="h-5 w-5 animate-spin text-primary" />
                    <span className="text-xs font-bold">جارٍ جلب أسئلة البنك المتاحة...</span>
                  </div>
                ) : filteredCandidates.length === 0 ? (
                  <div className="py-10 text-center space-y-1.5">
                    <p className="text-xs font-black text-foreground">لا توجد أسئلة مطابقة في هذا النطاق</p>
                    <p className="text-[11px] text-muted-foreground">
                      جرّب التبديل إلى «نفس الوحدة» أو «كل دروس المذكرة» أو تغيير فلتر النوع.
                    </p>
                  </div>
                ) : (
                  filteredCandidates.map((cand, cIdx) => {
                    const alreadyInPaper = activeStatementsSet.has(cand.statement.trim().toLowerCase());
                    return (
                      <div
                        key={cand.id || cIdx}
                        className={`rounded-xl border p-3 space-y-2 transition ${alreadyInPaper
                            ? "border-amber-300/70 bg-amber-50/30 dark:bg-amber-500/5 opacity-75"
                            : "border-border bg-card hover:border-primary/50"
                          }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className={`text-[10px] font-black px-1.5 py-0.5 rounded ${cand.type === "MCQ"
                                  ? "bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200"
                                  : cand.type === "TRUE_FALSE"
                                    ? "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200"
                                    : "bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-200"
                                }`}
                            >
                              {cand.type === "MCQ" ? "اختياري" : cand.type === "TRUE_FALSE" ? "صواب/خطأ" : "مقالي"}
                            </span>
                            {cand.lesson && (
                              <span className="text-[10px] font-bold text-muted-foreground">{cand.lesson}</span>
                            )}
                            {alreadyInPaper && (
                              <span className="text-[10px] font-black text-amber-700 dark:text-amber-300 bg-amber-100 dark:bg-amber-500/20 px-1.5 py-0.5 rounded">
                                موجود في الورقة حالياً
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleAppendQuestionToPaper(cand)}
                              className="h-7 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black cursor-pointer"
                              title="إضافة السؤال لنهاية النموذج بدون حذف أي سؤال"
                            >
                              + إضافة للنموذج
                            </button>
                            {!isAppendMode && (
                              <button
                                type="button"
                                onClick={() => handleApplySwapReplacement(cand)}
                                className="h-7 px-3 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground text-[11px] font-black cursor-pointer"
                              >
                                استبدال بهذا ✓
                              </button>
                            )}
                          </div>
                        </div>

                        <p className="text-xs font-bold text-foreground leading-relaxed" dir="auto" style={{ unicodeBidi: "plaintext" }}>
                          {cand.statement}
                        </p>

                        {cand.options && cand.options.length > 0 && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[11px] text-muted-foreground">
                            {cand.options.map((o, oi) => (
                              <div
                                key={oi}
                                dir="auto"
                                style={{ unicodeBidi: "plaintext" }}
                                className={`px-2 py-0.5 rounded border ${o.isCorrect
                                    ? "border-emerald-300 bg-emerald-50/70 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-200 font-bold"
                                    : "border-border/50 bg-muted/20"
                                  }`}
                              >
                                {o.text}
                              </div>
                            ))}
                          </div>
                        )}
                        {cand.type === "ESSAY" && cand.answer && (
                          <p className="text-[11px] text-emerald-700 dark:text-emerald-300 line-clamp-2">
                            <strong>الإجابة:</strong> {cand.answer}
                          </p>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Inline Definition Quick-Edit Modal */}
      {editingSingleDef && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" dir="rtl">
          <div className="w-full max-w-lg rounded-2xl border border-border bg-card p-5 shadow-2xl space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-foreground">تعديل التعريف مباشرة</h3>
              <button
                type="button"
                onClick={() => setEditingSingleDef(null)}
                className="text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2">
              <div>
                <label className="text-xs font-bold block mb-1">المصطلح / الاسم:</label>
                <input
                  type="text"
                  value={editingSingleDef.term}
                  onChange={(e) => setEditingSingleDef((prev) => (prev ? { ...prev, term: e.target.value } : null))}
                  className="w-full h-9 px-3 rounded-lg border border-border bg-background text-xs font-bold"
                />
              </div>
              <div>
                <label className="text-xs font-bold block mb-1">نص التعريف:</label>
                <textarea
                  rows={4}
                  value={editingSingleDef.definition}
                  onChange={(e) => setEditingSingleDef((prev) => (prev ? { ...prev, definition: e.target.value } : null))}
                  className="w-full p-2.5 rounded-lg border border-border bg-background text-xs leading-relaxed"
                />
              </div>
              <div>
                <label className="text-xs font-bold block mb-1">الترجمة العربية (اختياري):</label>
                <textarea
                  rows={2}
                  value={editingSingleDef.translation}
                  onChange={(e) => setEditingSingleDef((prev) => (prev ? { ...prev, translation: e.target.value } : null))}
                  className="w-full p-2.5 rounded-lg border border-border bg-background text-xs leading-relaxed"
                />
              </div>
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-border">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  const target = editingSingleDef;
                  setLessonDefinitionsMap((prev) => ({
                    ...prev,
                    [target.lessonKey]: (prev[target.lessonKey] || []).filter((_, i) => i !== target.defIndex),
                  }));
                  setEditingSingleDef(null);
                  toast({ title: "تم حذف التعريف من المذكرة" });
                }}
                className="text-rose-600 border-rose-500/30 hover:bg-rose-500/10 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5 ml-1" />
                حذف التعريف
              </Button>
              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setEditingSingleDef(null)} className="cursor-pointer">
                  إلغاء
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    const target = editingSingleDef;
                    setLessonDefinitionsMap((prev) => ({
                      ...prev,
                      [target.lessonKey]: (prev[target.lessonKey] || []).map((d, i) =>
                        i === target.defIndex
                          ? {
                            term: target.term.trim(),
                            definition: target.definition.trim(),
                            translation: target.translation.trim() || undefined,
                          }
                          : d,
                      ),
                    }));
                    setEditingSingleDef(null);
                    toast({ title: "تم حفظ تعديل التعريف ✅" });
                  }}
                  className="bg-primary text-white cursor-pointer"
                >
                  حفظ التعديل
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Custom Styles */}
      <style>{`
        @media print {
          body * {
            visibility: hidden;
          }
          .no-print {
            display: none !important;
          }
        }
      `}</style>
    </div>
  );
};
