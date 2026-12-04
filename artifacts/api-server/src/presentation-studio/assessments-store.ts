import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import rawArAssessments from "./assessments-ar-unit1-4.json";
import rawEnAssessments from "./assessments-en-unit1-4.json";
import { ensurePresentationStudioTables } from "./schema";

const AR_STAGE = "البكالوريا · الصف الثاني (تانية بكالوريا) · مدارس عربي";
const EN_STAGE = "البكالوريا · الصف الثاني (تانية بكالوريا) · مدارس لغات (Languages)";

// Exact canonical Stage / Unit / Lesson mapping matching lesson_kholasa_materials (Arabic Track)
const AR_LESSON_CODE_MAP: Record<string, { stage: string; unit: string; lesson: string }> = {
  "1-1": {
    stage: AR_STAGE,
    unit: "الوحدة الأولى: الذكاء الاصطناعي والمجتمع",
    lesson: "الدرس الأول: تطور تكنولوجيا المعلومات والتحول الاجتماعي",
  },
  "1-2": {
    stage: AR_STAGE,
    unit: "الوحدة الأولى: الذكاء الاصطناعي والمجتمع",
    lesson: "الدرس الثاني: كيف يعمل الذكاء الاصطناعي",
  },
  "1-3": {
    stage: AR_STAGE,
    unit: "الوحدة الأولى: الذكاء الاصطناعي والمجتمع",
    lesson: "الدرس الثالث: الذكاء الاصطناعي في حياتنا اليومية",
  },
  "1-4": {
    stage: AR_STAGE,
    unit: "الوحدة الأولى: الذكاء الاصطناعي والمجتمع",
    lesson: "الدرس الرابع: القضايا الأخلاقية المتعلقة بالذكاء الاصطناعي",
  },
  "2-1": {
    stage: AR_STAGE,
    unit: "الوحدة الثانية: الأمن السيبراني والتشفير",
    lesson: "الدرس الأول: التشفير والمصادقة",
  },
  "2-2": {
    stage: AR_STAGE,
    unit: "الوحدة الثانية: الأمن السيبراني والتشفير",
    lesson: "الدرس الثاني: تصميم أمن الشبكات",
  },
  "2-3": {
    stage: AR_STAGE,
    unit: "الوحدة الثانية: الأمن السيبراني والتشفير",
    lesson: "الدرس الثالث: الاستجابة للحوادث وإدارة المخاطر",
  },
  "3-1": {
    stage: AR_STAGE,
    unit: "الوحدة الثالثة: تطبيقات الويب",
    lesson: "الدرس الأول: البنية العامة لتطبيقات الويب",
  },
  "3-2": {
    stage: AR_STAGE,
    unit: "الوحدة الثالثة: تطبيقات الويب",
    lesson: "الدرس الثاني: طرق الاتصال في تطبيقات الويب",
  },
  "3-3": {
    stage: AR_STAGE,
    unit: "الوحدة الثالثة: تطبيقات الويب",
    lesson: "الدرس الثالث: أساسيات تكنولوجيا الواجهة الأمامية",
  },
  "4-1": {
    stage: AR_STAGE,
    unit: "الوحدة الرابعة: تصميم الويب والوسائط",
    lesson: "الدرس الأول: أنواع الوسائط وخصائصها",
  },
  "4-2": {
    stage: AR_STAGE,
    unit: "الوحدة الرابعة: تصميم الويب والوسائط",
    lesson: "الدرس الثاني: تصميم المعلومات وتجربة المستخدم للمواقع",
  },
  "4-3": {
    stage: AR_STAGE,
    unit: "الوحدة الرابعة: تصميم الويب والوسائط",
    lesson: "الدرس الثالث: أساليب تقييم المواقع الإلكترونية",
  },
  "4-4": {
    stage: AR_STAGE,
    unit: "الوحدة الرابعة: تصميم الويب والوسائط",
    lesson: "الدرس الرابع: عملية التحسين التكراري للمواقع",
  },
};

