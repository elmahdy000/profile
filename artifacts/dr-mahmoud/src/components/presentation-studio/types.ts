export type SlideLayoutFamily =
  | "cover"
  | "section_divider"
  | "definition"
  | "concept_explanation"
  | "concept_diagram"
  | "comparison"
  | "timeline"
  | "process"
  | "workflow"
  | "architecture"
  | "network_diagram"
  | "layered_architecture"
  | "hierarchy"
  | "mind_map"
  | "cause_effect"
  | "before_after"
  | "pros_cons"
  | "statistics"
  | "data_dashboard"
  | "case_study"
  | "code_explanation"
  | "algorithm_visualization"
  | "mcq_question"
  | "tf_question"
  | "essay_question"
  | "answer_reveal"
  | "summary"
  | "common_mistakes"
  | "references"
  | "blank_teaching";

export type DesignDirection =
  | "modern_educational"
  | "modern_minimalist"
  | "editorial"
  | "academic"
  | "professional_corporate"
  | "scientific"
  | "educational_infographic"
  | "swiss_typography"
  | "technical_documentation"
  | "premium_consulting"
  | "modern_technology"
  | "notebook_educational"
  | "cinematic"
  | "creative_storytelling"
  | "data_driven"
  | "interactive_whiteboard";

export type ContentMode = "strict" | "enhanced" | "research";

export interface SlideItem {
  title: string;
  body: string;
  tag?: string;
  icon?: string;
  metric?: string;
  isAddedEnhancement?: boolean;
}

export interface PresentationSlide {
  id: string;
  layout: SlideLayoutFamily;
  layoutVariant?: number;
  direction?: "rtl" | "ltr";
  eyebrow?: string;
  title: string;
  subtitle?: string;
  body?: string;
  takeaway?: string;
  sourceRef?: string;
  speakerNotes?: string;
  isAddedEnhancement?: boolean;
  bullets?: string[];
  items?: SlideItem[];
  leftColumn?: { title: string; subtitle?: string; points: string[] };
  rightColumn?: { title: string; subtitle?: string; points: string[] };
  diagramNodes?: Array<{ id: string; label: string; sublabel?: string; group?: string; layer?: number }>;
  diagramEdges?: Array<{ from: string; to: string; label?: string }>;
  codeBlock?: { language: string; code: string; steps: string[] };
  chartData?: {
    type: "bar" | "line" | "pie";
    unit?: string;
    series: Array<{ label: string; value: number; color?: string }>;
  };
  algorithmSteps?: Array<{ line: number; state: string; note: string }>;
  questionData?: {
    questionId?: number;
    questionType: "mcq" | "true_false" | "essay";
    prompt: string;
    options?: string[];
    correctIndex?: number;
    correctAnswer?: string;
    modelAnswer?: string;
    explanation?: string;
    difficulty?: string;
    points?: number;
    concept?: string;
    timerSeconds?: number;
  };
  imageUrl?: string;
}

export interface BrandTokens {
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  successColor: string;
  warningColor: string;
  dangerColor: string;
  surfaceColor: string;
  cardColor: string;
  textColor: string;
  mutedTextColor: string;
  footerBgColor: string;
  headingWeight: "700" | "800" | "900";
  borderRadius: "sharp" | "soft" | "rounded" | "pill";
  shadowStyle: "none" | "subtle" | "elevated";
  backgroundPattern: "clean" | "grid" | "dots" | "gradient" | "paper";
  headerStyle: "ribbon" | "minimal" | "editorial" | "bold_bar";
  logoPlacement: "top-right" | "top-left" | "bottom-left" | "none";
  logoDataUrl?: string;
  showPageNumbers: boolean;
  fontFamilyHint?: string;
  alignment: "right" | "left" | "center";
  notes?: string;
}

export interface BrandKitRecord {
  id: number;
  name: string;
  locked: boolean;
  tokens: BrandTokens;
  source_reference_name?: string | null;
  created_at: string;
}

export interface OutlineItem {
  id: string;
  title: string;
  layout: SlideLayoutFamily;
  summary: string;
  sourceRef?: string;
  questionType?: "mcq" | "true_false" | "essay";
}

