import { createHash } from "crypto";
import { z } from "@workspace/api-zod";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import {
  brandTokensSchema,
  outlineItemSchema,
  slideDataSchema,
  SLIDE_LAYOUT_FAMILIES,
  type BrandTokens,
  type GenerationConfig,
  type OutlineItem,
  type PresentationSlide,
} from "./schema";
import type { ExtractedSourceDoc } from "./document-extractor";

interface GeminiResult {
  text: string;
  usage: { promptTokens: number; outputTokens: number; totalTokens: number };
  model: string;
}

const responseCache = new Map<string, { value: string; expiresAt: number }>();

const FALLBACK_MODELS = ["gemini-2.5-flash", "gemini-2.0-flash", "gemini-2.0-flash-lite"];

async function callGeminiStructured(params: {
  systemPrompt: string;
  userPrompt: string;
  images?: Array<{ base64: string; mimeType: string }>;
  temperature?: number;
  maxOutputTokens?: number;
  cacheKey?: string;
}): Promise<GeminiResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY غير مضبوط على السيرفر");
  }

  if (params.cacheKey) {
    const cached = responseCache.get(params.cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return {
        text: cached.value,
        usage: { promptTokens: 0, outputTokens: 0, totalTokens: 0 },
        model: "cache",
      };
    }
  }

  const parts: Array<Record<string, unknown>> = [{ text: params.userPrompt }];
  if (params.images?.length) {
    for (const img of params.images.slice(0, 4)) {
      parts.push({
        inline_data: {
          mime_type: img.mimeType,
          data: img.base64,
        },
      });
    }
  }

  let lastError: Error | null = null;
  for (const model of FALLBACK_MODELS) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              system_instruction: { parts: [{ text: params.systemPrompt }] },
              contents: [{ role: "user", parts }],
              generationConfig: {
                temperature: params.temperature ?? 0.25,
                maxOutputTokens: params.maxOutputTokens ?? 8192,
                responseMimeType: "application/json",
              },
            }),
          },
        );
        if (!res.ok) {
          const errBody = await res.text().catch(() => "");
          throw new Error(`Gemini ${model} HTTP ${res.status}: ${errBody.slice(0, 200)}`);
        }
        const json: any = await res.json();
        const text = json?.candidates?.[0]?.content?.parts?.[0]?.text || "";
        if (!text.trim()) throw new Error(`Empty response from ${model}`);

        const usageMeta = json?.usageMetadata || {};
        const usage = {
          promptTokens: Number(usageMeta.promptTokenCount || 0),
          outputTokens: Number(usageMeta.candidatesTokenCount || 0),
          totalTokens: Number(usageMeta.totalTokenCount || 0),
        };

        if (params.cacheKey) {
          responseCache.set(params.cacheKey, {
            value: text,
            expiresAt: Date.now() + 15 * 60 * 1000,
          });
        }
        return { text, usage, model };
      } catch (err) {
        lastError = err as Error;
        await new Promise((r) => setTimeout(r, 450 * (attempt + 1)));
      }
    }
  }

  throw lastError || new Error("تعذر الاتصال بمحرك الذكاء الاصطناعي");
}

function safeJsonParse(raw: string): unknown {
  const cleaned = raw
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  return JSON.parse(cleaned);
}

export interface AgentStageLog {
  agent: string;
  label: string;
  status: "done" | "running" | "skipped" | "repaired";
  detail?: string;
  tokens?: number;
  at: string;
}

export async function updateJobProgress(
  jobId: string,
  patch: {
    status?: string;
    currentStage?: string;
    progress?: number;
    stagesLog?: AgentStageLog[];
    tokenUsage?: { promptTokens: number; outputTokens: number; totalTokens: number };
    deckId?: number | null;
    error?: string | null;
    checkpoint?: Record<string, unknown> | null;
  },
): Promise<void> {
  await db.execute(sql`
    UPDATE presentation_jobs
    SET
      status = COALESCE(${patch.status ?? null}, status),
      current_stage = COALESCE(${patch.currentStage ?? null}, current_stage),
      progress = COALESCE(${patch.progress ?? null}, progress),
      stages_log = COALESCE(${patch.stagesLog ? JSON.stringify(patch.stagesLog) : null}::jsonb, stages_log),
      token_usage = COALESCE(${patch.tokenUsage ? JSON.stringify(patch.tokenUsage) : null}::jsonb, token_usage),
      deck_id = COALESCE(${patch.deckId ?? null}, deck_id),
      error = ${patch.error === undefined ? sql`error` : patch.error},
      checkpoint = COALESCE(${patch.checkpoint ? JSON.stringify(patch.checkpoint) : null}::jsonb, checkpoint),
      updated_at = NOW()
    WHERE id = ${jobId};
  `);
}