// Exact canonical Stage / Unit / Lesson mapping matching lesson_kholasa_materials (Languages Track)
const EN_LESSON_CODE_MAP: Record<string, { stage: string; unit: string; lesson: string }> = {
  "1-1": {
    stage: EN_STAGE,
    unit: "الوحدة الأولى: الذكاء الاصطناعي (Unit 1: Artificial Intelligence)",
    lesson: "Lesson 1-1: Development of Information Technology and Social Transformation",
  },
  "1-2": {
    stage: EN_STAGE,
    unit: "الوحدة الأولى: الذكاء الاصطناعي (Unit 1: Artificial Intelligence)",
    lesson: "Lesson 1-2: How AI Works",
  },
  "1-3": {
    stage: EN_STAGE,
    unit: "الوحدة الأولى: الذكاء الاصطناعي (Unit 1: Artificial Intelligence)",
    lesson: "Lesson 1-3: AI in Daily Life and Industry",
  },
  "1-4": {
    stage: EN_STAGE,
    unit: "الوحدة الأولى: الذكاء الاصطناعي (Unit 1: Artificial Intelligence)",
    lesson: "Lesson 1-4: Ethical Issues with AI",
  },
  "2-1": {
    stage: EN_STAGE,
    unit: "الوحدة الثانية: الأمن السيبراني والتشفير (Unit 2: Cybersecurity & Encryption)",
    lesson: "Lesson 2-1: Cryptographic Technologies and Authentication",
  },
  "2-2": {
    stage: EN_STAGE,
    unit: "الوحدة الثانية: الأمن السيبراني والتشفير (Unit 2: Cybersecurity & Encryption)",
    lesson: "Lesson 2-2: Network Security Design",
  },
  "2-3": {
    stage: EN_STAGE,
    unit: "الوحدة الثانية: الأمن السيبراني والتشفير (Unit 2: Cybersecurity & Encryption)",
    lesson: "Lesson 2-3: Incident Response and Risk Management",
  },
  "3-1": {
    stage: EN_STAGE,
    unit: "الوحدة الثالثة: تطبيقات الويب (Unit 3: Web Applications)",
    lesson: "Lesson 3-1: The Overall Structure of Web Applications",
  },
  "3-2": {
    stage: EN_STAGE,
    unit: "الوحدة الثالثة: تطبيقات الويب (Unit 3: Web Applications)",
    lesson: "Lesson 3-2: Web Application Communication Methods",
  },
  "3-3": {
    stage: EN_STAGE,
    unit: "الوحدة الثالثة: تطبيقات الويب (Unit 3: Web Applications)",
    lesson: "Lesson 3-3: Fundamentals of Frontend Technology",
  },
  "4-1": {
    stage: EN_STAGE,
    unit: "الوحدة الرابعة: تصميم الويب والوسائط (Unit 4: Web Design and Media)",
    lesson: "Lesson 4-1: Types and Characteristics of Media",
  },
  "4-2": {
    stage: EN_STAGE,
    unit: "الوحدة الرابعة: تصميم الويب والوسائط (Unit 4: Web Design and Media)",
    lesson: "Lesson 4-2: Information Design and User Experience for Websites",
  },
  "4-3": {
    stage: EN_STAGE,
    unit: "الوحدة الرابعة: تصميم الويب والوسائط (Unit 4: Web Design and Media)",
    lesson: "Lesson 4-3: Methods for Evaluating Websites",
  },
  "4-4": {
    stage: EN_STAGE,
    unit: "الوحدة الرابعة: تصميم الويب والوسائط (Unit 4: Web Design and Media)",
    lesson: "Lesson 4-4: The Iterative Improvement Process for Websites",
  },
};

export const CATEGORY_LABELS_AR: Record<string, string> = {
  classwork: "نشاط صفي",
  homework: "واجب منزلي",
  weekly_assessment: "تقييم أسبوعي",
};

export const CATEGORY_LABELS_EN: Record<string, string> = {
  classwork: "Classwork",
  homework: "Homework",
  weekly_assessment: "Weekly Assessment",
};

