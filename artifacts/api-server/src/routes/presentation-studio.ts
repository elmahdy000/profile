import { Router, type IRouter } from "express";
import { randomUUID } from "crypto";
import multer from "multer";
import { asc, desc, eq, sql } from "drizzle-orm";
import {
  db,
  lessonKholasaMaterialsTable,
  questionBankTable,
  essayQuestionBankTable,
  quizzesTable,
} from "@workspace/db";
import { requireAdmin, getAdminIdentity } from "../middleware/auth";
import {
  brandTokensSchema,
  ensurePresentationStudioTables,
  generationConfigSchema,
  outlineItemSchema,
  slideDataSchema,
  type BrandTokens,
  type PresentationSlide,
} from "../presentation-studio/schema";
import {
  extractFromUrl,
  extractUploadedFile,
  type ExtractedSourceDoc,
} from "../presentation-studio/document-extractor";
import {
  buildStrictDeckFromPlatform,
  listPlatformQuestionsForSelection,
  type CurriculumSelection,
} from "../presentation-studio/curriculum-deck-builder";
import {
  extractBrandKitFromReference,
  generateEditableOutlineFromSources,
  generateSlideIllustration,
  runMultiAgentDeckGeneration,
  updateJobProgress,
} from "../presentation-studio/ai-pipeline";
import {
  generatePptxBuffer,
  resolveBackendDesignTokens,
  type PptxAnimationLevel,
  type PptxTransitionStyle,
} from "../presentation-studio/pptx-exporter";
import { getAssessmentCountsByLesson } from "../presentation-studio/assessments-store";

const router: IRouter = Router();

const studioUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024, files: 10 },
});

function rowsOf<T = any>(res: any): T[] {
  return Array.isArray(res) ? res : (res?.rows || []);
}

// 1. GET /api/admin/presentation-studio/curriculum-sources
// Lists all platform stages, units, lessons with live counts of explanation/MCQ/TF/Essay + published quizzes
router.get("/admin/presentation-studio/curriculum-sources", requireAdmin, async (_req, res, next) => {
  try {
    await ensurePresentationStudioTables();
    const [materials, qbRows, essayRows, quizzes, assessmentCounts] = await Promise.all([
      db
        .select({
          id: lessonKholasaMaterialsTable.id,
          stage: lessonKholasaMaterialsTable.stage,
          unit: lessonKholasaMaterialsTable.unit,
          lesson: lessonKholasaMaterialsTable.lesson,
          lessonOrder: lessonKholasaMaterialsTable.lessonOrder,
        })
        .from(lessonKholasaMaterialsTable)
        .orderBy(asc(lessonKholasaMaterialsTable.lessonOrder), asc(lessonKholasaMaterialsTable.id)),
      db
        .select({
          stage: questionBankTable.stage,
          unit: questionBankTable.unit,
          lesson: questionBankTable.lesson,
          question: questionBankTable.question,
        })
        .from(questionBankTable),
      db
        .select({
          stage: essayQuestionBankTable.stage,
          unit: essayQuestionBankTable.unit,
          lesson: essayQuestionBankTable.lesson,
        })
        .from(essayQuestionBankTable),
      db
        .select({
          id: quizzesTable.id,
          title: quizzesTable.title,
          stage: quizzesTable.stage,
          unit: quizzesTable.unit,
          lesson: quizzesTable.lesson,
          isPublished: quizzesTable.isPublished,
          questions: quizzesTable.questions,
          createdAt: quizzesTable.createdAt,
        })
        .from(quizzesTable)
        .orderBy(desc(quizzesTable.id))
        .limit(50),
      getAssessmentCountsByLesson(),
    ]);

    type LessonInfo = {
      lesson: string;
      hasExplanation: boolean;
      mcqCount: number;
      tfCount: number;
      essayCount: number;
      assessmentCount: number;
      assessmentMcqCount: number;
      assessmentEssayCount: number;
      assessmentLessonCode?: string;
      assessmentClassworkCount: number;
      assessmentHomeworkCount: number;
      assessmentWeeklyCount: number;
      assessmentModelACount: number;
      assessmentModelBCount: number;
      assessmentModelCCount: number;
    };
    const tree = new Map<string, Map<string, Map<string, LessonInfo>>>();
    const ensureNode = (stage: string, unit: string, lesson: string): LessonInfo => {
      if (!tree.has(stage)) tree.set(stage, new Map());
      const uMap = tree.get(stage)!;
      if (!uMap.has(unit)) uMap.set(unit, new Map());
      const lMap = uMap.get(unit)!;
      if (!lMap.has(lesson)) {
        lMap.set(lesson, {
          lesson,
          hasExplanation: false,
          mcqCount: 0,
          tfCount: 0,
          essayCount: 0,
          assessmentCount: 0,
          assessmentMcqCount: 0,
          assessmentEssayCount: 0,
          assessmentClassworkCount: 0,
          assessmentHomeworkCount: 0,
          assessmentWeeklyCount: 0,
          assessmentModelACount: 0,
          assessmentModelBCount: 0,
          assessmentModelCCount: 0,
        });
      }
      return lMap.get(lesson)!;
    };

    for (const m of materials) {
      if (!m.stage || !m.unit || !m.lesson) continue;
      ensureNode(m.stage, m.unit, m.lesson).hasExplanation = true;
    }
    for (const q of qbRows) {
      if (!q.stage || !q.unit || !q.lesson) continue;
      const node = ensureNode(q.stage, q.unit, q.lesson);
      const optLen = Array.isArray(q.question?.options) ? q.question.options.length : 0;
      if (optLen === 2) node.tfCount++;
      else if (optLen >= 3) node.mcqCount++;
    }
    for (const e of essayRows) {
      if (!e.stage || !e.unit || !e.lesson) continue;
      ensureNode(e.stage, e.unit, e.lesson).essayCount++;
    }
    for (const a of assessmentCounts) {
      if (!a.stage || !a.unit || !a.lesson) continue;
      const node = ensureNode(a.stage, a.unit, a.lesson);
      node.assessmentLessonCode = a.lessonCode || node.assessmentLessonCode;
      node.assessmentMcqCount += a.mcqCount;
      node.assessmentEssayCount += a.essayCount;
      node.assessmentCount += a.mcqCount + a.tfCount + a.essayCount;
      node.assessmentClassworkCount += a.classworkCount;
      node.assessmentHomeworkCount += a.homeworkCount;
      node.assessmentWeeklyCount += a.weeklyCount;
      node.assessmentModelACount += a.modelACount;
      node.assessmentModelBCount += a.modelBCount;
      node.assessmentModelCCount += a.modelCCount;
    }

    const stages = Array.from(tree.entries()).map(([stage, uMap]) => ({
      stage,
      units: Array.from(uMap.entries()).map(([unit, lMap]) => ({
        unit,
        lessons: Array.from(lMap.values()),
      })),
    }));

    const quizList = quizzes
      .filter((q) => !(q.title || "").includes("واجب"))
      .map((q) => ({
        id: q.id,
        title: q.title,
        stage: q.stage,
        unit: q.unit,
        lesson: q.lesson,
        isPublished: q.isPublished,
        questionsCount: Array.isArray(q.questions) ? q.questions.length : 0,
        createdAt: q.createdAt,
      }));

    res.json({ stages, quizzes: quizList });
  } catch (err) {
    next(err);
  }
});

