// node --test tests/onboarding-assessment.test.cjs
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");

function loadRules() {
  const file = require.resolve("../artifacts/api-server/src/routes/learning/onboarding-rules.ts");
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
    },
  }).outputText;
  const exports = {};
  new Function("exports", code)(exports);
  return exports;
}

const {
  ONBOARDING_LESSON_COUNT,
  ONBOARDING_UNIT_COUNT,
  resolveOnboardingTargetCount,
  detectObjectiveQuestionType,
  pickBalancedObjectiveQuestions,
  computeOnboardingReport,
} = loadRules();

test("returns 20 questions for a single lesson and 30 for unit(s) or multiple lessons", () => {
  assert.equal(ONBOARDING_LESSON_COUNT, 20);
  assert.equal(ONBOARDING_UNIT_COUNT, 30);

  // Single lesson -> 20
  assert.equal(
    resolveOnboardingTargetCount({ units: [], lessons: [{ unit: "U1", lesson: "L1" }] }),
    20,
  );
  // Single unit -> 30
  assert.equal(resolveOnboardingTargetCount({ units: ["U1"], lessons: [] }), 30);
  // Multiple units -> 30
  assert.equal(resolveOnboardingTargetCount({ units: ["U1", "U2"], lessons: [] }), 30);
  // Multiple lessons -> 30
  assert.equal(
    resolveOnboardingTargetCount({
      units: [],
      lessons: [
        { unit: "U1", lesson: "L1" },
        { unit: "U1", lesson: "L2" },
      ],
    }),
    30,
  );
});

test("detectObjectiveQuestionType keeps only MCQ and True/False", () => {
  assert.equal(detectObjectiveQuestionType({ questionType: "mcq", options: ["أ", "ب", "ج", "د"] }), "mcq");
  assert.equal(detectObjectiveQuestionType({ questionType: "true_false", options: ["صح", "خطأ"] }), "true_false");
  assert.equal(detectObjectiveQuestionType({ options: ["True", "False"] }), "true_false");
  assert.equal(detectObjectiveQuestionType({ questionType: "matching", options: ["أ", "ب"] }), null);
  assert.equal(detectObjectiveQuestionType({ questionType: "essay", options: [] }), null);
  assert.equal(detectObjectiveQuestionType({ questionType: "mcq", options: ["فقط خيار واحد"] }), null);
});

test("pickBalancedObjectiveQuestions deduplicates, balances types, and spreads across lessons", () => {
  const candidates = [];
  let id = 1;
  for (const unit of ["U1", "U2"]) {
    for (const lesson of ["L1", "L2"]) {
      for (let i = 0; i < 8; i++) {
        candidates.push({
          id: id++,
          unit,
          lesson,
          concept: "c",
          prompt: `${unit}-${lesson}-MCQ-${i}`,
          options: ["A", "B", "C", "D"],
          correctIndex: 0,
          explanation: null,
          questionType: "mcq",
        });
      }
      for (let i = 0; i < 4; i++) {
        candidates.push({
          id: id++,
          unit,
          lesson,
          concept: "c",
          prompt: `${unit}-${lesson}-TF-${i}`,
          options: ["صح", "خطأ"],
          correctIndex: 0,
          explanation: null,
          questionType: "true_false",
        });
      }
    }
  }
  // Add duplicate prompt
  candidates.push({ ...candidates[0], id: 9999, prompt: `  ${candidates[0].prompt.toLowerCase()}  ` });

  const picked = pickBalancedObjectiveQuestions(candidates, 30);
  assert.equal(picked.length, 30);

  const uniquePrompts = new Set(picked.map((q) => q.prompt.trim().toLowerCase()));
  assert.equal(uniquePrompts.size, 30);

  const tfCount = picked.filter((q) => q.questionType === "true_false").length;
  const mcqCount = picked.filter((q) => q.questionType === "mcq").length;
  assert.equal(tfCount, 9); // 30% of 30
  assert.equal(mcqCount, 21);

  const unitsCovered = new Set(picked.map((q) => q.unit));
  assert.deepEqual([...unitsCovered].sort(), ["U1", "U2"]);
});

test("computeOnboardingReport grades accurately and flags weak vs strong lessons", () => {
  const questions = [
    { unit: "U1", lesson: "L1", questionType: "mcq", prompt: "Q1", options: ["A", "B", "C"], correctIndex: 1, explanation: "exp1" },
    { unit: "U1", lesson: "L1", questionType: "true_false", prompt: "Q2", options: ["صح", "خطأ"], correctIndex: 0, explanation: "exp2" },
    { unit: "U2", lesson: "L2", questionType: "mcq", prompt: "Q3", options: ["A", "B", "C"], correctIndex: 2, explanation: "exp3" },
    { unit: "U2", lesson: "L2", questionType: "true_false", prompt: "Q4", options: ["صح", "خطأ"], correctIndex: 1, explanation: "exp4" },
  ];
  const answers = {
    0: { selectedIndex: 1 }, // correct (MCQ)
    1: { selectedIndex: 0 }, // correct (TF)
    2: { selectedIndex: 0 }, // wrong (MCQ)
    // 3 unanswered
  };

  const report = computeOnboardingReport(questions, answers, "U1 + U2");
  assert.equal(report.correctCount, 2);
  assert.equal(report.totalQuestions, 4);
  assert.equal(report.unansweredCount, 1);
  assert.equal(report.readinessPct, 50);
  assert.equal(report.readinessLevel, "متوسط");
  assert.deepEqual(report.mcqStats, { correct: 1, total: 2 });
  assert.deepEqual(report.trueFalseStats, { correct: 1, total: 2 });
  assert.equal(report.strongLessons.length, 1);
  assert.equal(report.strongLessons[0].lesson, "L1");
  assert.equal(report.weakLessons.length, 1);
  assert.equal(report.weakLessons[0].lesson, "L2");
  assert.equal(report.review[3].selectedIndex, null);
  assert.equal(report.review[3].isCorrect, false);
});