export interface AssessmentQuestionRow {
  id: number;
  external_id: string;
  stage: string;
  unit: string;
  lesson: string;
  lesson_code: string;
  question_number: number;
  question_type: "mcq" | "true_false" | "essay";
  assessment_category: string;
  period: number | null;
  model: string | null;
  prompt: string;
  options: string[] | null;
  correct_index: number | null;
  correct_answer: string | null;
  model_answer: string | null;
  note: string | null;
  source_meta: {
    assessment_page_start?: number;
    assessment_page_end?: number;
    revision_continuous_page?: number;
    solved_pdf_page?: number;
  } | null;
}

function rowsOf<T = any>(res: any): T[] {
  return Array.isArray(res) ? res : res?.rows || [];
}

let seedPromise: Promise<void> | null = null;

/**
 * Idempotently seeds all 1,118 official assessment questions (559 Arabic + 559 English, Units 1–4)
 * into the isolated presentation_assessment_questions table without touching any student tables.
 */
export async function ensureAssessmentsSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = (async () => {
      await ensurePresentationStudioTables();
      const cntRes: any = await db.execute(sql`SELECT COUNT(*)::int AS cnt FROM presentation_assessment_questions;`);
      const existingCount = Number(rowsOf(cntRes)[0]?.cnt || 0);
      if (existingCount >= 1118) return;

      const datasets: Array<{
        raw: any;
        codeMap: Record<string, { stage: string; unit: string; lesson: string }>;
        fallbackStage: string;
        isEn: boolean;
      }> = [
        { raw: rawArAssessments, codeMap: AR_LESSON_CODE_MAP, fallbackStage: AR_STAGE, isEn: false },
        { raw: rawEnAssessments, codeMap: EN_LESSON_CODE_MAP, fallbackStage: EN_STAGE, isEn: true },
      ];

      for (const ds of datasets) {
        const units: any[] = ds.raw?.units || [];
        for (const u of units) {
          for (const l of u.lessons || []) {
            const code = String(l.lesson_code || "");
            const mapped = ds.codeMap[code] || {
              stage: ds.fallbackStage,
              unit: ds.isEn ? `Unit ${u.unit_number}: ${u.unit_title}` : `الوحدة ${u.unit_number}: ${u.unit_title}`,
              lesson: l.lesson_title,
            };

            for (const q of l.questions || []) {
              const qType =
                q.type === "essay"
                  ? "essay"
                  : Array.isArray(q.options) && q.options.length === 2
                    ? "true_false"
                    : "mcq";
              const optionsArr = Array.isArray(q.options)
                ? q.options.map((o: any) => (typeof o === "string" ? o : String(o?.text || "")))
                : null;
              const correctIdx =
                typeof q.correct_answer_index === "number"
                  ? q.correct_answer_index
                  : typeof q.correct_option === "string"
                    ? ["A", "B", "C", "D", "E", "F"].indexOf(q.correct_option.toUpperCase())
                    : null;
              const noteText = q.note ? String(q.note) : q.review_note ? String(q.review_note) : null;

              await db.execute(sql`
                INSERT INTO presentation_assessment_questions (
                  external_id, stage, unit, lesson, lesson_code, question_number,
                  question_type, assessment_category, period, model, prompt,
                  options, correct_index, correct_answer, model_answer, note, source_meta
                ) VALUES (
                  ${String(q.id)},
                  ${mapped.stage},
                  ${mapped.unit},
                  ${mapped.lesson},
                  ${code},
                  ${Number(q.number) || 1},
                  ${qType},
                  ${String(q.assessment_category || "classwork")},
                  ${q.period != null ? Number(q.period) : null},
                  ${q.model ? String(q.model) : null},
                  ${String(q.question || "")},
                  ${optionsArr ? JSON.stringify(optionsArr) : null}::jsonb,
                  ${correctIdx != null && correctIdx >= 0 ? correctIdx : null},
                  ${qType !== "essay" && q.answer ? String(q.answer) : null},
                  ${qType === "essay" && q.answer ? String(q.answer) : null},
                  ${noteText},
                  ${q.source ? JSON.stringify(q.source) : null}::jsonb
                )
                ON CONFLICT (external_id) DO NOTHING;
              `);
            }
          }
        }
      }
    })().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  return seedPromise;
}

