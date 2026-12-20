import { Router, type IRouter } from "express";
import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import {
  db,
  diagnosticAssessmentsTable,
  duelAnswersTable,
  essayQuestionBankTable,
  lessonKholasaMaterialsTable,
  questionBankTable,
  quizAttemptsTable,
  selfAssessmentSessionsTable,
  siteSettingsTable,
  studentDailyChallengesTable,
  studentEssayPracticeAttemptsTable,
  studentMistakesTable,
  studentStudyPlansTable,
  studentsTable,
  type DiagnosticAnswerEntry,
  type DiagnosticQuestionItem,
  type DiagnosticReportData,
  type StudyPlanDayTask,
} from "@workspace/db";
import { requireAdmin } from "../../middleware/auth";
import { requireStudent, type ApprovedStudent } from "../../middleware/student-auth";
import { assertActivePaidStudent, getCairoDayKey, recordSubmissionMistakes, type MistakeRecordingItem } from "../../lib/kholasa-helpers";
import { computeStudentProgressCounters, ensureProgressCountersSchema } from "./progress-counters";
import {outsideExam} from "./teacher";
import {eduAllows,dailyDefinition} from "./edu-content";
import { getStudentTrack } from "./shared";

const router: IRouter = Router();

const QUESTIONS_PER_LESSON = 5;

function getDiagnosticTrack(student: ApprovedStudent): "ar" | "en" {
  return getStudentTrack(student);
}

function isEnQuestionRow(stage: string | null, unit: string | null, lesson: string | null): boolean {
  const s = `${stage || ""} ${unit || ""} ${lesson || ""}`.toLowerCase();
  return /(لغات|languages|english|lesson 1-|lesson 2-|lesson 3-|lesson 4-)/.test(s);
}

function getUnitOrderKey(unit: string): number {
  const u = unit || "";
  if (/الأولى|unit\s*1/i.test(u)) return 1;
  if (/الثانية|unit\s*2/i.test(u)) return 2;
  if (/الثالثة|unit\s*3/i.test(u)) return 3;
  if (/الرابعة|unit\s*4/i.test(u)) return 4;
  return 99;
}

function getLessonOrderKey(lesson: string): number {
  const m = lesson.match(/lesson\s+\d+-(\d+)/i);
  if (m) return Number(m[1]);
  if (/الأول\b/.test(lesson)) return 1;
  if (/الثاني\b/.test(lesson)) return 2;
  if (/الثالث\b/.test(lesson)) return 3;
  if (/الرابع\b/.test(lesson)) return 4;
  if (/الخامس\b/.test(lesson)) return 5;
  return 99;
}

const GENERIC_TAGS = new Set([
  "kholasa",
  "mcq",
  "true_false",
  "matching",
  "definitions",
  "unit 1",
  "unit 2",
  "unit 3",
  "unit 4",
  "textbook bank",
  "official ministry assessment",
  "official assessments",
  "weekly assessment",
  "classwork",
  "homework",
  "تقييمات الوزارة الرسمية",
  "عام",
]);

function extractConceptName(
  conceptCol: string | null | undefined,
  qJson: Record<string, unknown>,
  tags: unknown,
  lesson: string,
): string {
  const c1 = String(conceptCol || "").trim();
  if (c1.length >= 2) return c1;
  const c2 = String(qJson.concept || "").trim();
  if (c2.length >= 2) return c2;
  if (Array.isArray(tags)) {
    for (const raw of tags) {
      const t = String(raw || "").trim();
      const tl = t.toLowerCase();
      if (!t || t.length < 3 || t.length > 80) continue;
      if (GENERIC_TAGS.has(tl) || tl.startsWith("weekly assessment")) continue;
      if (/^(lesson\s+\d|الوحدة\s|الدرس\s|البكالوريا)/i.test(t)) continue;
      return t;
    }
  }
  return lesson.replace(/^Lesson\s+\d+-\d+\s*:\s*/i, "").replace(/^الدرس\s+[^:]+\s*:\s*/i, "").trim() || lesson;
}

function extractConceptPillar(concept: string): string {
  // Collapse sub-variants like "AR vs. VR – Immersion" & "AR vs. VR – Overlay" into one pillar
  const head = concept.split(/\s*[–—:\-]\s*/)[0]?.trim() || concept.trim();
  return head.toLowerCase().replace(/\s+/g, " ");
}

function isMinistryAssessmentRow(tags: unknown, category: string | null): boolean {
  const blob = `${category || ""} ${Array.isArray(tags) ? tags.join(" ") : ""}`.toLowerCase();
  return /(official ministry assessment|تقييمات الوزارة|weekly assessment|classwork|homework)/.test(blob);
}

interface CandidateQ {
  id: number;
  unit: string;
  lesson: string;
  concept: string;
  pillar: string;
  questionType: "mcq" | "true_false";
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string | null;
  difficulty: string;
  isMinistry: boolean;
  matchesKeyConcept: boolean;
  mistakeHits: number;
}

function buildLessonDiagnosticQuestions(
  candidates: CandidateQ[],
  avoidIds: Set<number>,
): DiagnosticQuestionItem[] {
  if (candidates.length === 0) return [];

  // Prefer fresh questions not used in the previous attempt, falling back cleanly if needed
  const freshPool = candidates.filter((c) => !avoidIds.has(c.id));
  const pool = freshPool.length >= QUESTIONS_PER_LESSON ? freshPool : candidates;

  const picked: DiagnosticQuestionItem[] = [];
  const usedIds = new Set<number>();
  const usedPillars = new Set<string>();

  const pickOne = (
    list: CandidateQ[],
    slotRole: DiagnosticQuestionItem["slotRole"],
    requireDistinctPillar: boolean,
  ): boolean => {
    for (const c of list) {
      if (usedIds.has(c.id)) continue;
      if (requireDistinctPillar && usedPillars.has(c.pillar)) continue;
      usedIds.add(c.id);
      usedPillars.add(c.pillar);
      picked.push({
        questionBankId: c.id,
        unit: c.unit,
        lesson: c.lesson,
        concept: c.concept,
        pillar: c.pillar,
        slotRole,
        questionType: c.questionType,
        prompt: c.prompt,
        options: c.options,
        correctIndex: c.correctIndex,
        explanation: c.explanation,
        difficulty: c.difficulty,
      });
      return true;
    }
    return false;
  };

  const mcqs = pool.filter((c) => c.questionType === "mcq");
  const tfs = pool.filter((c) => c.questionType === "true_false");

  const ministryMcqs = mcqs
    .filter((c) => c.isMinistry)
    .sort((a, b) => Number(b.matchesKeyConcept) - Number(a.matchesKeyConcept) || b.mistakeHits - a.mistakeHits);
  const coreMcqs = mcqs
    .filter((c) => c.matchesKeyConcept)
    .sort((a, b) => b.mistakeHits - a.mistakeHits);
  const trapMcqs = [...mcqs].sort(
    (a, b) => b.mistakeHits - a.mistakeHits || Number(b.difficulty === "hard") - Number(a.difficulty === "hard"),
  );
  const rankedTfs = [...tfs].sort(
    (a, b) => Number(b.isMinistry) - Number(a.isMinistry) || Number(b.matchesKeyConcept) - Number(a.matchesKeyConcept) || b.mistakeHits - a.mistakeHits,
  );

  // Slot 1: Official Ministry Assessment MCQ #1
  pickOne(ministryMcqs, "ministry_1", true) || pickOne(coreMcqs, "ministry_1", true) || pickOne(mcqs, "ministry_1", true);
  // Slot 2: Official Ministry Assessment MCQ #2 (distinct concept pillar!)
  pickOne(ministryMcqs, "ministry_2", true) || pickOne(coreMcqs, "ministry_2", true) || pickOne(mcqs, "ministry_2", true);
  // Slot 3: Core textbook concept MCQ (distinct pillar!)
  pickOne(coreMcqs, "core_concept", true) || pickOne(mcqs, "core_concept", true);
  // Slot 4: Highest student mistake-rate trap MCQ (distinct pillar!)
  pickOne(trapMcqs, "high_mistake", true) || pickOne(mcqs, "high_mistake", true);
  // Slot 5: Precision True/False on a 5th distinct pillar!
  pickOne(rankedTfs, "tf_precision", true) || pickOne(mcqs, "tf_precision", true);

  // Guarantee 5 questions if lesson has >= 5 total
  while (picked.length < QUESTIONS_PER_LESSON) {
    const added =
      pickOne(pool, "core_concept", true) ||
      pickOne(pool, "core_concept", false) ||
      pickOne(candidates, "core_concept", false);
    if (!added) break;
  }

  return picked;
}

function sanitizeQuestionsForClient(questions: DiagnosticQuestionItem[]) {
  return questions.map((q, idx) => ({
    index: idx,
    questionBankId: q.questionBankId,
    unit: q.unit,
    lesson: q.lesson,
    concept: q.concept,
    slotRole: q.slotRole,
    questionType: q.questionType,
    prompt: q.prompt,
    options: q.options,
    difficulty: q.difficulty,
  }));
}