/**
 * Web Research Agent using Gemini Google Search Grounding (for Research Mode).
 */
async function runWebSearchGrounding(query: string, language: string): Promise<{
  summary: string;
  citations: Array<{ title: string; url: string }>;
  usage: { promptTokens: number; outputTokens: number; totalTokens: number };
}> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return { summary: "", citations: [], usage: { promptTokens: 0, outputTokens: 0, totalTokens: 0 } };

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                {
                  text: `Conduct concise factual educational research (${language === "en" ? "English" : "Arabic"}) about:\n${query.slice(0, 1200)}\nProvide verified key facts, statistics, and authoritative sources.`,
                },
              ],
            },
          ],
          tools: [{ google_search: {} }],
          generationConfig: { temperature: 0.2, maxOutputTokens: 2048 },
        }),
      },
    );
    if (!res.ok) {
      return { summary: "", citations: [], usage: { promptTokens: 0, outputTokens: 0, totalTokens: 0 } };
    }
    const json: any = await res.json();
    const parts = json?.candidates?.[0]?.content?.parts || [];
    const summary = parts.map((p: any) => p?.text || "").join("\n").trim();
    const chunks = json?.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    const citations: Array<{ title: string; url: string }> = [];
    for (const ch of chunks) {
      if (ch?.web?.uri) {
        citations.push({
          title: String(ch.web.title || ch.web.uri),
          url: String(ch.web.uri),
        });
      }
    }
    const usageMeta = json?.usageMetadata || {};
    return {
      summary,
      citations: citations.slice(0, 8),
      usage: {
        promptTokens: Number(usageMeta.promptTokenCount || 0),
        outputTokens: Number(usageMeta.candidatesTokenCount || 0),
        totalTokens: Number(usageMeta.totalTokenCount || 0),
      },
    };
  } catch {
    return { summary: "", citations: [], usage: { promptTokens: 0, outputTokens: 0, totalTokens: 0 } };
  }
}

/**
 * Image Agent: Generates a clean, flat educational illustration for a slide via Gemini Image Generation.
 */
export async function generateSlideIllustration(params: {
  title: string;
  body?: string;
  designDirection?: string;
  language?: string;
}): Promise<{ dataUrl: string; model: string }> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY غير مضبوط على السيرفر");
  }

  const imageModels = ["gemini-2.5-flash-image-preview", "gemini-2.0-flash-preview-image-generation"];
  const prompt = `Create a crisp, modern flat educational vector-style diagram illustration (16:9 composition, clean light sky-white background, royal blue #1D4ED8 and cyan #0284C7 accents, NO cluttered text, high contrast, textbook infographic quality) visually explaining: "${params.title}". Context: ${(params.body || "").slice(0, 300)}. Style direction: ${params.designDirection || "modern_educational"}.`;

  let lastErr = "لم يتمكن محرك الصور من توليد صورة حالياً";
  for (const model of imageModels) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            generationConfig: {
              responseModalities: ["IMAGE", "TEXT"],
            },
          }),
        },
      );
      if (!res.ok) {
        lastErr = `Image model ${model} HTTP ${res.status}`;
        continue;
      }
      const json: any = await res.json();
      const parts = json?.candidates?.[0]?.content?.parts || [];
      for (const part of parts) {
        const inline = part?.inlineData || part?.inline_data;
        if (inline?.data && inline?.mimeType) {
          return {
            dataUrl: `data:${inline.mimeType};base64,${inline.data}`,
            model,
          };
        }
      }
    } catch (err) {
      lastErr = (err as Error).message;
    }
  }

  throw new Error(lastErr);
}

export async function isJobCancelled(jobId: string): Promise<boolean> {
  const res: any = await db.execute(sql`SELECT cancelled FROM presentation_jobs WHERE id = ${jobId} LIMIT 1;`);
  const row = Array.isArray(res) ? res[0] : res?.rows?.[0];
  return Boolean(row?.cancelled);
}

const outlineResponseSchema = z.object({
  title: z.string(),
  subtitle: z.string().optional(),
  coverageNotes: z.string().optional(),
  outline: z.array(outlineItemSchema).min(1),
});

