import { and, asc, eq, inArray } from "drizzle-orm";
import {
  db,
  lessonKholasaMaterialsTable,
  questionBankTable,
  essayQuestionBankTable,
  quizzesTable,
} from "@workspace/db";
import type {
  GenerationConfig,
  OutlineItem,
  PresentationSlide,
  SlideLayoutFamily,
} from "./schema";
import { CATEGORY_LABELS_AR, CATEGORY_LABELS_EN, queryPresentationAssessments } from "./assessments-store";
import { LESSON_DEFINITIONS_CATALOG, resolveLessonCodeFromMaterial } from "./lesson-definitions-catalog";

export interface CurriculumSelection {
  stage?: string;
  unit?: string;
  lessons?: string[];
  quizId?: number;
}

function detectDirection(text: string, fallback: "rtl" | "ltr" = "rtl"): "rtl" | "ltr" {
  const arCount = (text.match(/[\u0600-\u06FF]/g) || []).length;
  const enCount = (text.match(/[A-Za-z]/g) || []).length;
  if (enCount > arCount * 1.4) return "ltr";
  if (arCount > 0) return "rtl";
  return fallback;
}

function inferSemanticLayoutFromKeyPoint(
  tag: string,
  title: string,
  desc: string,
): SlideLayoutFamily {
  const combined = `${tag} ${title} ${desc}`.toLowerCase();
  if (combined.includes("مقارن") || combined.includes("vs") || combined.includes("مقابل") || combined.includes("الفرق")) {
    return "comparison";
  }
  if (combined.includes("فخ") || combined.includes("خطأ") || combined.includes("أخطاء") || combined.includes("mistake") || combined.includes("انتبه")) {
    return "common_mistakes";
  }
  if (combined.includes("مراحل") || combined.includes("خطوات") || combined.includes("1)") || combined.includes("2)") || combined.includes("process") || combined.includes("step")) {
    return "process";
  }
  if (combined.includes("معماري") || combined.includes("خادم") || combined.includes("client") || combined.includes("server") || combined.includes("database")) {
    return "architecture";
  }
  if (combined.includes("```") || combined.includes("function ") || combined.includes("const ") || combined.includes("html") || combined.includes("sql")) {
    return "code_explanation";
  }
  if (combined.includes("سبب") && combined.includes("نتيج")) {
    return "cause_effect";
  }
  if (combined.includes("مميزات") || combined.includes("عيوب") || combined.includes("advantages")) {
    return "pros_cons";
  }
  if (combined.includes("تعريف") || combined.includes("ما هو") || combined.includes("what is")) {
    return "definition";
  }
  return "concept_explanation";
}

function splitNumberedSteps(text: string): string[] {
  const parts = text
    .split(/(?=(?:^|\s)\d+[\)\.\-]\s)/g)
    .map((s) => s.replace(/^\s*\d+[\)\.\-]\s*/, "").trim())
    .filter((s) => s.length > 4);
  return parts.length >= 2 ? parts : [];
}

/**
 * Fetches curriculum materials + question banks + optional quiz and builds a 100% Strict-Source
 * semantic slide deck with zero external or hallucinated additions.
 */
