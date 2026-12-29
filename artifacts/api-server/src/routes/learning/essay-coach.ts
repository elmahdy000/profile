import { Router, type IRouter } from "express";
import { and, desc, eq, sql } from "drizzle-orm";
import {
  db,
  diagnosticAssessmentsTable,
  essayQuestionBankTable,
  studentEssayPracticeAttemptsTable,
  studentStudyPlansTable,
  type StudyPlanDayTask,
} from "@workspace/db";
import { requireStudent, type ApprovedStudent } from "../../middleware/student-auth";
import { assertActivePaidStudent } from "../../lib/kholasa-helpers";
import {eduAllows} from "./edu-content";
import { getStudentTrack } from "./shared";

import { teacherRoutes, outsideExam, suggest } from "./teacher";

const router: IRouter = Router();
router.use(teacherRoutes(ensureEssayCoachTable));

let coachTableReady = false;
let coachTablePromise: Promise<void> | null = null;
export async function ensureEssayCoachTable() {
  if (coachTableReady) return;
  if (coachTablePromise) return coachTablePromise;
  coachTablePromise = (async () => {
    try {
      const check = await db.execute(
        sql`SELECT to_regclass('public.student_essay_practice_attempts') AS tbl`,
      );
      const exists = Boolean((check.rows?.[0] as { tbl?: string | null } | undefined)?.tbl);
      if (!exists) {
        await db.execute(sql`
        CREATE TABLE IF NOT EXISTS student_essay_practice_attempts (
          id SERIAL PRIMARY KEY,
          student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
          essay_question_id INTEGER NOT NULL REFERENCES essay_question_bank(id) ON DELETE CASCADE,
          track VARCHAR(16) NOT NULL DEFAULT 'ar',
          unit TEXT NOT NULL,
          lesson TEXT NOT NULL,
          practice_mode VARCHAR(32) NOT NULL DEFAULT 'write',
          student_answer TEXT NOT NULL,
          score INTEGER NOT NULL DEFAULT 0,
          max_points INTEGER NOT NULL DEFAULT 5,
          score_pct INTEGER NOT NULL DEFAULT 0,
          matched_points JSONB NOT NULL DEFAULT '[]'::jsonb,
          missing_points JSONB NOT NULL DEFAULT '[]'::jsonb,
          ai_feedback TEXT NOT NULL DEFAULT '',
          grader_engine VARCHAR(24) NOT NULL DEFAULT 'gemini',
          hints_used INTEGER NOT NULL DEFAULT 0,
          attempt_number INTEGER NOT NULL DEFAULT 1,
          needs_review BOOLEAN NOT NULL DEFAULT false,
          next_review_at TIMESTAMP,
          created_at TIMESTAMP NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_essay_practice_student_id ON student_essay_practice_attempts(student_id);
        CREATE INDEX IF NOT EXISTS idx_essay_practice_question_id ON student_essay_practice_attempts(essay_question_id);
        CREATE INDEX IF NOT EXISTS idx_essay_practice_needs_review ON student_essay_practice_attempts(student_id, needs_review);
      `);
      }
      coachTableReady = true;
    } catch (err) {
      coachTablePromise = null;
      console.error("[EssayCoach] Table ensure error:", err);
    }
  })();
  return coachTablePromise;
}

function stripArabicTranslationBlock(modelAnswer: string, isEn: boolean): string {
  const raw = String(modelAnswer || "").trim();
  if (!isEn) return raw;
  // Many Languages answers append "\n---\nالترجمة..." — grade strictly against the official EN text unless none exists
  const parts = raw.split(/\n\s*(?:---+|\[الترجمة\]|\*\*الترجمة|الترجمة\s*[:：])/i);
  return parts[0]?.trim() || raw;
}

function extractRubricElements(
  modelAnswer: string,
  explanation: string | null | undefined,
  isEn: boolean,
  withExplanation = false,
): string[] {
  const core = stripArabicTranslationBlock(modelAnswer, isEn);
  const rawChunks = core
    .split(/\n+|(?<=[.؛;])\s+(?=[A-Z\u0621-\u064A0-9])|(?:\s+-\s+|\s+•\s+|\d+\s*[\.\-\)]\s*)/)
    .map((s) => s.replace(/^[-•*\d\.\)\s]+/, "").trim())
    .filter((s) => s.length >= 10);

  const unique: string[] = [];
  for (const ch of rawChunks) {
    const clean = ch.slice(0, 180);
    if (!unique.some((u) => u.toLowerCase() === clean.toLowerCase())) {
      unique.push(clean);
    }
    if (unique.length >= 8) break;
  }
  if (unique.length === 0 && core.length > 0) {
    unique.push(core.slice(0, 180));
  }
  // The teacher explanation is a note, not a required answer point: only use it as an extra
  // challenge element (fill_gap) when explicitly asked, never when grading.
  if (withExplanation && explanation && unique.length < 3) {
    const expClean = String(explanation).trim().slice(0, 160);
    if (expClean.length >= 10) unique.push(expClean);
  }
  return unique;
}