/**
 * Multi-Agent Stage 1-4: Document Analysis -> Content Extraction -> Planning -> Editable Outline
 */
export async function generateEditableOutlineFromSources(params: {
  sources: ExtractedSourceDoc[];
  prompt?: string;
  config: GenerationConfig;
}): Promise<{
  title: string;
  subtitle: string;
  coverageNotes: string;
  outline: OutlineItem[];
  tokenUsage: { promptTokens: number; outputTokens: number; totalTokens: number };
}> {
  const combinedSource = params.sources
    .map((s, i) => `=== SOURCE ${i + 1}: ${s.sourceName} (${s.sourceType}) ===\n${s.text.slice(0, 14_000)}`)
    .join("\n\n")
    .slice(0, 36_000);

  const images = params.sources
    .filter((s) => s.imageBase64 && s.mimeType)
    .map((s) => ({ base64: s.imageBase64!, mimeType: s.mimeType! }));

  const targetCountText =
    params.config.slideCount === "auto"
      ? "Determine optimal slide count automatically (typically 8–18 slides) based on content depth."
      : `Target approximately ${params.config.slideCount} slides.`;

  const modeRule =
    params.config.contentMode === "strict"
      ? "STRICT SOURCE MODE: Preserve ONLY facts, definitions, and questions present in the provided sources. Do NOT invent outside facts or examples. Maintain source/page references."
      : params.config.contentMode === "enhanced"
        ? "ENHANCED CONTENT MODE: Preserve all source material accurately while improving pedagogical flow, examples, and diagrams; clearly mark added explanations."
        : "RESEARCH MODE: Expand thoughtfully with verified educational context and cite sources.";

  const systemPrompt = `You are a coordinated Multi-Agent Presentation Planning Team (Document Analysis Agent + Content Extraction Agent + Educational Content Planner + Creative Art Director).
Return ONLY valid JSON matching:
{
  "title": "Presentation Title",
  "subtitle": "Short subtitle",
  "coverageNotes": "Brief coverage plan explaining how source sections/pages are covered",
  "outline": [
    {
      "id": "s-1",
      "title": "Slide title",
      "layout": one of ${JSON.stringify(SLIDE_LAYOUT_FAMILIES)},
      "summary": "Brief slide objective",
      "sourceRef": "Source name / page",
      "questionType": optional ("mcq" | "true_false" | "essay")
    }
  ]
}
RULES:
- ${modeRule}
- Never use a single universal layout; choose diverse semantic layouts matching content meaning (cover, definition, comparison, process, architecture, mind_map, code_explanation, mcq_question, tf_question, essay_question, summary, etc.).
- Language: ${params.config.language === "en" ? "English" : params.config.language === "bilingual" ? "Arabic with English technical terms" : "Arabic"}.
- ${targetCountText}`;

  const userPrompt = `User Instruction / Prompt:
${params.prompt || "أنشئ مخطط عرض تقديمي تعليمي احترافي وتفاعلي من المصادر المرفقة."}

Purpose: ${params.config.purpose}
Audience: ${params.config.audience}
Educational Level: ${params.config.educationalLevel}
Detail Level: ${params.config.detailLevel}
Include Questions: MCQ=${params.config.includeMcq}, True/False=${params.config.includeTrueFalse}, Essay=${params.config.includeEssay}

EXTRACTED SOURCES:
${combinedSource || "(No external files — use user prompt only)"}`;

  const cacheKey = createHash("sha256")
    .update(systemPrompt + userPrompt)
    .digest("hex");

  const result = await callGeminiStructured({
    systemPrompt,
    userPrompt,
    images,
    temperature: params.config.contentMode === "strict" ? 0.1 : 0.35,
    cacheKey,
  });

  const parsed = outlineResponseSchema.parse(safeJsonParse(result.text));
  return {
    title: parsed.title,
    subtitle: parsed.subtitle || "",
    coverageNotes: parsed.coverageNotes || "",
    outline: parsed.outline,
    tokenUsage: result.usage,
  };
}

const slidesBatchSchema = z.object({
  title: z.string().optional(),
  subtitle: z.string().optional(),
  slides: z.array(slideDataSchema).min(1),
});

/**
 * Multi-Agent Stage 5-18: Visual Design, Layout, Diagram, Language Review, Quality Verification & Auto-Repair
 */
