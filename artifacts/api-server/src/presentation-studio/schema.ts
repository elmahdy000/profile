import { z } from "@workspace/api-zod";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";

export const SLIDE_LAYOUT_FAMILIES = [
  "cover",
  "section_divider",
  "definition",
  "concept_explanation",
  "concept_diagram",
  "comparison",
  "timeline",
  "process",
  "workflow",
  "architecture",
  "network_diagram",
  "layered_architecture",
  "hierarchy",
  "mind_map",
  "cause_effect",
  "before_after",
  "pros_cons",
  "statistics",
  "data_dashboard",
  "case_study",
  "code_explanation",
  "algorithm_visualization",
  "mcq_question",
  "tf_question",
  "essay_question",
  "answer_reveal",
  "summary",
  "common_mistakes",
  "references",
  "blank_teaching",
] as const;

export type SlideLayoutFamily = (typeof SLIDE_LAYOUT_FAMILIES)[number];

export const DESIGN_DIRECTIONS = [
  "modern_educational",
  "modern_minimalist",
  "editorial",
  "academic",
  "professional_corporate",
  "scientific",
  "educational_infographic",
  "swiss_typography",
  "technical_documentation",
  "premium_consulting",
  "modern_technology",
  "notebook_educational",
  "cinematic",
  "creative_storytelling",
  "data_driven",
  "interactive_whiteboard",
] as const;

export type DesignDirection = (typeof DESIGN_DIRECTIONS)[number];

export const CONTENT_MODES = ["strict", "enhanced", "research"] as const;
export type ContentMode = (typeof CONTENT_MODES)[number];

export const slideItemSchema = z.object({
  title: z.string().default(""),
  body: z.string().default(""),
  tag: z.string().optional(),
  icon: z.string().optional(),
  metric: z.string().optional(),
  isAddedEnhancement: z.boolean().optional(),
});

export const slideDataSchema = z.object({
  id: z.string(),
  layout: z.enum(SLIDE_LAYOUT_FAMILIES).default("concept_explanation"),
  layoutVariant: z.number().int().min(0).max(3).default(0),
  direction: z.enum(["rtl", "ltr"]).default("rtl"),
  eyebrow: z.string().optional(),
  title: z.string(),
  subtitle: z.string().optional(),
  body: z.string().optional(),
  takeaway: z.string().optional(),
  sourceRef: z.string().optional(),
  speakerNotes: z.string().optional(),
  isAddedEnhancement: z.boolean().optional(),
  // Structured fields used by semantic layout families
  bullets: z.array(z.string()).optional(),
  items: z.array(slideItemSchema).optional(),
  leftColumn: z
    .object({
      title: z.string(),
      subtitle: z.string().optional(),
      points: z.array(z.string()),
    })
    .optional(),
  rightColumn: z
    .object({
      title: z.string(),
      subtitle: z.string().optional(),
      points: z.array(z.string()),
    })
    .optional(),
  diagramNodes: z
    .array(
      z.object({
        id: z.string(),
        label: z.string(),
        sublabel: z.string().optional(),
        group: z.string().optional(),
        layer: z.number().optional(),
      }),
    )
    .optional(),
  diagramEdges: z
    .array(
      z.object({
        from: z.string(),
        to: z.string(),
        label: z.string().optional(),
      }),
    )
    .optional(),
  codeBlock: z
    .object({
      language: z.string().default("javascript"),
      code: z.string(),
      steps: z.array(z.string()).default([]),
    })
    .optional(),
  chartData: z
    .object({
      type: z.enum(["bar", "line", "pie"]).default("bar"),
      unit: z.string().optional(),
      series: z.array(
        z.object({
          label: z.string(),
          value: z.number(),
          color: z.string().optional(),
        }),
      ),
    })
    .optional(),
  algorithmSteps: z
    .array(
      z.object({
        line: z.number().int().min(1),
        state: z.string(),
        note: z.string(),
      }),
    )
    .optional(),
  questionData: z
    .object({
      questionId: z.number().optional(),
      questionType: z.enum(["mcq", "true_false", "essay"]),
      prompt: z.string(),
      options: z.array(z.string()).optional(),
      correctIndex: z.number().int().optional(),
      correctAnswer: z.string().optional(),
      modelAnswer: z.string().optional(),
      explanation: z.string().optional(),
      difficulty: z.string().optional(),
      points: z.number().optional(),
      concept: z.string().optional(),
      timerSeconds: z.number().optional(),
    })
    .optional(),
  imageUrl: z.string().optional(),
});