function buildReportAndStudyPlan(
  questions: DiagnosticQuestionItem[],
  answers: Record<string, DiagnosticAnswerEntry>,
): { report: DiagnosticReportData; durationDays: number; planLabel: string; tasks: StudyPlanDayTask[] } {
  let correctCount = 0;
  let totalTimeMs = 0;
  let timedCount = 0;
  let rushedWrongCount = 0;

  const unitMap = new Map<string, { total: number; correct: number }>();
  const lessonMap = new Map<
    string,
    {
      unit: string;
      lesson: string;
      total: number;
      correct: number;
      concepts: Array<{ concept: string; isCorrect: boolean; slotRole: string }>;
    }
  >();
  const weakConceptMap = new Map<string, { concept: string; unit: string; lesson: string; wrongCount: number }>();

  questions.forEach((q, idx) => {
    const ans = answers[String(idx)];
    const isCorrect = Boolean(ans && ans.selectedIndex === q.correctIndex);
    if (isCorrect) correctCount += 1;
    if (ans && ans.timeMs > 0 && ans.timeMs < 300_000) {
      totalTimeMs += ans.timeMs;
      timedCount += 1;
      if (!isCorrect && ans.timeMs < 5_000) {
        rushedWrongCount += 1;
      }
    }

    const uStat = unitMap.get(q.unit) || { total: 0, correct: 0 };
    uStat.total += 1;
    if (isCorrect) uStat.correct += 1;
    unitMap.set(q.unit, uStat);

    const lKey = `${q.unit}|||${q.lesson}`;
    const lStat = lessonMap.get(lKey) || { unit: q.unit, lesson: q.lesson, total: 0, correct: 0, concepts: [] };
    lStat.total += 1;
    if (isCorrect) lStat.correct += 1;
    lStat.concepts.push({ concept: q.concept, isCorrect, slotRole: q.slotRole });
    lessonMap.set(lKey, lStat);

    if (!isCorrect) {
      const cKey = `${lKey}|||${q.concept.toLowerCase()}`;
      const prev = weakConceptMap.get(cKey) || { concept: q.concept, unit: q.unit, lesson: q.lesson, wrongCount: 0 };
      prev.wrongCount += 1;
      weakConceptMap.set(cKey, prev);
    }
  });

  const totalQuestions = questions.length;
  const wrongCount = Math.max(0, totalQuestions - correctCount);
  const readinessPct = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;
  const avgTimeSec = timedCount > 0 ? Number((totalTimeMs / timedCount / 1000).toFixed(1)) : 0;

  let readinessLevel: DiagnosticReportData["readinessLevel"] = "foundation";
  let readinessLabel = "خطة تأسيس شاملة (14 يوم)";
  if (readinessPct >= 85) {
    readinessLevel = "ready";
    readinessLabel = "جاهز للامتحان بامتياز";
  } else if (readinessPct >= 70) {
    readinessLevel = "strong";
    readinessLabel = "مستوى قوي — لمسات أخيرة";
  } else if (readinessPct >= 50) {
    readinessLevel = "rescue";
    readinessLabel = "خطة إنقاذ مركّزة";
  }

  const classify = (pct: number): "mastered" | "moderate" | "weak" =>
    pct >= 80 ? "mastered" : pct >= 60 ? "moderate" : "weak";

  const unitScores = Array.from(unitMap.entries())
    .map(([unit, s]) => {
      const pct = s.total > 0 ? Math.round((s.correct / s.total) * 100) : 0;
      return { unit, total: s.total, correct: s.correct, pct, status: classify(pct) };
    })
    .sort((a, b) => getUnitOrderKey(a.unit) - getUnitOrderKey(b.unit));

  const lessonScores = Array.from(lessonMap.values())
    .map((l) => {
      const pct = l.total > 0 ? Math.round((l.correct / l.total) * 100) : 0;
      return {
        unit: l.unit,
        lesson: l.lesson,
        total: l.total,
        correct: l.correct,
        pct,
        status: classify(pct),
        concepts: l.concepts,
      };
    })
    .sort((a, b) => getUnitOrderKey(a.unit) - getUnitOrderKey(b.unit) || getLessonOrderKey(a.lesson) - getLessonOrderKey(b.lesson));

  const weakConcepts = Array.from(weakConceptMap.values())
    .sort((a, b) => b.wrongCount - a.wrongCount)
    .slice(0, 12);

  const weakestUnit = [...unitScores].sort((a, b) => a.pct - b.pct)[0];
  let diagnosisSummary = "";
  if (readinessPct >= 85) {
    diagnosisSummary = `عاش يا بطل! جاهزيتك ${readinessPct}% — مستواك ممتاز في المنهج، ركّز بس على مراجعة سريعة للغلطات البسيطة عشان تقفّل الدرجة النهائية.`;
  } else if (rushedWrongCount >= Math.max(3, Math.round(wrongCount * 0.4))) {
    diagnosisSummary = `جزء كبير من غلطاتك (${rushedWrongCount} سؤال) كان بسبب التسرّع في أقل من 5 ثوانٍ! اقرأ السؤال بهدوء وابدأ بأضعف وحدة عندك (${weakestUnit?.unit || ""}) في خطة المذاكرة تحت.`;
  } else {
    diagnosisSummary = `جاهزيتك الحالية ${readinessPct}% — أضعف نقطة محتاجة تبدأ بيها فوراً هي «${weakestUnit?.unit || ""}» (${weakestUnit?.pct ?? 0}%). جهّزنالك خطة يوم بيوم تبدأ بأضعف الدروس عشان ترفع مستواك فوق 85%.`;
  }

  // Curriculum-Aware Adaptive Study Plan:
  // Sort weakest lessons first, breaking close scores (<15% gap) by foundational prerequisite order
  // across the 4 curriculum clusters so students fix base concepts (e.g., 2-1 Encryption before 3-2 HTTPS).
  const getClusterMeta = (unitTitle: string, lessonTitle: string): {
    clusterLabel: string;
    foundationRank: number;
    reasonNote: string;
  } => {
    const u = getUnitOrderKey(unitTitle);
    const l = getLessonOrderKey(lessonTitle);
    if (u === 1) {
      return {
        clusterLabel: "العنقود 1 · الذكاء الاصطناعي والتحول الرقمي",
        foundationRank: l <= 2 ? 1 : 2,
        reasonNote:
          l === 1
            ? "أساس فهم قانون مور والمقارنات الذهبية (Cloud/Edge · AR/VR · Bit/Qubit)"
            : l === 2
              ? "يشرح تدرج AI ⊃ ML ⊃ DL وبنية الشبكة العصبية والهلوسة"
              : "يبني على الدرسين الأولين في تطبيقات الذكاء الاصطناعي وأخلاقياته",
      };
    }
    if (u === 2) {
      return {
        clusterLabel: "العنقود 2 · الأمن السيبراني والتشفير (أعلى وزن مفاهيمي)",
        foundationRank: l === 1 ? 1 : 2,
        reasonNote:
          l === 1
            ? "ركيزة أساسية: يفسر مصافحة TLS واتجاه المفاتيح اللازمة لفهم HTTPS لاحقاً"
            : l === 2
              ? "يشرح طبقات الدفاع في العمق والفرق بين Firewall وVPN وDMZ وZero Trust"
              : "يركز على ترتيب خطوات الاستجابة الست ومعادلة حجم الخطر",
      };
    }
    if (u === 3) {
      return {
        clusterLabel: "العنقود 3 · تطبيقات الويب (فهم تدفقي وعملي)",
        foundationRank: l === 1 ? 1 : 2,
        reasonNote:
          l === 1
            ? "أساس بنية الطبقات الثلاث وتدفق الطلب للخادم وقاعدة البيانات"
            : l === 2
              ? "يربط HTTP/HTTPS وGET/POST ورموز الحالة وAPI/JSON بالتشفير"
              : "أدوار HTML/CSS/JS وفوائد Semantic HTML وMobile-First",
      };
    }
    return {
      clusterLabel: "العنقود 4 · تصميم الويب والوسائط والتحسين التكراري",
      foundationRank: l <= 2 ? 1 : 2,
      reasonNote:
        l <= 2
          ? "مقارنات الوسائط الخمسة وتصميم UX (Persona / Wireframe / CRAP / UCD)"
          : "مؤشرات القياس الكمي/النوعي ودورة PDCA وشروط اختبار A/B السليم",
    };
  };

  const scoreTier = (pct: number) => Math.floor(pct / 15);
  const prioritizedLessons = [...lessonScores]
    .filter((l) => l.pct < 100)
    .sort((a, b) => {
      const tierDiff = scoreTier(a.pct) - scoreTier(b.pct);
      if (tierDiff !== 0) return tierDiff;
      const metaA = getClusterMeta(a.unit, a.lesson);
      const metaB = getClusterMeta(b.unit, b.lesson);
      if (metaA.foundationRank !== metaB.foundationRank) {
        return metaA.foundationRank - metaB.foundationRank;
      }
      return a.pct - b.pct || getUnitOrderKey(a.unit) - getUnitOrderKey(b.unit);
    });

  const planLessons =
    prioritizedLessons.length > 0
      ? prioritizedLessons.slice(0, readinessPct < 55 ? 14 : 10)
      : lessonScores.slice(0, Math.min(4, lessonScores.length));

  const tasks: StudyPlanDayTask[] = planLessons.map((l, idx) => {
    const dayNumber = idx + 1;
    const priority: StudyPlanDayTask["priority"] =
      l.pct < 60 ? "urgent" : l.pct < 80 ? "medium" : "review";
    const weakList = l.concepts.filter((c) => !c.isCorrect).map((c) => c.concept);
    const shortLesson = l.lesson
      .replace(/^Lesson\s+\d+-\d+\s*:\s*/i, "")
      .replace(/^الدرس\s+[^:]+\s*:\s*/i, "")
      .trim();
    const meta = getClusterMeta(l.unit, l.lesson);

    return {
      dayNumber,
      title: `اليوم ${dayNumber}: ${shortLesson || l.lesson}`,
      unit: l.unit,
      lesson: l.lesson,
      currentPct: l.pct,
      priority,
      weakConcepts: weakList,
      clusterLabel: meta.clusterLabel,
      reasonNote: meta.reasonNote,
      estimatedMinutes: priority === "urgent" ? 40 : 30,
      completed: false,
      steps: [
        {
          id: `d${dayNumber}-kholasa`,
          kind: "kholasa",
          label: "اسمع زتونة قعدة المصطبة وراجع ملخص الدرس",
          minutes: 10,
          done: false,
          doneAt: null,
        },
        {
          id: `d${dayNumber}-mistakes`,
          kind: "mistakes",
          label: weakList.length > 0 ? `ثبّت فخاخ وغلطات: ${weakList.slice(0, 2).join(" · ")}` : "راجع فخاخ التقييمات الرسمية للدرس",
          minutes: 8,
          done: false,
          doneAt: null,
        },
        {
          id: `d${dayNumber}-practice`,
          kind: "practice",
          label: "بوابة الموضوعي: حل تحدي تثبيت 10–15 سؤال (الهدف 80%+)",
          minutes: priority === "urgent" ? 12 : 10,
          done: false,
          doneAt: null,
        },
        {
          id: `d${dayNumber}-essay`,
          kind: "essay",
          label: "إيدو يمتحنك مقالي: حل سؤالين مقالي بتصحيح فوري",
          minutes: priority === "urgent" ? 10 : 7,
          done: false,
          doneAt: null,
        },
      ],
    };
  });

  const durationDays = Math.max(1, tasks.length);
  const planLabel =
    readinessPct >= 85
      ? `خطة تثبيت القمة (${durationDays} أيام)`
      : readinessPct >= 70
        ? `خطة تقفيل النقط الضعيفة (${durationDays} أيام)`
        : readinessPct >= 50
          ? `خطة إنقاذ مركّزة (${durationDays} أيام)`
          : `خطة تأسيس شاملة (${durationDays} يوم)`;

  return {
    report: {
      readinessPct,
      readinessLevel,
      readinessLabel,
      totalQuestions,
      correctCount,
      wrongCount,
      avgTimeSec,
      rushedWrongCount,
      diagnosisSummary,
      unitScores,
      lessonScores,
      weakConcepts,
    },
    durationDays,
    planLabel,
    tasks,
  };
}

function buildWrongReviewList(
  questions: DiagnosticQuestionItem[],
  answers: Record<string, DiagnosticAnswerEntry>,
) {
  const list: Array<{
    index: number;
    unit: string;
    lesson: string;
    concept: string;
    prompt: string;
    yourAnswerText: string | null;
    correctAnswerText: string;
    explanation: string | null;
  }> = [];
  questions.forEach((q, idx) => {
    const ans = answers[String(idx)];
    const sel = ans ? ans.selectedIndex : -1;
    if (sel !== q.correctIndex) {
      list.push({
        index: idx + 1,
        unit: q.unit,
        lesson: q.lesson,
        concept: q.concept,
        prompt: q.prompt,
        yourAnswerText: sel >= 0 && sel < q.options.length ? q.options[sel] : null,
        correctAnswerText: q.options[q.correctIndex] || "",
        explanation: q.explanation ?? null,
      });
    }
  });
  return list;
}