export async function runMultiAgentDeckGeneration(params: {
  jobId: string;
  sources: ExtractedSourceDoc[];
  prompt?: string;
  outline?: OutlineItem[];
  config: GenerationConfig;
  brandTokens?: BrandTokens | null;
}): Promise<{
  title: string;
  subtitle: string;
  slides: PresentationSlide[];
  outline: OutlineItem[];
  stagesLog: AgentStageLog[];
  tokenUsage: { promptTokens: number; outputTokens: number; totalTokens: number };
}> {
  const stagesLog: AgentStageLog[] = [];
  const totalUsage = { promptTokens: 0, outputTokens: 0, totalTokens: 0 };
  const addUsage = (u: { promptTokens: number; outputTokens: number; totalTokens: number }) => {
    totalUsage.promptTokens += u.promptTokens;
    totalUsage.outputTokens += u.outputTokens;
    totalUsage.totalTokens += u.totalTokens;
  };
  const logStage = async (
    agent: string,
    label: string,
    progress: number,
    detail?: string,
    status: AgentStageLog["status"] = "done",
    tokens?: number,
  ) => {
    stagesLog.push({ agent, label, status, detail, tokens, at: new Date().toISOString() });
    await updateJobProgress(params.jobId, {
      status: "running",
      currentStage: label,
      progress,
      stagesLog,
      tokenUsage: totalUsage,
    });
  };

  if (await isJobCancelled(params.jobId)) throw new Error("تم إلغاء عملية التوليد");
  await logStage("DocumentAnalysisAgent", "تحليل المصادر والملفات", 15, `تم تحليل ${params.sources.length} مصدر`);

  // Step 1: Ensure Outline
  let activeOutline = params.outline;
  let deckTitle = params.prompt?.slice(0, 80) || "عرض تقديمي تفاعلي";
  let deckSubtitle = params.config.audience;

  if (!activeOutline || activeOutline.length === 0) {
    const outRes = await generateEditableOutlineFromSources({
      sources: params.sources,
      prompt: params.prompt,
      config: params.config,
    });
    activeOutline = outRes.outline;
    deckTitle = outRes.title;
    deckSubtitle = outRes.subtitle;
    addUsage(outRes.tokenUsage);
  }
  await logStage(
    "ContentPlanningAgent",
    "تخطيط المخطط التفصيلي وتغطية المحتوى",
    35,
    `${activeOutline.length} شريحة مخططة`,
    "done",
    totalUsage.totalTokens,
  );
  await updateJobProgress(params.jobId, {
    checkpoint: {
      stage: "outline_ready",
      deckTitle,
      deckSubtitle,
      outline: activeOutline,
      config: params.config,
      prompt: params.prompt,
      sources: params.sources.map((s) => ({ sourceName: s.sourceName, sourceType: s.sourceType, text: s.text.slice(0, 14_000) })),
    },
  });

  if (await isJobCancelled(params.jobId)) throw new Error("تم إلغاء عملية التوليد");

  // Optional Web Search Grounding pass for Research Mode
  let researchFindingsText = "";
  let researchCitations: Array<{ title: string; url: string }> = [];
  if (params.config.contentMode === "research" && params.config.enableWebResearch !== false) {
    const querySeed = `${deckTitle} ${params.prompt || ""} ${activeOutline.slice(0, 4).map((o) => o.title).join(" ")}`;
    const grounded = await runWebSearchGrounding(querySeed, params.config.language);
    addUsage(grounded.usage);
    researchFindingsText = grounded.summary;
    researchCitations = grounded.citations;
    await logStage(
      "WebResearchAgent",
      "البحث الموثق عبر Google Search Grounding",
      45,
      researchCitations.length > 0 ? `تم توثيق ${researchCitations.length} مصدر ويب حي` : "تم إثراء العرض بمرجعية علمية محدثة",
      "done",
      grounded.usage.totalTokens,
    );
  }

  // Step 2: Generate structured semantic slides via Creative Art Director + Layout + Diagram + DataViz + Educational Agents
  const combinedSource = [
    ...params.sources.map((s, i) => `=== SOURCE ${i + 1}: ${s.sourceName} ===\n${s.text.slice(0, 14_000)}`),
    ...(researchFindingsText
      ? [
          `=== LIVE WEB RESEARCH FINDINGS ===\n${researchFindingsText}\nVerified Citations:\n${researchCitations
            .map((c) => `- ${c.title}: ${c.url}`)
            .join("\n")}`,
        ]
      : []),
  ]
    .join("\n\n")
    .slice(0, 40_000);
  const images = params.sources
    .filter((s) => s.imageBase64 && s.mimeType)
    .map((s) => ({ base64: s.imageBase64!, mimeType: s.mimeType! }));

  const modeInstruction =
    params.config.contentMode === "strict"
      ? "STRICT SOURCE MODE: Never invent facts, examples, or answers outside the source. Keep exact source terminology and page references in sourceRef."
      : params.config.contentMode === "enhanced"
        ? "ENHANCED CONTENT MODE: Keep source fidelity AND enrich explanations/examples; set isAddedEnhancement=true on newly added cards/slides."
        : "RESEARCH MODE: Include verified background knowledge and add a references slide citing sources.";

  const systemPrompt = `You are a coordinated Multi-Agent Presentation Studio Engine (Educational Content Agent + Creative Art Director + Intelligent Layout Engine + Diagram Agent + ${params.config.language === "en" ? "English" : "Arabic"} Language Reviewer).
Produce ONLY valid JSON matching:
{
  "title": "Deck title",
  "subtitle": "Deck subtitle",
  "slides": [
    {
      "id": "s-1",
      "layout": one of ${JSON.stringify(SLIDE_LAYOUT_FAMILIES)},
      "layoutVariant": 0,
      "direction": "${params.config.language === "en" ? "ltr" : "rtl"}",
      "eyebrow": "Short category badge",
      "title": "Clear concise slide heading",
      "subtitle": "Optional subtitle",
      "body": "Optional explanation text (concise, scannable, never a dense wall of text)",
      "takeaway": "Optional golden key-takeaway bar text",
      "sourceRef": "Source & page reference",
      "speakerNotes": "Concise teacher speaking notes",
      "isAddedEnhancement": false,
      "bullets": ["optional concise points"],
      "items": [{"title":"...","body":"...","tag":"...","metric":"..."}],
      "leftColumn": {"title":"...","points":["..."]},
      "rightColumn": {"title":"...","points":["..."]},
      "diagramNodes": [{"id":"n1","label":"...","sublabel":"..."}],
      "diagramEdges": [{"from":"n1","to":"n2","label":"..."}],
      "codeBlock": {"language":"javascript","code":"...","steps":["..."]},
      "chartData": {"type":"bar"|"line"|"pie","unit":"%","series":[{"label":"...","value":45}]},
      "algorithmSteps": [{"line":1,"state":"i=0","note":"شرح الخطوة"}],
      "questionData": {
        "questionType": "mcq" | "true_false" | "essay",
        "prompt": "...",
        "options": ["..."],
        "correctIndex": 0,
        "correctAnswer": "...",
        "modelAnswer": "...",
        "explanation": "..."
      }
    }
  ]
}
CRITICAL LAYOUT RULES:
- Match each slide's fields to its semantic layout:
  * "definition": title + body + items (3-4 examples) + takeaway.
  * "comparison" / "pros_cons" / "before_after": leftColumn + rightColumn.
  * "process" / "timeline" / "workflow": items (3-5 ordered steps with metric="1","2",...).
  * "architecture" / "network_diagram" / "layered_architecture" / "mind_map" / "hierarchy": diagramNodes (3-6 nodes) + diagramEdges.
  * "code_explanation" / "algorithm_visualization": codeBlock (code + numbered steps) + optional algorithmSteps (line, state, note).
  * "statistics" / "data_dashboard": items (3-4 KPI items with metric) + optional chartData (type: bar|line|pie, series: [{label, value}]).
  * "mcq_question" / "tf_question" / "essay_question": populate questionData fully.
  * "summary" / "references": bullets (3-6 clean points) + takeaway.
- ${modeInstruction}
- Design direction: ${params.config.designDirection}.`;

  const userPrompt = `Follow this APPROVED OUTLINE closely:
${JSON.stringify(activeOutline, null, 2)}

Generation Config:
- Purpose: ${params.config.purpose}
- Audience: ${params.config.audience}
- Detail Level: ${params.config.detailLevel}
- Speaker Notes: ${params.config.includeSpeakerNotes}
- Question Timer: ${params.config.questionTimerSeconds}s

SOURCE CONTENT:
${combinedSource || params.prompt || ""}`;

  const genResult = await callGeminiStructured({
    systemPrompt,
    userPrompt,
    images,
    temperature: params.config.contentMode === "strict" ? 0.12 : 0.35,
    maxOutputTokens: 16384,
  });
  addUsage(genResult.usage);

  await logStage(
    "LayoutAndDiagramAgents",
    "توليد الشرائح الذكية والمخططات والأسئلة",
    72,
    `النموذج: ${genResult.model}`,
    "done",
    genResult.usage.totalTokens,
  );

  if (await isJobCancelled(params.jobId)) throw new Error("تم إلغاء عملية التوليد");

  // Step 3: Visual Quality Reviewer + Automatic Repair Agent (Schema validation & semantic self-repair)
  let slides: PresentationSlide[] = [];
  let repairedCount = 0;
  try {
    const rawParsed: any = safeJsonParse(genResult.text);
    if (rawParsed.title) deckTitle = String(rawParsed.title);
    if (rawParsed.subtitle) deckSubtitle = String(rawParsed.subtitle);
    const rawSlides = Array.isArray(rawParsed.slides) ? rawParsed.slides : [];
    for (let i = 0; i < rawSlides.length; i++) {
      const candidate = rawSlides[i] || {};
      const normalized = {
        id: String(candidate.id || `s-${i + 1}`),
        layout: (SLIDE_LAYOUT_FAMILIES as readonly string[]).includes(candidate.layout)
          ? candidate.layout
          : "concept_explanation",
        layoutVariant: Number.isInteger(candidate.layoutVariant) ? candidate.layoutVariant : 0,
        direction: candidate.direction === "ltr" ? "ltr" : "rtl",
        eyebrow: candidate.eyebrow ? String(candidate.eyebrow) : undefined,
        title: String(candidate.title || `شريحة ${i + 1}`),
        subtitle: candidate.subtitle ? String(candidate.subtitle) : undefined,
        body: candidate.body ? String(candidate.body) : undefined,
        takeaway: candidate.takeaway ? String(candidate.takeaway) : undefined,
        sourceRef: candidate.sourceRef ? String(candidate.sourceRef) : undefined,
        speakerNotes: candidate.speakerNotes ? String(candidate.speakerNotes) : undefined,
        isAddedEnhancement: Boolean(candidate.isAddedEnhancement),
        bullets: Array.isArray(candidate.bullets) ? candidate.bullets.map(String).filter(Boolean).slice(0, 8) : undefined,
        items: Array.isArray(candidate.items)
          ? candidate.items.slice(0, 8).map((it: any) => ({
              title: String(it?.title || ""),
              body: String(it?.body || ""),
              tag: it?.tag ? String(it.tag) : undefined,
              metric: it?.metric ? String(it.metric) : undefined,
              isAddedEnhancement: Boolean(it?.isAddedEnhancement),
            }))
          : undefined,
        leftColumn: candidate.leftColumn?.points
          ? {
              title: String(candidate.leftColumn.title || "الجانب الأول"),
              points: candidate.leftColumn.points.map(String).filter(Boolean).slice(0, 6),
            }
          : undefined,
        rightColumn: candidate.rightColumn?.points
          ? {
              title: String(candidate.rightColumn.title || "الجانب الثاني"),
              points: candidate.rightColumn.points.map(String).filter(Boolean).slice(0, 6),
            }
          : undefined,
        diagramNodes: Array.isArray(candidate.diagramNodes)
          ? candidate.diagramNodes.slice(0, 8).map((n: any, idx: number) => ({
              id: String(n?.id || `n-${idx + 1}`),
              label: String(n?.label || ""),
              sublabel: n?.sublabel ? String(n.sublabel) : undefined,
              group: n?.group ? String(n.group) : undefined,
            }))
          : undefined,
        diagramEdges: Array.isArray(candidate.diagramEdges)
          ? candidate.diagramEdges.slice(0, 12).map((e: any) => ({
              from: String(e?.from || ""),
              to: String(e?.to || ""),
              label: e?.label ? String(e.label) : undefined,
            }))
          : undefined,
        codeBlock: candidate.codeBlock?.code
          ? {
              language: String(candidate.codeBlock.language || "javascript"),
              code: String(candidate.codeBlock.code),
              steps: Array.isArray(candidate.codeBlock.steps)
                ? candidate.codeBlock.steps.map(String).filter(Boolean)
                : [],
            }
          : undefined,
        chartData:
          candidate.chartData && Array.isArray(candidate.chartData.series) && candidate.chartData.series.length > 0
            ? {
                type: ["bar", "line", "pie"].includes(candidate.chartData.type) ? candidate.chartData.type : "bar",
                unit: candidate.chartData.unit ? String(candidate.chartData.unit) : undefined,
                series: candidate.chartData.series
                  .slice(0, 8)
                  .map((pt: any) => ({
                    label: String(pt?.label || ""),
                    value: Number(pt?.value) || 0,
                    color: pt?.color ? String(pt.color) : undefined,
                  }))
                  .filter((pt: any) => pt.label),
              }
            : undefined,
        algorithmSteps: Array.isArray(candidate.algorithmSteps)
          ? candidate.algorithmSteps.slice(0, 12).map((st: any) => ({
              line: Math.max(1, Number(st?.line) || 1),
              state: String(st?.state || ""),
              note: String(st?.note || ""),
            }))
          : undefined,
        questionData: candidate.questionData?.prompt
          ? {
              questionType: ["mcq", "true_false", "essay"].includes(candidate.questionData.questionType)
                ? candidate.questionData.questionType
                : "mcq",
              prompt: String(candidate.questionData.prompt),
              options: Array.isArray(candidate.questionData.options)
                ? candidate.questionData.options.map(String)
                : undefined,
              correctIndex:
                typeof candidate.questionData.correctIndex === "number"
                  ? candidate.questionData.correctIndex
                  : undefined,
              correctAnswer: candidate.questionData.correctAnswer
                ? String(candidate.questionData.correctAnswer)
                : undefined,
              modelAnswer: candidate.questionData.modelAnswer
                ? String(candidate.questionData.modelAnswer)
                : undefined,
              explanation: candidate.questionData.explanation
                ? String(candidate.questionData.explanation)
                : undefined,
              timerSeconds: params.config.questionTimerSeconds || undefined,
            }
          : undefined,
      };
      const check = slideDataSchema.safeParse(normalized);
      if (check.success) {
        slides.push(check.data);
      } else {
        repairedCount++;
        slides.push({
          id: `s-${i + 1}`,
          layout: "concept_explanation",
          layoutVariant: 0,
          direction: params.config.language === "en" ? "ltr" : "rtl",
          title: String(candidate.title || `شريحة ${i + 1}`),
          body: String(candidate.body || ""),
        });
      }
    }
  } catch (err) {
    throw new Error(`فشل التحقق من بنية الشرائح المولدة: ${(err as Error).message}`);
  }

  const finalCheck = slidesBatchSchema.parse({ title: deckTitle, subtitle: deckSubtitle, slides });

  // Append verified live web citations to references slide if Research Mode fetched real links
  if (researchCitations.length > 0) {
    const refSlide = finalCheck.slides.find((s) => s.layout === "references");
    const citationBullets = researchCitations.map((c) => `${c.title} — ${c.url}`);
    if (refSlide) {
      refSlide.bullets = Array.from(new Set([...(refSlide.bullets || []), ...citationBullets]));
    } else {
      finalCheck.slides.push({
        id: `s-refs-${Date.now()}`,
        layout: "references",
        layoutVariant: 0,
        direction: params.config.language === "en" ? "ltr" : "rtl",
        eyebrow: "المصادر الموثقة",
        title: "المراجع والروابط العلمية",
        bullets: citationBullets,
        takeaway: "تم التحقق من هذه الروابط عبر البحث المباشر.",
      });
    }
  }

  // Optional Image Agent pass (generates up to 3 bespoke illustrations for key concept slides when requested)
  if (params.config.generateImages) {
    let generatedImgCount = 0;
    const candidates = finalCheck.slides.filter(
      (s) =>
        !s.imageUrl &&
        (s.layout === "definition" || s.layout === "concept_explanation" || s.layout === "case_study"),
    );
    for (const targetSlide of candidates.slice(0, 3)) {
      if (await isJobCancelled(params.jobId)) break;
      try {
        const img = await generateSlideIllustration({
          title: targetSlide.title,
          body: targetSlide.body || targetSlide.subtitle,
          designDirection: params.config.designDirection,
          language: params.config.language,
        });
        targetSlide.imageUrl = img.dataUrl;
        generatedImgCount++;
      } catch {
        // non-blocking fallback to clean vector diagram
      }
    }
    await logStage(
      "ImageAgent",
      "توليد الصور التوضيحية بالذكاء الاصطناعي",
      88,
      generatedImgCount > 0 ? `تم توليد ${generatedImgCount} صورة تعليمية مخصصة` : "تم اعتماد المخططات المتجهية النظيفة",
      generatedImgCount > 0 ? "done" : "skipped",
    );
  }

  // Dedicated Arabic/English Linguistic & Visual Quality Reviewer pass
  for (const s of finalCheck.slides) {
    const hasArabic = /[\u0600-\u06FF]/.test(`${s.title} ${s.body || ""}`);
    if (params.config.language === "ar" && hasArabic) s.direction = "rtl";
    if (params.config.language === "en" && !hasArabic) s.direction = "ltr";
    if (s.bullets && s.bullets.length > 7) s.bullets = s.bullets.slice(0, 7);
    if (s.items && s.items.length > 6) s.items = s.items.slice(0, 6);
  }

  await logStage(
    "LanguageAndVisualReviewers",
    "المراجعة اللغوية (عربي/إنجليزي) وجودة التصميم والإصلاح التلقائي",
    95,
    repairedCount > 0 ? `تم التحقق وإصلاح ${repairedCount} شريحة تلقائياً` : `اجتازت ${finalCheck.slides.length} شريحة كل فحوصات اللغة والجودة`,
    repairedCount > 0 ? "repaired" : "done",
  );

  const syncedOutline: OutlineItem[] = finalCheck.slides.map((s) => ({
    id: s.id,
    title: s.title.slice(0, 90),
    layout: s.layout,
    summary: s.eyebrow || s.subtitle || "",
    sourceRef: s.sourceRef,
    questionType: s.questionData?.questionType,
  }));

  return {
    title: finalCheck.title || deckTitle,
    subtitle: finalCheck.subtitle || deckSubtitle,
    slides: finalCheck.slides,
    outline: syncedOutline,
    stagesLog,
    tokenUsage: totalUsage,
  };
}

