// node --test tests/duels-logic.test.cjs
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");

function loadModule(relPath) {
  const file = require.resolve(relPath);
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

const { selectSmartDuelItems, normalizeDuelPrompt } = loadModule(
  "../artifacts/api-server/src/routes/learning/duel-selection.ts",
);
const {
  computeAnswerPoints,
  computeSpeedBonus,
  computeXpProgress,
  evaluateSurvivalState,
  evaluateSprintFreezeEarned,
  isAntiFarmMode,
  normalizeDuelRoomCode,
} = loadModule("../artifacts/api-server/src/routes/learning/duel-rules.ts");

function makePool(count, prefix = "Q") {
  return Array.from({ length: count }, (_, i) => ({
    item: { id: i + 1, prompt: `${prefix} ${i + 1}` },
    id: i + 1,
    type: i % 5 === 0 ? "true_false" : "mcq",
    prompt: `${prefix} ${i + 1}`,
  }));
}

test("deduplicates identical prompts even when bank IDs differ", () => {
  const pool = [
    { item: { id: 1 }, id: 1, type: "mcq", prompt: "What is HTTP?" },
    { item: { id: 2 }, id: 2, type: "mcq", prompt: "  what   is   http? " },
    { item: { id: 3 }, id: 3, type: "mcq", prompt: "What is TLS?" },
  ];
  const picked = selectSmartDuelItems(pool, new Map(), new Set(), 10);
  assert.equal(picked.length, 2);
  assert.deepEqual(
    picked.map((x) => x.id).sort((a, b) => a - b),
    [1, 3],
  );
});

test("prioritizes unseen > missed > cooled mastered > recent mastered", () => {
  const pool = makePool(8);
  const history = new Map([
    [1, { seenCount: 1, everCorrect: true, lastAnsweredAtMs: 1000 }], // recent mastered
    [2, { seenCount: 1, everCorrect: true, lastAnsweredAtMs: 2000 }], // cooled mastered (oldest)
    [3, { seenCount: 1, everCorrect: false, lastAnsweredAtMs: 5000 }], // missed newer
    [4, { seenCount: 1, everCorrect: false, lastAnsweredAtMs: 3000 }], // missed older
    [5, { seenCount: 1, everCorrect: true, lastAnsweredAtMs: 4000 }], // cooled mastered (newer)
    // 6, 7, 8 are unseen!
  ]);
  const recentPrompts = new Set([normalizeDuelPrompt("Q 1")]);

  const picked = selectSmartDuelItems(pool, history, recentPrompts, 8);
  const ids = picked.map((x) => x.id);

  // First 3 must be unseen (6, 7, 8 in any order)
  assert.deepEqual(ids.slice(0, 3).sort((a, b) => a - b), [6, 7, 8]);
  // Next 2 must be missed (4 before 3 since 4 was answered earlier)
  assert.deepEqual(ids.slice(3, 5), [4, 3]);
  // Next 2 must be cooled mastered (2 before 5)
  assert.deepEqual(ids.slice(5, 7), [2, 5]);
  // Last must be recent mastered (1)
  assert.equal(ids[7], 1);
});

test("consecutive rounds never repeat questions from previous round when enough questions exist", () => {
  const pool = makePool(25);
  const history = new Map();
  for (let id = 1; id <= 25; id++) {
    history.set(id, {
      seenCount: 1,
      everCorrect: true,
      lastAnsweredAtMs: id <= 10 ? 9000 : 1000 + id,
    });
  }
  const lastRoundPrompts = new Set(
    Array.from({ length: 10 }, (_, i) => normalizeDuelPrompt(`Q ${i + 1}`)),
  );

  for (let trial = 0; trial < 20; trial++) {
    const picked = selectSmartDuelItems(pool, history, lastRoundPrompts, 10, {
      balanceTypes: true,
    });
    assert.equal(picked.length, 10);
    for (const q of picked) {
      assert.ok(
        !lastRoundPrompts.has(normalizeDuelPrompt(q.prompt)),
        `Repeated question from last round: ${q.prompt}`,
      );
    }
  }
});

test("unseenOnly stops once unseen questions are exhausted", () => {
  const pool = makePool(6);
  const history = new Map([
    [1, { seenCount: 1, everCorrect: true, lastAnsweredAtMs: 1000 }],
    [2, { seenCount: 1, everCorrect: false, lastAnsweredAtMs: 2000 }],
  ]);
  const picked = selectSmartDuelItems(pool, history, new Set(), 10, {
    unseenOnly: true,
  });
  assert.equal(picked.length, 4);
  assert.deepEqual(
    picked.map((x) => x.id).sort((a, b) => a - b),
    [3, 4, 5, 6],
  );
});

test("falls back gracefully to full pool when lesson has fewer questions than limit", () => {
  const pool = makePool(5);
  const history = new Map(
    pool.map((p) => [p.id, { seenCount: 2, everCorrect: true, lastAnsweredAtMs: p.id * 1000 }]),
  );
  const recent = new Set([normalizeDuelPrompt("Q 5"), normalizeDuelPrompt("Q 4")]);
  const picked = selectSmartDuelItems(pool, history, recent, 10);
  assert.equal(picked.length, 5);
  assert.deepEqual(
    picked.map((x) => x.id),
    [1, 2, 3, 4, 5],
  );
});

test("balanceTypes prioritizes true_false even when matching questions fill the first 2 slots", () => {
  const pool = [
    { item: { id: 1, type: "matching" }, id: 1, type: "matching", prompt: "Match 1" },
    { item: { id: 2, type: "matching" }, id: 2, type: "matching", prompt: "Match 2" },
    { item: { id: 3, type: "true_false" }, id: 3, type: "true_false", prompt: "TF 1" },
    { item: { id: 4, type: "true_false" }, id: 4, type: "true_false", prompt: "TF 2" },
    ...Array.from({ length: 10 }, (_, i) => ({
      item: { id: 10 + i, type: "mcq" },
      id: 10 + i,
      type: "mcq",
      prompt: `MCQ ${i + 1}`,
    })),
  ];
  for (let trial = 0; trial < 20; trial++) {
    const picked = selectSmartDuelItems(pool, new Map(), new Set(), 5, {
      balanceTypes: true,
    });
    assert.equal(picked.length, 5);
    assert.equal(picked.filter((q) => q.type === "matching").length, 2);
    assert.equal(picked.filter((q) => q.type === "true_false").length, 2);
    assert.equal(picked.filter((q) => q.type === "mcq").length, 1);
  }
});

test("computeSpeedBonus steps down cleanly and rejects invalid timings", () => {
  assert.equal(computeSpeedBonus(500), 5);
  assert.equal(computeSpeedBonus(6_000), 5);
  assert.equal(computeSpeedBonus(6_001), 4);
  assert.equal(computeSpeedBonus(12_000), 4);
  assert.equal(computeSpeedBonus(18_000), 3);
  assert.equal(computeSpeedBonus(25_000), 2);
  assert.equal(computeSpeedBonus(35_000), 1);
  assert.equal(computeSpeedBonus(35_001), 0);
  assert.equal(computeSpeedBonus(-100), 0);
  assert.equal(computeSpeedBonus(Number.NaN), 0);
});

test("computeXpProgress computes levels and clamps invalid totals", () => {
  assert.deepEqual(computeXpProgress(0), {
    xpLevel: 1,
    xpInCurrentLevel: 0,
    xpForNextLevel: 250,
    xpProgressPercent: 0,
  });
  assert.deepEqual(computeXpProgress(375), {
    xpLevel: 2,
    xpInCurrentLevel: 125,
    xpForNextLevel: 250,
    xpProgressPercent: 50,
  });
  assert.deepEqual(computeXpProgress(-50), {
    xpLevel: 1,
    xpInCurrentLevel: 0,
    xpForNextLevel: 250,
    xpProgressPercent: 0,
  });
});

test("evaluateSurvivalState tracks heart loss, recovery capped at 3, and game over", () => {
  const lostOne = evaluateSurvivalState([{ isCorrect: false }]);
  assert.deepEqual(lostOne, { heartsLeft: 2, streak: 0, heartRecovered: false });

  const recovered = evaluateSurvivalState([
    { isCorrect: false },
    { isCorrect: true },
    { isCorrect: true },
    { isCorrect: true },
    { isCorrect: true },
    { isCorrect: true },
  ]);
  assert.deepEqual(recovered, { heartsLeft: 3, streak: 5, heartRecovered: true });

  const noOverheal = evaluateSurvivalState([
    { isCorrect: true },
    { isCorrect: true },
    { isCorrect: true },
    { isCorrect: true },
    { isCorrect: true },
  ]);
  assert.deepEqual(noOverheal, { heartsLeft: 3, streak: 5, heartRecovered: false });

  const dead = evaluateSurvivalState([
    { isCorrect: false },
    { isCorrect: false },
    { isCorrect: false },
    { isCorrect: true },
    { isCorrect: true },
    { isCorrect: true },
    { isCorrect: true },
    { isCorrect: true },
  ]);
  assert.deepEqual(dead, { heartsLeft: 0, streak: 5, heartRecovered: false });
});

test("evaluateSprintFreezeEarned rewards every 5 consecutive correct answers", () => {
  assert.equal(evaluateSprintFreezeEarned([{ isCorrect: true }], true), false);
  const five = Array.from({ length: 5 }, () => ({ isCorrect: true }));
  assert.equal(evaluateSprintFreezeEarned(five, true), true);
  assert.equal(evaluateSprintFreezeEarned(five, false), false);
  const broken = [...five, { isCorrect: false }, { isCorrect: true }];
  assert.equal(evaluateSprintFreezeEarned(broken, true), false);
});

test("normalizeDuelRoomCode accepts only 4 digits", () => {
  assert.equal(normalizeDuelRoomCode("1234"), "1234");
  assert.equal(normalizeDuelRoomCode(" 12-34 "), "1234");
  assert.equal(normalizeDuelRoomCode("123"), null);
  assert.equal(normalizeDuelRoomCode("12345"), null);
  assert.equal(normalizeDuelRoomCode(""), null);
  assert.equal(normalizeDuelRoomCode(null), null);
});

test("isAntiFarmMode targets only high-volume solo grind modes", () => {
  assert.equal(isAntiFarmMode("survival"), true);
  assert.equal(isAntiFarmMode("sprint60"), true);
  assert.equal(isAntiFarmMode("definitions"), true);
  assert.equal(isAntiFarmMode("live_1v1"), false);
  assert.equal(isAntiFarmMode("group_battle"), false);
  assert.equal(isAntiFarmMode("millionaire"), false);
  assert.equal(isAntiFarmMode("daily_challenge"), false);
});

test("computeAnswerPoints restores full XP on repeated questions in survival/sprint60/definitions", () => {
  // Wrong answer always 0
  assert.deepEqual(
    computeAnswerPoints({ mode: "survival", isCorrect: false, isFirstTimeCorrect: false, priorCorrectToday: 0, timeMs: 1000 }),
    { basePoints: 0, speedBonus: 0, pointsAwarded: 0, repeatXpCapped: false },
  );
  // First time correct today -> full 15 + 5
  assert.deepEqual(
    computeAnswerPoints({ mode: "survival", isCorrect: true, isFirstTimeCorrect: true, priorCorrectToday: 0, timeMs: 2000 }),
    { basePoints: 15, speedBonus: 5, pointsAwarded: 20, repeatXpCapped: false },
  );
  // Second correct today -> normal repeat 10 + 5
  assert.deepEqual(
    computeAnswerPoints({ mode: "survival", isCorrect: true, isFirstTimeCorrect: false, priorCorrectToday: 1, timeMs: 2000 }),
    { basePoints: 10, speedBonus: 5, pointsAwarded: 15, repeatXpCapped: false },
  );
  // Third+ correct today in survival/sprint60/definitions -> STILL awards XP (cap removed)
  assert.deepEqual(
    computeAnswerPoints({ mode: "survival", isCorrect: true, isFirstTimeCorrect: false, priorCorrectToday: 2, timeMs: 1000 }),
    { basePoints: 10, speedBonus: 5, pointsAwarded: 15, repeatXpCapped: false },
  );
  assert.deepEqual(
    computeAnswerPoints({ mode: "definitions", isCorrect: true, isFirstTimeCorrect: false, priorCorrectToday: 5, timeMs: 1000 }),
    { basePoints: 15, speedBonus: 5, pointsAwarded: 20, repeatXpCapped: false },
  );
  // Head-to-head (live_1v1 / deferred) uses equal base 10 points for both first-time and repeat
  assert.deepEqual(
    computeAnswerPoints({ mode: "live_1v1", isCorrect: true, isFirstTimeCorrect: true, priorCorrectToday: 0, timeMs: 2000 }),
    { basePoints: 10, speedBonus: 5, pointsAwarded: 15, repeatXpCapped: false },
  );
  assert.deepEqual(
    computeAnswerPoints({ mode: "live_1v1", isCorrect: true, isFirstTimeCorrect: false, priorCorrectToday: 10, timeMs: 2000 }),
    { basePoints: 10, speedBonus: 5, pointsAwarded: 15, repeatXpCapped: false },
  );
  assert.deepEqual(
    computeAnswerPoints({ mode: "deferred", isCorrect: true, isFirstTimeCorrect: true, priorCorrectToday: 0, timeMs: 2000 }),
    { basePoints: 10, speedBonus: 5, pointsAwarded: 15, repeatXpCapped: false },
  );
});
