// node --test tests/edu.test.cjs
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const path = "../artifacts/api-server/src/routes/learning/";
function compile(source, imports = {}) {
  const code = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const exports = {};
  new Function("exports", "require", code)(exports, (id) => imports[id]);
  return exports;
}
const read = (name) =>
  fs.readFileSync(require.resolve(path + name + ".ts"), "utf8");
const shared = read("shared");
const track = compile(
  shared.slice(
    shared.indexOf("export function getStudentTrack"),
    shared.indexOf("export function matchStudentToStage"),
  ),
);
const { eduAllows, dailyDefinition } = compile(read("edu-content"), {
  "./shared": track,
  "../../middleware/student-auth": {
    canStudentAccessContent: (student, category, stage, stages, course) =>
      course === student.course && stage.includes(student.grade),
  },
});
const ar = { schoolType: "arabic", grade: "تانية", course: 12 };
const en = { ...ar, schoolType: "languages" };
const definition = {
  stage: "تانية عربي",
  courseId: 12,
  unit: "الوحدة الأولى",
  lesson: "الدرس الأول",
  term: "الحوسبة",
  meaning: "تعريف",
};
const english = {
  ...definition,
  stage: "تانية لغات",
  lesson: "Lesson 1",
  term: "Computing",
};
test("different tracks see their own material", () => {
  for (const [student, allowed, other] of [
    [ar, definition, english],
    [en, english, definition],
  ]) {
    assert.equal(eduAllows(student, allowed), true);
    assert.equal(eduAllows(student, other), false);
  }
});
test("respects denied course, grade and publication status", () => {
  for (const change of [
    { stage: "أولى عربي" },
    { courseId: 22 },
    { isPublished: false },
  ])
    assert.equal(eduAllows(ar, { ...definition, ...change }), false);
});
test("daily recall rotates, is stable and handles empty banks", () => {
  const cards = [definition, { ...definition, term: "بيانات" }];
  const pick = (d) => dailyDefinition(cards, d, 19);
  assert.deepEqual(pick("2026-12-17"), pick("2026-12-17"));
  assert.notEqual(pick("2026-12-17").term, pick("2026-12-18").term);
  assert.equal(dailyDefinition([], "2026-12-17", 19), null);
});
test("weak lesson selection requires both unit and lesson to match", () => {
  const weak = { ...definition, unit: "الوحدة الثانية", term: "الشبكات" };
  const chosen = dailyDefinition([definition, weak], "2026-12-17", 1, weak);
  assert.equal(chosen.term, weak.term);
  assert.equal(chosen.focused, true);
});
