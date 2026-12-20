/**
 * Pure, dependency-free rules for the new-student onboarding assessment.
 * - 20 questions when a single lesson is selected.
 * - 30 questions when a single unit, multiple units, or multiple lessons are selected.
 * - Only objective MCQ and True/False questions are included.
 */

export const ONBOARDING_LESSON_COUNT = 20;
export const ONBOARDING_UNIT_COUNT = 30;

export type OnboardingQuestionType = "mcq" | "true_false";

export interface OnboardingLessonSelection {
  unit: string;
  lesson: string;
}

export interface OnboardingCandidateQuestion {
  id: number;
  unit: string;
  lesson: string;
  concept: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string | null;
  questionType: OnboardingQuestionType;
}

export interface OnboardingReportUnitScore {
  unit: string;
  correct: number;
  total: number;
  pct: number;
}

export interface OnboardingReportLessonScore {
  unit: string;
  lesson: string;
  correct: number;
  total: number;
  pct: number;
}

export interface OnboardingReviewItem {
  index: number;
  unit: string;
  lesson: string;
  questionType: OnboardingQuestionType;
  prompt: string;
  options: string[];
  selectedIndex: number | null;
  correctIndex: number;
  isCorrect: boolean;
  explanation: string | null;
}

export interface OnboardingReport {
  scopeLabel: string;
  readinessPct: number;
  readinessLevel: "ممتاز" | "جيد جداً" | "متوسط" | "محتاج تأسيس";
  correctCount: number;
  totalQuestions: number;
  unansweredCount: number;
  mcqStats: { correct: number; total: number };
  trueFalseStats: { correct: number; total: number };
  unitScores: OnboardingReportUnitScore[];
  lessonScores: OnboardingReportLessonScore[];
  weakLessons: OnboardingReportLessonScore[];
  strongLessons: OnboardingReportLessonScore[];
  recommendation: string;
  review: OnboardingReviewItem[];
}