// ── 1. GET /api/learning/diagnostic/overview ─────────────────────────────────
router.get("/learning/diagnostic/overview", requireStudent, async (req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    const track = getDiagnosticTrack(student);

    // Fetch distinct units/lessons in this track
    const qbMeta = await db
      .select({
        stage: questionBankTable.stage,
        unit: questionBankTable.unit,
        lesson: questionBankTable.lesson,
      })
      .from(questionBankTable);

    const unitLessonSet = new Map<string, Set<string>>();
    for (const row of qbMeta) {
      if (!row.unit || !row.lesson) continue;
      const isEn = isEnQuestionRow(row.stage, row.unit, row.lesson);
      if ((track === "en") !== isEn) continue;
      if (!unitLessonSet.has(row.unit)) unitLessonSet.set(row.unit, new Set());
      unitLessonSet.get(row.unit)!.add(row.lesson);
    }

    const units = Array.from(unitLessonSet.entries())
      .map(([unit, lessonsSet]) => ({
        unit,
        lessonCount: lessonsSet.size,
        questionCount: lessonsSet.size * QUESTIONS_PER_LESSON,
      }))
      .sort((a, b) => getUnitOrderKey(a.unit) - getUnitOrderKey(b.unit));

    const totalLessons = units.reduce((acc, u) => acc + u.lessonCount, 0);

    const attempts = await db
      .select()
      .from(diagnosticAssessmentsTable)
      .where(eq(diagnosticAssessmentsTable.studentId, student.id))
      .orderBy(desc(diagnosticAssessmentsTable.id))
      .limit(10);

    const inProgress = attempts.find((a) => a.status === "in_progress") || null;
    const completedList = attempts.filter((a) => a.status === "completed");
    const latestCompleted = completedList[0] || null;
    // Compare against the previous completed attempt with the SAME scope (full vs same unit)
    const previousCompleted = latestCompleted
      ? completedList.find(
          (a) =>
            a.id !== latestCompleted.id &&
            a.mode === latestCompleted.mode &&
            (a.targetUnit || null) === (latestCompleted.targetUnit || null),
        ) || null
      : null;

    let activePlan = null;
    if (latestCompleted) {
      const [planRow] = await db
        .select()
        .from(studentStudyPlansTable)
        .where(
          and(
            eq(studentStudyPlansTable.studentId, student.id),
            eq(studentStudyPlansTable.assessmentId, latestCompleted.id),
          ),
        )
        .orderBy(desc(studentStudyPlansTable.id))
        .limit(1);
      activePlan = planRow || null;
    }

    res.json({
      track,
      questionsPerLesson: QUESTIONS_PER_LESSON,
      totalLessons,
      fullExamQuestionCount: totalLessons * QUESTIONS_PER_LESSON,
      units,
      inProgress: inProgress
        ? {
            id: inProgress.id,
            mode: inProgress.mode,
            targetUnit: inProgress.targetUnit,
            totalQuestions: inProgress.totalQuestions,
            answeredCount: Object.keys(inProgress.answers || {}).length,
            startedAt: inProgress.startedAt,
            questions: sanitizeQuestionsForClient(inProgress.questionSnapshot || []),
            answers: inProgress.answers || {},
          }
        : null,
      latestCompleted: latestCompleted
        ? {
            id: latestCompleted.id,
            mode: latestCompleted.mode,
            targetUnit: latestCompleted.targetUnit,
            attemptNumber: latestCompleted.attemptNumber,
            readinessPct: latestCompleted.readinessPct ?? 0,
            correctCount: latestCompleted.correctCount ?? 0,
            totalQuestions: latestCompleted.totalQuestions,
            completedAt: latestCompleted.completedAt,
            report: latestCompleted.reportData,
            wrongReview: buildWrongReviewList(
              latestCompleted.questionSnapshot || [],
              latestCompleted.answers || {},
            ),
          }
        : null,
      comparison:
        latestCompleted && previousCompleted
          ? {
              previousAttemptNumber: previousCompleted.attemptNumber,
              previousReadinessPct: previousCompleted.readinessPct ?? 0,
              currentReadinessPct: latestCompleted.readinessPct ?? 0,
              deltaPct: (latestCompleted.readinessPct ?? 0) - (previousCompleted.readinessPct ?? 0),
            }
          : null,
      activePlan,
      completedAttemptsCount: completedList.length,
    });
  } catch (err) {
    next(err);
  }
});

// ── 2. POST /api/learning/diagnostic/start ───────────────────────────────────
router.post("/learning/diagnostic/start", requireStudent, async (req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    const track = getDiagnosticTrack(student);
    const mode = req.body?.mode === "unit_focus" ? "unit_focus" : "full_70";
    const targetUnit = mode === "unit_focus" ? String(req.body?.targetUnit || "").trim() : null;
    const forceNew = Boolean(req.body?.forceNew);

    if (mode === "unit_focus" && !targetUnit) {
      res.status(400).json({ error: "اختر الوحدة المطلوب تقييمها أولًا." });
      return;
    }

    // Check existing in_progress attempt
    const existingAttempts = await db
      .select()
      .from(diagnosticAssessmentsTable)
      .where(eq(diagnosticAssessmentsTable.studentId, student.id))
      .orderBy(desc(diagnosticAssessmentsTable.id))
      .limit(5);

    const existingInProgress = existingAttempts.find(
      (a) => a.status === "in_progress" && a.mode === mode && (a.targetUnit || null) === (targetUnit || null),
    );
    if (existingInProgress && !forceNew) {
      res.json({
        id: existingInProgress.id,
        resumed: true,
        mode: existingInProgress.mode,
        targetUnit: existingInProgress.targetUnit,
        totalQuestions: existingInProgress.totalQuestions,
        questions: sanitizeQuestionsForClient(existingInProgress.questionSnapshot || []),
        answers: existingInProgress.answers || {},
      });
      return;
    }

    // Collect previously used question IDs from last completed attempt so re-tests bring fresh questions
    const lastCompleted = existingAttempts.find((a) => a.status === "completed");
    const avoidIds = new Set<number>(
      (lastCompleted?.questionSnapshot || []).map((q) => q.questionBankId).filter(Boolean),
    );

    // Load all candidate questions + kholasa key concepts + real student mistake counts
    const [allQb, kholasaRows, mistakeCounts] = await Promise.all([
      db.select().from(questionBankTable),
      db.select().from(lessonKholasaMaterialsTable),
      db
        .select({
          questionBankId: studentMistakesTable.questionBankId,
          cnt: sql<number>`count(*)::int`,
        })
        .from(studentMistakesTable)
        .groupBy(studentMistakesTable.questionBankId),
    ]);

    const mistakeMap = new Map<number, number>();
    for (const m of mistakeCounts) {
      if (m.questionBankId) mistakeMap.set(m.questionBankId, m.cnt);
    }

    // Map lesson -> lowercase anchor keywords from official Kholasa keyConcepts & definitions
    const lessonAnchors = new Map<string, string[]>();
    for (const km of kholasaRows) {
      const sd = km.summaryData;
      const keywords: string[] = [];
      if (Array.isArray(sd?.keyConcepts)) {
        for (const kc of sd.keyConcepts) {
          if (kc?.title) keywords.push(String(kc.title).toLowerCase());
        }
      }
      if (Array.isArray(sd?.definitions)) {
        for (const df of sd.definitions) {
          if (df?.term) keywords.push(String(df.term).toLowerCase());
        }
      }
      lessonAnchors.set(`${km.unit}|||${km.lesson}`, keywords);
    }

    // Group valid MCQ/TF questions by (unit, lesson) for this track
    const lessonCandidates = new Map<string, CandidateQ[]>();
    for (const row of allQb) {
      if (!row.unit || !row.lesson) continue;
      const isEn = isEnQuestionRow(row.stage, row.unit, row.lesson);
      if ((track === "en") !== isEn) continue;
      if (targetUnit && row.unit !== targetUnit) continue;

      const qObj = (row.question || {}) as unknown as Record<string, unknown>;
      const qType = String(qObj.questionType || "mcq");
      if (qType !== "mcq" && qType !== "true_false") continue;
      const prompt = String(qObj.prompt || "").trim();
      const options = Array.isArray(qObj.options) ? qObj.options.map((o) => String(o || "").trim()).filter(Boolean) : [];
      const correctIndex = Number(qObj.correctIndex);
      if (!prompt || options.length < 2 || !Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex >= options.length) {
        continue;
      }

      const concept = extractConceptName(row.concept, qObj, row.tags, row.lesson);
      const pillar = extractConceptPillar(concept);
      const lKey = `${row.unit}|||${row.lesson}`;
      const anchors = lessonAnchors.get(lKey) || [];
      const cl = concept.toLowerCase();
      const matchesKeyConcept = anchors.some((a) => a.length >= 3 && (cl.includes(a) || a.includes(cl)));

      if (!lessonCandidates.has(lKey)) lessonCandidates.set(lKey, []);
      lessonCandidates.get(lKey)!.push({
        id: row.id,
        unit: row.unit,
        lesson: row.lesson,
        concept,
        pillar,
        questionType: qType as "mcq" | "true_false",
        prompt,
        options,
        correctIndex,
        explanation: qObj.explanation ? String(qObj.explanation) : null,
        difficulty: String(row.difficulty || qObj.difficulty || "medium"),
        isMinistry: isMinistryAssessmentRow(row.tags, row.category),
        matchesKeyConcept,
        mistakeHits: mistakeMap.get(row.id) ?? 0,
      });
    }

    const orderedLessonKeys = Array.from(lessonCandidates.keys()).sort((a, b) => {
      const [uA, lA] = a.split("|||");
      const [uB, lB] = b.split("|||");
      return getUnitOrderKey(uA) - getUnitOrderKey(uB) || getLessonOrderKey(lA) - getLessonOrderKey(lB);
    });

    const selectedQuestions: DiagnosticQuestionItem[] = [];
    for (const lKey of orderedLessonKeys) {
      const picked = buildLessonDiagnosticQuestions(lessonCandidates.get(lKey) || [], avoidIds);
      selectedQuestions.push(...picked);
    }

    if (selectedQuestions.length < 5) {
      res.status(400).json({ error: "لا توجد أسئلة كافية حاليًا لبدء الاختبار التشخيصي." });
      return;
    }

    // Mark any previous in-progress attempt as abandoned (never hard-delete) when starting fresh
    if (forceNew) {
      await db
        .update(diagnosticAssessmentsTable)
        .set({ status: "abandoned", updatedAt: new Date() })
        .where(
          and(
            eq(diagnosticAssessmentsTable.studentId, student.id),
            eq(diagnosticAssessmentsTable.status, "in_progress"),
          ),
        );
    }

    const completedCount = existingAttempts.filter((a) => a.status === "completed").length;
    const nextAttemptNumber = completedCount + 1;
    const [created] = await db
      .insert(diagnosticAssessmentsTable)
      .values({
        studentId: student.id,
        track,
        mode,
        targetUnit,
        attemptNumber: nextAttemptNumber,
        status: "in_progress",
        totalQuestions: selectedQuestions.length,
        questionSnapshot: selectedQuestions,
        answers: {},
      })
      .returning();

    res.status(201).json({
      id: created.id,
      resumed: false,
      mode: created.mode,
      targetUnit: created.targetUnit,
      totalQuestions: created.totalQuestions,
      questions: sanitizeQuestionsForClient(selectedQuestions),
      answers: {},
    });
  } catch (err) {
    next(err);
  }
});