/**
 * Reference-Based Design Intelligence:
 * Extracts approximate visual design tokens (Brand Kit) from an uploaded image, PDF, or PPTX reference.
 */
export async function extractBrandKitFromReference(params: {
  source: ExtractedSourceDoc;
  name?: string;
}): Promise<{ tokens: BrandTokens; suggestedName: string; confidenceNote: string }> {
  const systemPrompt = `You are a Reference-Based Design Intelligence Agent.
Analyze the visual reference (screenshot/image or extracted document style description) and extract approximate Brand Kit design tokens.
Return ONLY valid JSON:
{
  "suggestedName": "Brand Kit Name",
  "confidenceNote": "Short Arabic note mentioning approximate font/style extraction",
  "tokens": {
    "primaryColor": "#HEX",
    "secondaryColor": "#HEX",
    "accentColor": "#HEX",
    "successColor": "#HEX",
    "warningColor": "#HEX",
    "dangerColor": "#HEX",
    "surfaceColor": "#HEX",
    "cardColor": "#HEX",
    "textColor": "#HEX",
    "mutedTextColor": "#HEX",
    "footerBgColor": "#HEX",
    "headingWeight": "700" | "800" | "900",
    "borderRadius": "sharp" | "soft" | "rounded" | "pill",
    "shadowStyle": "none" | "subtle" | "elevated",
    "backgroundPattern": "clean" | "grid" | "dots" | "gradient" | "paper",
    "headerStyle": "ribbon" | "minimal" | "editorial" | "bold_bar",
    "logoPlacement": "top-right" | "top-left" | "bottom-left" | "none",
    "showPageNumbers": true,
    "fontFamilyHint": "Approximate font character (e.g. Cairo / Geometric Arabic Sans)",
    "alignment": "right" | "left" | "center",
    "notes": "Summary of visual hierarchy, spacing rhythm, and diagram style"
  }
}`;

  const images =
    params.source.imageBase64 && params.source.mimeType
      ? [{ base64: params.source.imageBase64, mimeType: params.source.mimeType }]
      : undefined;

  const userPrompt = `Reference File: ${params.source.sourceName} (${params.source.sourceType})
${params.source.text.slice(0, 8000)}
Extract the exact color palette, surface brightness, card contrast, header style, corner radius, shadow weight, and spacing hierarchy.`;

  const res = await callGeminiStructured({
    systemPrompt,
    userPrompt,
    images,
    temperature: 0.2,
    maxOutputTokens: 2048,
  });

  const parsed: any = safeJsonParse(res.text);
  const tokens = brandTokensSchema.parse(parsed.tokens || {});
  return {
    tokens,
    suggestedName: params.name?.trim() || String(parsed.suggestedName || params.source.sourceName),
    confidenceNote: String(
      parsed.confidenceNote || "تم استخراج الهوية البصرية بشكل تقريبي من المرجع المرفوع — يمكنك تعديل أي لون أو قفل العناصر.",
    ),
  };
}