export function normalizePromptKey(prompt: string): string {
  return String(prompt || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

/**
 * Returns 20 if the student picked exactly one lesson (and no whole-unit selection),
 * otherwise 30 (one unit, multiple units, or multiple lessons).
 */
export function resolveOnboardingTargetCount(input: {
  units?: ReadonlyArray<string>;
  lessons?: ReadonlyArray<OnboardingLessonSelection>;
}): number {
  const cleanUnits = (input.units ?? []).map((u) => String(u || "").trim()).filter(Boolean);
  const cleanLessons = (input.lessons ?? [])
    .map((l) => ({ unit: String(l?.unit || "").trim(), lesson: String(l?.lesson || "").trim() }))
    .filter((l) => l.unit && l.lesson);

  if (cleanUnits.length === 0 && cleanLessons.length === 1) {
    return ONBOARDING_LESSON_COUNT;
  }
  return ONBOARDING_UNIT_COUNT;
}

export function detectObjectiveQuestionType(q: {
  questionType?: string | null;
  options?: unknown;
}): OnboardingQuestionType | null {
  const type = String(q?.questionType || "mcq").toLowerCase();
  if (type === "matching" || type === "essay" || type === "short_answer") return null;

  const opts = Array.isArray(q?.options)
    ? q.options.filter((o): o is string => typeof o === "string" && o.trim().length > 0)
    : [];
  if (opts.length < 2) return null;

  if (type === "true_false") return "true_false";
  if (opts.length === 2) {
    const joined = opts.map((o) => o.trim().toLowerCase()).join("|");
    if (
      joined.includes("صح") ||
      joined.includes("خطأ") ||
      (joined.includes("true") && joined.includes("false"))
    ) {
      return "true_false";
    }
  }
  return opts.length >= 3 ? "mcq" : null;
}

function shuffleArray<T>(items: ReadonlyArray<T>): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Deduplicates by normalized prompt, spreads selections across units/lessons
 * via round-robin, and balances MCQ + True/False (~30% True/False when available).
 */
export function pickBalancedObjectiveQuestions(
  candidates: ReadonlyArray<OnboardingCandidateQuestion>,
  targetCount: number,
): OnboardingCandidateQuestion[] {
  if (targetCount <= 0 || candidates.length === 0) return [];

  const seenPrompts = new Set<string>();
  const unique: OnboardingCandidateQuestion[] = [];
  for (const c of candidates) {
    const key = normalizePromptKey(c.prompt);
    if (!key || seenPrompts.has(key)) continue;
    seenPrompts.add(key);
    unique.push(c);
  }

  // Group by lesson key for round-robin coverage across selected units/lessons
  const byTypeAndLesson = (type: OnboardingQuestionType) => {
    const buckets = new Map<string, OnboardingCandidateQuestion[]>();
    for (const q of shuffleArray(unique.filter((item) => item.questionType === type))) {
      const k = `${q.unit}|||${q.lesson}`;
      const list = buckets.get(k) ?? [];
      list.push(q);
      buckets.set(k, list);
    }
    const ordered: OnboardingCandidateQuestion[] = [];
    const keys = shuffleArray(Array.from(buckets.keys()));
    let added = true;
    while (added) {
      added = false;
      for (const k of keys) {
        const list = buckets.get(k);
        if (list && list.length > 0) {
          ordered.push(list.pop()!);
          added = true;
        }
      }
    }
    return ordered;
  };

  const tfOrdered = byTypeAndLesson("true_false");
  const mcqOrdered = byTypeAndLesson("mcq");

  const desiredTf = Math.min(tfOrdered.length, Math.max(1, Math.round(targetCount * 0.3)));
  const picked: OnboardingCandidateQuestion[] = [];
  const usedIds = new Set<number>();

  for (const q of tfOrdered.slice(0, desiredTf)) {
    picked.push(q);
    usedIds.add(q.id);
  }
  for (const q of mcqOrdered) {
    if (picked.length >= targetCount) break;
    if (usedIds.has(q.id)) continue;
    picked.push(q);
    usedIds.add(q.id);
  }
  // If MCQ pool wasn't enough to hit targetCount, fill remaining from unused True/False
  if (picked.length < targetCount) {
    for (const q of tfOrdered) {
      if (picked.length >= targetCount) break;
      if (usedIds.has(q.id)) continue;
      picked.push(q);
      usedIds.add(q.id);
    }
  }

  return shuffleArray(picked);
}

export function getReadinessLevel(pct: number): OnboardingReport["readinessLevel"] {
  if (pct >= 85) return "ممتاز";
  if (pct >= 70) return "جيد جداً";
  if (pct >= 50) return "متوسط";
  return "محتاج تأسيس";
}

export function computeOnboardingReport(
  questions: ReadonlyArray<{
    unit: string;
    lesson: string;
    questionType?: string;
    prompt: string;
    options: string[];
    correctIndex: number;
    explanation?: string | null;
  }>,
  answers: Record<string, { selectedIndex?: number | null } | undefined>,
  scopeLabel: string,
): OnboardingReport {
  const unitMap = new Map<string, { correct: number; total: number }>();
  const lessonMap = new Map<string, { unit: string; lesson: string; correct: number; total: number }>();
  const mcqStats = { correct: 0, total: 0 };
  const trueFalseStats = { correct: 0, total: 0 };
  const review: OnboardingReviewItem[] = [];

  let correctCount = 0;
  let unansweredCount = 0;

  questions.forEach((q, index) => {
    const rawSelected = answers[String(index)]?.selectedIndex;
    const selectedIndex =
      typeof rawSelected === "number" && Number.isInteger(rawSelected) && rawSelected >= 0 && rawSelected < q.options.length
        ? rawSelected
        : null;
    if (selectedIndex === null) unansweredCount += 1;

    const isCorrect = selectedIndex !== null && selectedIndex === q.correctIndex;
    if (isCorrect) correctCount += 1;

    const qType: OnboardingQuestionType =
      q.questionType === "true_false" ? "true_false" : "mcq";
    if (qType === "true_false") {
      trueFalseStats.total += 1;
      if (isCorrect) trueFalseStats.correct += 1;
    } else {
      mcqStats.total += 1;
      if (isCorrect) mcqStats.correct += 1;
    }

    const uEntry = unitMap.get(q.unit) ?? { correct: 0, total: 0 };
    uEntry.total += 1;
    if (isCorrect) uEntry.correct += 1;
    unitMap.set(q.unit, uEntry);

    const lKey = `${q.unit}|||${q.lesson}`;
    const lEntry = lessonMap.get(lKey) ?? { unit: q.unit, lesson: q.lesson, correct: 0, total: 0 };
    lEntry.total += 1;
    if (isCorrect) lEntry.correct += 1;
    lessonMap.set(lKey, lEntry);

    review.push({
      index,
      unit: q.unit,
      lesson: q.lesson,
      questionType: qType,
      prompt: q.prompt,
      options: q.options,
      selectedIndex,
      correctIndex: q.correctIndex,
      isCorrect,
      explanation: q.explanation ?? null,
    });
  });

  const totalQuestions = questions.length;
  const readinessPct = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;
  const readinessLevel = getReadinessLevel(readinessPct);

  const unitScores: OnboardingReportUnitScore[] = Array.from(unitMap.entries())
    .map(([unit, stats]) => ({
      unit,
      correct: stats.correct,
      total: stats.total,
      pct: Math.round((stats.correct / Math.max(1, stats.total)) * 100),
    }))
    .sort((a, b) => a.pct - b.pct);

  const lessonScores: OnboardingReportLessonScore[] = Array.from(lessonMap.values())
    .map((stats) => ({
      unit: stats.unit,
      lesson: stats.lesson,
      correct: stats.correct,
      total: stats.total,
      pct: Math.round((stats.correct / Math.max(1, stats.total)) * 100),
    }))
    .sort((a, b) => a.pct - b.pct);

  const weakLessons = lessonScores.filter((l) => l.pct < 60);
  const strongLessons = lessonScores.filter((l) => l.pct >= 80);

  let recommendation = "";
  if (weakLessons.length > 0) {
    const names = weakLessons.slice(0, 3).map((l) => l.lesson).join("، ");
    recommendation = `ابدأ بعد التفعيل بمراجعة الدروس دي أولاً: ${names}، وبعدها طبّق عليها من بنك الأسئلة والزتونة.`;
  } else if (readinessPct >= 85) {
    recommendation = "مستواك ممتاز في النطاق ده! بعد التفعيل ابدأ مباشرة في الامتحانات الدورية والتنافس (1 ضد 1).";
  } else {
    recommendation = "أساسك كويس جداً — بعد التفعيل ركّز على تثبيت النقاط اللي أخطأت فيها وحل تدريبات متنوعة.";
  }

  return {
    scopeLabel,
    readinessPct,
    readinessLevel,
    correctCount,
    totalQuestions,
    unansweredCount,
    mcqStats,
    trueFalseStats,
    unitScores,
    lessonScores,
    weakLessons,
    strongLessons,
    recommendation,
    review,
  };
}
