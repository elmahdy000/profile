// node --test tests/teacher.test.cjs (no real database, student data or provider)
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const base = "../artifacts/api-server/src/routes/learning/";
const policy = require(base + "teacher-policy.ts");
const grade = {
  score: 3,
  matchedPoints: ["A"],
  evidence: ["student answer"],
  missingPoints: ["B"],
  feedback: "راجع B",
};
test("accepts a bounded evaluation and rejects incomplete or impossible scores", () => {
  assert.equal(policy.parseGrade(grade, 4).scorePct, 75);
  for (const score of [-1, 5, "3", null, NaN])
    assert.equal(policy.parseGrade({ ...grade, score }, 4), null);
  assert.equal(policy.parseGrade({ score: 3 }, 4), null);
});
test("enforces daily limit and grading styles", () => {
  const settings = { enabled: true, daily: 15, style: "balanced" };
  assert.ok(policy.validPolicy(settings));
  for (const daily of [0, 101, 1.1, "5"])
    assert.ok(!policy.validPolicy({ ...settings, daily }));
  assert.ok(!policy.validPolicy({ ...settings, style: "invalid" }));
});
test("accepts inline PNG only with matching header and size", () => {
  const png =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aXcAAAAASUVORK5CYII=";
  assert.equal(policy.readPhoto(png).mimeType, "image/png");
  for (const bad of [
    png.replace("png", "jpeg"),
    png + "A".repeat(900001),
    "https://example.invalid/image",
    null,
  ])
    assert.equal(policy.readPhoto(bad), null);
});

function service({
  enabled = true,
  key = "test",
  limit = false,
  exam = false,
  output = grade,
  ok = true,
  finishReason = "STOP",
} = {}) {
  const file = require.resolve(base + "teacher.ts");
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
    },
  }).outputText;
  const calls = [],
    exports = {};
  let refunds = 0;
  const pool = {
    async query(sql, args) {
      if (sql.includes("SELECT enabled"))
        return { rows: [{ enabled, daily: 15, style: "balanced" }] };
      if (sql.includes("SELECT 1 FROM essay"))
        return { rowCount: exam ? 1 : 0 };
      if (sql.includes("INSERT INTO teacher_usage"))
        return { rowCount: limit ? 0 : 1 };
      if (sql.includes("GREATEST(0,calls-1)"))
        refunds++;
      return { rows: [] };
    },
  };
  const deps = {
    "./teacher-policy": policy,
    "@workspace/db": { pool },
    "./shared": { ensureQuizDraftsTable: async () => {} },
    "./essay-exams": { ensureEssayExamsTables: async () => {} },
  };
  const fetch = async (_, request) => {
    calls.push(JSON.parse(request.body));
    return {
      ok,
      json: async () => ({
        candidates: [
          {
            finishReason,
            content: { parts: [{ text: JSON.stringify(output) }] },
          },
        ],
      }),
    };
  };
  new Function("exports", "require", "process", "fetch", code)(
    exports,
    (id) => deps[id] || {},
    { env: { GEMINI_API_KEY: key } },
    fetch,
  );
  return { ...exports, calls, getRefunds: () => refunds };
}
test("official suggestion includes rubric without writing grades", async () => {
  const s = service();
  const g = await s.suggest(0, "Q", "model", "rubric", "student answer", 4);
  assert.equal(g.score, 3);
  assert.equal(
    JSON.parse(s.calls[0].contents[0].parts[0].text).rubric,
    "rubric",
  );
});
test("withdraws credit when the quoted evidence is absent from the answer", async () => {
  const s = service({
    output: { ...grade, evidence: ["a phrase copied from the model"] },
  });
  const g = await s.suggest(0, "Q", "model", "", "student answer", 4);
  assert.equal(g.score, 0);
  assert.deepEqual(g.matchedPoints, []);
  assert.ok(g.missingPoints.includes("A"));
});
test("matches evidence after normalizing case and punctuation", async () => {
  const s = service({
    output: { ...grade, evidence: ["STUDENT, answer!"] },
  });
  const g = await s.suggest(0, "Q", "model", "", "student answer", 4);
  assert.equal(g.score, 3);
  assert.deepEqual(g.matchedPoints, ["A"]);
});
test("no provider calls when disabled, over quota, or missing configuration", async () => {
  for (const options of [{ key: "" }, { enabled: false }, { limit: true }]) {
    const s = service(options);
    await assert.rejects(s.suggest(1, "Q", "model", "", "answer", 4));
    assert.equal(s.calls.length, 0);
  }
});
test("a malformed suggestion cannot become a zero mark", async () => {
  await assert.rejects(
    service({ output: { text: "?" } }).suggest(
      0,
      "Q",
      "model",
      "",
      "answer",
      4,
    ),
  );
});
test("active exam blocks tutor middleware and lets other students continue", async () => {
  for (const exam of [true, false]) {
    let status = 200,
      allowed = false;
    const res = {
      locals: { student: { id: 11 } },
      status(n) {
        status = n;
        return this;
      },
      json() {},
    };
    await service({ exam }).outsideExam({}, res, (e) => {
      if (e) throw e;
      allowed = true;
    });
    assert.equal(status, exam ? 409 : 200);
    assert.equal(allowed, !exam);
  }
});
test("refunds daily quota when provider request fails or is truncated", async () => {
  for (const options of [{ ok: false }, { finishReason: "MAX_TOKENS" }]) {
    const s = service(options);
    await assert.rejects(s.suggest(1, "Q", "model", "", "answer", 4));
    assert.equal(s.getRefunds(), 1);
  }
});