const STOP_WORDS = new Set([
  "من", "في", "علي", "الي", "عن", "مع", "او", "ان", "التي", "الذي", "هذا", "هذه", "ذلك", "كما", "حيث", "بين",
  "خلال", "عند", "بعد", "قبل", "يتم", "تكون", "يكون", "يمكن", "هو", "هي", "كل", "اي", "ما", "لا", "قد",
  "the", "is", "are", "was", "were", "to", "of", "in", "and", "or", "for", "on", "at", "by", "with", "that",
  "this", "from", "an", "as", "it", "be", "can", "used", "using", "such", "which", "both", "more", "than",
]);

function normalizeTextForRubric(text: string): string {
  return String(text || "")
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function tokenizeMeaningful(text: string): string[] {
  return normalizeTextForRubric(text)
    .split(" ")
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
}

// Index of the element hidden from the student in "fill_gap" mode (shared by session + grade).
function hiddenElementIndex(count: number): number {
  return count >= 3 ? count - 1 : 1;
}

function normalizeStepLine(line: string): string {
  return normalizeTextForRubric(line.replace(/^\s*\d+\s*[.\-)]\s*/, ""));
}

// Deterministic grading for "order_compare": credit only steps placed in the correct position.
function gradeOrderAnswer(studentAnswer: string, elements: string[], maxPoints: number, isEn: boolean) {
  const lines = studentAnswer.split(/\n+/).map(normalizeStepLine).filter(Boolean);
  const matchedPoints: string[] = [];
  const missingPoints: string[] = [];
  elements.forEach((el, i) => {
    if (lines[i] && lines[i] === normalizeStepLine(el)) matchedPoints.push(el);
    else missingPoints.push(el);
  });
  const scorePct = Math.round((matchedPoints.length / Math.max(1, elements.length)) * 100);
  const score = Math.min(maxPoints, Math.round((scorePct / 100) * maxPoints));
  const feedback =
    scorePct === 100
      ? "ترتيب صحيح 👏"
      : isEn
        ? "الترتيب مش مظبوط لسه — قارن بالترتيب الصحيح تحت وعدّل مكان الخطوات الغلط."
        : "الترتيب مش مظبوط لسه — قارن بالترتيب الصحيح تحت وعدّل مكان الخطوات الغلط.";
  return { score, scorePct, matchedPoints, missingPoints, feedback, engine: "rubric_fallback" as const };
}

function buildCreativeChallengeMeta(
  prompt: string,
  modelAnswer: string,
  explanation: string | null | undefined,
  isEn: boolean,
  preferredMode?: string,
): {
  recommendedMode: "write" | "fill_gap" | "order_compare";
  rubricCount: number;
  fillGapDraft: { prefixText: string; missingConceptHint: string } | null;
  orderItems: string[] | null;
} {
  const elements = extractRubricElements(modelAnswer, explanation, isEn);

  // Order / Steps builder for sequence & multi-part comparison questions
  const isOrderPrompt = /(بالترتيب|مراحل|خطوات|طبقات|دورة|in order|stages|steps|layers|cycle|phases)/i.test(prompt);
  let orderItems: string[] | null = null;
  if (isOrderPrompt && elements.length >= 3 && elements.length <= 6) {
    orderItems = [...elements];
    // Deterministic shuffle so steps aren't pre-sorted
    if (orderItems.length >= 3) {
      const first = orderItems[0];
      orderItems = [...orderItems.slice(1), first];
    }
  }

  // Spot-the-missing-point draft (gives all elements except one key element)
  let fillGapDraft: { prefixText: string; missingConceptHint: string } | null = null;
  const gapElements = extractRubricElements(modelAnswer, explanation, isEn, true);
  if (gapElements.length >= 2) {
    const missingIdx = hiddenElementIndex(gapElements.length);
    const given = gapElements.filter((_, idx) => idx !== missingIdx);
    const hidden = gapElements[missingIdx];
    const hiddenWords = tokenizeMeaningful(hidden).slice(0, 2);
    fillGapDraft = {
      prefixText: given.join(" · "),
      missingConceptHint: isEn
        ? `Think about: ${hiddenWords.join(", ") || "the final key point"}`
        : `ركّز على النقطة الخاصة بـ: ${hiddenWords.join(" / ") || "الشرط أو النتيجة الأساسية"}`,
    };
  }

  let recommendedMode: "write" | "fill_gap" | "order_compare" = "write";
  if (preferredMode === "fill_gap" && fillGapDraft) recommendedMode = "fill_gap";
  else if (preferredMode === "order_compare" && orderItems) recommendedMode = "order_compare";
  else if (orderItems) recommendedMode = "order_compare";
  else if (fillGapDraft && /قارن|شروط|compare|difference|بين/i.test(prompt)) recommendedMode = "fill_gap";

  return {
    recommendedMode,
    rubricCount: elements.length,
    fillGapDraft,
    orderItems,
  };
}