// ── 3. PATCH /api/learning/diagnostic/:id/answer (Auto-Save per question) ────
router.patch("/learning/diagnostic/:id/answer", requireStudent, async (req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    const id = Number(req.params.id);
    const questionIndex = Number(req.body?.questionIndex);
    const selectedIndex = Number(req.body?.selectedIndex);
    const timeMs = Math.max(0, Math.min(300_000, Number(req.body?.timeMs || 0)));

    if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(questionIndex) || questionIndex < 0 || !Number.isInteger(selectedIndex) || selectedIndex < 0) {
      res.status(400).json({ error: "بيانات الإجابة غير صالحة." });
      return;
    }

    const [attempt] = await db
      .select()
      .from(diagnosticAssessmentsTable)
      .where(and(eq(diagnosticAssessmentsTable.id, id), eq(diagnosticAssessmentsTable.studentId, student.id)))
      .limit(1);

    if (!attempt || attempt.status !== "in_progress") {
      res.status(404).json({ error: "جلسة التقييم غير متاحة أو تم تسليمها بالفعل." });
      return;
    }

    if (questionIndex >= (attempt.questionSnapshot?.length || 0)) {
      res.status(400).json({ error: "رقم السؤال غير صالح." });
      return;
    }

    const nextAnswers: Record<string, DiagnosticAnswerEntry> = {
      ...(attempt.answers || {}),
      [String(questionIndex)]: {
        selectedIndex,
        timeMs,
        answeredAt: new Date().toISOString(),
      },
    };

    await db
      .update(diagnosticAssessmentsTable)
      .set({ answers: nextAnswers, updatedAt: new Date() })
      .where(eq(diagnosticAssessmentsTable.id, attempt.id));

    res.json({ ok: true, answeredCount: Object.keys(nextAnswers).length });
  } catch (err) {
    next(err);
  }
});

// ── 4. POST /api/learning/diagnostic/:id/submit ──────────────────────────────
router.post("/learning/diagnostic/:id/submit", requireStudent, async (req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "معرّف التقييم غير صالح." });
      return;
    }

    const [attempt] = await db
      .select()
      .from(diagnosticAssessmentsTable)
      .where(and(eq(diagnosticAssessmentsTable.id, id), eq(diagnosticAssessmentsTable.studentId, student.id)))
      .limit(1);

    if (!attempt) {
      res.status(404).json({ error: "جلسة التقييم غير موجودة." });
      return;
    }

    // Idempotent guard: if already submitted (e.g. double-click or retry), return existing report & plan
    if (attempt.status === "completed" && attempt.reportData) {
      const [existingPlan] = await db
        .select()
        .from(studentStudyPlansTable)
        .where(
          and(
            eq(studentStudyPlansTable.studentId, student.id),
            eq(studentStudyPlansTable.assessmentId, attempt.id),
          ),
        )
        .orderBy(desc(studentStudyPlansTable.id))
        .limit(1);
      res.json({
        ok: true,
        assessmentId: attempt.id,
        report: attempt.reportData,
        studyPlan: existingPlan || null,
      });
      return;
    }

    // Merge any final answers sent in submit body with auto-saved answers
    const bodyAnswers = (req.body?.answers && typeof req.body.answers === "object"
      ? req.body.answers
      : {}) as Record<string, DiagnosticAnswerEntry>;
    const mergedAnswers: Record<string, DiagnosticAnswerEntry> = {
      ...(attempt.answers || {}),
      ...bodyAnswers,
    };

    const questions = attempt.questionSnapshot || [];
    const { report, durationDays, planLabel, tasks } = buildReportAndStudyPlan(questions, mergedAnswers);
    const now = new Date();

    await db
      .update(diagnosticAssessmentsTable)
      .set({
        status: "completed",
        answers: mergedAnswers,
        readinessPct: report.readinessPct,
        correctCount: report.correctCount,
        reportData: report,
        completedAt: now,
        updatedAt: now,
      })
      .where(eq(diagnosticAssessmentsTable.id, attempt.id));

    // Record wrong answers into «ركن غلطاتي» and promote mastered ones automatically (non-fatal)
    try {
      const mistakeItems: MistakeRecordingItem[] = questions.map((q, idx) => {
        const ans = mergedAnswers[String(idx)];
        const selectedOption = ans ? ans.selectedIndex : -1;
        const isCorrect = selectedOption === q.correctIndex;
        return {
          question: {
            prompt: q.prompt,
            options: q.options,
            correctIndex: q.correctIndex,
            explanation: q.explanation ?? undefined,
            questionType: q.questionType,
            unit: q.unit,
            lesson: q.lesson,
            concept: q.concept,
          },
          questionBankId: q.questionBankId,
          selectedOption,
          isCorrect,
          unit: q.unit,
          lesson: q.lesson,
          concept: q.concept,
        };
      });
      if (mistakeItems.length > 0) {
        await recordSubmissionMistakes({
          studentId: student.id,
          sourceType: "self_assessment",
          sourceId: attempt.id,
          items: mistakeItems,
        });
      }
    } catch {
      // Non-fatal
    }

    // Mark previous active plans as superseded and insert fresh personalized study plan
    await db
      .update(studentStudyPlansTable)
      .set({ status: "superseded", updatedAt: now })
      .where(and(eq(studentStudyPlansTable.studentId, student.id), eq(studentStudyPlansTable.status, "active")));

    const [studyPlan] = await db
      .insert(studentStudyPlansTable)
      .values({
        studentId: student.id,
        assessmentId: attempt.id,
        track: attempt.track,
        durationDays,
        planLabel,
        tasks,
        progressPct: 0,
        status: "active",
      })
      .returning();

    res.json({
      ok: true,
      assessmentId: attempt.id,
      report,
      studyPlan,
    });
  } catch (err) {
    next(err);
  }
});

// ── 5. PATCH /api/learning/diagnostic/plan/:planId/step ──────────────────────
router.patch("/learning/diagnostic/plan/:planId/step", requireStudent, async (req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    const planId = Number(req.params.planId);
    const dayNumber = Number(req.body?.dayNumber);
    const stepId = String(req.body?.stepId || "").trim();
    const done = Boolean(req.body?.done);

    if (!Number.isInteger(planId) || planId <= 0 || !Number.isInteger(dayNumber) || !stepId) {
      res.status(400).json({ error: "بيانات التحديث غير صالحة." });
      return;
    }

    const [plan] = await db
      .select()
      .from(studentStudyPlansTable)
      .where(and(eq(studentStudyPlansTable.id, planId), eq(studentStudyPlansTable.studentId, student.id)))
      .limit(1);

    if (!plan) {
      res.status(404).json({ error: "خطة المذاكرة غير موجودة." });
      return;
    }

    const nowIso = new Date().toISOString();
    let totalSteps = 0;
    let doneSteps = 0;
    const nextTasks = (plan.tasks || []).map((day) => {
      const nextSteps = day.steps.map((s) => {
        const updated =
          day.dayNumber === dayNumber && s.id === stepId
            ? { ...s, done, doneAt: done ? nowIso : null }
            : s;
        totalSteps += 1;
        if (updated.done) doneSteps += 1;
        return updated;
      });
      return {
        ...day,
        steps: nextSteps,
        completed: nextSteps.every((s) => s.done),
      };
    });

    const progressPct = totalSteps > 0 ? Math.round((doneSteps / totalSteps) * 100) : 0;
    const nextStatus = progressPct >= 100 ? "completed" : "active";

    const [updated] = await db
      .update(studentStudyPlansTable)
      .set({ tasks: nextTasks, progressPct, status: nextStatus, updatedAt: new Date() })
      .where(eq(studentStudyPlansTable.id, plan.id))
      .returning();

    res.json({ ok: true, studyPlan: updated });
  } catch (err) {
    next(err);
  }
});

// ── 6. GET /api/admin/learning/diagnostic/overview (Admin Cohort Analytics) ──
router.get("/admin/learning/diagnostic/overview", requireAdmin, async (_req, res, next) => {
  try {
    const completedRows = await db
      .select({
        id: diagnosticAssessmentsTable.id,
        studentId: diagnosticAssessmentsTable.studentId,
        studentName: studentsTable.name,
        studentPhone: studentsTable.phone,
        track: diagnosticAssessmentsTable.track,
        mode: diagnosticAssessmentsTable.mode,
        attemptNumber: diagnosticAssessmentsTable.attemptNumber,
        readinessPct: diagnosticAssessmentsTable.readinessPct,
        correctCount: diagnosticAssessmentsTable.correctCount,
        totalQuestions: diagnosticAssessmentsTable.totalQuestions,
        reportData: diagnosticAssessmentsTable.reportData,
        completedAt: diagnosticAssessmentsTable.completedAt,
      })
      .from(diagnosticAssessmentsTable)
      .innerJoin(studentsTable, eq(diagnosticAssessmentsTable.studentId, studentsTable.id))
      .where(eq(diagnosticAssessmentsTable.status, "completed"))
      .orderBy(desc(diagnosticAssessmentsTable.completedAt));

    const plans = await db
      .select()
      .from(studentStudyPlansTable)
      .where(inArray(studentStudyPlansTable.status, ["active", "completed"]));
    const planByStudent = new Map<number, typeof plans[number]>();
    for (const p of plans) {
      if (!planByStudent.has(p.studentId)) planByStudent.set(p.studentId, p);
    }

    // Aggregate per student (latest & first attempt) and cohort weakest units
    const byStudent = new Map<
      number,
      {
        studentId: number;
        name: string;
        phone: string;
        track: string;
        attempts: number;
        firstPct: number;
        latestPct: number;
        weakestUnit: string;
        planProgressPct: number;
        lastCompletedAt: Date | null;
      }
    >();
    const unitCohort = new Map<string, { track: string; unit: string; totalPct: number; count: number }>();

    for (const r of completedRows) {
      const pct = r.readinessPct ?? 0;
      const units = r.reportData?.unitScores || [];
      const weakest = [...units].sort((a, b) => a.pct - b.pct)[0]?.unit || "—";

      const existing = byStudent.get(r.studentId);
      if (!existing) {
        const plan = planByStudent.get(r.studentId);
        byStudent.set(r.studentId, {
          studentId: r.studentId,
          name: r.studentName,
          phone: r.studentPhone,
          track: r.track,
          attempts: 1,
          firstPct: pct,
          latestPct: pct,
          weakestUnit: weakest,
          planProgressPct: plan?.progressPct ?? 0,
          lastCompletedAt: r.completedAt,
        });
        for (const u of units) {
          const uk = `${r.track}|||${u.unit}`;
          const prev = unitCohort.get(uk) || { track: r.track, unit: u.unit, totalPct: 0, count: 0 };
          prev.totalPct += u.pct;
          prev.count += 1;
          unitCohort.set(uk, prev);
        }
      } else {
        existing.attempts += 1;
        existing.firstPct = pct; // since rows are DESC, older attempts overwrite firstPct
      }
    }

    const studentsList = Array.from(byStudent.values());
    const avgReadiness =
      studentsList.length > 0
        ? Math.round(studentsList.reduce((acc, s) => acc + s.latestPct, 0) / studentsList.length)
        : 0;

    const cohortUnits = Array.from(unitCohort.values())
      .map((u) => ({
        track: u.track,
        unit: u.unit,
        avgPct: u.count > 0 ? Math.round(u.totalPct / u.count) : 0,
        studentsCount: u.count,
      }))
      .sort((a, b) => a.avgPct - b.avgPct);

    // Essay Coach cohort telemetry (safe when table is newly created/empty)
    let essayCohort = {
      totalAttempts: 0,
      avgScorePct: 0,
      weakLessons: [] as Array<{ track: string; lesson: string; avgPct: number; attempts: number }>,
    };
    try {
      const essayRows = await db
        .select({
          track: studentEssayPracticeAttemptsTable.track,
          lesson: studentEssayPracticeAttemptsTable.lesson,
          scorePct: studentEssayPracticeAttemptsTable.scorePct,
        })
        .from(studentEssayPracticeAttemptsTable);
      if (essayRows.length > 0) {
        const sumPct = essayRows.reduce((acc, r) => acc + (r.scorePct ?? 0), 0);
        const byLesson = new Map<string, { track: string; lesson: string; sum: number; count: number }>();
        for (const r of essayRows) {
          const k = `${r.track}|||${r.lesson}`;
          const prev = byLesson.get(k) || { track: r.track, lesson: r.lesson, sum: 0, count: 0 };
          prev.sum += r.scorePct ?? 0;
          prev.count += 1;
          byLesson.set(k, prev);
        }
        essayCohort = {
          totalAttempts: essayRows.length,
          avgScorePct: Math.round(sumPct / essayRows.length),
          weakLessons: Array.from(byLesson.values())
            .map((v) => ({
              track: v.track,
              lesson: v.lesson,
              avgPct: Math.round(v.sum / v.count),
              attempts: v.count,
            }))
            .sort((a, b) => a.avgPct - b.avgPct)
            .slice(0, 6),
        };
      }
    } catch {
      // Non-fatal if table doesn't exist yet
    }

    res.json({
      totalStudentsDiagnosed: studentsList.length,
      totalCompletedExams: completedRows.length,
      avgReadinessPct: avgReadiness,
      arStudentsCount: studentsList.filter((s) => s.track === "ar").length,
      enStudentsCount: studentsList.filter((s) => s.track === "en").length,
      cohortUnits,
      students: studentsList,
      essayCohort,
    });
  } catch (err) {
    next(err);
  }
});

