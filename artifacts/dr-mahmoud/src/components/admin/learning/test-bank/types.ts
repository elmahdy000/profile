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

const QUESTION_STOPWORDS = new Set([
  // Arabic stopwords & common exam question starters
  "ما", "هو", "هي", "هم", "هن", "في", "من", "إلى", "الى", "على", "عن", "مع", "أو", "او", "و", "ثم",
  "لا", "لم", "لن", "إن", "ان", "أن", "التي", "الذي", "الذين", "اللذان", "اللتان", "هذا", "هذه", "ذلك",
  "تلك", "هؤلاء", "أي", "اي", "مما", "يلي", "التالي", "التالية", "الآتي", "الاتي", "الآتية", "صحيح",
  "صحيحة", "خطأ", "خاطئ", "خاطئة", "يمثل", "يعد", "تعد", "يعتبر", "تعتبر", "يمكن", "يكون", "تكون",
  "الذي", "التى", "عند", "بين", "كل", "بعض", "غير", "أحد", "احد", "إحدى", "احدى", "لماذا", "كيف",
  "متى", "أين", "اين", "اذكر", "اشرح", "وضح", "بين", "قارن", "ماهو", "ماهي", "سؤال", "العبارة",
  // English stopwords & common exam starters
  "the", "is", "are", "was", "were", "be", "been", "being", "a", "an", "of", "to", "in", "on", "at",
  "by", "for", "with", "as", "or", "and", "not", "no", "it", "its", "this", "that", "these", "those",
  "which", "what", "when", "where", "why", "how", "who", "following", "statement", "true", "false",
  "best", "most", "correct", "incorrect", "describes", "represents", "used", "using", "can", "should",
  "would", "could", "will", "does", "did", "have", "has", "had", "from", "into", "about", "between",
  "main", "primary", "purpose", "example", "explain", "describe", "state", "define", "give", "one",
  "two", "three", "your", "their", "there",
]);

function extractContentTokens(text: string): Set<string> {
  const cleaned = text
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[^\p{L}\p{N}\s]/gu, " ");
  const tokens = new Set<string>();
  for (const word of cleaned.split(/\s+/)) {
    if (word.length < 3) continue;
    if (QUESTION_STOPWORDS.has(word)) continue;
    tokens.add(word);
  }
  return tokens;
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  const [smaller, larger] = a.size <= b.size ? [a, b] : [b, a];
  for (const t of smaller) {
    if (larger.has(t)) intersection += 1;
  }
  return intersection / (a.size + b.size - intersection);
}

/**
 * Selects up to `count` questions that are semantically spread apart:
 * 1) Groups by explicit `concept` (fallback: top content keyword) and round-robins across concepts
 *    so two questions testing the same idea are not picked until other concepts are covered.
 * 2) Skips near-duplicate prompts (Jaccard keyword similarity >= 0.45) in the first pass.
 * 3) Tracks `globalConceptCounts` and `globalTokenSets` across lessons in the same exam.
 * 4) Interleaves picked items so adjacent questions never share the same concept when avoidable.
 */
export function pickDiverseQuestions<T>(
  candidates: readonly T[],
  count: number,
  options: {
    getText: (item: T) => string;
    getConcept?: (item: T) => string;
    seenTexts: Set<string>;
    normalizeTextKey: (text: string) => string;
    globalConceptCounts?: Map<string, number>;
    globalTokenSets?: Array<Set<string>>;
    similarityThreshold?: number;
  },
): T[] {
  if (count <= 0 || candidates.length === 0) return [];
  const {
    getText,
    getConcept,
    seenTexts,
    normalizeTextKey,
    globalConceptCounts,
    globalTokenSets,
    similarityThreshold = 0.45,
  } = options;

  type CandidateMeta = { item: T; textKey: string; conceptKey: string; tokens: Set<string> };
  const shuffled = fisherYatesShuffle(candidates);
  const buckets = new Map<string, CandidateMeta[]>();

  for (const item of shuffled) {
    const rawText = (getText(item) || "").trim();
    const textKey = normalizeTextKey(rawText);
    if (!textKey || seenTexts.has(textKey)) continue;

    const tokens = extractContentTokens(rawText);
    const rawConcept = (getConcept?.(item) || "").trim().toLowerCase();
    const conceptKey = rawConcept
      ? `c:${rawConcept}`
      : tokens.size > 0
        ? `k:${Array.from(tokens).sort().slice(0, 1)[0]}`
        : `u:${textKey.slice(0, 24)}`;

    if (!buckets.has(conceptKey)) buckets.set(conceptKey, []);
    buckets.get(conceptKey)!.push({ item, textKey, conceptKey, tokens });
  }

  // Prefer concepts least used across earlier lessons in this exam
  const bucketOrder = fisherYatesShuffle(Array.from(buckets.keys())).sort((a, b) => {
    const cA = globalConceptCounts?.get(a) || 0;
    const cB = globalConceptCounts?.get(b) || 0;
    return cA - cB;
  });

  const picked: CandidateMeta[] = [];
  const deferred: CandidateMeta[] = [];
  const localTokenSets: Array<Set<string>> = [];
  const usedKeys = new Set<string>();

  const isTooSimilar = (tokens: Set<string>, threshold: number): boolean => {
    if (tokens.size < 3) return false;
    for (const prev of localTokenSets) {
      if (jaccardSimilarity(tokens, prev) >= threshold) return true;
    }
    if (globalTokenSets) {
      for (const prev of globalTokenSets) {
        if (jaccardSimilarity(tokens, prev) >= Math.min(0.85, threshold + 0.15)) return true;
      }
    }
    return false;
  };

  // Pass 1+: round-robin one item per concept bucket (fresh ideas first)
  let round = 0;
  while (picked.length < count) {
    let progressed = false;
    const threshold = round === 0 ? similarityThreshold : Math.min(0.75, similarityThreshold + 0.15);
    for (const key of bucketOrder) {
      if (picked.length >= count) break;
      const list = buckets.get(key);
      if (!list || list.length === 0) continue;

      const cand = list.shift()!;
      if (usedKeys.has(cand.textKey)) continue;
      progressed = true;

      if (isTooSimilar(cand.tokens, threshold)) {
        deferred.push(cand);
        continue;
      }

      picked.push(cand);
      usedKeys.add(cand.textKey);
      localTokenSets.push(cand.tokens);
    }
    if (!progressed) break;
    round += 1;
  }

  // Fallback: if still short of count, pick deferred items sorted by lowest max similarity
  if (picked.length < count && deferred.length > 0) {
    deferred.sort((a, b) => {
      const maxSimA = localTokenSets.reduce((m, s) => Math.max(m, jaccardSimilarity(a.tokens, s)), 0);
      const maxSimB = localTokenSets.reduce((m, s) => Math.max(m, jaccardSimilarity(b.tokens, s)), 0);
      return maxSimA - maxSimB;
    });
    for (const cand of deferred) {
      if (picked.length >= count) break;
      if (usedKeys.has(cand.textKey)) continue;
      picked.push(cand);
      usedKeys.add(cand.textKey);
      localTokenSets.push(cand.tokens);
    }
  }

  // Commit picked items to shared exam-wide trackers
  for (const p of picked) {
    seenTexts.add(p.textKey);
    if (globalConceptCounts) {
      globalConceptCounts.set(p.conceptKey, (globalConceptCounts.get(p.conceptKey) || 0) + 1);
    }
    if (globalTokenSets) {
      globalTokenSets.push(p.tokens);
    }
  }

  return picked.map((p) => p.item);
}