export async function queryPresentationAssessments(params: {
  stage?: string;
  unit?: string;
  lessons?: string[];
  category?: "all" | "classwork" | "homework" | "weekly_assessment";
  model?: "all" | "A" | "B" | "C";
}): Promise<AssessmentQuestionRow[]> {
  await ensureAssessmentsSeeded();
  const conds: ReturnType<typeof sql>[] = [];
  if (params.stage) conds.push(sql`stage = ${params.stage}`);
  if (params.unit && params.unit !== "all") conds.push(sql`unit = ${params.unit}`);
  if (params.category && params.category !== "all") {
    conds.push(sql`assessment_category = ${params.category}`);
  }
  if (params.model && params.model !== "all") {
    conds.push(sql`model = ${params.model}`);
  }

  let whereSql = sql`TRUE`;
  if (conds.length > 0) {
    whereSql = conds.reduce((acc, c, idx) => (idx === 0 ? c : sql`${acc} AND ${c}`));
  }

  const resDb: any = await db.execute(sql`
    SELECT * FROM presentation_assessment_questions
    WHERE ${whereSql}
    ORDER BY lesson_code ASC, question_type ASC, question_number ASC, id ASC;
  `);
  const allRows = rowsOf<AssessmentQuestionRow>(resDb);
  if (params.lessons && params.lessons.length > 0) {
    const allowed = new Set(params.lessons);
    return allRows.filter((r) => allowed.has(r.lesson));
  }
  return allRows;
}

export async function getAssessmentCountsByLesson(): Promise<
  Array<{
    stage: string;
    unit: string;
    lesson: string;
    lessonCode: string;
    mcqCount: number;
    tfCount: number;
    essayCount: number;
    classworkCount: number;
    homeworkCount: number;
    weeklyCount: number;
    modelACount: number;
    modelBCount: number;
    modelCCount: number;
  }>
> {
  await ensureAssessmentsSeeded();
  const resDb: any = await db.execute(sql`
    SELECT
      stage, unit, lesson, MIN(lesson_code) AS lesson_code,
      COUNT(*) FILTER (WHERE question_type = 'mcq')::int AS mcq_count,
      COUNT(*) FILTER (WHERE question_type = 'true_false')::int AS tf_count,
      COUNT(*) FILTER (WHERE question_type = 'essay')::int AS essay_count,
      COUNT(*) FILTER (WHERE assessment_category = 'classwork')::int AS classwork_count,
      COUNT(*) FILTER (WHERE assessment_category = 'homework')::int AS homework_count,
      COUNT(*) FILTER (WHERE assessment_category = 'weekly_assessment')::int AS weekly_count,
      COUNT(*) FILTER (WHERE model = 'A')::int AS model_a_count,
      COUNT(*) FILTER (WHERE model = 'B')::int AS model_b_count,
      COUNT(*) FILTER (WHERE model = 'C')::int AS model_c_count
    FROM presentation_assessment_questions
    GROUP BY stage, unit, lesson
    ORDER BY MIN(lesson_code) ASC;
  `);
  return rowsOf(resDb).map((r) => ({
    stage: r.stage,
    unit: r.unit,
    lesson: r.lesson,
    lessonCode: String(r.lesson_code || ""),
    mcqCount: Number(r.mcq_count || 0),
    tfCount: Number(r.tf_count || 0),
    essayCount: Number(r.essay_count || 0),
    classworkCount: Number(r.classwork_count || 0),
    homeworkCount: Number(r.homework_count || 0),
    weeklyCount: Number(r.weekly_count || 0),
    modelACount: Number(r.model_a_count || 0),
    modelBCount: Number(r.model_b_count || 0),
    modelCCount: Number(r.model_c_count || 0),
  }));
}
