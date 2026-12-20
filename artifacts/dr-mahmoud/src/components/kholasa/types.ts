export interface KholasaKeyConcept {
  title: string;
  description: string;
  translation?: string;
  tag?: string;
}

export interface KholasaDefinition {
  term: string;
  meaning?: string;
  definition?: string;
  translation?: string;
  example?: string;
}

export interface KholasaFormula {
  title: string;
  formula: string;
  note?: string;
}

export interface KholasaComparison {
  title: string;
  headers?: string[];
  rows?: string[][];
  points?: Array<{ label: string; a: string; b: string }>;
}

export interface KholasaExamTip {
  title?: string;
  tip: string;
}

export interface KholasaCommonMistake {
  mistake: string;
  correction: string;
  why?: string;
}

export interface GuidedQuickCheck {
  question: string;
  hint?: string;
  options: Array<{ text: string; correct: boolean }>;
  feedbackOk: string;
  feedbackNo: string;
  isEnglish?: boolean;
}

export interface GuidedStationCard {
  title: string;
  badge?: string;
  textbook?: string;
  body: string;
  points?: string[];
  tone?: "primary" | "success" | "warning" | "error" | "neutral";
}

export interface GuidedStation {
  id: string;
  tabLabel: string;
  badge: string;
  title: string;
  titleIsEnglish?: boolean;
  imageUrl?: string;
  imageCaption?: string;
  intro?: string;
  textbookQuote?: { label?: string; text: string; dir?: "ltr" | "rtl" };
  colloquialNote?: string;
  cards?: GuidedStationCard[];
  table?: {
    headers: string[];
    rows: string[][];
    ltrColumns?: number[];
  };
  callout?: {
    title: string;
    body: string;
    tone?: "primary" | "warning" | "success";
  };
  quickCheck?: GuidedQuickCheck;
}

export interface GuidedGlossaryEntry {
  term: string;
  meaning: string;
  tip?: string;
  example?: string;
}

export interface GuidedGlossaryData {
  terms: GuidedGlossaryEntry[];
  verbs?: GuidedGlossaryEntry[];
  templates?: Array<{ title: string; text: string; isEnglish?: boolean }>;
}

export interface GuidedLessonExplanation {
  version: 1;
  track: "languages" | "arabic";
  lessonTitle: string;
  lessonSubtitle: string;
  readingMinutes?: number;
  stations: GuidedStation[];
  cheatSheet?: Array<{ cue: string; answer: string }>;
  examTraps?: Array<{ title: string; detail: string }>;
  glossary?: GuidedGlossaryData;
}

export interface KholasaSummaryData {
  explanation?: string;
  explanationText?: string;
  guidedExplanation?: GuidedLessonExplanation;
  keyConcepts?: KholasaKeyConcept[];
  definitions?: KholasaDefinition[];
  formulas?: KholasaFormula[];
  comparisons?: KholasaComparison[];
  examTips?: KholasaExamTip[];
  commonMistakes?: KholasaCommonMistake[];
  checklist?: Array<{ id?: string; text: string } | string>;
}

export interface KholasaStructuredSection {
  id: string;
  title: string;
  order: number;
  body: string;
  codeExample?: string;
  keyTakeaway?: string;
}

export interface KholasaFlashcard {
  id: string;
  front: string;
  back: string;
  translation?: string;
  tag?: string;
}

export interface KholasaMaterial {
  id: number;
  videoId: number | null;
  courseId: number | null;
  stage: string;
  stages: string[];
  unit: string;
  lesson: string;
  lessonOrder: number;
  durationMinutes: number;
  objectives: string[];
  explanation?: string;
  summaryData: KholasaSummaryData;
  mindmapTitle: string | null;
  mindmapImages: string[];
  structuredSections: KholasaStructuredSection[];
  flashcards: KholasaFlashcard[];
  audioUrl: string | null;
  pdfUrl: string | null;
  isPublished: boolean;
  isBookmarked?: boolean;
  video?: {
    id: number;
    title: string;
    durationText?: string | null;
    thumbnailUrl?: string | null;
  } | null;
  questionCounts?: {
    mcq: number;
    trueFalse: number;
    essay: number;
    vip?: number;
  };
  quizzesCount?: number;
}

export interface MistakeQuestionSnapshot {
  prompt: string;
  options: string[];
  correctIndex: number;
  correctAnswer?: string;
  explanation?: string;
  imageUrl?: string;
  questionType?: string;
  translation?: string;
  concept?: string;
}

export interface StudentMistakeRow {
  id: number;
  unit: string | null;
  lesson: string | null;
  concept: string | null;
  sourceType: string;
  wrongCount: number;
  lastWrongAt: string;
  lastWrongOption: number | null;
  question: MistakeQuestionSnapshot;
}

export interface MistakeDiagnosisBucket {
  key: string;
  unit: string;
  lesson: string | null;
  count: number;
  totalWrongs: number;
}