export type PresentationSlide = z.infer<typeof slideDataSchema>;

export const brandTokensSchema = z.object({
  primaryColor: z.string().default("#1D4ED8"),
  secondaryColor: z.string().default("#0EA5E9"),
  accentColor: z.string().default("#F59E0B"),
  successColor: z.string().default("#059669"),
  warningColor: z.string().default("#D97706"),
  dangerColor: z.string().default("#DC2626"),
  surfaceColor: z.string().default("#F8FBFF"),
  cardColor: z.string().default("#FFFFFF"),
  textColor: z.string().default("#0F172A"),
  mutedTextColor: z.string().default("#475569"),
  footerBgColor: z.string().default("#0F294A"),
  headingWeight: z.enum(["700", "800", "900"]).default("900"),
  borderRadius: z.enum(["sharp", "soft", "rounded", "pill"]).default("rounded"),
  shadowStyle: z.enum(["none", "subtle", "elevated"]).default("subtle"),
  backgroundPattern: z.enum(["clean", "grid", "dots", "gradient", "paper"]).default("gradient"),
  headerStyle: z.enum(["ribbon", "minimal", "editorial", "bold_bar"]).default("ribbon"),
  logoPlacement: z.enum(["top-right", "top-left", "bottom-left", "none"]).default("top-right"),
  logoDataUrl: z.string().optional(),
  showPageNumbers: z.boolean().default(true),
  fontFamilyHint: z.string().optional(),
  alignment: z.enum(["right", "left", "center"]).default("right"),
  notes: z.string().optional(),
});

export type BrandTokens = z.infer<typeof brandTokensSchema>;

export const outlineItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  layout: z.enum(SLIDE_LAYOUT_FAMILIES),
  summary: z.string().default(""),
  sourceRef: z.string().optional(),
  questionType: z.enum(["mcq", "true_false", "essay"]).optional(),
});

export type OutlineItem = z.infer<typeof outlineItemSchema>;

export const generationConfigSchema = z.object({
  purpose: z.string().default("شرح ومراجعة درس تفاعلي"),
  audience: z.string().default("طلاب الصف الثاني الثانوي (بكالوريا)"),
  educationalLevel: z.string().default("ثانوي / بكالوريا"),
  language: z.enum(["ar", "en", "bilingual"]).default("ar"),
  slideCount: z.union([z.literal("auto"), z.number().int().min(3).max(120)]).default("auto"),
  detailLevel: z.enum(["concise", "balanced", "detailed"]).default("balanced"),
  durationMinutes: z.number().int().min(5).max(180).default(45),
  designDirection: z.enum(DESIGN_DIRECTIONS).default("modern_educational"),
  brandKitId: z.number().int().nullable().optional(),
  aspectRatio: z.enum(["16:9", "4:3"]).default("16:9"),
  animationLevel: z.enum(["none", "subtle", "dynamic"]).default("subtle"),
  includeDiagrams: z.boolean().default(true),
  includeSpeakerNotes: z.boolean().default(true),
  contentMode: z.enum(CONTENT_MODES).default("strict"),
  includeExplanation: z.boolean().default(true),
  includeDefinitions: z.boolean().default(true),
  includeMcq: z.boolean().default(true),
  includeTrueFalse: z.boolean().default(true),
  includeEssay: z.boolean().default(true),
  maxQuestions: z.number().int().min(0).max(2000).default(30),
  mcqLimit: z.number().int().min(0).max(2000).optional(),
  tfLimit: z.number().int().min(0).max(2000).optional(),
  essayLimit: z.number().int().min(0).max(2000).optional(),
  includeAllMcq: z.boolean().optional(),
  includeAllTf: z.boolean().optional(),
  includeAllEssay: z.boolean().optional(),
  selectedQuestionKeys: z.array(z.string()).max(2000).optional(),
  questionSource: z.enum(["all", "assessments_only", "bank_only"]).default("all"),
  assessmentCategory: z.enum(["all", "classwork", "homework", "weekly_assessment"]).default("all"),
  assessmentModel: z.enum(["all", "A", "B", "C"]).default("all"),
  questionTimerSeconds: z.number().int().min(0).max(300).default(0),
  generateImages: z.boolean().default(false),
  enableWebResearch: z.boolean().default(true),
});