// How many items the question asks for ("Mention three...", "اذكر ثلاثة..."), or null.
function parseRequiredCount(prompt: string): number | null {
  const p = normalizeTextForRubric(prompt);
  if (!/(mention|name|list|state|give|identify|outline|اذكر|عدد|اعط)/.test(p)) return null;
  // Sum every quantity ("one persona, one decision, one principle" = 3 items).
  const words: Array<[RegExp, number]> = [
    [/\b(?:one|1)\b|واحد/g, 1],
    [/\b(?:two|2)\b|اثن|اثنتين/g, 2],
    [/\b(?:three|3)\b|ثلاث/g, 3],
    [/\b(?:four|4)\b|اربع/g, 4],
    [/\b(?:five|5)\b|خمس/g, 5],
  ];
  let total = 0;
  for (const [re, n] of words) total += (p.match(re)?.length ?? 0) * n;
  return total > 0 ? total : null;
}

const MAX_FALLBACK_PCT = 80; // lexical matching can never award full marks

// Server-side hint tracking (client-supplied hintsUsed is not trusted). In-memory, 6h TTL.
const HINT_TTL_MS = 6 * 60 * 60 * 1000;
const hintLevels = new Map<string, { level: number; expires: number }>();
function hintKey(studentId: number, questionId: number) {
  return `${studentId}:${questionId}`;
}
function recordHint(studentId: number, questionId: number, level: number) {
  const now = Date.now();
  for (const [k, v] of hintLevels) if (v.expires < now) hintLevels.delete(k);
  const prev = hintLevels.get(hintKey(studentId, questionId));
  hintLevels.set(hintKey(studentId, questionId), {
    level: Math.max(prev?.level ?? 0, level),
    expires: now + HINT_TTL_MS,
  });
}
function hintsFor(studentId: number, questionId: number): number {
  const v = hintLevels.get(hintKey(studentId, questionId));
  return v && v.expires >= Date.now() ? v.level : 0;
}
// Each hint level costs 10% of the score (max 30%).
function applyHintPenalty<T extends { score: number; scorePct: number; feedback: string }>(
  graded: T,
  hints: number,
  maxPoints: number,
): T {
  if (hints <= 0 || graded.score <= 0) return graded;
  const factor = 1 - 0.1 * Math.min(3, hints);
  const score = Math.max(0, Math.floor(graded.score * factor));
  return {
    ...graded,
    score,
    scorePct: Math.round((score * 100) / Math.max(1, maxPoints)),
    feedback: `${graded.feedback}\n(خُصم ${Math.min(3, hints) * 10}% بسبب استخدام التلميحات.)`,
  };
}

function stripArPrefix(w: string): string {
  return w.replace(/^(?:وال|بال|لل|ال|و)(?=.{3,})/, "");
}