// 1.5 POST /api/admin/presentation-studio/preview-questions
// Lists every available question (Assessments + Question Bank + Essay Bank) for free manual picking ("اختار براحتى")
router.post("/admin/presentation-studio/preview-questions", requireAdmin, async (req, res, next) => {
  try {
    await ensurePresentationStudioTables();
    const curriculum: CurriculumSelection = req.body?.curriculum || {};
    const questionSource = (req.body?.questionSource || "all") as "all" | "assessments_only" | "bank_only";
    const assessmentCategory = (req.body?.assessmentCategory || "all") as
      | "all"
      | "classwork"
      | "homework"
      | "weekly_assessment";
    const assessmentModel = (req.body?.assessmentModel || "all") as "all" | "A" | "B" | "C";

    const result = await listPlatformQuestionsForSelection(curriculum, {
      questionSource,
      assessmentCategory,
      assessmentModel,
    });
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
});

// 2. POST /api/admin/presentation-studio/extract-sources
// Extracts text/pages/images from multiple uploaded files (PDF, DOCX, PPTX, XLSX, CSV, JSON, MD, TXT, Images) + URLs + raw text
router.post(
  "/admin/presentation-studio/extract-sources",
  requireAdmin,
  studioUpload.array("files", 10),
  async (req, res, next) => {
    try {
      const files = (req.files as Express.Multer.File[]) || [];
      const rawText = String(req.body?.rawText || "").trim();
      const rawUrls: string[] = [];
      if (typeof req.body?.urls === "string" && req.body.urls.trim()) {
        try {
          const parsed = JSON.parse(req.body.urls);
          if (Array.isArray(parsed)) rawUrls.push(...parsed.map(String).filter(Boolean));
        } catch {
          rawUrls.push(...req.body.urls.split(/\r?\n/).map((u: string) => u.trim()).filter(Boolean));
        }
      }

      const sources: ExtractedSourceDoc[] = [];
      if (rawText) {
        sources.push({
          sourceName: "ملاحظات ونص المحاضرة",
          sourceType: "text",
          text: rawText.slice(0, 60_000),
        });
      }

      for (const file of files) {
        const extracted = await extractUploadedFile(file);
        sources.push(extracted);
      }

      for (const url of rawUrls.slice(0, 5)) {
        try {
          const extracted = await extractFromUrl(url);
          sources.push(extracted);
        } catch (err) {
          sources.push({
            sourceName: url,
            sourceType: "url",
            text: `[تعذر استخراج الرابط: ${(err as Error).message}]`,
          });
        }
      }

      res.json({
        success: true,
        sources: sources.map((s) => ({
          sourceName: s.sourceName,
          sourceType: s.sourceType,
          text: s.text,
          charCount: s.text.length,
          pagesCount: s.pages?.length || 0,
          hasImage: Boolean(s.imageBase64),
          imageBase64: s.imageBase64,
          mimeType: s.mimeType,
        })),
      });
    } catch (err) {
      next(err);
    }
  },
);

// 3. POST /api/admin/presentation-studio/outline
// Generates an editable outline & coverage plan before generating slides
router.post("/admin/presentation-studio/outline", requireAdmin, async (req, res, next) => {
  try {
    await ensurePresentationStudioTables();
    const config = generationConfigSchema.parse(req.body?.config || {});
    const curriculum: CurriculumSelection | undefined = req.body?.curriculum;
    const sources: ExtractedSourceDoc[] = Array.isArray(req.body?.sources) ? req.body.sources : [];
    const prompt = typeof req.body?.prompt === "string" ? req.body.prompt.trim() : "";

    // Pure Platform Curriculum + Strict Mode -> instant deterministic zero-hallucination outline!
    if (curriculum && (curriculum.stage || curriculum.quizId) && sources.length === 0 && config.contentMode === "strict") {
      const built = await buildStrictDeckFromPlatform(curriculum, config);
      res.json({
        success: true,
        title: built.title,
        subtitle: built.subtitle,
        coverageNotes: `تغطية حرفية 100% من مصادر المنصة المعتمدة (${built.sourceRefs.join(" · ")}) بدون أي إضافات خارجية.`,
        outline: built.outline,
        sourceRefs: built.sourceRefs,
        deterministic: true,
      });
      return;
    }

    // Combine platform curriculum text (if selected) with uploaded sources for AI outline planning
    const allSources: ExtractedSourceDoc[] = [...sources];
    if (curriculum && (curriculum.stage || curriculum.quizId)) {
      const built = await buildStrictDeckFromPlatform(curriculum, config);
      allSources.unshift({
        sourceName: `منهج المنصة: ${built.title}`,
        sourceType: "curriculum",
        text: built.rawSourceText,
      });
    }

    const plan = await generateEditableOutlineFromSources({
      sources: allSources,
      prompt,
      config,
    });
    res.json({ success: true, ...plan, deterministic: false });
  } catch (err) {
    next(err);
  }
});

// 4. POST /api/admin/presentation-studio/generate
// Creates a tracked generation job (instant deterministic for platform Strict Source Mode, or async Multi-Agent AI)
router.post("/admin/presentation-studio/generate", requireAdmin, async (req, res, next) => {
  try {
    await ensurePresentationStudioTables();
    const admin = getAdminIdentity(req);
    const config = generationConfigSchema.parse(req.body?.config || {});
    const curriculum: CurriculumSelection | undefined = req.body?.curriculum;
    const sources: ExtractedSourceDoc[] = Array.isArray(req.body?.sources) ? req.body.sources : [];
    const prompt = typeof req.body?.prompt === "string" ? req.body.prompt.trim() : "";
    const approvedOutline = Array.isArray(req.body?.outline)
      ? req.body.outline.map((item: unknown) => outlineItemSchema.parse(item))
      : undefined;

    const jobId = randomUUID();
    await db.execute(sql`
      INSERT INTO presentation_jobs (id, status, current_stage, progress)
      VALUES (${jobId}, 'running', 'جاري تهيئة الاستوديو...', 5);
    `);

    // Fast path: Platform Curriculum / Quiz in Strict Source Mode with no external files
    if (curriculum && (curriculum.stage || curriculum.quizId) && sources.length === 0 && config.contentMode === "strict") {
      const built = await buildStrictDeckFromPlatform(curriculum, config);
      let finalSlides = built.slides;

      // Respect user-edited outline order / removals / layout changes if provided
      if (approvedOutline && approvedOutline.length > 0) {
        const byId = new Map(built.slides.map((s) => [s.id, s]));
        const reordered: PresentationSlide[] = [];
        for (const item of approvedOutline) {
          const existing = byId.get(item.id);
          if (existing) {
            reordered.push({ ...existing, title: item.title || existing.title, layout: item.layout || existing.layout });
          } else {
            reordered.push({
              id: item.id,
              layout: item.layout,
              layoutVariant: 0,
              direction: config.language === "en" ? "ltr" : "rtl",
              title: item.title,
              body: item.summary,
              sourceRef: item.sourceRef,
            });
          }
        }
        if (reordered.length > 0) finalSlides = reordered;
      }

      const inserted: any = await db.execute(sql`
        INSERT INTO presentation_decks (
          title, subtitle, stage, unit, lesson, source_mode, design_style,
          brand_kit_id, aspect_ratio, language, config, outline, slides, source_refs, created_by
        ) VALUES (
          ${built.title},
          ${built.subtitle},
          ${curriculum.stage ?? null},
          ${curriculum.unit ?? null},
          ${curriculum.lessons?.[0] ?? null},
          ${config.contentMode},
          ${config.designDirection},
          ${config.brandKitId ?? null},
          ${config.aspectRatio},
          ${config.language},
          ${JSON.stringify(config)}::jsonb,
          ${JSON.stringify(approvedOutline || built.outline)}::jsonb,
          ${JSON.stringify(finalSlides)}::jsonb,
          ${JSON.stringify(built.sourceRefs)}::jsonb,
          ${admin?.username || "admin"}
        ) RETURNING *;
      `);
      const deck = rowsOf(inserted)[0];
      await updateJobProgress(jobId, {
        status: "completed",
        currentStage: "اكتمل بناء العرض التفاعلي (الالتزام الحرفي بالمصدر 100%)",
        progress: 100,
        deckId: deck.id,
        stagesLog: [
          { agent: "DocumentAnalysisAgent", label: "تحليل المنهج وبنك الأسئلة", status: "done", detail: built.sourceRefs.join(" · "), at: new Date().toISOString() },
          { agent: "SourceVerificationAgent", label: "التحقق الحرفي (Strict Source Mode)", status: "done", detail: "تطابق 100% بدون أي إضافات خارجية", at: new Date().toISOString() },
          { agent: "LayoutAgent", label: "توزيع التخطيطات الذكية", status: "done", detail: `${finalSlides.length} شريحة جاهزة للعرض`, at: new Date().toISOString() },
        ],
      });

      res.status(201).json({ success: true, jobId, deck, instant: true });
      return;
    }

    // Async Multi-Agent AI Pipeline for uploaded documents / prompts / Enhanced / Research modes
    let brandTokens: BrandTokens | null = null;
    if (config.brandKitId) {
      const bkRes: any = await db.execute(sql`SELECT tokens FROM presentation_brand_kits WHERE id = ${config.brandKitId} LIMIT 1;`);
      const bk = rowsOf(bkRes)[0];
      if (bk?.tokens) brandTokens = brandTokensSchema.parse(bk.tokens);
    }

    const allSources: ExtractedSourceDoc[] = [...sources];
    if (curriculum && (curriculum.stage || curriculum.quizId)) {
      const built = await buildStrictDeckFromPlatform(curriculum, config);
      allSources.unshift({
        sourceName: `منهج المنصة: ${built.title}`,
        sourceType: "curriculum",
        text: built.rawSourceText,
      });
    }

    res.status(202).json({ success: true, jobId, instant: false });

    // Run pipeline in background while client polls /jobs/:jobId
    void (async () => {
      try {
        const result = await runMultiAgentDeckGeneration({
          jobId,
          sources: allSources,
          prompt,
          outline: approvedOutline,
          config,
          brandTokens,
        });

        const inserted: any = await db.execute(sql`
          INSERT INTO presentation_decks (
            title, subtitle, stage, unit, lesson, source_mode, design_style,
            brand_kit_id, aspect_ratio, language, config, outline, slides, source_refs, metadata, created_by
          ) VALUES (
            ${result.title},
            ${result.subtitle},
            ${curriculum?.stage ?? null},
            ${curriculum?.unit ?? null},
            ${curriculum?.lessons?.[0] ?? null},
            ${config.contentMode},
            ${config.designDirection},
            ${config.brandKitId ?? null},
            ${config.aspectRatio},
            ${config.language},
            ${JSON.stringify(config)}::jsonb,
            ${JSON.stringify(result.outline)}::jsonb,
            ${JSON.stringify(result.slides)}::jsonb,
            ${JSON.stringify(allSources.map((s) => s.sourceName))}::jsonb,
            ${JSON.stringify({ tokenUsage: result.tokenUsage, stagesLog: result.stagesLog })}::jsonb,
            ${admin?.username || "admin"}
          ) RETURNING id;
        `);
        const deckId = rowsOf(inserted)[0]?.id;
        await updateJobProgress(jobId, {
          status: "completed",
          currentStage: "اكتمل توليد العرض التفاعلي بنجاح",
          progress: 100,
          deckId,
          stagesLog: result.stagesLog,
          tokenUsage: result.tokenUsage,
        });
      } catch (err) {
        await updateJobProgress(jobId, {
          status: "failed",
          error: (err as Error).message || "حدث خطأ أثناء توليد العرض",
        });
      }
    })();
  } catch (err) {
    next(err);
  }
});

// 5. GET /api/admin/presentation-studio/jobs/:jobId & POST cancel
router.get("/admin/presentation-studio/jobs/:jobId", requireAdmin, async (req, res, next) => {
  try {
    await ensurePresentationStudioTables();
    const resDb: any = await db.execute(sql`SELECT * FROM presentation_jobs WHERE id = ${req.params.jobId} LIMIT 1;`);
    const job = rowsOf(resDb)[0];
    if (!job) {
      res.status(404).json({ error: "المهمة غير موجودة" });
      return;
    }
    res.json({ job });
  } catch (err) {
    next(err);
  }
});

router.post("/admin/presentation-studio/jobs/:jobId/cancel", requireAdmin, async (req, res, next) => {
  try {
    await ensurePresentationStudioTables();
    await db.execute(sql`
      UPDATE presentation_jobs SET cancelled = true, status = 'cancelled', updated_at = NOW()
      WHERE id = ${req.params.jobId};
    `);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

// Resume an interrupted/failed AI generation job from its saved checkpoint
router.post("/admin/presentation-studio/jobs/:jobId/resume", requireAdmin, async (req, res, next) => {
  try {
    await ensurePresentationStudioTables();
    const admin = getAdminIdentity(req);
    const jobId = String(req.params.jobId || "");
    const resDb: any = await db.execute(sql`SELECT * FROM presentation_jobs WHERE id = ${jobId} LIMIT 1;`);
    const job = rowsOf(resDb)[0];
    if (!job || !job.checkpoint) {
      res.status(400).json({ error: "لا توجد نقطة استئناف محفوظة لهذه المهمة" });
      return;
    }

    const cp = job.checkpoint as {
      config?: unknown;
      outline?: unknown[];
      prompt?: string;
      sources?: ExtractedSourceDoc[];
    };
    const config = generationConfigSchema.parse(cp.config || {});
    const outline = Array.isArray(cp.outline) ? cp.outline.map((x) => outlineItemSchema.parse(x)) : undefined;
    const sources: ExtractedSourceDoc[] = Array.isArray(cp.sources) ? cp.sources : [];
    const prompt = typeof cp.prompt === "string" ? cp.prompt : "";

    await db.execute(sql`
      UPDATE presentation_jobs
      SET cancelled = false, status = 'running', error = NULL, current_stage = 'جاري استئناف التوليد من آخر نقطة حفظ...', progress = 38, updated_at = NOW()
      WHERE id = ${jobId};
    `);
    res.status(202).json({ success: true, jobId });

    void (async () => {
      try {
        const result = await runMultiAgentDeckGeneration({
          jobId,
          sources,
          prompt,
          outline,
          config,
          brandTokens: null,
        });
        const inserted: any = await db.execute(sql`
          INSERT INTO presentation_decks (
            title, subtitle, source_mode, design_style, brand_kit_id, aspect_ratio, language,
            config, outline, slides, source_refs, metadata, created_by
          ) VALUES (
            ${result.title},
            ${result.subtitle},
            ${config.contentMode},
            ${config.designDirection},
            ${config.brandKitId ?? null},
            ${config.aspectRatio},
            ${config.language},
            ${JSON.stringify(config)}::jsonb,
            ${JSON.stringify(result.outline)}::jsonb,
            ${JSON.stringify(result.slides)}::jsonb,
            ${JSON.stringify(sources.map((s) => s.sourceName))}::jsonb,
            ${JSON.stringify({ tokenUsage: result.tokenUsage, stagesLog: result.stagesLog, resumed: true })}::jsonb,
            ${admin?.username || "admin"}
          ) RETURNING id;
        `);
        const deckId = rowsOf(inserted)[0]?.id;
        await updateJobProgress(jobId, {
          status: "completed",
          currentStage: "تم استئناف وإتمام العرض بنجاح",
          progress: 100,
          deckId,
          stagesLog: result.stagesLog,
          tokenUsage: result.tokenUsage,
        });
      } catch (err) {
        await updateJobProgress(jobId, {
          status: "failed",
          error: (err as Error).message || "فشل استئناف التوليد",
        });
      }
    })();
  } catch (err) {
    next(err);
  }
});

// 6. Decks CRUD
router.get("/admin/presentation-studio/decks", requireAdmin, async (_req, res, next) => {
  try {
    await ensurePresentationStudioTables();
    const resDb: any = await db.execute(sql`
      SELECT id, title, subtitle, stage, unit, lesson, source_mode, design_style,
             brand_kit_id, aspect_ratio, language, jsonb_array_length(slides) as slides_count,
             created_by, created_at, updated_at
      FROM presentation_decks
      ORDER BY updated_at DESC, id DESC
      LIMIT 100;
    `);
    res.json({ decks: rowsOf(resDb) });
  } catch (err) {
    next(err);
  }
});

router.get("/admin/presentation-studio/decks/:id", requireAdmin, async (req, res, next) => {
  try {
    await ensurePresentationStudioTables();
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "معرف العرض غير صالح" });
      return;
    }
    const resDb: any = await db.execute(sql`SELECT * FROM presentation_decks WHERE id = ${id} LIMIT 1;`);
    const deck = rowsOf(resDb)[0];
    if (!deck) {
      res.status(404).json({ error: "العرض غير موجود" });
      return;
    }
    let brandKit = null;
    if (deck.brand_kit_id) {
      const bkRes: any = await db.execute(sql`SELECT * FROM presentation_brand_kits WHERE id = ${deck.brand_kit_id} LIMIT 1;`);
      brandKit = rowsOf(bkRes)[0] || null;
    }
    const sessRes: any = await db.execute(sql`
      SELECT * FROM presentation_sessions WHERE deck_id = ${id} ORDER BY updated_at DESC LIMIT 1;
    `);
    res.json({ deck, brandKit, session: rowsOf(sessRes)[0] || null });
  } catch (err) {
    next(err);
  }
});

router.patch("/admin/presentation-studio/decks/:id", requireAdmin, async (req, res, next) => {
  try {
    await ensurePresentationStudioTables();
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "معرف العرض غير صالح" });
      return;
    }
    const validatedSlides = Array.isArray(req.body?.slides)
      ? req.body.slides.map((s: unknown) => slideDataSchema.parse(s))
      : null;

    const updated: any = await db.execute(sql`
      UPDATE presentation_decks
      SET
        title = COALESCE(${typeof req.body?.title === "string" ? req.body.title : null}, title),
        subtitle = COALESCE(${typeof req.body?.subtitle === "string" ? req.body.subtitle : null}, subtitle),
        design_style = COALESCE(${typeof req.body?.designStyle === "string" ? req.body.designStyle : null}, design_style),
        brand_kit_id = CASE WHEN ${req.body?.brandKitId !== undefined} THEN ${req.body?.brandKitId ?? null}::int ELSE brand_kit_id END,
        aspect_ratio = COALESCE(${typeof req.body?.aspectRatio === "string" ? req.body.aspectRatio : null}, aspect_ratio),
        slides = COALESCE(${validatedSlides ? JSON.stringify(validatedSlides) : null}::jsonb, slides),
        updated_at = NOW()
      WHERE id = ${id}
      RETURNING *;
    `);
    const deck = rowsOf(updated)[0];
    if (!deck) {
      res.status(404).json({ error: "العرض غير موجود" });
      return;
    }
    res.json({ deck });
  } catch (err) {
    next(err);
  }
});