export type GenerationConfig = z.infer<typeof generationConfigSchema>;

let ensureTablesPromise: Promise<void> | null = null;

/**
 * Idempotently creates isolated Presentation Studio tables without touching any existing platform tables.
 */
export async function ensurePresentationStudioTables(): Promise<void> {
  if (!ensureTablesPromise) {
    ensureTablesPromise = (async () => {
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS presentation_brand_kits (
          id SERIAL PRIMARY KEY,
          name TEXT NOT NULL,
          locked BOOLEAN NOT NULL DEFAULT false,
          tokens JSONB NOT NULL DEFAULT '{}'::jsonb,
          source_reference_name TEXT,
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        );
      `);
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS presentation_decks (
          id SERIAL PRIMARY KEY,
          title TEXT NOT NULL,
          subtitle TEXT,
          stage TEXT,
          unit TEXT,
          lesson TEXT,
          source_mode TEXT NOT NULL DEFAULT 'strict',
          design_style TEXT NOT NULL DEFAULT 'modern_educational',
          brand_kit_id INTEGER REFERENCES presentation_brand_kits(id) ON DELETE SET NULL,
          aspect_ratio TEXT NOT NULL DEFAULT '16:9',
          language TEXT NOT NULL DEFAULT 'ar',
          config JSONB NOT NULL DEFAULT '{}'::jsonb,
          outline JSONB NOT NULL DEFAULT '[]'::jsonb,
          slides JSONB NOT NULL DEFAULT '[]'::jsonb,
          source_refs JSONB NOT NULL DEFAULT '[]'::jsonb,
          metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
          created_by TEXT,
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        );
      `);
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS presentation_sessions (
          id SERIAL PRIMARY KEY,
          deck_id INTEGER NOT NULL REFERENCES presentation_decks(id) ON DELETE CASCADE,
          session_name TEXT NOT NULL DEFAULT 'الجلسة الحالية',
          annotations_by_slide JSONB NOT NULL DEFAULT '{}'::jsonb,
          stroke_timeline JSONB NOT NULL DEFAULT '[]'::jsonb,
          current_slide_index INTEGER NOT NULL DEFAULT 0,
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        );
      `);
      await db.execute(sql`
        CREATE UNIQUE INDEX IF NOT EXISTS presentation_sessions_deck_name_idx
        ON presentation_sessions (deck_id, session_name);
      `);
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS presentation_jobs (
          id TEXT PRIMARY KEY,
          status TEXT NOT NULL DEFAULT 'queued',
          current_stage TEXT,
          stages_log JSONB NOT NULL DEFAULT '[]'::jsonb,
          progress INTEGER NOT NULL DEFAULT 0,
          token_usage JSONB NOT NULL DEFAULT '{}'::jsonb,
          deck_id INTEGER REFERENCES presentation_decks(id) ON DELETE SET NULL,
          error TEXT,
          cancelled BOOLEAN NOT NULL DEFAULT false,
          checkpoint JSONB,
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        );
      `);
      await db.execute(sql`
        ALTER TABLE presentation_jobs ADD COLUMN IF NOT EXISTS checkpoint JSONB;
      `);
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS presentation_assessment_questions (
          id SERIAL PRIMARY KEY,
          external_id TEXT NOT NULL UNIQUE,
          stage TEXT NOT NULL,
          unit TEXT NOT NULL,
          lesson TEXT NOT NULL,
          lesson_code TEXT NOT NULL,
          question_number INTEGER NOT NULL DEFAULT 1,
          question_type TEXT NOT NULL,
          assessment_category TEXT NOT NULL DEFAULT 'classwork',
          period INTEGER,
          model TEXT,
          prompt TEXT NOT NULL,
          options JSONB,
          correct_index INTEGER,
          correct_answer TEXT,
          model_answer TEXT,
          note TEXT,
          source_meta JSONB,
          created_at TIMESTAMP NOT NULL DEFAULT NOW()
        );
      `);
      await db.execute(sql`
        CREATE INDEX IF NOT EXISTS presentation_assessment_lesson_idx
        ON presentation_assessment_questions (stage, unit, lesson, question_type);
      `);
    })().catch((err) => {
      ensureTablesPromise = null;
      throw err;
    });
  }
  return ensureTablesPromise;
}