function gradeWithRubricFallback(
  studentAnswer: string,
  modelAnswer: string,
  explanation: string | null | undefined,
  maxPoints: number,
  isEn: boolean,
  requiredCount: number | null = null,
): {
  score: number;
  scorePct: number;
  matchedPoints: string[];
  missingPoints: string[];
  feedback: string;
} {
  const elements = extractRubricElements(modelAnswer, explanation, isEn);
  const ansNorm = normalizeTextForRubric(studentAnswer);
  const ansTokens = new Set(tokenizeMeaningful(studentAnswer).flatMap((t) => [t, stripArPrefix(t)]));

  if (ansNorm.length < 4 || ansTokens.size === 0) {
    return {
      score: 0,
      scorePct: 0,
      matchedPoints: [],
      missingPoints: elements,
      feedback: isEn
        ? "إجابتك قصيرة جداً! اكتب الجملة الأساسية والمصطلح العلمي بوضوح عشان أقدر أديك الدرجة."
        : "إجابتك قصيرة جداً يا بطل! اكتب التعريف أو النقاط الرئيسية بوضوح عشان أقدر أديك الدرجة.",
    };
  }

  const matchedPoints: string[] = [];
  const missingPoints: string[] = [];

  for (const el of elements) {
    const elTokens = Array.from(new Set(tokenizeMeaningful(el).map(stripArPrefix)));
    if (elTokens.length === 0) continue;
    let hits = 0;
    for (const t of elTokens) {
      if (ansTokens.has(t)) hits += 1;
    }
    const ratio = hits / elTokens.length;
    if (ratio >= 0.5 || (elTokens.length <= 2 && hits === elTokens.length)) {
      matchedPoints.push(el);
    } else {
      missingPoints.push(el);
    }
  }

  // "Mention three ..." with a longer model list: any N valid points earn full credit.
  const allEl = matchedPoints.length + missingPoints.length;
  const subsetMode = requiredCount !== null && allEl > requiredCount;
  const totalEl = Math.max(1, subsetMode ? requiredCount : allEl);
  const ratio = Math.min(matchedPoints.length, totalEl) / totalEl;
  if (subsetMode && matchedPoints.length >= totalEl) missingPoints.length = 0;
  const scorePct = Math.min(MAX_FALLBACK_PCT, Math.max(0, Math.round(ratio * 100)));
  const score = Math.min(maxPoints, Math.max(0, Math.round((scorePct / 100) * maxPoints)));

  let feedback: string;
  if (scorePct >= 85) {
    feedback = "ممتاز يا بطل! ذكرت تقريباً كل العناصر المطلوبة في النموذج الرسمي بأسلوب واضح وصح.";
  } else if (scorePct >= 60) {
    feedback = "كويس جداً! غطّيت الأساسيات، بس لسه ناقص نقطة مهمّة تزوّد درجتك للكمال — بص عليها تحت وعدّل إجابتك!";
  } else if (scorePct > 0) {
    feedback = "محاولة حلوة وبداية صح، لكن الإجابة ناقصها عناصر أساسية من تعريف الكتاب — راجع النقاط الحمراء تحت وحاول تاني.";
  } else {
    feedback = "الإجابة بعيدة عن العناصر المطلوبة في الكتاب المدرسي — خُد تلميح من إيدو أو بص على الإجابة النموذجية وجرّب تكتبها بأسلوبك.";
  }

  return { score, scorePct, matchedPoints, missingPoints, feedback };
}