export async function buildStrictDeckFromPlatform(
  selection: CurriculumSelection,
  config: GenerationConfig,
): Promise<{
  title: string;
  subtitle: string;
  slides: PresentationSlide[];
  outline: OutlineItem[];
  sourceRefs: string[];
  rawSourceText: string;
}> {
  const isLanguagesStage = Boolean(
    selection.stage &&
      (selection.stage.includes("لغات") || selection.stage.toLowerCase().includes("languages")),
  );
  const defaultDir: "rtl" | "ltr" =
    config.language === "en" ? "ltr" : config.language === "ar" ? "rtl" : isLanguagesStage ? "ltr" : "rtl";

  const slides: PresentationSlide[] = [];
  const sourceRefs = new Set<string>();
  const rawChunks: string[] = [];
  let slideIdx = 1;
  const nextId = (prefix: string) => `${prefix}-${slideIdx++}`;

  // Mode A: Build directly from a Published Quiz (for post-exam review!)
  if (selection.quizId) {
    const [quiz] = await db
      .select()
      .from(quizzesTable)
      .where(eq(quizzesTable.id, selection.quizId))
      .limit(1);
    if (!quiz) throw new Error("الاختبار المحدد غير موجود");

    const dir = detectDirection(quiz.title, defaultDir);
    const quizRef = `اختبار #${quiz.id}: ${quiz.title}`;
    sourceRefs.add(quizRef);
    rawChunks.push(`# ${quiz.title}\nالمرحلة: ${quiz.stage || ""}\nالوحدة: ${quiz.unit || ""}`);

    const questions = Array.isArray(quiz.questions) ? quiz.questions : [];
    const mcqCount = questions.filter((q) => (q.options?.length || 0) >= 3).length;
    const tfCount = questions.filter((q) => (q.options?.length || 0) === 2).length;
    const essayCount = questions.filter((q) => q.questionType === "essay" || !q.options?.length).length;

    slides.push({
      id: nextId("cover"),
      layout: "cover",
      layoutVariant: 0,
      direction: dir,
      eyebrow: quiz.stage || "مراجعة اختبار",
      title: quiz.title,
      subtitle: [quiz.unit, quiz.lesson].filter(Boolean).join(" · ") || "مراجعة تفاعلية لأسئلة الاختبار",
      items: [
        { title: "إجمالي الأسئلة", body: `${questions.length}`, metric: String(questions.length) },
        { title: "اختيار من متعدد", body: `${mcqCount}`, metric: String(mcqCount) },
        { title: "صواب وخطأ", body: `${tfCount}`, metric: String(tfCount) },
        { title: "مقالي", body: `${essayCount}`, metric: String(essayCount) },
      ],
      sourceRef: quizRef,
      speakerNotes: `شريحة غلاف مراجعة اختبار: ${quiz.title}. ابدأ بتوضيح عدد الأسئلة للطلاب ثم انتقل سؤالاً بسؤال.`,
    });

    const filteredQs = questions
      .filter((q) => {
        const isEssay = q.questionType === "essay" || !q.options || q.options.length === 0;
        const isTf = !isEssay && q.options.length === 2;
        if (isEssay) return config.includeEssay;
        if (isTf) return config.includeTrueFalse;
        return config.includeMcq;
      })
      .slice(0, config.maxQuestions || 150);

    filteredQs.forEach((q, idx) => {
      const isEssay = q.questionType === "essay" || !q.options || q.options.length === 0;
      const isTf = !isEssay && q.options.length === 2;
      const qDir = detectDirection(q.prompt, dir);
      rawChunks.push(`سؤال ${idx + 1}: ${q.prompt}`);
      slides.push({
        id: nextId("q"),
        layout: isEssay ? "essay_question" : isTf ? "tf_question" : "mcq_question",
        layoutVariant: 0,
        direction: qDir,
        eyebrow: `${isEssay ? "سؤال مقالي" : isTf ? "صواب أم خطأ" : "اختيار من متعدد"} · ${idx + 1} من ${filteredQs.length}`,
        title: q.prompt,
        subtitle: q.lesson || q.unit || undefined,
        sourceRef: `${quizRef} · س${idx + 1}`,
        speakerNotes: q.explanation || `الإجابة الصحيحة: ${q.correctAnswer || (q.options && q.correctIndex !== undefined ? q.options[q.correctIndex] : "")}`,
        questionData: {
          questionType: isEssay ? "essay" : isTf ? "true_false" : "mcq",
          prompt: q.prompt,
          options: q.options,
          correctIndex: q.correctIndex,
          correctAnswer: q.correctAnswer,
          modelAnswer: isEssay ? q.correctAnswer || q.explanation : undefined,
          explanation: q.explanation,
          timerSeconds: config.questionTimerSeconds || undefined,
        },
      });
    });

    const outline: OutlineItem[] = slides.map((s) => ({
      id: s.id,
      title: s.title.slice(0, 90),
      layout: s.layout,
      summary: s.eyebrow || s.subtitle || "",
      sourceRef: s.sourceRef,
      questionType: s.questionData?.questionType,
    }));

    return {
      title: quiz.title,
      subtitle: quiz.stage || "",
      slides,
      outline,
      sourceRefs: Array.from(sourceRefs),
      rawSourceText: rawChunks.join("\n"),
    };
  }

  // Mode B: Build from Platform Curriculum (lesson_kholasa_materials + question_bank + essay_question_bank)
  const kholasaConds = [];
  const qbConds = [];
  const essayConds = [];

  if (selection.stage) {
    kholasaConds.push(eq(lessonKholasaMaterialsTable.stage, selection.stage));
    qbConds.push(eq(questionBankTable.stage, selection.stage));
    essayConds.push(eq(essayQuestionBankTable.stage, selection.stage));
  }
  if (selection.unit && selection.unit !== "all") {
    kholasaConds.push(eq(lessonKholasaMaterialsTable.unit, selection.unit));
    qbConds.push(eq(questionBankTable.unit, selection.unit));
    essayConds.push(eq(essayQuestionBankTable.unit, selection.unit));
  }
  if (selection.lessons && selection.lessons.length > 0) {
    kholasaConds.push(inArray(lessonKholasaMaterialsTable.lesson, selection.lessons));
    qbConds.push(inArray(questionBankTable.lesson, selection.lessons));
    essayConds.push(inArray(essayQuestionBankTable.lesson, selection.lessons));
  }

  const hasManualPickEarly = Array.isArray(config.selectedQuestionKeys) && config.selectedQuestionKeys.length > 0;
  const wantAssessments = config.questionSource !== "bank_only";
  const wantBank = config.questionSource !== "assessments_only";

  const [materials, qbRows, essayRows, assessmentRows] = await Promise.all([
    config.includeExplanation || config.includeDefinitions
      ? db
          .select()
          .from(lessonKholasaMaterialsTable)
          .where(kholasaConds.length ? and(...kholasaConds) : undefined)
          .orderBy(asc(lessonKholasaMaterialsTable.lessonOrder), asc(lessonKholasaMaterialsTable.id))
      : Promise.resolve([] as (typeof lessonKholasaMaterialsTable.$inferSelect)[]),
    wantBank && (hasManualPickEarly || config.includeMcq || config.includeTrueFalse)
      ? db
          .select()
          .from(questionBankTable)
          .where(qbConds.length ? and(...qbConds) : undefined)
          .orderBy(asc(questionBankTable.id))
      : Promise.resolve([] as (typeof questionBankTable.$inferSelect)[]),
    wantBank && (hasManualPickEarly || config.includeEssay)
      ? db
          .select()
          .from(essayQuestionBankTable)
          .where(essayConds.length ? and(...essayConds) : undefined)
          .orderBy(asc(essayQuestionBankTable.id))
      : Promise.resolve([] as (typeof essayQuestionBankTable.$inferSelect)[]),
    wantAssessments && (hasManualPickEarly || config.includeMcq || config.includeTrueFalse || config.includeEssay)
      ? queryPresentationAssessments({
          stage: selection.stage,
          unit: selection.unit,
          lessons: selection.lessons,
          category: config.assessmentCategory || "all",
          model: config.assessmentModel || "all",
        })
      : Promise.resolve([]),
  ]);

  const isPureAssessments = config.questionSource === "assessments_only";
  const catFilterTag =
    config.assessmentCategory && config.assessmentCategory !== "all"
      ? isLanguagesStage
        ? CATEGORY_LABELS_EN[config.assessmentCategory] || ""
        : CATEGORY_LABELS_AR[config.assessmentCategory] || ""
      : "";
  const modelFilterTag =
    config.assessmentModel && config.assessmentModel !== "all"
      ? isLanguagesStage
        ? `Model ${config.assessmentModel}`
        : `نموذج ${config.assessmentModel}`
      : "";
  const filterSuffix = [catFilterTag, modelFilterTag].filter(Boolean).join(" · ");

  const baseTitle =
    selection.lessons?.length === 1
      ? selection.lessons[0]
      : selection.lessons && selection.lessons.length > 1
        ? `${selection.unit || (isLanguagesStage ? "Selected Lessons" : "دروس مختارة")} (${selection.lessons.length} ${isLanguagesStage ? "Lessons" : "دروس"})`
        : selection.unit && selection.unit !== "all"
          ? selection.unit
          : isLanguagesStage
            ? "All Units (Units 1–4)"
            : "جميع الوحدات (الوحدات 1–4)";

  const deckTitle = isPureAssessments
    ? isLanguagesStage
      ? `Ministry Assessments — ${baseTitle}`
      : `تقييمات الوزارة المحلولة — ${baseTitle}`
    : baseTitle;

  const deckSubtitleParts: string[] = [];
  if (filterSuffix) deckSubtitleParts.push(filterSuffix);
  if (selection.lessons?.length === 1 && selection.unit) deckSubtitleParts.push(selection.unit);
  if (selection.stage) deckSubtitleParts.push(selection.stage);
  const deckSubtitle = deckSubtitleParts.join(" · ");

  type UnifiedQ = {
    qKey: string;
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
    subtitle?: string;
    badgePrefix: string;
    sourceRef: string;
    isOfficialAssessment: boolean;
  };

  const normPrompt = (txt: string) =>
    txt
      .toLowerCase()
      .replace(/[؟?!.,:؛«»"'\(\)\s]+/g, "")
      .trim();

  const seenMcq = new Set<string>();
  const seenTf = new Set<string>();
  const seenEssay = new Set<string>();
  const unifiedMcq: UnifiedQ[] = [];
  const unifiedTf: UnifiedQ[] = [];
  const unifiedEssay: UnifiedQ[] = [];

  // Official Ministry Assessments FIRST (classwork / homework / weekly_assessment A, B, C)
  for (const a of assessmentRows) {
    const isEnAssessment = a.external_id.startsWith("EN-");
    const catLabel = isEnAssessment
      ? CATEGORY_LABELS_EN[a.assessment_category] || "Official Assessment"
      : CATEGORY_LABELS_AR[a.assessment_category] || "تقييم رسمي";
    const modelTag = isEnAssessment
      ? a.model
        ? ` · Model ${a.model}`
        : a.period
          ? ` · Period ${a.period}`
          : ""
      : a.model
        ? ` · نموذج ${a.model}`
        : a.period
          ? ` · حصة ${a.period}`
          : "";
    const pageTag =
      a.source_meta?.assessment_page_start
        ? isEnAssessment
          ? ` · pp. ${a.source_meta.assessment_page_start}${a.source_meta.assessment_page_end ? `–${a.source_meta.assessment_page_end}` : ""}`
          : ` · ص ${a.source_meta.assessment_page_start}${a.source_meta.assessment_page_end ? `–${a.source_meta.assessment_page_end}` : ""}`
        : "";
    const srcRef = isEnAssessment
      ? `Ministry Assessments (${a.external_id})${pageTag}`
      : `تقييمات الوزارة (${a.external_id})${pageTag}`;
    const key = normPrompt(a.prompt);

    if (a.question_type === "mcq") {
      if (!isPureAssessments && seenMcq.has(key)) continue;
      seenMcq.add(key);
      unifiedMcq.push({
        qKey: `assess:${a.external_id}`,
        questionId: a.id,
        questionType: "mcq",
        prompt: a.prompt,
        options: Array.isArray(a.options) ? a.options : [],
        correctIndex: a.correct_index ?? undefined,
        correctAnswer: a.correct_answer ?? undefined,
        explanation:
          a.note ||
          (a.correct_answer
            ? isEnAssessment
              ? `Correct Answer: ${a.correct_answer}`
              : `الإجابة الصحيحة: ${a.correct_answer}`
            : undefined),
        concept: `${catLabel}${modelTag}`,
        subtitle: a.lesson,
        badgePrefix: `${catLabel}${modelTag}`,
        sourceRef: srcRef,
        isOfficialAssessment: true,
      });
    } else if (a.question_type === "true_false") {
      if (!isPureAssessments && seenTf.has(key)) continue;
      seenTf.add(key);
      unifiedTf.push({
        qKey: `assess:${a.external_id}`,
        questionId: a.id,
        questionType: "true_false",
        prompt: a.prompt,
        options:
          Array.isArray(a.options) && a.options.length === 2
            ? a.options
            : isEnAssessment
              ? ["True", "False"]
              : ["صواب", "خطأ"],
        correctIndex: a.correct_index ?? undefined,
        correctAnswer: a.correct_answer ?? undefined,
        explanation:
          a.note ||
          (a.correct_answer
            ? isEnAssessment
              ? `Correct Answer: ${a.correct_answer}`
              : `الإجابة الصحيحة: ${a.correct_answer}`
            : undefined),
        concept: `${catLabel}${modelTag}`,
        subtitle: a.lesson,
        badgePrefix: `${catLabel}${modelTag}`,
        sourceRef: srcRef,
        isOfficialAssessment: true,
      });
    } else if (a.question_type === "essay") {
      if (!isPureAssessments && seenEssay.has(key)) continue;
      seenEssay.add(key);
      unifiedEssay.push({
        qKey: `assess:${a.external_id}`,
        questionId: a.id,
        questionType: "essay",
        prompt: a.prompt,
        modelAnswer: a.model_answer || a.correct_answer || undefined,
        explanation: a.note || undefined,
        concept: `${catLabel}${modelTag}`,
        subtitle: a.lesson,
        badgePrefix: `${catLabel}${modelTag}`,
        sourceRef: srcRef,
        isOfficialAssessment: true,
      });
    }
  }

  // Platform Question Bank (MCQ + True/False) — deduplicated seamlessly
  for (const row of qbRows) {
    const q = row.question;
    if (!q?.prompt) continue;
    const key = normPrompt(q.prompt);
    const optLen = Array.isArray(q.options) ? q.options.length : 0;
    if (optLen === 2) {
      if (seenTf.has(key)) continue;
      seenTf.add(key);
      unifiedTf.push({
        qKey: `qb:${row.id}`,
        questionId: row.id,
        questionType: "true_false",
        prompt: q.prompt,
        options: q.options || ["صواب", "خطأ"],
        correctIndex: q.correctIndex,
        correctAnswer: q.correctAnswer,
        explanation: q.explanation,
        difficulty: row.difficulty,
        points: row.points,
        concept: row.concept || undefined,
        subtitle: row.lesson || row.unit || undefined,
        badgePrefix: "صواب أم خطأ",
        sourceRef: `بنك الأسئلة #${row.id}`,
        isOfficialAssessment: false,
      });
    } else if (optLen >= 3) {
      if (seenMcq.has(key)) continue;
      seenMcq.add(key);
      unifiedMcq.push({
        qKey: `qb:${row.id}`,
        questionId: row.id,
        questionType: "mcq",
        prompt: q.prompt,
        options: q.options || [],
        correctIndex: q.correctIndex,
        correctAnswer: q.correctAnswer,
        explanation: q.explanation,
        difficulty: row.difficulty,
        points: row.points,
        concept: row.concept || undefined,
        subtitle: row.lesson || row.unit || undefined,
        badgePrefix: "اختيار من متعدد",
        sourceRef: `بنك الأسئلة #${row.id}`,
        isOfficialAssessment: false,
      });
    }
  }

  // Platform Essay Question Bank — deduplicated seamlessly
  for (const row of essayRows) {
    if (!row.prompt) continue;
    const key = normPrompt(row.prompt);
    if (seenEssay.has(key)) continue;
    seenEssay.add(key);
    unifiedEssay.push({
      qKey: `essay:${row.id}`,
      questionId: row.id,
      questionType: "essay",
      prompt: row.prompt,
      modelAnswer: row.modelAnswer,
      explanation: row.explanation || undefined,
      difficulty: row.difficulty,
      points: row.points,
      subtitle: row.lesson || row.unit || undefined,
      badgePrefix: "سؤال مقالي",
      sourceRef: `بنك المقالي #${row.id}`,
      isOfficialAssessment: false,
    });
  }

  // Optional hand-picked individual question filter ("اختار براحتى")
  const hasManualSelection = Array.isArray(config.selectedQuestionKeys) && config.selectedQuestionKeys.length > 0;
  let finalMcqPool = unifiedMcq;
  let finalTfPool = unifiedTf;
  let finalEssayPool = unifiedEssay;

  if (hasManualSelection) {
    const pickedSet = new Set(config.selectedQuestionKeys);
    finalMcqPool = unifiedMcq.filter((q) => pickedSet.has(q.qKey));
    finalTfPool = unifiedTf.filter((q) => pickedSet.has(q.qKey));
    finalEssayPool = unifiedEssay.filter((q) => pickedSet.has(q.qKey));
  }

  // Compute BALANCED per-type quotas (or unlimited ALL when requested!)
  const hasExplicitLimits =
    config.mcqLimit !== undefined ||
    config.tfLimit !== undefined ||
    config.essayLimit !== undefined ||
    Boolean(config.includeAllMcq) ||
    Boolean(config.includeAllTf) ||
    Boolean(config.includeAllEssay);
  let mcqQuota = config.includeMcq ? finalMcqPool.length : 0;
  let tfQuota = config.includeTrueFalse ? finalTfPool.length : 0;
  let essayQuota = config.includeEssay ? finalEssayPool.length : 0;

  if (hasManualSelection) {
    // Respect exact hand-picked questions with zero truncation!
    mcqQuota = finalMcqPool.length;
    tfQuota = finalTfPool.length;
    essayQuota = finalEssayPool.length;
  } else if (hasExplicitLimits) {
    mcqQuota = config.includeMcq
      ? config.includeAllMcq
        ? finalMcqPool.length
        : Math.min(finalMcqPool.length, config.mcqLimit ?? 10)
      : 0;
    tfQuota = config.includeTrueFalse
      ? config.includeAllTf
        ? finalTfPool.length
        : Math.min(finalTfPool.length, config.tfLimit ?? 8)
      : 0;
    essayQuota = config.includeEssay
      ? config.includeAllEssay
        ? finalEssayPool.length
        : Math.min(finalEssayPool.length, config.essayLimit ?? 10)
      : 0;
  } else {
    const totalBudget = config.maxQuestions === 0 ? 2000 : Math.max(3, config.maxQuestions ?? 30);
    const activeTypes = [
      config.includeMcq && finalMcqPool.length > 0 ? "mcq" : null,
      config.includeTrueFalse && finalTfPool.length > 0 ? "tf" : null,
      config.includeEssay && finalEssayPool.length > 0 ? "essay" : null,
    ].filter(Boolean) as Array<"mcq" | "tf" | "essay">;

    if (activeTypes.length > 0) {
      const baseShare = Math.max(1, Math.floor(totalBudget / activeTypes.length));
      mcqQuota = activeTypes.includes("mcq") ? Math.min(finalMcqPool.length, baseShare) : 0;
      tfQuota = activeTypes.includes("tf") ? Math.min(finalTfPool.length, baseShare) : 0;
      essayQuota = activeTypes.includes("essay") ? Math.min(finalEssayPool.length, baseShare) : 0;

      // Redistribute any leftover budget fairly across types with remaining questions
      let remaining = totalBudget - (mcqQuota + tfQuota + essayQuota);
      while (remaining > 0) {
        let progressed = false;
        if (activeTypes.includes("mcq") && mcqQuota < finalMcqPool.length && remaining > 0) {
          mcqQuota++;
          remaining--;
          progressed = true;
        }
        if (activeTypes.includes("tf") && tfQuota < finalTfPool.length && remaining > 0) {
          tfQuota++;
          remaining--;
          progressed = true;
        }
        if (activeTypes.includes("essay") && essayQuota < finalEssayPool.length && remaining > 0) {
          essayQuota++;
          remaining--;
          progressed = true;
        }
        if (!progressed) break;
      }
    }
  }

  // 1. Cover Slide
  const coveredAssessmentLessons = new Set(assessmentRows.map((a) => a.lesson_code)).size;
  const coverItems = isPureAssessments
    ? [
        {
          title: isLanguagesStage ? "Total Assessment Qs" : "إجمالي أسئلة التقييم",
          body: `${mcqQuota + tfQuota + essayQuota}`,
          metric: String(mcqQuota + tfQuota + essayQuota),
        },
        {
          title: isLanguagesStage ? "Multiple Choice (MCQ)" : "اختيار من متعدد",
          body: `${mcqQuota}`,
          metric: String(mcqQuota),
        },
        {
          title: isLanguagesStage ? "Essay + Model Answers" : "مقالي بالإجابة النموذجية",
          body: `${essayQuota}`,
          metric: String(essayQuota),
        },
        {
          title: isLanguagesStage ? "Lessons Covered" : "الدروس المغطاة",
          body: `${coveredAssessmentLessons}`,
          metric: String(coveredAssessmentLessons),
        },
      ]
    : [
        { title: "دروس الشرح", body: `${materials.length}`, metric: String(materials.length) },
        { title: "اختيار من متعدد", body: `${mcqQuota} من ${unifiedMcq.length}`, metric: String(mcqQuota) },
        { title: "صواب وخطأ", body: `${tfQuota} من ${unifiedTf.length}`, metric: String(tfQuota) },
        { title: "أسئلة مقالية", body: `${essayQuota} من ${unifiedEssay.length}`, metric: String(essayQuota) },
      ];

  slides.push({
    id: nextId("cover"),
    layout: "cover",
    layoutVariant: 0,
    direction: isLanguagesStage ? "ltr" : detectDirection(deckTitle, defaultDir),
    eyebrow: isPureAssessments
      ? isLanguagesStage
        ? "Official Ministry Assessments · Solved"
        : "تقييمات الوزارة الرسمية المحلولة"
      : selection.stage || "المنصة التعليمية",
    title: deckTitle,
    subtitle: deckSubtitle,
    items: coverItems,
    sourceRef: `المنهج والتقييمات الرسمية · ${deckTitle}`,
    speakerNotes: `عرض تفاعلي مبني 100% من محتوى المنهج المرفوع وتقييمات الوزارة وبنك الأسئلة المعتمد لـ: ${deckTitle}.`,
  });

  // 2. Explanation, Key Concepts, Official Diagrams, Complete Audited Definitions & Exam Tips
  const normTerm = (txt: string) =>
    String(txt || "")
      .toLowerCase()
      .replace(/[\u064B-\u065F\u0670]/g, "")
      .replace(/[أإآ]/g, "ا")
      .replace(/ة/g, "ه")
      .replace(/ى/g, "ي")
      .replace(/[؟?!.,:؛«»"'\(\)\[\]—–\-\s]+/g, "")
      .trim();

  for (const mat of materials) {
    const lessonRef = isLanguagesStage ? `Kholasa · ${mat.lesson}` : `الخلاصة · ${mat.lesson}`;
    sourceRefs.add(lessonRef);
    const matDir: "rtl" | "ltr" = isLanguagesStage ? "ltr" : detectDirection(`${mat.unit} ${mat.lesson}`, defaultDir);
    const summary: any = mat.summaryData || {};
    const lessonCode = resolveLessonCodeFromMaterial(mat.unit, mat.lesson);
    const catalog = lessonCode ? LESSON_DEFINITIONS_CATALOG[lessonCode] : null;

    // Resolve Learning Objectives (DB + Official Textbook Catalog)
    const rawObjectives: string[] = [];
    const seenObj = new Set<string>();
    const addObj = (o: unknown) => {
      const s = String(o || "").trim();
      if (!s) return;
      const k = normTerm(s);
      if (seenObj.has(k)) return;
      seenObj.add(k);
      rawObjectives.push(s);
    };
    if (Array.isArray(mat.objectives)) mat.objectives.forEach(addObj);
    if (catalog) {
      (isLanguagesStage ? catalog.learningObjectivesEn : catalog.learningObjectivesAr).forEach(addObj);
    }

    if (materials.length > 1) {
      slides.push({
        id: nextId("sec"),
        layout: "section_divider",
        layoutVariant: 0,
        direction: matDir,
        eyebrow: mat.unit,
        title: mat.lesson,
        subtitle: rawObjectives[0] || undefined,
        bullets: rawObjectives.length ? rawObjectives.slice(0, 4) : undefined,
        sourceRef: lessonRef,
      });
    } else if (config.includeExplanation && rawObjectives.length > 0) {
      slides.push({
        id: nextId("obj"),
        layout: "concept_explanation",
        layoutVariant: 0,
        direction: matDir,
        eyebrow: isLanguagesStage ? `Learning Objectives · ${mat.lesson}` : `أهداف التعلم · ${mat.lesson}`,
        title: isLanguagesStage ? `Learning Objectives — ${mat.lesson}` : `أهداف التعلم — ${mat.lesson}`,
        bullets: rawObjectives.slice(0, 5),
        sourceRef: lessonRef,
        speakerNotes: isLanguagesStage
          ? `Review the official textbook learning objectives before explaining ${mat.lesson}.`
          : `استعرض أهداف التعلم الرسمية من الكتاب الوزاري قبل بدء شرح ${mat.lesson}.`,
      });
    }

    // Structured sections if populated
    if (config.includeExplanation && Array.isArray(mat.structuredSections) && mat.structuredSections.length > 0) {
      for (const sec of mat.structuredSections as any[]) {
        const secTitle = String(sec.title || "").trim();
        const secBody = String(sec.body || "").trim();
        if (!secTitle && !secBody) continue;
        rawChunks.push(`## ${secTitle}\n${secBody}`);
        const layout = inferSemanticLayoutFromKeyPoint("", secTitle, secBody);
        const steps = splitNumberedSteps(secBody);
        slides.push({
          id: nextId("exp"),
          layout: steps.length >= 2 ? "process" : layout,
          layoutVariant: 0,
          direction: detectDirection(`${secTitle} ${secBody}`, matDir),
          eyebrow: mat.lesson,
          title: secTitle || mat.lesson,
          body: steps.length >= 2 ? undefined : secBody,
          bullets: steps.length >= 2 ? steps : undefined,
          takeaway: sec.keyTakeaway || undefined,
          sourceRef: lessonRef,
          speakerNotes: sec.keyTakeaway ? `معلومة مهمة للتأكيد عليها: ${sec.keyTakeaway}` : undefined,
        });
      }
    }

    // Summary keyConcepts & keyPoints -> intelligently choose semantic layout per concept!
    const rawConcepts: any[] = [
      ...(Array.isArray(summary.keyConcepts) ? summary.keyConcepts : []),
      ...(Array.isArray(summary.keyPoints) ? summary.keyPoints : []),
    ];
    if (config.includeExplanation && rawConcepts.length > 0) {
      const commonMistakeItems: Array<{ title: string; body: string; tag?: string }> = [];
      const coreMapNodes: Array<{ id: string; label: string; sublabel?: string }> = [];

      for (const kp of rawConcepts) {
        if (!kp || typeof kp !== "object") continue;
        const tag = String(kp.tag || "").trim();
        const title = String(kp.title || kp.name || "").trim();
        const desc = String(kp.description || kp.body || kp.summary || "").trim();
        if (!title && !desc) continue;
        rawChunks.push(`- [${tag}] ${title}: ${desc}`);

        const semantic = inferSemanticLayoutFromKeyPoint(tag, title, desc);

        if (semantic === "common_mistakes") {
          commonMistakeItems.push({ title, body: desc, tag: tag || (isLanguagesStage ? "Common Trap" : "فخ شائع") });
          continue;
        }

        coreMapNodes.push({ id: `n-${coreMapNodes.length + 1}`, label: title, sublabel: tag || undefined });

        const steps = splitNumberedSteps(desc);
        if (steps.length >= 2) {
          slides.push({
            id: nextId("proc"),
            layout: "process",
            layoutVariant: 0,
            direction: detectDirection(`${title} ${desc}`, matDir),
            eyebrow: tag || mat.lesson,
            title,
            items: steps.map((s, i) => ({
              title: isLanguagesStage ? `Step ${i + 1}` : `المرحلة ${i + 1}`,
              body: s,
              metric: String(i + 1),
            })),
            takeaway: kp.translation || undefined,
            sourceRef: lessonRef,
            speakerNotes: desc,
          });
        } else if (semantic === "comparison") {
          const sentences = desc.split(/[\.\n؛]+/).map((x) => x.trim()).filter(Boolean);
          const half = Math.max(1, Math.ceil(sentences.length / 2));
          slides.push({
            id: nextId("cmp"),
            layout: "comparison",
            layoutVariant: 0,
            direction: detectDirection(`${title} ${desc}`, matDir),
            eyebrow: tag || (isLanguagesStage ? "Key Comparison" : "مقارنة محورية"),
            title,
            leftColumn: {
              title: sentences[0]?.split(":")[0]?.slice(0, 42) || (isLanguagesStage ? "Side A" : "الطرف الأول"),
              points: sentences.slice(0, half),
            },
            rightColumn: {
              title: sentences[half]?.split(":")[0]?.slice(0, 42) || (isLanguagesStage ? "Side B" : "الطرف الثاني"),
              points: sentences.slice(half).length ? sentences.slice(half) : sentences.slice(0, 1),
            },
            takeaway: kp.translation || undefined,
            sourceRef: lessonRef,
            speakerNotes: desc,
          });
        } else {
          slides.push({
            id: nextId("def"),
            layout: "definition",
            layoutVariant: 0,
            direction: detectDirection(`${title} ${desc}`, matDir),
            eyebrow: tag || mat.lesson,
            title,
            body: desc,
            takeaway: kp.translation || undefined,
            sourceRef: lessonRef,
            speakerNotes: isLanguagesStage
              ? `Explain "${title}" and highlight key exam terms.`
              : `اشرح فكرة "${title}" للطلاب وركز على الكلمات المفتاحية.`,
          });
        }
      }

      if (commonMistakeItems.length > 0) {
        slides.push({
          id: nextId("mistake"),
          layout: "common_mistakes",
          layoutVariant: 0,
          direction: matDir,
          eyebrow: isLanguagesStage ? "Exam Traps & Common Mistakes" : "تنبيهات وفخاخ الامتحان",
          title: isLanguagesStage ? `Common Traps — ${mat.lesson}` : `أهم النقاط والفخاخ الشائعة — ${mat.lesson}`,
          items: commonMistakeItems,
          sourceRef: lessonRef,
        });
      }

      if (config.includeDiagrams && coreMapNodes.length >= 3) {
        slides.push({
          id: nextId("mindmap"),
          layout: "mind_map",
          layoutVariant: 0,
          direction: matDir,
          eyebrow: isLanguagesStage ? "Lesson Concept Map" : "خريطة مفاهيم الدرس",
          title: mat.lesson,
          diagramNodes: coreMapNodes.slice(0, 6),
          sourceRef: lessonRef,
          speakerNotes: isLanguagesStage
            ? "Use this concept map to connect all lesson pillars before practice questions."
            : "استعرض خريطة المفاهيم لربط كل أفكار الدرس في ذهن الطالب قبل الانتقال للأسئلة.",
        });
      }
    }

    // Extra structured summary fields if populated (comparisons, commonMistakes, formulas)
    if (config.includeExplanation && Array.isArray(summary.commonMistakes) && summary.commonMistakes.length > 0) {
      const items = summary.commonMistakes
        .map((m: any) =>
          typeof m === "string"
            ? { title: isLanguagesStage ? "Common Mistake" : "خطأ شائع", body: m }
            : { title: String(m?.title || m?.mistake || ""), body: String(m?.description || m?.correction || m?.body || "") },
        )
        .filter((x: { title: string; body: string }) => x.title || x.body);
      if (items.length > 0) {
        slides.push({
          id: nextId("cm"),
          layout: "common_mistakes",
          layoutVariant: 0,
          direction: matDir,
          eyebrow: isLanguagesStage ? "Common Mistakes" : "أخطاء شائعة",
          title: isLanguagesStage ? `Watch Out — ${mat.lesson}` : `أخطاء شائعة — ${mat.lesson}`,
          items,
          sourceRef: lessonRef,
        });
      }
    }

    // Official Curriculum Mind-Map / Diagram Images (from lesson_kholasa_materials.mindmapImages)
    if (config.includeExplanation && config.includeDiagrams && Array.isArray(mat.mindmapImages) && mat.mindmapImages.length > 0) {
      const validImgs = (mat.mindmapImages as unknown[]).filter((u): u is string => typeof u === "string" && u.trim().length > 0);
      validImgs.forEach((imgUrl, idx) => {
        slides.push({
          id: nextId("img"),
          layout: "concept_explanation",
          layoutVariant: 0,
          direction: matDir,
          eyebrow: isLanguagesStage
            ? `Visual Mind Map · ${idx + 1} of ${validImgs.length}`
            : `خريطة ذهنية وشكل توضيحي · ${idx + 1} من ${validImgs.length}`,
          title: mat.mindmapTitle || mat.lesson,
          imageUrl: imgUrl,
          sourceRef: `${lessonRef} · ${isLanguagesStage ? `Diagram ${idx + 1}` : `شكل ${idx + 1}`}`,
          speakerNotes: isLanguagesStage
            ? `Walk students through official lesson diagram #${idx + 1}.`
            : `استخدم هذا الشكل التوضيحي الرسمي لشرح العلاقات بين مفاهيم الدرس.`,
        });
      });
    }

    // Complete Audited Definitions (DB definitions + extra non-duplicate flashcards + Official Textbook Supplement)
    if (config.includeDefinitions) {
      type MergedDef = { term: string; meaning: string; translation?: string; tag?: string };
      const mergedDefs: MergedDef[] = [];
      const seenDefTerms = new Set<string>();

      const pushDef = (term: string, meaning: string, translation?: string, tag?: string) => {
        const cleanTerm = String(term || "").trim();
        const cleanMeaning = String(meaning || "").trim();
        if (!cleanTerm || !cleanMeaning) return;
        const k = normTerm(cleanTerm);
        if (!k || seenDefTerms.has(k)) return;
        seenDefTerms.add(k);
        mergedDefs.push({
          term: cleanTerm,
          meaning: cleanMeaning,
          translation: translation ? String(translation).trim() : undefined,
          tag: tag ? String(tag).trim() : undefined,
        });
      };

      // 1) Primary DB definitions
      if (Array.isArray(summary.definitions)) {
        for (const d of summary.definitions as any[]) {
          if (!d) continue;
          pushDef(d.term, d.meaning || d.definition, d.translation, d.id ? String(d.id) : undefined);
        }
      }

      // 2) Any additional term definitions in mat.flashcards not already in definitions
      if (Array.isArray(mat.flashcards)) {
        for (const fc of mat.flashcards as any[]) {
          if (!fc?.front || !fc?.back) continue;
          const front = String(fc.front).trim();
          // Skip question-phrased flashcards ("What is ...?") that restate an existing term
          if (/^(what|how|why|which|ما\s|كيف|لماذا|اذكر)/i.test(front) || front.endsWith("?") || front.endsWith("؟")) {
            continue;
          }
          pushDef(front, String(fc.back), fc.translation || undefined, fc.tag || undefined);
        }
      }

      // 3) Audited Official Ministry Textbook supplement (fills every missing textbook definition!)
      if (catalog && catalog.extraDefinitions.length > 0) {
        for (const extra of catalog.extraDefinitions) {
          if (isLanguagesStage) {
            pushDef(extra.termEn, extra.meaningEn, extra.meaningAr, extra.page);
          } else {
            pushDef(extra.termAr, extra.meaningAr, undefined, extra.page.replace(/^p\./, "ص "));
          }
        }
      }

      // Group neatly (4 per slide for balanced 2x2 grid; auto-fit prevents any clipping)
      for (let i = 0; i < mergedDefs.length; i += 4) {
        const chunk = mergedDefs.slice(i, i + 4);
        chunk.forEach((d) => rawChunks.push(`تعريف ${d.term}: ${d.meaning}`));
        slides.push({
          id: nextId("defs"),
          layout: i === 0 && chunk.length === 1 ? "definition" : "concept_explanation",
          layoutVariant: 0,
          direction: isLanguagesStage ? "ltr" : detectDirection(chunk[0].term, matDir),
          eyebrow: isLanguagesStage ? `Key Terms & Definitions · ${mat.lesson}` : `المصطلحات والتعريفات · ${mat.lesson}`,
          title:
            mergedDefs.length <= 4
              ? isLanguagesStage
                ? `Core Definitions — ${mat.lesson}`
                : `التعريفات الأساسية — ${mat.lesson}`
              : isLanguagesStage
                ? `Core Definitions (${i + 1}–${i + chunk.length} of ${mergedDefs.length})`
                : `التعريفات الأساسية (${i + 1}–${i + chunk.length} من ${mergedDefs.length})`,
          items: chunk.map((d) => ({
            title: d.term,
            body: isLanguagesStage && d.translation ? `${d.meaning}\n${d.translation}` : d.meaning,
            tag: d.tag,
          })),
          sourceRef: lessonRef,
        });
      }
    }

    // Official Exam Tips & Common Traps (DB examTips + Audited Official Textbook Exam Tips)
    if (config.includeExplanation || config.includeDefinitions) {
      const mergedTips: string[] = [];
      const seenTips = new Set<string>();
      const pushTip = (t: unknown) => {
        const s = typeof t === "string" ? t.trim() : String((t as any)?.text || (t as any)?.title || "").trim();
        if (!s) return;
        const k = normTerm(s).slice(0, 60);
        if (seenTips.has(k)) return;
        seenTips.add(k);
        mergedTips.push(s);
      };
      if (Array.isArray(summary.examTips)) summary.examTips.forEach(pushTip);
      if (catalog) {
        (isLanguagesStage ? catalog.examTipsEn : catalog.examTipsAr).forEach(pushTip);
      }

      if (mergedTips.length > 0) {
        slides.push({
          id: nextId("tips"),
          layout: "summary",
          layoutVariant: 0,
          direction: matDir,
          eyebrow: isLanguagesStage ? "Important Exam Points & Traps" : "نقاط وفخاخ امتحان هامة",
          title: isLanguagesStage ? `Exam Review & Traps — ${mat.lesson}` : `خلاصة ونقاط الامتحان — ${mat.lesson}`,
          bullets: mergedTips.slice(0, 6),
          sourceRef: lessonRef,
        });
      }
    }
  }

  // 3. Interactive Questions (Balanced across ALL 3 types: Official Assessments + Question Bank + Essay Bank!)
  let addedQ = 0;

  if (mcqQuota > 0) {
    const slice = finalMcqPool.slice(0, mcqQuota);
    const officialCnt = slice.filter((x) => x.isOfficialAssessment).length;
    sourceRefs.add(
      officialCnt > 0
        ? `تقييمات الوزارة وبنك الاختياري · ${slice.length} سؤال`
        : `بنك الأسئلة (اختياري) · ${slice.length} سؤال`,
    );
    slides.push({
      id: nextId("sec-mcq"),
      layout: "section_divider",
      layoutVariant: 0,
      direction: isLanguagesStage ? "ltr" : defaultDir,
      eyebrow: isLanguagesStage
        ? isPureAssessments
          ? "Ministry Assessments · Part 1"
          : "Interactive Practice · Part 1"
        : isPureAssessments
          ? "تقييمات الوزارة · القسم الأول"
          : "التدريبات التفاعلية · الجزء الأول",
      title: isLanguagesStage ? "Multiple Choice Questions (MCQ)" : "أسئلة الاختيار من متعدد (MCQ)",
      subtitle: isLanguagesStage
        ? `${slice.length} Questions (${officialCnt > 0 ? `${officialCnt} Official Ministry Assessments` : "Curriculum Bank"}) — Discuss then Reveal Answer`
        : `${slice.length} سؤال (${officialCnt > 0 ? `تشمل ${officialCnt} من تقييمات الوزارة المحلولة` : "من بنك الأسئلة المعتمد"}) — ناقش ثم اكشف الإجابة`,
      sourceRef: isLanguagesStage
        ? officialCnt > 0
          ? "Official Ministry Assessments"
          : "Curriculum Question Bank"
        : officialCnt > 0
          ? "تقييمات الوزارة وبنك الأسئلة"
          : "بنك الأسئلة المعتمد",
    });
    for (let i = 0; i < slice.length; i++) {
      const q = slice[i];
      const qDir = detectDirection(q.prompt, isLanguagesStage ? "ltr" : defaultDir);
      rawChunks.push(`MCQ ${i + 1}: ${q.prompt}`);
      slides.push({
        id: nextId("mcq"),
        layout: "mcq_question",
        layoutVariant: 0,
        direction: qDir,
        eyebrow: `${q.badgePrefix} · ${i + 1} ${qDir === "ltr" ? "of" : "من"} ${slice.length}`,
        title: q.prompt,
        subtitle: q.subtitle,
        sourceRef: q.sourceRef,
        speakerNotes: q.explanation || q.correctAnswer || undefined,
        questionData: {
          questionId: q.questionId,
          questionType: "mcq",
          prompt: q.prompt,
          options: q.options || [],
          correctIndex: q.correctIndex,
          correctAnswer: q.correctAnswer,
          explanation: q.explanation,
          difficulty: q.difficulty,
          points: q.points,
          concept: q.concept,
          timerSeconds: config.questionTimerSeconds || undefined,
        },
      });
      addedQ++;
    }
  }

  if (tfQuota > 0) {
    const slice = finalTfPool.slice(0, tfQuota);
    sourceRefs.add(`أسئلة الصواب والخطأ · ${slice.length} سؤال`);
    slides.push({
      id: nextId("sec-tf"),
      layout: "section_divider",
      layoutVariant: 0,
      direction: defaultDir,
      eyebrow: "التدريبات التفاعلية · الجزء الثاني",
      title: "أسئلة الصواب والخطأ (True / False)",
      subtitle: `${slice.length} سؤال من بنك أسئلة المنهج المعتمد`,
      sourceRef: "بنك الأسئلة المعتمد",
    });
    for (let i = 0; i < slice.length; i++) {
      const q = slice[i];
      rawChunks.push(`TF ${i + 1}: ${q.prompt}`);
      slides.push({
        id: nextId("tf"),
        layout: "tf_question",
        layoutVariant: 0,
        direction: detectDirection(q.prompt, defaultDir),
        eyebrow: `${q.badgePrefix} · ${i + 1} من ${slice.length}`,
        title: q.prompt,
        subtitle: q.subtitle,
        sourceRef: q.sourceRef,
        speakerNotes: q.explanation || q.correctAnswer || undefined,
        questionData: {
          questionId: q.questionId,
          questionType: "true_false",
          prompt: q.prompt,
          options: q.options && q.options.length === 2 ? q.options : ["صواب", "خطأ"],
          correctIndex: q.correctIndex,
          correctAnswer: q.correctAnswer,
          explanation: q.explanation,
          difficulty: q.difficulty,
          points: q.points,
          concept: q.concept,
          timerSeconds: config.questionTimerSeconds || undefined,
        },
      });
      addedQ++;
    }
  }

  if (essayQuota > 0) {
    const slice = finalEssayPool.slice(0, essayQuota);
    const officialCnt = slice.filter((x) => x.isOfficialAssessment).length;
    sourceRefs.add(
      officialCnt > 0
        ? `تقييمات الوزارة وبنك المقالي · ${slice.length} سؤال`
        : `بنك المقالي · ${slice.length} سؤال`,
    );
    slides.push({
      id: nextId("sec-essay"),
      layout: "section_divider",
      layoutVariant: 0,
      direction: isLanguagesStage ? "ltr" : defaultDir,
      eyebrow: isLanguagesStage
        ? isPureAssessments
          ? "Ministry Assessments · Part 2"
          : "Interactive Practice · Part 3"
        : isPureAssessments
          ? "تقييمات الوزارة · القسم الثاني"
          : "التدريبات التفاعلية · الجزء الثالث",
      title: isLanguagesStage
        ? "Essay Questions & Model Answers"
        : "الأسئلة المقالية والإجابات النموذجية (Essay)",
      subtitle: isLanguagesStage
        ? `${slice.length} Essay Questions (${officialCnt > 0 ? `${officialCnt} Official Solved Ministry Assessments` : "Curriculum Essay Bank"})`
        : `${slice.length} سؤال مقالي (${officialCnt > 0 ? `تشمل ${officialCnt} من تقييمات الوزارة المحلولة` : "من بنك المقالي المعتمد"})`,
      sourceRef: isLanguagesStage
        ? officialCnt > 0
          ? "Official Ministry Assessments"
          : "Curriculum Essay Bank"
        : officialCnt > 0
          ? "تقييمات الوزارة وبنك المقالي"
          : "بنك المقالي المعتمد",
    });
    for (let i = 0; i < slice.length; i++) {
      const q = slice[i];
      const qDir = detectDirection(q.prompt, isLanguagesStage ? "ltr" : defaultDir);
      rawChunks.push(`Essay ${i + 1}: ${q.prompt}`);
      slides.push({
        id: nextId("essay"),
        layout: "essay_question",
        layoutVariant: 0,
        direction: qDir,
        eyebrow: `${q.badgePrefix} · ${i + 1} ${qDir === "ltr" ? "of" : "من"} ${slice.length}`,
        title: q.prompt,
        subtitle: q.subtitle,
        sourceRef: q.sourceRef,
        speakerNotes: q.explanation || q.modelAnswer,
        questionData: {
          questionId: q.questionId,
          questionType: "essay",
          prompt: q.prompt,
          modelAnswer: q.modelAnswer,
          explanation: q.explanation,
          difficulty: q.difficulty,
          points: q.points,
          concept: q.concept,
          timerSeconds: config.questionTimerSeconds || undefined,
        },
      });
      addedQ++;
    }
  }

  // Final References & Summary Slide
  slides.push({
    id: nextId("summary-end"),
    layout: "summary",
    layoutVariant: 0,
    direction: isLanguagesStage ? "ltr" : defaultDir,
    eyebrow: isLanguagesStage ? "Session Wrap-Up & Summary" : "ختام المحاضرة والمراجعة",
    title: isLanguagesStage ? `Assessment Summary — ${deckTitle}` : `ملخص جلسة المراجعة — ${deckTitle}`,
    bullets: isPureAssessments
      ? isLanguagesStage
        ? [
            `Covered ${coveredAssessmentLessons} lesson(s) from Official Solved Ministry Assessments.`,
            `Practiced ${addedQ} interactive questions (${mcqQuota} MCQ + ${essayQuota} Essay with Model Answers).`,
            "100% faithful to the uploaded Ministry Assessment sheets with exact source page references.",
          ]
        : [
            `تمت تغطية ${coveredAssessmentLessons} درساً من تقييمات الوزارة الرسمية المحلولة.`,
            `تم التدريب على ${addedQ} سؤال تفاعلي (${mcqQuota} اختياري + ${essayQuota} مقالي بالإجابة النموذجية).`,
            "جميع الأسئلة والإجابات النموذجية مطابقة 100% لملفات التقييمات المعتمدة مع أرقام الصفحات.",
          ]
      : [
          `تمت تغطية ${materials.length} درس من محتوى الخلاصة والمنهج المرفوع.`,
          `تم التدريب على ${addedQ} سؤال تفاعلي (اختياري / صواب وخطأ / مقالي) من بنك الأسئلة.`,
          "جميع الشرائح والإجابات النموذجية مطابقة للمنهج المعتمد بدون إضافات خارجية.",
        ],
    takeaway: isLanguagesStage
      ? "Best wishes to all Dr. Mahmoud El-Mahdy students"
      : "بالتوفيق لجميع طلاب د. محمود المهدي",
    sourceRef: Array.from(sourceRefs).join(" · "),
  });

  const outline: OutlineItem[] = slides.map((s) => ({
    id: s.id,
    title: s.title.slice(0, 90),
    layout: s.layout,
    summary: s.eyebrow || s.subtitle || "",
    sourceRef: s.sourceRef,
    questionType: s.questionData?.questionType,
  }));

  return {
    title: deckTitle,
    subtitle: deckSubtitle,
    slides,
    outline,
    sourceRefs: Array.from(sourceRefs),
    rawSourceText: rawChunks.join("\n"),
  };
}

export interface PreviewQuestionItem {
  qKey: string;
  questionType: "mcq" | "true_false" | "essay";
  prompt: string;
  lesson: string;
  badge: string;
  sourceRef: string;
  isOfficialAssessment: boolean;
  answerPreview?: string;
}

/**
 * Returns the exact list of questions available for a curriculum / assessments selection
 * with the exact same `qKey` values accepted by `config.selectedQuestionKeys`,
 * enabling the teacher to browse and hand-pick any individual questions freely.
 */
export async function listPlatformQuestionsForSelection(
  selection: CurriculumSelection,
  opts: {
    questionSource?: "all" | "assessments_only" | "bank_only";
    assessmentCategory?: "all" | "classwork" | "homework" | "weekly_assessment";
    assessmentModel?: "all" | "A" | "B" | "C";
  } = {},
): Promise<{
  questions: PreviewQuestionItem[];
  counts: { total: number; mcq: number; tf: number; essay: number };
}> {
  const qbConds = [];
  const essayConds = [];
  if (selection.stage) {
    qbConds.push(eq(questionBankTable.stage, selection.stage));
    essayConds.push(eq(essayQuestionBankTable.stage, selection.stage));
  }
  if (selection.unit && selection.unit !== "all") {
    qbConds.push(eq(questionBankTable.unit, selection.unit));
    essayConds.push(eq(essayQuestionBankTable.unit, selection.unit));
  }
  if (selection.lessons && selection.lessons.length > 0) {
    qbConds.push(inArray(questionBankTable.lesson, selection.lessons));
    essayConds.push(inArray(essayQuestionBankTable.lesson, selection.lessons));
  }

  const questionSource = opts.questionSource || "all";
  const wantAssessments = questionSource !== "bank_only";
  const wantBank = questionSource !== "assessments_only";
  const isPureAssessments = questionSource === "assessments_only";

  const [qbRows, essayRows, assessmentRows] = await Promise.all([
    wantBank
      ? db
          .select()
          .from(questionBankTable)
          .where(qbConds.length ? and(...qbConds) : undefined)
          .orderBy(asc(questionBankTable.id))
      : Promise.resolve([] as (typeof questionBankTable.$inferSelect)[]),
    wantBank
      ? db
          .select()
          .from(essayQuestionBankTable)
          .where(essayConds.length ? and(...essayConds) : undefined)
          .orderBy(asc(essayQuestionBankTable.id))
      : Promise.resolve([] as (typeof essayQuestionBankTable.$inferSelect)[]),
    wantAssessments
      ? queryPresentationAssessments({
          stage: selection.stage,
          unit: selection.unit,
          lessons: selection.lessons,
          category: opts.assessmentCategory || "all",
          model: opts.assessmentModel || "all",
        })
      : Promise.resolve([]),
  ]);

  const normPrompt = (txt: string) =>
    txt
      .toLowerCase()
      .replace(/[؟?!.,:؛«»"'\(\)\s]+/g, "")
      .trim();

  const seenMcq = new Set<string>();
  const seenTf = new Set<string>();
  const seenEssay = new Set<string>();
  const questions: PreviewQuestionItem[] = [];

  for (const a of assessmentRows) {
    const isEn = a.external_id.startsWith("EN-");
    const catLabel = isEn
      ? CATEGORY_LABELS_EN[a.assessment_category] || "Assessment"
      : CATEGORY_LABELS_AR[a.assessment_category] || "تقييم رسمي";
    const modelTag = isEn
      ? a.model
        ? ` · Model ${a.model}`
        : a.period
          ? ` · Period ${a.period}`
          : ""
      : a.model
        ? ` · نموذج ${a.model}`
        : a.period
          ? ` · حصة ${a.period}`
          : "";
    const key = normPrompt(a.prompt);

    if (a.question_type === "mcq") {
      if (!isPureAssessments && seenMcq.has(key)) continue;
      seenMcq.add(key);
    } else if (a.question_type === "true_false") {
      if (!isPureAssessments && seenTf.has(key)) continue;
      seenTf.add(key);
    } else {
      if (!isPureAssessments && seenEssay.has(key)) continue;
      seenEssay.add(key);
    }

    questions.push({
      qKey: `assess:${a.external_id}`,
      questionType: a.question_type,
      prompt: a.prompt,
      lesson: a.lesson,
      badge: `${catLabel}${modelTag}`,
      sourceRef: isEn ? `Ministry (${a.external_id})` : `تقييمات الوزارة (${a.external_id})`,
      isOfficialAssessment: true,
      answerPreview: (a.model_answer || a.correct_answer || "").slice(0, 140),
    });
  }

  for (const row of qbRows) {
    const q = row.question;
    if (!q?.prompt) continue;
    const key = normPrompt(q.prompt);
    const optLen = Array.isArray(q.options) ? q.options.length : 0;
    if (optLen === 2) {
      if (seenTf.has(key)) continue;
      seenTf.add(key);
      questions.push({
        qKey: `qb:${row.id}`,
        questionType: "true_false",
        prompt: q.prompt,
        lesson: row.lesson || row.unit || "",
        badge: "صواب أم خطأ",
        sourceRef: `بنك الأسئلة #${row.id}`,
        isOfficialAssessment: false,
        answerPreview: (q.correctAnswer || (q.correctIndex !== undefined && q.options ? q.options[q.correctIndex] : "") || "").slice(0, 120),
      });
    } else if (optLen >= 3) {
      if (seenMcq.has(key)) continue;
      seenMcq.add(key);
      questions.push({
        qKey: `qb:${row.id}`,
        questionType: "mcq",
        prompt: q.prompt,
        lesson: row.lesson || row.unit || "",
        badge: "اختيار من متعدد",
        sourceRef: `بنك الأسئلة #${row.id}`,
        isOfficialAssessment: false,
        answerPreview: (q.correctAnswer || (q.correctIndex !== undefined && q.options ? q.options[q.correctIndex] : "") || "").slice(0, 120),
      });
    }
  }

  for (const row of essayRows) {
    if (!row.prompt) continue;
    const key = normPrompt(row.prompt);
    if (seenEssay.has(key)) continue;
    seenEssay.add(key);
    questions.push({
      qKey: `essay:${row.id}`,
      questionType: "essay",
      prompt: row.prompt,
      lesson: row.lesson || row.unit || "",
      badge: "سؤال مقالي",
      sourceRef: `بنك المقالي #${row.id}`,
      isOfficialAssessment: false,
      answerPreview: (row.modelAnswer || "").slice(0, 140),
    });
  }

  const mcq = questions.filter((q) => q.questionType === "mcq").length;
  const tf = questions.filter((q) => q.questionType === "true_false").length;
  const essay = questions.filter((q) => q.questionType === "essay").length;
  return {
    questions,
    counts: { total: questions.length, mcq, tf, essay },
  };
}