// ── 7. EDU (إيدو) SMART ASSISTANT ENDPOINTS ──────────────────────────────────
let eduQuickAnswersSchemaPromise: Promise<void> | null = null;
export function ensureEduQuickAnswersSchema(): Promise<void> {
  if (eduQuickAnswersSchemaPromise) return eduQuickAnswersSchemaPromise;
  eduQuickAnswersSchemaPromise = (async () => {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS edu_quick_answers (
        id SERIAL PRIMARY KEY,
        student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
        question_bank_id INTEGER NOT NULL,
        selected_option INTEGER NOT NULL,
        is_correct BOOLEAN NOT NULL DEFAULT false,
        answered_at TIMESTAMP NOT NULL DEFAULT NOW()
      );
    `);
    await db.execute(sql`
      CREATE INDEX IF NOT EXISTS idx_edu_quick_answers_student_at
      ON edu_quick_answers (student_id, answered_at DESC);
    `);
  })().catch((err) => {
    eduQuickAnswersSchemaPromise = null;
    throw err;
  });
  return eduQuickAnswersSchemaPromise;
}

export interface EduMissingItem {
  id: string;
  title: string;
  detail: string;
  actionLabel: string;
  targetTab: "quizzes" | "mistakes" | "diagnostic" | "kholasa" | "essay-exams" | "duels" | "mastaba" | "edu-quick-quiz";
  lessonTarget?: { unit: string; lesson: string };
  severity: "urgent" | "important" | "tip";
}

router.get("/learning/edu/status", requireStudent, async (req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    const track = getDiagnosticTrack(student);

    await Promise.all([ensureProgressCountersSchema(), ensureEduQuickAnswersSchema()]);

    const todayKey = getCairoDayKey();
    const fortyEightHoursAgo = new Date(Date.now() - 48 * 60 * 60 * 1000);
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const [
      attempts,
      activePlanRows,
      mistakeRow,
      dailyRow,
      waRow,
      recentDuelRow,
      totalDuelRow,
      recentDuelDaysRows,
      recentKholasaRow,
      totalKholasaRow,
      recentKholasaDaysRows,
      recentQuizRow,
      totalQuizRow,
      recentQuizDaysRows,
      recentEduQuickRow,
      totalEduQuickRow,
      recentEduQuickDaysRows,
      essayStatsRow,
      recentEssayRow,
      recentSelfAssessRow,
      progressCounters,
    ] = await Promise.all([
      db
        .select()
        .from(diagnosticAssessmentsTable)
        .where(and(eq(diagnosticAssessmentsTable.studentId, student.id),eq(diagnosticAssessmentsTable.track,track)))
        .orderBy(desc(diagnosticAssessmentsTable.id))
        .limit(5),
      db
        .select()
        .from(studentStudyPlansTable)
        .where(
          and(
            eq(studentStudyPlansTable.studentId, student.id),
            eq(studentStudyPlansTable.status, "active"),
          ),
        )
        .orderBy(desc(studentStudyPlansTable.id))
        .limit(1),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(studentMistakesTable)
        .where(
          and(
            eq(studentMistakesTable.studentId, student.id),
            eq(studentMistakesTable.mastered, false),
          ),
        )
        .then((r) => r[0]),
      db
        .select({ completed: studentDailyChallengesTable.completed })
        .from(studentDailyChallengesTable)
        .where(
          and(
            eq(studentDailyChallengesTable.studentId, student.id),
            eq(studentDailyChallengesTable.challengeDate, todayKey),
          ),
        )
        .limit(1)
        .then((r) => r[0]),
      db
        .select({ value: siteSettingsTable.value })
        .from(siteSettingsTable)
        .where(eq(siteSettingsTable.key, "contact_whatsapp"))
        .limit(1)
        .then((r) => r[0]),
      db
        .select({
          total: sql<number>`count(*)::int`,
          correct: sql<number>`count(*) filter (where ${duelAnswersTable.isCorrect} = true)::int`,
        })
        .from(duelAnswersTable)
        .where(
          and(
            eq(duelAnswersTable.studentId, student.id),
            gte(duelAnswersTable.answeredAt, fortyEightHoursAgo),
          ),
        )
        .then((r) => r[0]),
      db
        .select({ total: sql<number>`count(*)::int` })
        .from(duelAnswersTable)
        .where(eq(duelAnswersTable.studentId, student.id))
        .then((r) => r[0]),
      db
        .select({
          dayKey: sql<string>`to_char(${duelAnswersTable.answeredAt} AT TIME ZONE 'Africa/Cairo', 'YYYY-MM-DD')`,
          cnt: sql<number>`count(*)::int`,
        })
        .from(duelAnswersTable)
        .where(
          and(
            eq(duelAnswersTable.studentId, student.id),
            gte(duelAnswersTable.answeredAt, thirtyDaysAgo),
          ),
        )
        .groupBy(sql`to_char(${duelAnswersTable.answeredAt} AT TIME ZONE 'Africa/Cairo', 'YYYY-MM-DD')`),
      db.execute(sql`
        SELECT
          count(*)::int AS total,
          count(*) FILTER (WHERE is_correct = true)::int AS correct
        FROM student_lesson_solved_questions
        WHERE student_id = ${student.id} AND solved_at >= ${fortyEightHoursAgo}
      `),
      db.execute(sql`
        SELECT count(*)::int AS total
        FROM student_lesson_solved_questions
        WHERE student_id = ${student.id}
      `),
      db.execute(sql`
        SELECT
          to_char(solved_at AT TIME ZONE 'Africa/Cairo', 'YYYY-MM-DD') AS day_key,
          count(*)::int AS cnt
        FROM student_lesson_solved_questions
        WHERE student_id = ${student.id} AND solved_at >= ${thirtyDaysAgo}
        GROUP BY to_char(solved_at AT TIME ZONE 'Africa/Cairo', 'YYYY-MM-DD')
      `),
      db
        .select({
          total: sql<number>`coalesce(sum(greatest(coalesce(jsonb_array_length(${quizAttemptsTable.answers}), 1), 1)), 0)::int`,
        })
        .from(quizAttemptsTable)
        .where(
          and(
            eq(quizAttemptsTable.studentId, student.id),
            gte(quizAttemptsTable.createdAt, fortyEightHoursAgo),
          ),
        )
        .then((r) => r[0]),
      db
        .select({
          total: sql<number>`coalesce(sum(greatest(coalesce(jsonb_array_length(${quizAttemptsTable.answers}), 1), 1)), 0)::int`,
        })
        .from(quizAttemptsTable)
        .where(eq(quizAttemptsTable.studentId, student.id))
        .then((r) => r[0]),
      db
        .select({
          dayKey: sql<string>`to_char(${quizAttemptsTable.createdAt} AT TIME ZONE 'Africa/Cairo', 'YYYY-MM-DD')`,
          cnt: sql<number>`coalesce(sum(greatest(coalesce(jsonb_array_length(${quizAttemptsTable.answers}), 1), 1)), 0)::int`,
        })
        .from(quizAttemptsTable)
        .where(
          and(
            eq(quizAttemptsTable.studentId, student.id),
            gte(quizAttemptsTable.createdAt, thirtyDaysAgo),
          ),
        )
        .groupBy(sql`to_char(${quizAttemptsTable.createdAt} AT TIME ZONE 'Africa/Cairo', 'YYYY-MM-DD')`),
      db.execute(sql`
        SELECT
          count(*)::int AS total,
          count(*) FILTER (WHERE is_correct = true)::int AS correct
        FROM edu_quick_answers
        WHERE student_id = ${student.id} AND answered_at >= ${fortyEightHoursAgo}
      `),
      db.execute(sql`
        SELECT count(*)::int AS total
        FROM edu_quick_answers
        WHERE student_id = ${student.id}
      `),
      db.execute(sql`
        SELECT
          to_char(answered_at AT TIME ZONE 'Africa/Cairo', 'YYYY-MM-DD') AS day_key,
          count(*)::int AS cnt
        FROM edu_quick_answers
        WHERE student_id = ${student.id} AND answered_at >= ${thirtyDaysAgo}
        GROUP BY to_char(answered_at AT TIME ZONE 'Africa/Cairo', 'YYYY-MM-DD')
      `),
      db
        .select({
          total: sql<number>`count(*)::int`,
          avgPct: sql<number>`coalesce(round(avg(${studentEssayPracticeAttemptsTable.scorePct}))::int, 0)`,
          weakCnt: sql<number>`count(*) filter (where ${studentEssayPracticeAttemptsTable.needsReview} = true)::int`,
        })
        .from(studentEssayPracticeAttemptsTable)
        .where(and(eq(studentEssayPracticeAttemptsTable.studentId, student.id),eq(studentEssayPracticeAttemptsTable.track,track)))
        .then((r) => r[0])
        .catch(() => null),
      db
        .select({
          total: sql<number>`count(*)::int`,
        })
        .from(studentEssayPracticeAttemptsTable)
        .where(
          and(
            eq(studentEssayPracticeAttemptsTable.studentId, student.id),
            eq(studentEssayPracticeAttemptsTable.track,track),gte(studentEssayPracticeAttemptsTable.createdAt, fortyEightHoursAgo),
          ),
        )
        .then((r) => r[0])
        .catch(() => null),
      db
        .select({
          total: sql<number>`coalesce(sum(coalesce(jsonb_array_length(${selfAssessmentSessionsTable.answers}), 0)), 0)::int`,
        })
        .from(selfAssessmentSessionsTable)
        .where(
          and(
            eq(selfAssessmentSessionsTable.studentId, student.id),
            gte(selfAssessmentSessionsTable.createdAt, fortyEightHoursAgo),
          ),
        )
        .then((r) => r[0])
        .catch(() => null),
      computeStudentProgressCounters(student as typeof studentsTable.$inferSelect).catch(() => null),
    ]);
    const whatsappDigits = String(waRow?.value || "201066711545").replace(/\D/g, "") || "201066711545";

    const kholasaRecent = ((recentKholasaRow.rows?.[0] || {}) as { total?: number; correct?: number });
    const kholasaEver = ((totalKholasaRow.rows?.[0] || {}) as { total?: number });
    const kholasaDays = (recentKholasaDaysRows.rows || []) as Array<{ day_key?: string; cnt?: number }>;
    const eduQuickRecent = ((recentEduQuickRow.rows?.[0] || {}) as { total?: number; correct?: number });
    const eduQuickEver = ((totalEduQuickRow.rows?.[0] || {}) as { total?: number });
    const eduQuickDays = (recentEduQuickDaysRows.rows || []) as Array<{ day_key?: string; cnt?: number }>;

    // Compute real Cairo-timezone Streak & totalSolvedEver across ALL activity sources
    const dayCounts = new Map<string, number>();
    const addDayRows = (rows: Array<{ dayKey?: string | null; day_key?: string | null; cnt?: number | null }>) => {
      for (const r of rows) {
        const key = r.dayKey || r.day_key;
        if (key) dayCounts.set(key, (dayCounts.get(key) ?? 0) + Number(r.cnt ?? 0));
      }
    };
    addDayRows(recentDuelDaysRows);
    addDayRows(kholasaDays);
    addDayRows(recentQuizDaysRows);
    addDayRows(eduQuickDays);

    let allDiagAnswers = 0;
    let recentDiagAnswers = 0;
    for (const a of attempts) {
      const cnt = Object.keys(a.answers || {}).length;
      allDiagAnswers += cnt;
      if (a.updatedAt) {
        const d = new Date(a.updatedAt);
        if (d.getTime() >= fortyEightHoursAgo.getTime()) {
          recentDiagAnswers += cnt;
        }
        const diagDayKey = getCairoDayKey(d);
        if (cnt > 0) {
          dayCounts.set(diagDayKey, (dayCounts.get(diagDayKey) ?? 0) + cnt);
        }
      }
    }

    const essayAttemptsCount = essayStatsRow?.total ?? 0;
    const essayWeakCount = essayStatsRow?.weakCnt ?? 0;
    const essayAvgPct = essayAttemptsCount > 0 ? (essayStatsRow?.avgPct ?? 0) : null;

    const solvedToday = dayCounts.get(todayKey) ?? 0;
    const totalSolvedEver =
      (totalDuelRow?.total ?? 0) +
      Number(kholasaEver.total ?? 0) +
      (totalQuizRow?.total ?? 0) +
      Number(eduQuickEver.total ?? 0) +
      essayAttemptsCount +
      allDiagAnswers;

    const shiftCairoDayKey = (daysBack: number): string =>
      getCairoDayKey(new Date(Date.now() - daysBack * 24 * 60 * 60 * 1000));

    let streakDays = 0;
    const startOffset = solvedToday > 0 ? 0 : 1;
    for (let offset = startOffset; offset < 30; offset++) {
      const key = shiftCairoDayKey(offset);
      if ((dayCounts.get(key) ?? 0) > 0) {
        streakDays += 1;
      } else {
        break;
      }
    }
    const streakAtRisk = streakDays > 0 && solvedToday === 0;
    const solvedLast48h =
      (recentDuelRow?.total ?? 0) +
      Number(kholasaRecent.total ?? 0) +
      (recentQuizRow?.total ?? 0) +
      Number(eduQuickRecent.total ?? 0) +
      (recentEssayRow?.total ?? 0) +
      (recentSelfAssessRow?.total ?? 0) +
      recentDiagAnswers;

    const accuracySamples =
      (recentDuelRow?.total ?? 0) + Number(kholasaRecent.total ?? 0) + Number(eduQuickRecent.total ?? 0);
    const accuracyCorrect =
      (recentDuelRow?.correct ?? 0) + Number(kholasaRecent.correct ?? 0) + Number(eduQuickRecent.correct ?? 0);
    const accuracyLast48h = accuracySamples > 0 ? Math.round((accuracyCorrect / accuracySamples) * 100) : 0;

    const inProgress = attempts.find((a) => a.status === "in_progress") || null;
    const latestCompleted = attempts.find((a) => a.status === "completed") || null;
    const activePlan = activePlanRows[0] || null;

    let nextPlanStep: {
      dayNumber: number;
      title: string;
      unit: string;
      lesson: string;
      stepLabel: string;
      kind: "kholasa" | "mistakes" | "practice" | "essay";
      progressPct: number;
    } | null = null;

    if (activePlan && Array.isArray(activePlan.tasks)) {
      for (const day of activePlan.tasks) {
        const pendingStep = day.steps.find((s) => !s.done);
        if (pendingStep) {
          nextPlanStep = {
            dayNumber: day.dayNumber,
            title: day.title,
            unit: day.unit,
            lesson: day.lesson,
            stepLabel: pendingStep.label,
            kind: pendingStep.kind,
            progressPct: activePlan.progressPct,
          };
          break;
        }
      }
    }

    const weakestLesson =
      latestCompleted?.reportData?.lessonScores && latestCompleted.reportData.lessonScores.length > 0
        ? [...latestCompleted.reportData.lessonScores].sort((a, b) => a.pct - b.pct)[0]
        : null;

    const unresolvedMistakes = mistakeRow?.count ?? 0;
    const dailyChallengeCompleted = Boolean(dailyRow?.completed);

    // Build concrete, prioritized checklist of what is actually missing so the student knows
    // exactly what to complete for everything to be 100% sorted
    const missingChecklist: EduMissingItem[] = [];

    if (progressCounters && progressCounters.exams.pendingCount > 0) {
      const cnt = progressCounters.exams.pendingCount;
      const latestTitle = progressCounters.exams.latestPendingTitle;
      missingChecklist.push({
        id: "pending-exams",
        title:
          cnt === 1
            ? "امتحان أونلاين مفتوح ما اتحلّش"
            : cnt <= 10
              ? `${cnt} امتحانات أونلاين مفتوحة مستنّياك`
              : `${cnt} امتحان أونلاين مفتوح مستنّيك`,
        detail: latestTitle
          ? `أقربهم: «${latestTitle}» — ادخل امتحنه عشان درجتك تتحسب وما يفوتكش الموعد.`
          : "ادخل صفحة الاختبارات وحل الامتحانات المفتوحة المتبقية.",
        actionLabel: "ادخل الامتحان",
        targetTab: "quizzes",
        severity: "urgent",
      });
    }

    if (progressCounters && progressCounters.homework.nextPending) {
      const hwRatioText =
        progressCounters.homework.availableCount > 0
          ? ` (${progressCounters.homework.completedCount}/${progressCounters.homework.availableCount})`
          : "";
      missingChecklist.push({
        id: "pending-homework",
        title: `واجب أونلاين ناقص${hwRatioText}`,
        detail: `لسه ما سلّمتش واجب «${progressCounters.homework.nextPending.title}» — خلّصه عشان تقفّل نسبة الواجبات.`,
        actionLabel: "حل الواجب",
        targetTab: "quizzes",
        severity: "urgent",
      });
    }

    if (unresolvedMistakes > 0) {
      missingChecklist.push({
        id: "unresolved-mistakes",
        title:
          unresolvedMistakes === 1
            ? "غلطة واحدة محتاجة تتقفل في «ركن غلطاتي»"
            : unresolvedMistakes === 2
              ? "غلطتين محتاجين يتقفلوا في «ركن غلطاتي»"
              : unresolvedMistakes <= 10
                ? `${unresolvedMistakes} غلطات متراكمة في «ركن غلطاتي»`
                : `${unresolvedMistakes} غلطة متراكمة في «ركن غلطاتي»`,
        detail: "راجعها وحلّها صح مرة عشان تتقفل وما تخصمش من جاهزيتك في الامتحان.",
        actionLabel: "قفّل غلطاتك",
        targetTab: "mistakes",
        severity: unresolvedMistakes >= 5 ? "urgent" : "important",
      });
    }

    if (inProgress) {
      const ansCount = Object.keys(inProgress.answers || {}).length;
      missingChecklist.push({
        id: "resume-diagnostic",
        title: `استكمال التقييم الشامل (${ansCount}/${inProgress.totalQuestions} سؤال)`,
        detail: "كمّل باقي أسئلة التقييم عشان أطلّعلك تقرير مستواك في كل درس وخطة مذاكرة دقيقة.",
        actionLabel: "كمّل التقييم",
        targetTab: "diagnostic",
        severity: "important",
      });
    } else if (!latestCompleted) {
      missingChecklist.push({
        id: "start-diagnostic",
        title: "لسه ما عملتش «التقييم الشامل»",
        detail: "امتحن التقييم الشامل مرة واحدة عشان نكتشف أضعف الدروس عندك ونرسم خطة مذاكرة مظبوطة.",
        actionLabel: "ابدأ التقييم",
        targetTab: "diagnostic",
        severity: "important",
      });
    } else if (nextPlanStep) {
      const stepTab: EduMissingItem["targetTab"] =
        nextPlanStep.kind === "kholasa"
          ? "kholasa"
          : nextPlanStep.kind === "mistakes"
            ? "mistakes"
            : nextPlanStep.kind === "essay"
              ? "essay-exams"
              : "duels";
      missingChecklist.push({
        id: "plan-next-step",
        title: `الخطوة الجاية في خطة المذاكرة (${nextPlanStep.progressPct}%)`,
        detail: `مهمة درس «${nextPlanStep.lesson}»: ${nextPlanStep.stepLabel}.`,
        actionLabel: "نفّذ المهمة",
        targetTab: stepTab,
        lessonTarget:
          nextPlanStep.kind === "kholasa" || nextPlanStep.kind === "essay"
            ? { unit: nextPlanStep.unit, lesson: nextPlanStep.lesson }
            : undefined,
        severity: "important",
      });
    }

    if (weakestLesson && weakestLesson.pct < 75) {
      missingChecklist.push({
        id: "weakest-lesson",
        title: `رفع درس «${weakestLesson.lesson}» (${weakestLesson.pct}%)`,
        detail: "ده أضعف درس عندك دلوقتي — اسمع شرح الزتونة وحل عليه 5 أسئلة عشان يعدّي الـ 80%.",
        actionLabel: "ذاكر الدرس",
        targetTab: "kholasa",
        lessonTarget: { unit: weakestLesson.unit, lesson: weakestLesson.lesson },
        severity: "important",
      });
    }

    if (essayWeakCount > 0) {
      missingChecklist.push({
        id: "essay-weak",
        title:
          essayWeakCount === 1
            ? "سؤال مقالي واحد درجته محتاجة تقوية"
            : essayWeakCount <= 10
              ? `${essayWeakCount} أسئلة مقالية درجاتهم محتاجة تقوية`
              : `${essayWeakCount} سؤال مقالي درجاتهم محتاجة تقوية`,
        detail: "ادخل مدرب المقالي واكتب أو سمّع الإجابة النموذجية بالكامل عشان تقفّل درجة المقال.",
        actionLabel: "حسّن المقالي",
        targetTab: "essay-exams",
        severity: "important",
      });
    } else if (essayAttemptsCount === 0) {
      missingChecklist.push({
        id: "essay-try",
        title: "لسه ما اتدرّبتش على المقالي مع إيدو",
        detail: "جرّب سؤال مقالي واحد بس مع المصحح الذكي عشان تطمن على أسلوب كتابتك قبل الامتحان.",
        actionLabel: "جرّب سؤال مقالي",
        targetTab: "essay-exams",
        severity: "tip",
      });
    }

    if (streakAtRisk) {
      missingChecklist.push({
        id: "streak-risk",
        title: `أنقذ سلسلة الـ ${streakDays} أيام قبل نهاية اليوم`,
        detail: "حل سؤال واحد سريع النهارده عشان السلسلة المتواصلة ما تتكسرش.",
        actionLabel: "حل سؤال سريع",
        targetTab: "edu-quick-quiz",
        severity: "urgent",
      });
    } else if (solvedToday < 5 && missingChecklist.length < 5) {
      const rem = 5 - solvedToday;
      missingChecklist.push({
        id: "daily-goal",
        title: `هدف النهارده السريع (${solvedToday}/5 أسئلة)`,
        detail: `ناقصك ${rem} ${rem === 1 ? "سؤال" : "أسئلة"} بس النهارده عشان تنشّط ذاكرتك وتقفل وردك اليومي.`,
        actionLabel: "حل سريع",
        targetTab: "edu-quick-quiz",
        severity: "tip",
      });
    }

    const topChecklist = missingChecklist.slice(0, 5);
    const urgentOrImportantCount = topChecklist.filter((m) => m.severity !== "tip").length;

    // Fair & non-nagging moodState:
    // - "proud": actively solving strongly OR active today with zero urgent/important gaps
    // - "sad": ONLY when an established student (totalSolvedEver > 0) has been completely inactive
    //   for 48h (solvedLast48h === 0 && !dailyChallengeCompleted) AND actually has urgent/important work waiting
    // - "normal": calm, constructive guiding mode (never stuck permanently sad!)
    const moodState: "proud" | "normal" | "sad" =
      solvedLast48h >= 10 ||
      (solvedLast48h >= 5 && accuracyLast48h >= 75) ||
      (solvedToday >= 3 && urgentOrImportantCount === 0)
        ? "proud"
        : totalSolvedEver > 0 &&
            solvedLast48h === 0 &&
            !dailyChallengeCompleted &&
            urgentOrImportantCount > 0
          ? "sad"
          : "normal";

    const topSummaryTitles = topChecklist.slice(0, 2).map((m) => m.title);
    const missingSummaryText =
      topChecklist.length === 0
        ? "كل حاجة تمام ومفيش عليك واجبات ولا أخطاء متأخرة!"
        : topSummaryTitles.join(" + ");

    const weeklyActivity = Array.from({ length: 7 }, (_, index) => {
      const dayKey = shiftCairoDayKey(6 - index);
      return { dayKey, count: dayCounts.get(dayKey) ?? 0 };
    });

    res.json({
      track,
      unresolvedMistakes,
      dailyChallengeCompleted,
      whatsappNumber: whatsappDigits,
      solvedLast48h,
      accuracyLast48h,
      moodState,
      streakDays,
      solvedToday,
      streakAtRisk,
      totalSolvedEver,
      essayAttemptsCount,
      essayWeakCount,
      essayAvgPct,
      hasCompletedDiagnostic: Boolean(latestCompleted),
      latestReadinessPct: latestCompleted?.readinessPct ?? null,
      inProgressDiagnostic: inProgress
        ? {
            id: inProgress.id,
            answeredCount: Object.keys(inProgress.answers || {}).length,
            totalQuestions: inProgress.totalQuestions,
          }
        : null,
      nextPlanStep,
      weakestLesson: weakestLesson
        ? { unit: weakestLesson.unit, lesson: weakestLesson.lesson, pct: weakestLesson.pct }
        : null,
      missingChecklist: topChecklist,
      missingSummaryText,
      weeklyActivity,
    });
  } catch (err) {
    next(err);
  }
});

const EDU_SEARCH_STOP_WORDS = new Set([
  "ما", "هو", "هي", "هم", "في", "من", "الي", "علي", "عن", "مع", "او", "و", "ان", "التي", "الذي", "الذين",
  "هل", "كم", "كيف", "لماذا", "اين", "متي", "اذكر", "عرف", "وضح", "اشرح", "اختر", "الاجابه", "الصحيحه", "مما", "يلي",
  "the", "is", "are", "was", "were", "of", "in", "to", "a", "an", "and", "or", "for", "on", "at", "by", "with",
  "what", "which", "who", "how", "why", "does", "do", "did", "can", "from", "that", "this", "following", "true", "false",
]);

function normalizeEduSearchText(input: string): string {
  return String(input || "")
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function scoreEduSearchMatch(
  normQ: string,
  allTokens: string[],
  keyTokens: string[],
  primaryText: string,
  secondaryText: string,
): number {
  const normPrimary = normalizeEduSearchText(primaryText);
  const normSecondary = normalizeEduSearchText(secondaryText);
  const normHay = normSecondary ? `${normPrimary} ${normSecondary}` : normPrimary;
  if (!normPrimary) return 0;

  if (normPrimary === normQ) return 120;
  if (normPrimary.includes(normQ)) return 85;
  if (normHay.includes(normQ)) return 55;

  const activeTokens = keyTokens.length > 0 ? keyTokens : allTokens;
  if (activeTokens.length === 0) return 0;

  let primaryHits = 0;
  let hayHits = 0;
  for (const t of activeTokens) {
    if (normPrimary.includes(t)) {
      primaryHits += 1;
      hayHits += 1;
    } else if (normHay.includes(t)) {
      hayHits += 1;
    }
  }

  if (primaryHits === activeTokens.length) return 68;
  if (hayHits === activeTokens.length) return 45;

  // Partial overlap for pasted full questions (3+ meaningful words)
  if (activeTokens.length >= 3) {
    const primaryRatio = primaryHits / activeTokens.length;
    const hayRatio = hayHits / activeTokens.length;
    if (primaryHits >= 2 && primaryRatio >= 0.55) {
      return 30 + Math.round(primaryRatio * 34);
    }
    if (hayHits >= 2 && hayRatio >= 0.65) {
      return 22 + Math.round(hayRatio * 24);
    }
  }

  return 0;
}

router.get("/learning/edu/recall",requireStudent,outsideExam,async(_,res,next)=>{
  try{
    const student=assertActivePaidStudent(res);
    if(!student)return;
    const track=getStudentTrack(student);
    const [rows,[last]]=await Promise.all([
      db.select({stage:lessonKholasaMaterialsTable.stage,stages:lessonKholasaMaterialsTable.stages,
        courseId:lessonKholasaMaterialsTable.courseId,unit:lessonKholasaMaterialsTable.unit,lesson:lessonKholasaMaterialsTable.lesson,
        definitions:sql<unknown>`${lessonKholasaMaterialsTable.summaryData}->'definitions'`})
        .from(lessonKholasaMaterialsTable).where(eq(lessonKholasaMaterialsTable.isPublished,true)).orderBy(lessonKholasaMaterialsTable.id),
      db.select({report:diagnosticAssessmentsTable.reportData}).from(diagnosticAssessmentsTable)
        .where(and(eq(diagnosticAssessmentsTable.studentId,student.id),eq(diagnosticAssessmentsTable.track,track),eq(diagnosticAssessmentsTable.status,"completed")))
        .orderBy(desc(diagnosticAssessmentsTable.id)).limit(1)
    ]);
    const weak=last?.report?.lessonScores?.slice().sort((x,y)=>x.pct-y.pct)[0];
    const cards=rows.filter(row=>eduAllows(student,row)).flatMap(row=>
      (Array.isArray(row.definitions)?row.definitions:[]).map(d=>({
        term:String(d?.term||"").trim(),meaning:String(d?.meaning||d?.definition||"").trim(),
        translation:String(d?.translation||"").trim(),unit:row.unit,lesson:row.lesson
      })).filter(d=>d.term&&d.meaning));
    res.json({track,card:dailyDefinition(cards,getCairoDayKey(),student.id,weak)});
  }catch(e){next(e)}
});

router.get("/learning/edu/ask", requireStudent, outsideExam, async (req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    const rawQ = String(req.query.q || "").trim();
    const filterType = String(req.query.type || "all").trim().toLowerCase();
    if (rawQ.length < 2) {
      res.json({ query: rawQ, results: [] });
      return;
    }

    const normQ = normalizeEduSearchText(rawQ);
    if (normQ.length < 2) {
      res.json({ query: rawQ, results: [] });
      return;
    }

    const allTokens = Array.from(new Set(normQ.split(" ").filter((t) => t.length >= 2)));
    const keyTokens = allTokens.filter((t) => !EDU_SEARCH_STOP_WORDS.has(t));
    const looksLikeQuestion =
      rawQ.includes("?") ||
      rawQ.includes("؟") ||
      allTokens.length >= 4 ||
      /^(what|which|how|why|who|when|where|define|explain|compare|ما |هل |كيف |لماذا |اذكر |عرف |وضح |اشرح |اختر )/i.test(rawQ);

    const includeDefinitions = filterType === "all" || filterType === "definitions";
    const includeQuestions = filterType === "all" || filterType === "questions";

    const [kholasaRows, qbRows, essayRows] = await Promise.all([
      includeDefinitions ? db.select().from(lessonKholasaMaterialsTable) : Promise.resolve([]),
      includeQuestions ? db.select().from(questionBankTable) : Promise.resolve([]),
      includeQuestions ? db.select().from(essayQuestionBankTable) : Promise.resolve([]),
    ]);

    type EduSearchResult = {
      term: string;
      meaning: string;
      explanation?: string | null;
      translation: string | null;
      options?: string[];
      correctIndex?: number | null;
      concept?: string | null;
      unit: string;
      lesson: string;
      kind: "definition" | "concept" | "mcq" | "true_false" | "essay";
      score: number;
    };

    const definitionHits: EduSearchResult[] = [];
    const questionHits: EduSearchResult[] = [];

    for (const km of kholasaRows) {
      if (!eduAllows(student,km)) continue;
      const sd = km.summaryData;

      if (Array.isArray(sd?.definitions)) {
        for (const d of sd.definitions) {
          const term = String(d?.term || "").trim();
          const meaning = String((d as Record<string, unknown>)?.meaning || d?.definition || "").trim();
          const translation = d?.translation ? String(d.translation).trim() : null;
          if (!term || !meaning) continue;
          const score = scoreEduSearchMatch(normQ, allTokens, keyTokens, term, `${meaning} ${translation || ""}`);
          if (score > 0) {
            definitionHits.push({
              term,
              meaning,
              explanation: null,
              translation,
              unit: km.unit,
              lesson: km.lesson,
              kind: "definition",
              score: score + (looksLikeQuestion ? 0 : 8),
            });
          }
        }
      }

      if (Array.isArray(sd?.keyConcepts)) {
        for (const kc of sd.keyConcepts) {
          const term = String(kc?.title || "").trim();
          const meaning = String(kc?.description || "").trim();
          const translation = kc?.translation ? String(kc.translation).trim() : null;
          if (!term || !meaning) continue;
          const score = scoreEduSearchMatch(normQ, allTokens, keyTokens, term, `${meaning} ${translation || ""}`);
          if (score > 0) {
            definitionHits.push({
              term,
              meaning,
              explanation: null,
              translation,
              unit: km.unit,
              lesson: km.lesson,
              kind: "concept",
              score: Math.max(1, score - 5),
            });
          }
        }
      }
    }

    for (const row of qbRows) {
      if (!eduAllows(student,row)) continue;
      const qObj = row.question;
      const prompt = String(qObj?.prompt || "").trim();
      const options = Array.isArray(qObj?.options)
        ? qObj.options.map((o) => String(o || "").trim()).filter(Boolean)
        : [];
      if (!prompt || options.length < 2) continue;

      const correctIndex =
        typeof qObj?.correctIndex === "number" && qObj.correctIndex >= 0 && qObj.correctIndex < options.length
          ? qObj.correctIndex
          : 0;
      const correctText = options[correctIndex] || "";
      const explanation = qObj?.explanation ? String(qObj.explanation).trim() : null;
      const translation = String(row.translation || qObj?.translation || "").trim() || null;
      const concept = String(row.concept || qObj?.concept || "").trim() || null;
      const isTrueFalse =
        qObj?.questionType === "true_false" ||
        (options.length === 2 &&
          options.every((o) => /^(صح|خطأ|صواب|غلط|true|false)$/i.test(o.trim())));

      const score = scoreEduSearchMatch(
        normQ,
        allTokens,
        keyTokens,
        prompt,
        `${options.join(" ")} ${explanation || ""} ${translation || ""} ${concept || ""}`,
      );
      if (score > 0) {
        questionHits.push({
          term: prompt,
          meaning: correctText,
          explanation,
          translation,
          options,
          correctIndex,
          concept,
          unit: row.unit || "",
          lesson: row.lesson || "",
          kind: isTrueFalse ? "true_false" : "mcq",
          score: score + (looksLikeQuestion ? 12 : 0),
        });
      }
    }

    for (const er of essayRows) {
      if (!eduAllows(student,er)) continue;
      const prompt = String(er.prompt || "").trim();
      const modelAnswer = String(er.modelAnswer || "").trim();
      if (!prompt || !modelAnswer) continue;
      const explanation = er.explanation ? String(er.explanation).trim() : null;
      const translation = er.translation ? String(er.translation).trim() : null;

      const score = scoreEduSearchMatch(
        normQ,
        allTokens,
        keyTokens,
        prompt,
        `${modelAnswer} ${explanation || ""} ${translation || ""}`,
      );
      if (score > 0) {
        questionHits.push({
          term: prompt,
          meaning: modelAnswer,
          explanation,
          translation,
          unit: er.unit || "",
          lesson: er.lesson || "",
          kind: "essay",
          score: score + (looksLikeQuestion ? 10 : 0),
        });
      }
    }

    const dedupeAndSort = (list: EduSearchResult[]) => {
      const seen = new Set<string>();
      return list
        .sort((a, b) => b.score - a.score)
        .filter((h) => {
          const k = `${h.kind}|||${h.lesson}|||${normalizeEduSearchText(h.term).slice(0, 90)}`;
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        });
    };

    const topDefs = dedupeAndSort(definitionHits);
    const topQuestions = dedupeAndSort(questionHits);

    let results: EduSearchResult[];
    if (filterType === "definitions") {
      results = topDefs.slice(0, 8);
    } else if (filterType === "questions") {
      results = topQuestions.slice(0, 8);
    } else if (looksLikeQuestion) {
      // Student typed/pasted a question: prioritize matching questions first, then up to 2 definitions
      const pickedQuestions = topQuestions.slice(0, 6);
      const pickedDefs = topDefs.slice(0, Math.max(2, 8 - pickedQuestions.length));
      results = [...pickedQuestions, ...pickedDefs].sort((a, b) => b.score - a.score).slice(0, 8);
    } else {
      // Keyword / concept search: balanced mix of definitions + questions with answers
      const pickedDefs = topDefs.slice(0, 3);
      const pickedQuestions = topQuestions.slice(0, 5);
      const combined = [...pickedDefs, ...pickedQuestions];
      if (combined.length < 8) {
        const used = new Set(combined);
        for (const extra of [...topDefs, ...topQuestions].sort((a, b) => b.score - a.score)) {
          if (combined.length >= 8) break;
          if (!used.has(extra)) {
            used.add(extra);
            combined.push(extra);
          }
        }
      }
      results = combined.sort((a, b) => b.score - a.score).slice(0, 8);
    }

    res.json({
      query: rawQ,
      counts: {
        all: results.length,
        definitions: topDefs.length,
        questions: topQuestions.length,
      },
      results,
    });
  } catch (err) {
    next(err);
  }
});

router.get("/learning/edu/quick-question", requireStudent, outsideExam, async (req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    const track = getDiagnosticTrack(student);
    const excludeId = Number(req.query.excludeId || 0);

    // Select the latest assessment in the student's current track.
    const [latestDiag] = await db.select().from(diagnosticAssessmentsTable)
      .where(and(eq(diagnosticAssessmentsTable.studentId,student.id),eq(diagnosticAssessmentsTable.track,track),eq(diagnosticAssessmentsTable.status,"completed")))
      .orderBy(desc(diagnosticAssessmentsTable.id))
      .limit(1);

    const weakestLesson =
      latestDiag?.reportData?.lessonScores && latestDiag.reportData.lessonScores.length > 0
        ? [...latestDiag.reportData.lessonScores].sort((a, b) => a.pct - b.pct)[0]
        : null;

    const allQb = await db.select().from(questionBankTable);
    const trackValid = allQb.filter((row) => {
      if (!row.unit || !row.lesson || row.id === excludeId) return false;
      if (!eduAllows(student,row)) return false;
      const qObj = (row.question || {}) as unknown as Record<string, unknown>;
      const qType = String(qObj.questionType || "mcq");
      if (qType !== "mcq" && qType !== "true_false") return false;
      const opts = Array.isArray(qObj.options) ? qObj.options : [];
      const cIdx = Number(qObj.correctIndex);
      return Boolean(qObj.prompt) && opts.length >= 2 && Number.isInteger(cIdx) && cIdx >= 0 && cIdx < opts.length;
    });

    if (trackValid.length === 0) {
      res.status(404).json({ error: "لا توجد أسئلة متاحة حاليًا." });
      return;
    }

    // Prioritize weakest lesson 60% of the time if available
    const weakPool = weakestLesson
      ? trackValid.filter((r) => r.unit === weakestLesson.unit && r.lesson === weakestLesson.lesson)
      : [];
    const chosenPool = weakPool.length > 0 && Math.random() < 0.65 ? weakPool : trackValid;
    const picked = chosenPool[Math.floor(Math.random() * chosenPool.length)];
    const qObj = (picked.question || {}) as unknown as Record<string, unknown>;
    const concept = extractConceptName(picked.concept, qObj, picked.tags, picked.lesson || "");

    res.json({
      questionBankId: picked.id,
      unit: picked.unit || "",
      lesson: picked.lesson || "",
      concept,
      questionType: String(qObj.questionType || "mcq"),
      prompt: String(qObj.prompt || ""),
      options: (qObj.options as string[]).map((o) => String(o || "").trim()),
      correctIndex: Number(qObj.correctIndex),
      explanation: qObj.explanation ? String(qObj.explanation) : null,
      fromWeakLesson: weakPool.length > 0 && chosenPool === weakPool,
    });
  } catch (err) {
    next(err);
  }
});

router.post("/learning/edu/quick-answer", requireStudent, outsideExam, async (req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    const questionBankId = Number(req.body?.questionBankId);
    const selectedOption = Number(req.body?.selectedOption);
    if (!Number.isInteger(questionBankId) || questionBankId <= 0 || !Number.isInteger(selectedOption) || selectedOption < 0) {
      res.status(400).json({ error: "بيانات غير صالحة." });
      return;
    }

    const [row] = await db
      .select()
      .from(questionBankTable)
      .where(eq(questionBankTable.id, questionBankId))
      .limit(1);
    if (!row || !eduAllows(student,row)) {
      res.status(404).json({ error: "السؤال غير موجود." });
      return;
    }

    const qObj = (row.question || {}) as unknown as Record<string, unknown>;
    const correctIndex = Number(qObj.correctIndex);
    const isCorrect = selectedOption === correctIndex;
    const options = Array.isArray(qObj.options) ? qObj.options.map((o) => String(o || "")) : [];

    if(selectedOption>=options.length || !Number.isInteger(correctIndex)||correctIndex<0||correctIndex>=options.length){
      res.status(400).json({error:"الاختيار غير متاح."});return;
    }
    await ensureEduQuickAnswersSchema();
    await Promise.all([
      recordSubmissionMistakes({
        studentId: student.id,
        sourceType: "daily_challenge",
        sourceId: questionBankId,
        items: [
          {
            question: {
              prompt: String(qObj.prompt || ""),
              options,
              correctIndex,
              explanation: qObj.explanation ? String(qObj.explanation) : undefined,
              questionType: (String(qObj.questionType || "mcq") as "mcq" | "true_false"),
              unit: row.unit ?? undefined,
              lesson: row.lesson ?? undefined,
              concept: row.concept ?? undefined,
            },
            questionBankId: row.id,
            selectedOption,
            isCorrect,
            unit: row.unit,
            lesson: row.lesson,
            concept: row.concept,
          },
        ],
      }),
      db.execute(sql`
        INSERT INTO edu_quick_answers (student_id, question_bank_id, selected_option, is_correct, answered_at)
        VALUES (${student.id}, ${questionBankId}, ${selectedOption}, ${isCorrect}, NOW())
      `),
    ]);

    res.json({ ok: true, isCorrect, correctIndex });
  } catch (err) {
    next(err);
  }
});

router.get("/learning/edu/mastaba", requireStudent, outsideExam, async (_req, res, next) => {
  try {
    const student = res.locals.student as ApprovedStudent;
    const track = getDiagnosticTrack(student);

    const rows = await db
      .select({
        id: lessonKholasaMaterialsTable.id,
        stage: lessonKholasaMaterialsTable.stage,
        stages: lessonKholasaMaterialsTable.stages,
        courseId: lessonKholasaMaterialsTable.courseId,
        unit: lessonKholasaMaterialsTable.unit,
        lesson: lessonKholasaMaterialsTable.lesson,
        lessonOrder: lessonKholasaMaterialsTable.lessonOrder,
        audioUrl: lessonKholasaMaterialsTable.audioUrl,
        summaryData: lessonKholasaMaterialsTable.summaryData,
        isPublished: lessonKholasaMaterialsTable.isPublished,
      })
      .from(lessonKholasaMaterialsTable);

    const filtered = rows
      .filter((r) => eduAllows(student,r))
      .sort((a, b) => (a.lessonOrder || 999) - (b.lessonOrder || 999) || a.id - b.id);

    const items = filtered.map((r) => {
      const sd = (r.summaryData || {}) as Record<string, unknown>;
      const za = (sd.zatoonaAudio || {}) as {
        durationSec?: number;
        script?: string;
        coveredQuestions?: number;
        voice?: string;
        updatedAt?: string;
      };
      return {
        id: r.id,
        unit: r.unit,
        lesson: r.lesson,
        lessonOrder: r.lessonOrder,
        audioUrl: r.audioUrl || null,
        durationSec: typeof za.durationSec === "number" ? za.durationSec : null,
        script: typeof za.script === "string" ? za.script : null,
        coveredQuestions: typeof za.coveredQuestions === "number" ? za.coveredQuestions : null,
        voice: za.voice || "Puck",
      };
    });

    const readyCount = items.filter((i) => Boolean(i.audioUrl)).length;
    res.json({
      track,
      totalCount: items.length,
      readyCount,
      items,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
