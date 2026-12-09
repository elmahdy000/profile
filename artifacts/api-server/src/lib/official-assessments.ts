import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

export interface OfficialAssessmentMcq {
  id: string;
  number: number;
  category: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  correctAnswer: string;
  explanation?: string | null;
  unitNumber: number;
  unitTitle: string;
  lessonNumber: number;
  lessonTitle: string;
  language: "ar" | "en";
}

export interface OfficialAssessmentEssay {
  id: string;
  number: number;
  category: string;
  prompt: string;
  modelAnswer: string;
  explanation?: string | null;
  unitNumber: number;
  unitTitle: string;
  lessonNumber: number;
  lessonTitle: string;
  language: "ar" | "en";
}

export interface AssessmentMeta {
  isAssessment: boolean;
  isDirect: boolean;
  label: string;
}

interface RawLessonFile {
  language: "ar" | "en";
  unit_number: number;
  unit_title: string;
  question_type: "mcq" | "essay";
  lessons: Array<{
    lesson_number: number;
    lesson_code?: string;
    lesson_title: string;
    questions: Array<Record<string, unknown>>;
  }>;
}

const ARABIC_DIACRITICS_REGEX = /[\u064B-\u065F\u0670\u0640]/g;

export function normalizeAssessmentPrompt(text: string): string {
  if (!text) return "";
  return String(text)
    .trim()
    .replace(ARABIC_DIACRITICS_REGEX, "")
    .replace(/[\s\u200B\u200C\u200D\uFEFF]+/g, " ")
    .replace(/[؟?.,!:\-()«»"']/g, "")
    .replace(/[أإآا]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .trim()
    .toLowerCase();
}

export function normalizeSearchText(text: string): string {
  if (!text) return "";
  return String(text)
    .trim()
    .replace(ARABIC_DIACRITICS_REGEX, "")
    .replace(/[\s\u200B\u200C\u200D\uFEFF]+/g, " ")
    .replace(/[؟?.,!:\-()«»"'/\\؛،]/g, " ")
    .replace(/[أإآا]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function formatAssessmentCategoryLabel(category: string | null | undefined, isArabic: boolean): string {
  const c = String(category || "").trim().toLowerCase();
  if (c === "classwork" || c.includes("صف")) return isArabic ? "أداءات صفية" : "Classwork";
  if (c === "homework" || c.includes("منزل")) return isArabic ? "أداءات منزلية" : "Homework";
  if (c.includes("weekly") || c.includes("أسبوع") || c.includes("اسبوع")) {
    return isArabic ? "تقييم أسبوعي" : "Weekly Assessment";
  }
  if (c.includes("model_a") || c === "a") return isArabic ? "تقييم أسبوعي — نموذج A" : "Weekly Assessment — Model A";
  if (c.includes("model_b") || c === "b") return isArabic ? "تقييم أسبوعي — نموذج B" : "Weekly Assessment — Model B";
  if (c.includes("model_c") || c === "c") return isArabic ? "تقييم أسبوعي — نموذج C" : "Weekly Assessment — Model C";
  return isArabic ? "تقييمات الوزارة الرسمية" : "Official Ministry Assessment";
}

function resolveAssessmentsDir(): string | null {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(currentDir, "../assets/assessments"),
    path.resolve(process.cwd(), "artifacts/api-server/src/assets/assessments"),
    path.resolve(process.cwd(), "src/assets/assessments"),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(dir)) return dir;
  }
  return null;
}

interface LoadedStore {
  promptsMap: Record<string, { d: number; c: string }>;
  officialPromptsSet: Set<string>;
  mcqByLesson: Map<string, OfficialAssessmentMcq[]>;
  essayByLesson: Map<string, OfficialAssessmentEssay[]>;
  allMcq: OfficialAssessmentMcq[];
  allEssay: OfficialAssessmentEssay[];
}

let cachedStore: LoadedStore | null = null;

function loadStore(): LoadedStore {
  if (cachedStore) return cachedStore;

  const store: LoadedStore = {
    promptsMap: {},
    officialPromptsSet: new Set(),
    mcqByLesson: new Map(),
    essayByLesson: new Map(),
    allMcq: [],
    allEssay: [],
  };

  const dir = resolveAssessmentsDir();
  if (!dir) {
    cachedStore = store;
    return store;
  }

  const mapPath = path.join(dir, "assessment_prompts_map.json");
  if (fs.existsSync(mapPath)) {
    try {
      store.promptsMap = JSON.parse(fs.readFileSync(mapPath, "utf8"));
    } catch {
      store.promptsMap = {};
    }
  }

  const files = [
    "unit1_ar_mcq.json",
    "unit1_ar_essay.json",
    "unit2_ar_mcq.json",
    "unit2_ar_essay.json",
    "unit3_ar_mcq.json",
    "unit3_ar_essay.json",
    "unit4_ar_mcq.json",
    "unit4_ar_essay.json",
    "unit1_en_mcq.json",
    "unit1_en_essay.json",
    "unit2_en_mcq.json",
    "unit2_en_essay.json",
    "unit3_en_mcq.json",
    "unit3_en_essay.json",
    "unit4_en_mcq.json",
    "unit4_en_essay.json",
  ];

  for (const filename of files) {
    const filePath = path.join(dir, filename);
    if (!fs.existsSync(filePath)) continue;
    try {
      const raw = JSON.parse(fs.readFileSync(filePath, "utf8")) as RawLessonFile;
      const lang: "ar" | "en" = raw.language === "en" ? "en" : "ar";
      const unitNum = Number(raw.unit_number) || 0;
      const unitTitle = String(raw.unit_title || "");

      for (const lesson of raw.lessons || []) {
        const lessonNum = Number(lesson.lesson_number) || 0;
        const lessonTitle = String(lesson.lesson_title || "");
        const key = `${lang}:${unitNum}:${lessonNum}`;

        for (const q of lesson.questions || []) {
          const prompt = String(q.prompt || "").trim();
          if (!prompt) continue;
          store.officialPromptsSet.add(normalizeAssessmentPrompt(prompt));

          if (raw.question_type === "mcq") {
            const options = Array.isArray(q.options) ? q.options.map((o) => String(o || "").trim()) : [];
            const correctIndex = typeof q.correctIndex === "number" ? q.correctIndex : 0;
            const correctAnswer = String(q.correctAnswer || options[correctIndex] || "").trim();
            const item: OfficialAssessmentMcq = {
              id: String(q.id || `${key}-mcq-${q.number}`),
              number: Number(q.number) || 0,
              category: String(q.category || "assessment"),
              prompt,
              options,
              correctIndex,
              correctAnswer,
              explanation: q.explanation ? String(q.explanation) : null,
              unitNumber: unitNum,
              unitTitle,
              lessonNumber: lessonNum,
              lessonTitle,
              language: lang,
            };
            const list = store.mcqByLesson.get(key) || [];
            list.push(item);
            store.mcqByLesson.set(key, list);
            store.allMcq.push(item);
          } else {
            const item: OfficialAssessmentEssay = {
              id: String(q.id || `${key}-essay-${q.number}`),
              number: Number(q.number) || 0,
              category: String(q.category || "assessment"),
              prompt,
              modelAnswer: String(q.modelAnswer || "").trim(),
              explanation: q.explanation ? String(q.explanation) : null,
              unitNumber: unitNum,
              unitTitle,
              lessonNumber: lessonNum,
              lessonTitle,
              language: lang,
            };
            const list = store.essayByLesson.get(key) || [];
            list.push(item);
            store.essayByLesson.set(key, list);
            store.allEssay.push(item);
          }
        }
      }
    } catch {
      // Skip malformed file safely
    }
  }

  cachedStore = store;
  return store;
}

export function getAssessmentMeta(prompt: string, tags?: string[] | null): AssessmentMeta | null {
  const store = loadStore();

  if (Array.isArray(tags)) {
    for (const tag of tags) {
      if (typeof tag !== "string") continue;
      if (
        tag.includes("كتاب التقييمات") ||
        tag.includes("تقييمات الوزارة") ||
        tag.toLowerCase().includes("official assessment")
      ) {
        return {
          isAssessment: true,
          isDirect: true,
          label: tag.toLowerCase().includes("official") ? "Official Ministry Assessment ⭐" : "تقييمات الوزارة الرسمية ⭐",
        };
      }
    }
  }

  const pNorm = normalizeAssessmentPrompt(prompt);
  if (!pNorm) return null;

  const mapped = store.promptsMap[pNorm];
  if (mapped) {
    return {
      isAssessment: true,
      isDirect: mapped.d === 1,
      label: mapped.c,
    };
  }

  if (store.officialPromptsSet.has(pNorm)) {
    return {
      isAssessment: true,
      isDirect: true,
      label: "تقييمات الوزارة الرسمية ⭐",
    };
  }

  return null;
}

export function getOfficialLessonAssessments(
  lang: "ar" | "en",
  unitNum: number,
  lessonNum: number,
): { mcq: OfficialAssessmentMcq[]; essay: OfficialAssessmentEssay[] } {
  const store = loadStore();
  const key = `${lang}:${unitNum}:${lessonNum}`;
  return {
    mcq: store.mcqByLesson.get(key) || [],
    essay: store.essayByLesson.get(key) || [],
  };
}

export function getAllOfficialAssessments(lang: "ar" | "en"): {
  mcq: OfficialAssessmentMcq[];
  essay: OfficialAssessmentEssay[];
} {
  const store = loadStore();
  return {
    mcq: store.allMcq.filter((q) => q.language === lang),
    essay: store.allEssay.filter((q) => q.language === lang),
  };
}