// ── 1. GET /api/learning/essay-coach/session ─────────────────────────────────
router.get("/learning/essay-coach/session", requireStudent, outsideExam, async (req, res, next) => {
  try {
    const student = assertActivePaidStudent(res);
    if (!student) return;
    await ensureEssayCoachTable();
    const track = getStudentTrack(student);
    const requestedUnit = String(req.query.unit || "all").trim();
    const requestedLesson = String(req.query.lesson || "all").trim();
    const focusMode = String(req.query.mode || "adaptive").trim(); // adaptive | review | compare_order | all
    const limit = Math.min(8, Math.max(1, Number(req.query.limit || 4)));

    const [allEssays, prevAttempts, diagAttempts] = await Promise.all([
      db.select().from(essayQuestionBankTable),
      db
        .select()
        .from(studentEssayPracticeAttemptsTable)
        .where(and(eq(studentEssayPracticeAttemptsTable.studentId, student.id),eq(studentEssayPracticeAttemptsTable.track,getStudentTrack(student))))
        .orderBy(desc(studentEssayPracticeAttemptsTable.id)),
      db
        .select()
        .from(diagnosticAssessmentsTable)
        .where(and(eq(diagnosticAssessmentsTable.studentId, student.id),eq(diagnosticAssessmentsTable.track,track), eq(diagnosticAssessmentsTable.status, "completed")))
        .orderBy(desc(diagnosticAssessmentsTable.id))
        .limit(1),
    ]);

    const trackEssays = allEssays.filter((e) => eduAllows(student,e));

    // Build curriculum unit -> lesson selector options
    const unitLessonMap = new Map<string, Map<string, number>>();
    for (const e of trackEssays) {
      const u = e.unit || "عام";
      const l = e.lesson || "درس عام";
      if (!unitLessonMap.has(u)) unitLessonMap.set(u, new Map());
      unitLessonMap.get(u)!.set(l, (unitLessonMap.get(u)!.get(l) || 0) + 1);
    }
    const curriculum = Array.from(unitLessonMap.entries()).map(([unit, lMap]) => ({
      unit,
      lessons: Array.from(lMap.entries()).map(([lesson, count]) => ({ lesson, count })),
    }));

    // Track weak lessons from latest diagnostic
    const weakLessonSet = new Set<string>();
    const diagReport = diagAttempts[0]?.reportData;
    if (diagReport?.lessonScores) {
      for (const ls of diagReport.lessonScores) {
        if (ls.pct < 80) weakLessonSet.add(ls.lesson);
      }
    }

    // Track per-question latest score & review status
    const latestByQ = new Map<number, typeof prevAttempts[number]>();
    for (const a of prevAttempts) {
      if (!latestByQ.has(a.essayQuestionId)) latestByQ.set(a.essayQuestionId, a);
    }

    let pool = trackEssays;
    if (requestedUnit !== "all") {
      pool = pool.filter((e) => (e.unit || "") === requestedUnit);
    }
    if (requestedLesson !== "all") {
      pool = pool.filter((e) => (e.lesson || "") === requestedLesson);
    }

    if (focusMode === "review") {
      const dueIds = new Set(
        Array.from(latestByQ.values())
          .filter((a) => a.needsReview)
          .map((a) => a.essayQuestionId),
      );
      const filtered = pool.filter((e) => dueIds.has(e.id));
      if (filtered.length > 0) pool = filtered;
    } else if (focusMode === "compare_order") {
      const filtered = pool.filter((e) =>
        /(قارن|الفرق|مراحل|خطوات|طبقات|بالترتيب|compare|difference|in order|stages|steps|layers|cycle)/i.test(e.prompt),
      );
      if (filtered.length > 0) pool = filtered;
    }

    // Rank candidates:
    // +50 if marked needsReview from earlier low score
    // +35 if unattempted yet
    // +25 if belongs to student's weak diagnostic lesson
    // +15 if tests comparison / steps / high-yield concepts
    // -30 if already mastered (>= 80%) recently
    const scoredPool = pool.map((e) => {
      const prev = latestByQ.get(e.id);
      let priority = Math.random() * 6;
      if (prev?.needsReview) priority += 50;
      if (!prev) priority += 35;
      else if (prev.scorePct >= 80) priority -= 30;
      if (e.lesson && weakLessonSet.has(e.lesson)) priority += 25;
      if (/(قارن|الفرق|بالترتيب|مراحل|compare|in order|stages|law|مور|tls|pdca|crap|qubit)/i.test(e.prompt)) {
        priority += 15;
      }
      return { row: e, prev, priority };
    });

    scoredPool.sort((a, b) => b.priority - a.priority);

    // Ensure lesson diversity when browsing all lessons
    const selected: typeof scoredPool = [];
    const lessonSeen = new Set<string>();
    for (const item of scoredPool) {
      if (selected.length >= limit) break;
      const lk = item.row.lesson || "";
      if (requestedLesson === "all" && lessonSeen.has(lk) && scoredPool.length > limit * 2) continue;
      lessonSeen.add(lk);
      selected.push(item);
    }
    if (selected.length < limit) {
      for (const item of scoredPool) {
        if (selected.length >= limit) break;
        if (!selected.includes(item)) selected.push(item);
      }
    }

    const items = selected.map(({ row, prev }) => {
      const isEn = track === "en";
      const meta = buildCreativeChallengeMeta(
        row.prompt,
        row.modelAnswer,
        row.explanation,
        isEn,
        focusMode === "compare_order" ? "order_compare" : undefined,
      );
      return {
        id: row.id,
        unit: row.unit || "عام",
        lesson: row.lesson || "درس عام",
        difficulty: row.difficulty || "medium",
        points: row.points || 5,
        prompt: row.prompt,
        translation: row.translation || null,
        imageUrl: row.imageUrl || null,
        isWeakDiagnosticLesson: Boolean(row.lesson && weakLessonSet.has(row.lesson)),
        previousAttempt: prev
          ? {
              score: prev.score,
              maxPoints: prev.maxPoints,
              scorePct: prev.scorePct,
              needsReview: prev.needsReview,
            }
          : null,
        ...meta,
      };
    });

    res.json({
      track,
      totalAvailable: trackEssays.length,
      curriculum,
      items,
    });
  } catch (err) {
    next(err);
  }
});

