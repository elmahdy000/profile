export type AdminApiFn = <T>(url: string, options?: RequestInit) => Promise<T>;

export type Question = {
  id?: number;
  prompt: string;
  options: string[];
  correctIndex: number;
  correctAnswer?: string;
  explanation?: string;
  imageUrl?: string;
  points?: number;
  difficulty?: "easy" | "medium" | "hard";
  questionType?: "mcq" | "true_false" | "essay";
  isDuplicate?: boolean;
  isBankDuplicate?: boolean;
  isBatchDuplicate?: boolean;
  existingBankLocation?: string;
  stage?: string;
  unit?: string;
  lesson?: string;
};

export type LessonNode = {
  lesson: string;
  lessonId?: number | null;
  courseId?: number | null;
  totalQuestions: number;
  mcqCount?: number;
  tfCount?: number;
  totalEssays?: number;
  difficulty: { easy: number; medium: number; hard: number };
};

export type UnitNode = {
  unit: string;
  totalQuestions: number;
  mcqCount?: number;
  tfCount?: number;
  totalEssays?: number;
  difficulty: { easy: number; medium: number; hard: number };
  lessons: LessonNode[];
};

export type StageNode = {
  stage: string;
  totalQuestions: number;
  mcqCount?: number;
  tfCount?: number;
  totalEssays?: number;
  units: UnitNode[];
};

export type CourseSummary = {
  id: number;
  title: string;
  stages: string[];
};

export type VideoSummary = {
  id: number;
  title: string;
  courseId: number;
  stage?: string;
  quizId?: number | null;
};

export type TreeResponse = {
  tree: StageNode[];
  totalQuestions: number;
  courses: CourseSummary[];
  videos: VideoSummary[];
  stages?: string[];
};

export type UploadPreset = {
  stage: string;
  unit?: string;
  lesson?: string;
  scope?: "unit" | "lesson";
  courseId?: string;
  lessonId?: string;
  nonce: number;
};

export const isEnglishQuestion = (prompt?: string, options?: string[]): boolean => {
  const allText = ((prompt || "") + " " + (options || []).join(" ")).trim();
  const arabicMatches = allText.match(/[\u0600-\u06FF]/g) || [];
  const latinMatches = allText.match(/[a-zA-Z]/g) || [];
  return latinMatches.length > arabicMatches.length;
};

export const getOptionLabel = (index: number, isEnglish: boolean): string => {
  if (isEnglish) {
    return ["A", "B", "C", "D", "E", "F"][index] || String.fromCharCode(65 + index);
  }
  return ["أ", "ب", "ج", "د", "هـ", "و"][index] || String(index + 1);
};

export function parseUnitSortOrder(unitName: string): number {
  if (!unitName) return 999;
  const s = unitName.toLowerCase();
  if (/(\b1\b|الأولى|الاولى|unit\s*1|first)/i.test(s)) return 1;
  if (/(\b2\b|الثانية|التانية|unit\s*2|second)/i.test(s)) return 2;
  if (/(\b3\b|الثالثة|التالتة|unit\s*3|third)/i.test(s)) return 3;
  if (/(\b4\b|الرابعة|الرابعه|unit\s*4|fourth)/i.test(s)) return 4;
  if (/(\b5\b|الخامسة|الخامسه|unit\s*5|fifth)/i.test(s)) return 5;
  if (/(\b6\b|السادسة|السادسه|unit\s*6|sixth)/i.test(s)) return 6;
  if (/(\b7\b|السابعة|السابعه|unit\s*7|seventh)/i.test(s)) return 7;
  if (/(\b8\b|الثامنة|الثامنه|unit\s*8|eighth)/i.test(s)) return 8;
  if (/(\b9\b|التاسعة|التاسعه|unit\s*9|ninth)/i.test(s)) return 9;
  if (/(\b10\b|العاشرة|العاشره|unit\s*10|tenth)/i.test(s)) return 10;
  const m = s.match(/\b(\d+)\b/);
  if (m) return parseInt(m[1], 10);
  return 99;
}

export function parseLessonSortOrder(lessonName: string): number {
  if (!lessonName) return 999;
  const s = lessonName.toLowerCase();
  const matchDash = s.match(/(\d+)\s*[-_.]\s*(\d+)/);
  if (matchDash) {
    return parseInt(matchDash[1], 10) * 100 + parseInt(matchDash[2], 10);
  }
  if (s.includes("شامل")) return 9999;
  if (/(الأول|الاول|first|\b1\b)/i.test(s)) return 10;
  if (/(الثاني|الثانى|التاني|second|\b2\b)/i.test(s)) return 20;
  if (/(الثالث|التالت|third|\b3\b)/i.test(s)) return 30;
  if (/(الرابع|fourth|\b4\b)/i.test(s)) return 40;
  if (/(الخامس|fifth|\b5\b)/i.test(s)) return 50;
  if (/(السادس|sixth|\b6\b)/i.test(s)) return 60;
  if (/(السابع|seventh|\b7\b)/i.test(s)) return 70;
  if (/(الثامن|eighth|\b8\b)/i.test(s)) return 80;
  if (/(التاسع|ninth|\b9\b)/i.test(s)) return 90;
  if (/(العاشر|tenth|\b10\b)/i.test(s)) return 100;
  const m = s.match(/\b(\d+)\b/);
  if (m) return parseInt(m[1], 10) * 10;
  return 900;
}

export function compareUnitLesson(
  a: { unit?: string | null; lesson?: string | null },
  b: { unit?: string | null; lesson?: string | null },
): number {
  const uA = (a.unit || "").trim();
  const uB = (b.unit || "").trim();
  const uDiff = parseUnitSortOrder(uA) - parseUnitSortOrder(uB);
  if (uDiff !== 0) return uDiff;
  const lA = (a.lesson || "").trim();
  const lB = (b.lesson || "").trim();
  const lDiff = parseLessonSortOrder(lA) - parseLessonSortOrder(lB);
  if (lDiff !== 0) return lDiff;
  const uCmp = uA.localeCompare(uB, "ar");
  if (uCmp !== 0) return uCmp;
  return lA.localeCompare(lB, "ar");
}

export function fisherYatesShuffle<T>(items: readonly T[]): T[] {
  const result = items.slice();
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = result[i];
    result[i] = result[j];
    result[j] = tmp;
  }
  return result;
}
