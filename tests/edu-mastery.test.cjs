// node --test tests/edu-mastery.test.cjs
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const path = "../artifacts/dr-mahmoud/src/components/platform/";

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

const read = (name) => fs.readFileSync(require.resolve(path + name + ".ts"), "utf8");

const {
  lessonKeyOf,
  formatMasteryPct,
  masteryTone,
  sortMasteryRows,
  filterMasteryRows,
  canDrillRow,
  masteryStats,
} = compile(read("eduMastery"));

const row = (overrides) => ({
  key: "k",
  unit: "الوحدة الأولى",
  lesson: "الدرس الأول",
  pct: 50,
  count: 4,
  last: null,
  source: null,
  focus: "",
  repeats: 0,
  review: false,
  level: "weak",
  available: 5,
  ...overrides,
});

test("lesson keys match the server's JSON.stringify([unit, lesson])", () => {
  assert.equal(lessonKeyOf(" الوحدة الأولى ", " الدرس الأول "), JSON.stringify(["الوحدة الأولى", "الدرس الأول"]));
  assert.equal(lessonKeyOf("", ""), JSON.stringify(["", ""]));
  assert.notEqual(lessonKeyOf("أ", "ب"), lessonKeyOf("ب", "أ"));
});

test("percentages format cleanly and tolerate missing data", () => {
  assert.equal(formatMasteryPct(74.4), "74%");
  assert.equal(formatMasteryPct(74.6), "75%");
  assert.equal(formatMasteryPct(null), "—");
  assert.equal(formatMasteryPct(undefined), "—");
  assert.equal(formatMasteryPct(Number.NaN), "—");
});

test("tones step through new / weak / practice / strong", () => {
  assert.equal(masteryTone(null).label, "لسه جديد");
  assert.equal(masteryTone(30).label, "محتاج تقوية");
  assert.equal(masteryTone(60).label, "محتاج تدريب");
  assert.equal(masteryTone(80).label, "متقن");
});

test("rows sort with review first, then lowest mastery, then repeats", () => {
  const rows = [
    row({ key: "strong", pct: 95, review: false, level: "strong" }),
    row({ key: "untouched", pct: null }),
    row({ key: "review-high", pct: 85, review: true }),
    row({ key: "low", pct: 40 }),
    row({ key: "review-low", pct: 45, review: true }),
    row({ key: "review-tie", pct: 45, review: true, repeats: 3 }),
  ];
  const keys = sortMasteryRows(rows).map((r) => r.key);
  assert.deepEqual(keys, ["review-tie", "review-low", "review-high", "low", "strong", "untouched"]);
  // Sorting never mutates the caller's array.
  assert.equal(rows[0].key, "strong");
});

test("filters narrow the list and always return sorted rows", () => {
  const rows = [
    row({ key: "a", review: true, pct: 40 }),
    row({ key: "b", review: false, pct: null, level: "new" }),
    row({ key: "c", review: false, pct: 90, level: "strong" }),
  ];
  assert.deepEqual(filterMasteryRows(rows, "review").map((r) => r.key), ["a"]);
  assert.deepEqual(filterMasteryRows(rows, "new").map((r) => r.key), ["b"]);
  assert.deepEqual(filterMasteryRows(rows, "strong").map((r) => r.key), ["c"]);
  assert.deepEqual(filterMasteryRows(rows, "all").map((r) => r.key), ["a", "c", "b"]);
  assert.deepEqual(filterMasteryRows([], "review"), []);
});

test("a lesson is only drillable when it has questions available", () => {
  assert.equal(canDrillRow(row({ available: 3 })), true);
  assert.equal(canDrillRow(row({ available: 0 })), false);
  assert.equal(canDrillRow(row({ available: Number.NaN })), false);
});

test("stats count measured, weak, strong, untouched and drillable lessons", () => {
  const stats = masteryStats([
    row({ key: "a", pct: 40, level: "weak", available: 4 }),
    row({ key: "b", pct: 75, level: "practice", available: 0 }),
    row({ key: "c", pct: 90, level: "strong", available: 2 }),
    row({ key: "d", pct: null, level: "new", available: 6 }),
  ]);
  assert.deepEqual(stats, {
    total: 4,
    measured: 3,
    weak: 2,
    strong: 1,
    untouched: 1,
    drillable: 3,
  });
  assert.deepEqual(masteryStats([]), {
    total: 0,
    measured: 0,
    weak: 0,
    strong: 0,
    untouched: 0,
    drillable: 0,
  });
});