// ── 2. POST /api/learning/essay-coach/hint ───────────────────────────────────
router.post("/learning/essay-coach/hint", requireStudent, outsideExam, async (req, res, next) => {
  try {
    const student = assertActivePaidStudent(res);
    if (!student) return;
    await ensureEssayCoachTable();
    const essayQuestionId = Number(req.body?.essayQuestionId);
    const hintLevel = Math.min(3, Math.max(1, Number(req.body?.hintLevel || 1)));

    if (!Number.isInteger(essayQuestionId) || essayQuestionId <= 0) {
      res.status(400).json({ error: "معرّف السؤال غير صالح." });
      return;
    }

    const [row] = await db
      .select()
      .from(essayQuestionBankTable)
      .where(eq(essayQuestionBankTable.id, essayQuestionId))
      .limit(1);

    if (!row || !eduAllows(student,row)) {
      res.status(404).json({ error: "السؤال غير موجود." });
      return;
    }

    const isEn = getStudentTrack(res.locals.student)==="en";
    const elements = extractRubricElements(row.modelAnswer, row.explanation, isEn);

    let hintText = "";
    if (hintLevel === 1) {
      const kws = tokenizeMeaningful(elements[0] || row.modelAnswer).slice(0, 3);
      hintText = isEn
        ? `💡 تلميح 1 من إيدو: ابدأ تعريفك بالتركيز على الكلمات المفتاحية دي (${kws.join(" · ")}) من غير ما تنسخها حرفياً!`
        : `💡 تلميح 1 من إيدو: ابدأ إجابتك بالتركيز على المفاتيح دي (${kws.join(" · ")})!`;
    } else if (hintLevel === 2) {
      hintText = `🧭 تلميح 2 من إيدو: الإجابة النموذجية متقسمة إلى (${elements.length}) عناصر أساسية — اتأكد إنك تغطي التعريف/السبب + النتيجة أو المثال.`;
    } else {
      const frames = elements.map((el, i) => {
        const words = tokenizeMeaningful(el).slice(0, 2);
        return `${i + 1}) عنصر عن (${words.join(" / ") || "..."})`;
      });
      hintText = `🪜 هيكل الإجابة من إيدو:\n${frames.join("\n")}`;
    }

    recordHint(student.id, essayQuestionId, hintLevel);
    res.json({
      hintLevel,
      hintText,
      totalElements: elements.length,
    });
  } catch (err) {
    next(err);
  }
});