export interface GenerationConfig {
  purpose: string;
  audience: string;
  educationalLevel: string;
  language: "ar" | "en" | "bilingual";
  slideCount: "auto" | number;
  detailLevel: "concise" | "balanced" | "detailed";
  durationMinutes: number;
  designDirection: DesignDirection;
  brandKitId?: number | null;
  aspectRatio: "16:9" | "4:3";
  animationLevel: "none" | "subtle" | "dynamic";
  includeDiagrams: boolean;
  includeSpeakerNotes: boolean;
  contentMode: ContentMode;
  includeExplanation: boolean;
  includeDefinitions: boolean;
  includeMcq: boolean;
  includeTrueFalse: boolean;
  includeEssay: boolean;
  maxQuestions: number;
  mcqLimit?: number;
  tfLimit?: number;
  essayLimit?: number;
  includeAllMcq?: boolean;
  includeAllTf?: boolean;
  includeAllEssay?: boolean;
  selectedQuestionKeys?: string[];
  questionSource?: "all" | "assessments_only" | "bank_only";
  assessmentCategory?: "all" | "classwork" | "homework" | "weekly_assessment";
  assessmentModel?: "all" | "A" | "B" | "C";
  questionTimerSeconds: number;
  generateImages?: boolean;
  enableWebResearch?: boolean;
}

export interface PresentationDeckRecord {
  id: number;
  title: string;
  subtitle?: string | null;
  stage?: string | null;
  unit?: string | null;
  lesson?: string | null;
  source_mode: ContentMode;
  design_style: DesignDirection;
  brand_kit_id?: number | null;
  aspect_ratio: "16:9" | "4:3";
  language: "ar" | "en" | "bilingual";
  config?: GenerationConfig;
  outline?: OutlineItem[];
  slides: PresentationSlide[];
  source_refs?: string[];
  metadata?: Record<string, any>;
  slides_count?: number;
  created_by?: string | null;
  created_at: string;
  updated_at: string;
}

export type InkTool =
  | "cursor"
  | "pen"
  | "highlighter"
  | "eraser"
  | "laser"
  | "text"
  | "line"
  | "arrow"
  | "circle"
  | "rectangle";

export interface VectorStroke {
  id: string;
  tool: Exclude<InkTool, "cursor" | "eraser" | "laser">;
  color: string;
  width: number;
  opacity: number;
  points: Array<{ x: number; y: number; p?: number }>;
  text?: string;
  timestamp: number;
}

export const LAYOUT_FAMILY_LABELS: Record<SlideLayoutFamily, string> = {
  cover: "غلاف المحاضرة",
  section_divider: "فاصل قسم",
  definition: "شريحة تعريفية",
  concept_explanation: "شرح مفهوم",
  concept_diagram: "مخطط مفهومي",
  comparison: "شريحة مقارنة",
  timeline: "خط زمني",
  process: "مراحل وسير عمل",
  workflow: "مسار عمل تفاعلي",
  architecture: "شريحة معمارية",
  network_diagram: "مخطط شبكة",
  layered_architecture: "معمارية طبقات",
  hierarchy: "هيكل هرمي",
  mind_map: "خريطة مفاهيم",
  cause_effect: "سبب ونتيجة",
  before_after: "قبل وبعد",
  pros_cons: "مميزات وعيوب",
  statistics: "إحصائيات وأرقام",
  data_dashboard: "لوحة رسوم بيانية",
  case_study: "مثال واقعي",
  code_explanation: "شرح كود برمجي",
  algorithm_visualization: "تتبع خوارزمية خطوة بخطوة",
  mcq_question: "سؤال اختياري (MCQ)",
  tf_question: "سؤال صواب وخطأ",
  essay_question: "سؤال مقالي",
  answer_reveal: "الإجابة النموذجية",
  summary: "ملخص المحاضرة",
  common_mistakes: "فخاخ وأخطاء شائعة",
  references: "المصادر والمراجع",
  blank_teaching: "سبورة فارغة",
};