router.delete("/admin/presentation-studio/decks/:id", requireAdmin, async (req, res, next) => {
  try {
    await ensurePresentationStudioTables();
    const id = Number(req.params.id);
    await db.execute(sql`DELETE FROM presentation_decks WHERE id = ${id};`);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

// 7. Independent Teaching Session Annotations Storage (Multiple sessions per deck, NEVER modifies original slides!)
router.get("/admin/presentation-studio/decks/:id/sessions", requireAdmin, async (req, res, next) => {
  try {
    await ensurePresentationStudioTables();
    const deckId = Number(req.params.id);
    if (!Number.isInteger(deckId) || deckId <= 0) {
      res.status(400).json({ error: "معرف العرض غير صالح" });
      return;
    }
    const resDb: any = await db.execute(sql`
      SELECT id, deck_id, session_name, current_slide_index, updated_at,
             annotations_by_slide
      FROM presentation_sessions
      WHERE deck_id = ${deckId}
      ORDER BY updated_at DESC;
    `);
    const sessions = rowsOf(resDb).map((row) => ({
      id: row.id,
      sessionName: row.session_name,
      currentSlideIndex: row.current_slide_index,
      updatedAt: row.updated_at,
      annotatedSlidesCount: Object.values(row.annotations_by_slide || {}).filter(
        (arr: any) => Array.isArray(arr) && arr.length > 0,
      ).length,
    }));
    res.json({ sessions });
  } catch (err) {
    next(err);
  }
});

router.get("/admin/presentation-studio/decks/:id/session", requireAdmin, async (req, res, next) => {
  try {
    await ensurePresentationStudioTables();
    const deckId = Number(req.params.id);
    const name = String(req.query.name || "الجلسة الحالية").trim().slice(0, 80);
    const resDb: any = await db.execute(sql`
      SELECT * FROM presentation_sessions
      WHERE deck_id = ${deckId} AND session_name = ${name}
      LIMIT 1;
    `);
    res.json({ session: rowsOf(resDb)[0] || null });
  } catch (err) {
    next(err);
  }
});

router.delete("/admin/presentation-studio/decks/:id/session", requireAdmin, async (req, res, next) => {
  try {
    await ensurePresentationStudioTables();
    const deckId = Number(req.params.id);
    const name = String(req.query.name || "").trim();
    if (!name) {
      res.status(400).json({ error: "اسم الجلسة مطلوب" });
      return;
    }
    await db.execute(sql`
      DELETE FROM presentation_sessions WHERE deck_id = ${deckId} AND session_name = ${name};
    `);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

router.put("/admin/presentation-studio/decks/:id/session", requireAdmin, async (req, res, next) => {
  try {
    await ensurePresentationStudioTables();
    const deckId = Number(req.params.id);
    if (!Number.isInteger(deckId) || deckId <= 0) {
      res.status(400).json({ error: "معرف العرض غير صالح" });
      return;
    }
    const sessionName = String(req.body?.sessionName || "الجلسة الحالية").trim().slice(0, 80);
    const annotationsBySlide = req.body?.annotationsBySlide || {};
    const strokeTimeline = Array.isArray(req.body?.strokeTimeline) ? req.body.strokeTimeline : [];
    const currentSlideIndex = Math.max(0, Math.floor(Number(req.body?.currentSlideIndex) || 0));

    const saved: any = await db.execute(sql`
      INSERT INTO presentation_sessions (deck_id, session_name, annotations_by_slide, stroke_timeline, current_slide_index, updated_at)
      VALUES (${deckId}, ${sessionName}, ${JSON.stringify(annotationsBySlide)}::jsonb, ${JSON.stringify(strokeTimeline)}::jsonb, ${currentSlideIndex}, NOW())
      ON CONFLICT (deck_id, session_name) DO UPDATE SET
        annotations_by_slide = EXCLUDED.annotations_by_slide,
        stroke_timeline = EXCLUDED.stroke_timeline,
        current_slide_index = EXCLUDED.current_slide_index,
        updated_at = NOW()
      RETURNING *;
    `);
    res.json({ success: true, session: rowsOf(saved)[0] });
  } catch (err) {
    next(err);
  }
});

// 7.5 Native PowerPoint (.pptx) Export (Original OR Annotated with Digital Ink!)
router.get("/admin/presentation-studio/decks/:id/export.pptx", requireAdmin, async (req, res, next) => {
  try {
    await ensurePresentationStudioTables();
    const deckId = Number(req.params.id);
    if (!Number.isInteger(deckId) || deckId <= 0) {
      res.status(400).json({ error: "معرف العرض غير صالح" });
      return;
    }
    const deckRes: any = await db.execute(sql`SELECT * FROM presentation_decks WHERE id = ${deckId} LIMIT 1;`);
    const deck = rowsOf(deckRes)[0];
    if (!deck) {
      res.status(404).json({ error: "العرض غير موجود" });
      return;
    }

    let brandOverride: Partial<BrandTokens> | null = null;
    if (deck.brand_kit_id) {
      const bkRes: any = await db.execute(sql`SELECT tokens FROM presentation_brand_kits WHERE id = ${deck.brand_kit_id} LIMIT 1;`);
      const bk = rowsOf(bkRes)[0];
      if (bk?.tokens) brandOverride = brandTokensSchema.parse(bk.tokens);
    }
    const tokens = resolveBackendDesignTokens(deck.design_style, brandOverride);

    const includeAnnotations = req.query.annotated === "1" || req.query.annotated === "true";
    const includeTeacherAnswers = req.query.teacher !== "0";
    const clickToRevealAnswers = req.query.clickReveal !== "0";

    const rawTransition = String(req.query.transition || "slide");
    const allowedTransitions: PptxTransitionStyle[] = ["slide", "morph", "fade", "wipe", "split", "flip", "none"];
    const transitionStyle: PptxTransitionStyle = allowedTransitions.includes(rawTransition as PptxTransitionStyle)
      ? (rawTransition as PptxTransitionStyle)
      : "slide";

    const deckAnim = (deck.config as any)?.animationLevel;
    const rawAnim = String(req.query.animation || deckAnim || "dynamic");
    const allowedAnims: PptxAnimationLevel[] = ["none", "subtle", "dynamic"];
    const animationLevel: PptxAnimationLevel = allowedAnims.includes(rawAnim as PptxAnimationLevel)
      ? (rawAnim as PptxAnimationLevel)
      : "dynamic";

    let annotationsBySlide: Record<string, any[]> | undefined;
    if (includeAnnotations) {
      const sName = String(req.query.sessionName || "الجلسة الحالية").trim();
      const sRes: any = await db.execute(sql`
        SELECT annotations_by_slide FROM presentation_sessions
        WHERE deck_id = ${deckId} AND session_name = ${sName}
        LIMIT 1;
      `);
      annotationsBySlide = rowsOf(sRes)[0]?.annotations_by_slide || {};
    }

    const slides: PresentationSlide[] = Array.isArray(deck.slides) ? deck.slides : [];
    const buf = generatePptxBuffer({
      title: deck.title,
      slides,
      tokens,
      aspectRatio: deck.aspect_ratio === "4:3" ? "4:3" : "16:9",
      annotationsBySlide,
      includeAnnotations,
      includeTeacherAnswers,
      transitionStyle,
      animationLevel,
      clickToRevealAnswers,
    });

    const safeFile = `presentation-${deckId}${includeAnnotations ? "-annotated" : ""}.pptx`;
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.presentationml.presentation");
    res.setHeader("Content-Disposition", `attachment; filename="${safeFile}"`);
    res.send(buf);
  } catch (err) {
    next(err);
  }
});

// 7.6 On-Demand AI Slide Illustration Generator (Image Agent)
router.post("/admin/presentation-studio/decks/:id/slides/:slideId/generate-image", requireAdmin, async (req, res, next) => {
  try {
    await ensurePresentationStudioTables();
    const deckId = Number(req.params.id);
    const slideId = String(req.params.slideId || "");
    const deckRes: any = await db.execute(sql`SELECT * FROM presentation_decks WHERE id = ${deckId} LIMIT 1;`);
    const deck = rowsOf(deckRes)[0];
    if (!deck) {
      res.status(404).json({ error: "العرض غير موجود" });
      return;
    }

    const slides: PresentationSlide[] = Array.isArray(deck.slides) ? deck.slides : [];
    const idx = slides.findIndex((s) => s.id === slideId);
    if (idx === -1) {
      res.status(404).json({ error: "الشريحة غير موجودة" });
      return;
    }

    const target = slides[idx];
    const generated = await generateSlideIllustration({
      title: String(req.body?.customPrompt || target.title),
      body: target.body || target.subtitle,
      designDirection: deck.design_style,
      language: deck.language,
    });

    const updatedSlides = slides.map((s, i) => (i === idx ? { ...s, imageUrl: generated.dataUrl } : s));
    await db.execute(sql`
      UPDATE presentation_decks SET slides = ${JSON.stringify(updatedSlides)}::jsonb, updated_at = NOW()
      WHERE id = ${deckId};
    `);

    res.json({ success: true, imageUrl: generated.dataUrl, model: generated.model, slides: updatedSlides });
  } catch (err) {
    next(err);
  }
});

// 8. Reference-Based Design Intelligence (Brand Kits CRUD + Visual Extraction)
router.get("/admin/presentation-studio/brand-kits", requireAdmin, async (_req, res, next) => {
  try {
    await ensurePresentationStudioTables();
    const resDb: any = await db.execute(sql`SELECT * FROM presentation_brand_kits ORDER BY updated_at DESC;`);
    res.json({ brandKits: rowsOf(resDb) });
  } catch (err) {
    next(err);
  }
});

router.post(
  "/admin/presentation-studio/brand-kits/extract",
  requireAdmin,
  studioUpload.single("reference"),
  async (req, res, next) => {
    try {
      await ensurePresentationStudioTables();
      if (!req.file) {
        res.status(400).json({ error: "يرجى رفع صورة أو PDF أو PPTX كمرجع بصري" });
        return;
      }
      const source = await extractUploadedFile(req.file);
      const extracted = await extractBrandKitFromReference({
        source,
        name: typeof req.body?.name === "string" ? req.body.name : undefined,
      });

      const inserted: any = await db.execute(sql`
        INSERT INTO presentation_brand_kits (name, locked, tokens, source_reference_name)
        VALUES (${extracted.suggestedName}, false, ${JSON.stringify(extracted.tokens)}::jsonb, ${source.sourceName})
        RETURNING *;
      `);
      res.status(201).json({
        success: true,
        brandKit: rowsOf(inserted)[0],
        confidenceNote: extracted.confidenceNote,
      });
    } catch (err) {
      next(err);
    }
  },
);

router.post("/admin/presentation-studio/brand-kits", requireAdmin, async (req, res, next) => {
  try {
    await ensurePresentationStudioTables();
    const name = String(req.body?.name || "هوية بصرية مخصصة").trim();
    const tokens = brandTokensSchema.parse(req.body?.tokens || {});
    const locked = Boolean(req.body?.locked);
    const inserted: any = await db.execute(sql`
      INSERT INTO presentation_brand_kits (name, locked, tokens)
      VALUES (${name}, ${locked}, ${JSON.stringify(tokens)}::jsonb)
      RETURNING *;
    `);
    res.status(201).json({ brandKit: rowsOf(inserted)[0] });
  } catch (err) {
    next(err);
  }
});

router.patch("/admin/presentation-studio/brand-kits/:id", requireAdmin, async (req, res, next) => {
  try {
    await ensurePresentationStudioTables();
    const id = Number(req.params.id);
    const tokens = req.body?.tokens ? brandTokensSchema.parse(req.body.tokens) : null;
    const updated: any = await db.execute(sql`
      UPDATE presentation_brand_kits
      SET
        name = COALESCE(${typeof req.body?.name === "string" ? req.body.name : null}, name),
        locked = COALESCE(${typeof req.body?.locked === "boolean" ? req.body.locked : null}, locked),
        tokens = COALESCE(${tokens ? JSON.stringify(tokens) : null}::jsonb, tokens),
        updated_at = NOW()
      WHERE id = ${id}
      RETURNING *;
    `);
    res.json({ brandKit: rowsOf(updated)[0] });
  } catch (err) {
    next(err);
  }
});

router.delete("/admin/presentation-studio/brand-kits/:id", requireAdmin, async (req, res, next) => {
  try {
    await ensurePresentationStudioTables();
    const id = Number(req.params.id);
    await db.execute(sql`DELETE FROM presentation_brand_kits WHERE id = ${id};`);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

export default router;