// ── 3. POST /api/learning/essay-coach/grade ──────────────────────────────────
router.post("/learning/essay-coach/grade", requireStudent, outsideExam, async (req, res, next) => {
  try {
    const student = assertActivePaidStudent(res);
    if (!student) return;
    await ensureEssayCoachTable();
    const track = getStudentTrack(student);
    const essayQuestionId = Number(req.body?.essayQuestionId);
    const studentAnswer = String(req.body?.studentAnswer || "").trim();
    const practiceMode = String(req.body?.practiceMode || "write").trim();
    const hintsUsed = hintsFor(student.id, essayQuestionId);

    if (!Number.isInteger(essayQuestionId) || essayQuestionId <= 0) {
      res.status(400).json({ error: "معرّف السؤال غير صالح." });
      return;
    }
    if (studentAnswer.length > 6000) {res.status(400).json({error:"الحد الأقصى ٦٠٠٠ حرف."});return}
    if (studentAnswer.length < 3) {
      res.status(400).json({ error: "اكتب إجابتك الأول قبل التصحيح يا بطل!" });
      return;
    }

    const [row] = await db
      .select()
      .from(essayQuestionBankTable)
      .where(eq(essayQuestionBankTable.id, essayQuestionId))
      .limit(1);

    if (!row || !eduAllows(student,row)) {
      res.status(404).json({ error: "السؤال غير موجود." });
      return;
    }

    const isEn = track === "en";
    const maxPoints = row.points || 5;

    const elements = extractRubricElements(row.modelAnswer, row.explanation, isEn);
    const isOrder = practiceMode === "order_compare" && elements.length >= 3 && elements.length <= 6;
    const gapElements = extractRubricElements(row.modelAnswer, row.explanation, isEn, true);
    const isGap = practiceMode === "fill_gap" && gapElements.length >= 2;

    // Reject answers with no meaningful words (e.g. "........") before any grader sees them.
    if (!isOrder && tokenizeMeaningful(studentAnswer).length === 0) {
      res.status(400).json({ error: "اكتب إجابة حقيقية بكلماتك قبل التصحيح يا بطل!" });
      return;
    }

    let graded;
    if (isOrder) {
      graded = gradeOrderAnswer(studentAnswer, elements, maxPoints, isEn);
    } else {
      try {
        if (isGap) {
          // Grade ONLY the hidden element; the visible elements were given to the student for free.
          const hidden = gapElements[hiddenElementIndex(gapElements.length)];
          graded = await suggest(
            student.id,
            `${row.prompt}\n(Grade only the missing key point.)`,
            hidden,
            "",
            studentAnswer,
            maxPoints,
          );
        } else {
          // Feed Gemini the clean official model answer (without Arabic translation block on EN track).
          const cleanModel = stripArabicTranslationBlock(row.modelAnswer, isEn);
          graded = await suggest(
            student.id,
            row.prompt,
            cleanModel,
            row.explanation || "",
            studentAnswer,
            maxPoints,
          );
        }
      } catch {
        // Do not record an unfair lexical fallback score when Gemini is busy/unavailable; let the student self-compare.
        res.json({
          attemptId: 0,
          essayQuestionId: row.id,
          score: 0,
          maxPoints,
          scorePct: 0,
          matchedPoints: [],
          missingPoints: [],
          feedback:
            "المدرّس الذكي (إيدو) مشغول حاليًا أو غير متاح — قارن إجابتك بالإجابة النموذجية تحت، وتقدر تضغط «أعد التصحيح» بعد لحظات من غير ما تتحسب عليك درجة غلط.",
          engine: "self_compare" as const,
          modelAnswer: row.modelAnswer,
          explanation: row.explanation || null,
          needsReview: false,
          planStepSynced: false,
        });
        return;
      }
    }

    graded = applyHintPenalty(graded, hintsUsed, maxPoints);

    const [{ count: prevCount }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(studentEssayPracticeAttemptsTable)
      .where(
        and(
          eq(studentEssayPracticeAttemptsTable.studentId, student.id),
          eq(studentEssayPracticeAttemptsTable.essayQuestionId, essayQuestionId),
        ),
      );

    const needsReview = graded.scorePct < 70;
    const nextReviewAt = needsReview ? new Date(Date.now() + 48 * 60 * 60 * 1000) : null;

    // Clear needsReview flag on older attempts for this question once mastered
    if (graded.scorePct >= 75) {
      await db
        .update(studentEssayPracticeAttemptsTable)
        .set({ needsReview: false })
        .where(
          and(
            eq(studentEssayPracticeAttemptsTable.studentId, student.id),
            eq(studentEssayPracticeAttemptsTable.essayQuestionId, essayQuestionId),
            eq(studentEssayPracticeAttemptsTable.needsReview, true),
          ),
        );
    }

    const [saved] = await db
      .insert(studentEssayPracticeAttemptsTable)
      .values({
        studentId: student.id,
        essayQuestionId: row.id,
        track,
        unit: row.unit || "عام",
        lesson: row.lesson || "درس عام",
        practiceMode: practiceMode.slice(0, 30),
        studentAnswer,
        score: graded.score,
        maxPoints,
        scorePct: graded.scorePct,
        matchedPoints: graded.matchedPoints,
        missingPoints: graded.missingPoints,
        aiFeedback: graded.feedback,
        graderEngine: graded.engine,
        hintsUsed,
        attemptNumber: (prevCount ?? 0) + 1,
        needsReview,
        nextReviewAt,
      })
      .returning();

    // Auto-sync student's active Study Plan essay step if >= 70%
    let planStepSynced = false;
    if (graded.scorePct >= 70 && row.lesson) {
      const [activePlan] = await db
        .select()
        .from(studentStudyPlansTable)
        .where(and(eq(studentStudyPlansTable.studentId, student.id), eq(studentStudyPlansTable.status, "active")))
        .orderBy(desc(studentStudyPlansTable.id))
        .limit(1);

      if (activePlan && Array.isArray(activePlan.tasks)) {
        let changed = false;
        let totalSteps = 0;
        let doneSteps = 0;
        const nowIso = new Date().toISOString();
        const nextTasks: StudyPlanDayTask[] = activePlan.tasks.map((day) => {
          const matchesLesson = day.lesson === row.lesson;
          const nextSteps = day.steps.map((s) => {
            let nextS = s;
            if (matchesLesson && s.kind === "essay" && (!s.done || (s.scorePct ?? 0) < graded.scorePct)) {
              nextS = { ...s, done: true, doneAt: nowIso, scorePct: graded.scorePct };
              changed = true;
              planStepSynced = true;
            }
            totalSteps += 1;
            if (nextS.done) doneSteps += 1;
            return nextS;
          });
          return {
            ...day,
            steps: nextSteps,
            completed: nextSteps.every((s) => s.done),
          };
        });

        if (changed) {
          const progressPct = totalSteps > 0 ? Math.round((doneSteps / totalSteps) * 100) : 0;
          await db
            .update(studentStudyPlansTable)
            .set({
              tasks: nextTasks,
              progressPct,
              status: progressPct >= 100 ? "completed" : "active",
              updatedAt: new Date(),
            })
            .where(eq(studentStudyPlansTable.id, activePlan.id));
        }
      }
    }

    res.json({
      attemptId: saved.id,
      essayQuestionId: row.id,
      score: graded.score,
      maxPoints,
      scorePct: graded.scorePct,
      matchedPoints: graded.matchedPoints,
      missingPoints: graded.missingPoints,
      feedback: graded.feedback,
      engine: graded.engine,
      modelAnswer: row.modelAnswer,
      explanation: row.explanation || null,
      needsReview,
      planStepSynced,
    });
  } catch (err) {
    next(err);
  }
});

// ── 4. GET /api/learning/essay-coach/stats ───────────────────────────────────
router.get("/learning/essay-coach/stats", requireStudent, async (req, res, next) => {
  try {
    const student = assertActivePaidStudent(res);
    if (!student) return;
    await ensureEssayCoachTable();
    const rows = await db
      .select()
      .from(studentEssayPracticeAttemptsTable)
      .where(and(eq(studentEssayPracticeAttemptsTable.studentId, student.id),eq(studentEssayPracticeAttemptsTable.track,getStudentTrack(student))))
      .orderBy(desc(studentEssayPracticeAttemptsTable.id))
      .limit(100);

    const bestByQuestion = new Map<number, number>();
    const dueReviewIds = new Set<number>();
    const byLesson = new Map<string, { unit: string; lesson: string; sum: number; count: number }>();

    for (const r of rows) {
      const prev = bestByQuestion.get(r.essayQuestionId) ?? 0;
      if (r.scorePct > prev) bestByQuestion.set(r.essayQuestionId, r.scorePct);
      if (r.needsReview) dueReviewIds.add(r.essayQuestionId);

      const lk = `${r.unit}|||${r.lesson}`;
      const lp = byLesson.get(lk) || { unit: r.unit, lesson: r.lesson, sum: 0, count: 0 };
      lp.sum += r.scorePct;
      lp.count += 1;
      byLesson.set(lk, lp);
    }

    const masteredCount = Array.from(bestByQuestion.values()).filter((p) => p >= 75).length;
    const avgScorePct =
      rows.length > 0 ? Math.round(rows.reduce((acc, r) => acc + r.scorePct, 0) / rows.length) : 0;

    const lessonSummary = Array.from(byLesson.values())
      .map((l) => ({
        unit: l.unit,
        lesson: l.lesson,
        avgPct: Math.round(l.sum / l.count),
        attempts: l.count,
      }))
      .sort((a, b) => a.avgPct - b.avgPct);

    res.json({
      totalAttempts: rows.length,
      uniqueQuestions: bestByQuestion.size,
      masteredCount,
      dueReviewCount: dueReviewIds.size,
      avgScorePct,
      lessonSummary,
      recentAttempts: rows.slice(0, 8).map((r) => ({
        id: r.id,
        essayQuestionId: r.essayQuestionId,
        lesson: r.lesson,
        practiceMode: r.practiceMode,
        score: r.score,
        maxPoints: r.maxPoints,
        scorePct: r.scorePct,
        needsReview: r.needsReview,
        createdAt: r.createdAt,
      })),
    });
  } catch (err) {
    next(err);
  }
});

export default router;

