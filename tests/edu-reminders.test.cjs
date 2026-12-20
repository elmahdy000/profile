// node --test tests/edu-reminders.test.cjs
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const path = "../artifacts/api-server/src/services/";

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

const { pickEduReminder, isEduReminderWindow, eduFirstName } = compile(
  read("edu-reminder-rules"),
);

const base = { name: "أحمد محمود", solvedToday: 0, streakDays: 0, daysSinceLastActive: 4 };

test("the evening window only covers 18:00-20:59 Cairo time", () => {
  assert.equal(isEduReminderWindow(17), false);
  assert.equal(isEduReminderWindow(18), true);
  assert.equal(isEduReminderWindow(20), true);
  assert.equal(isEduReminderWindow(21), false);
  // Fractional or non-numeric hours never count as a window.
  assert.equal(isEduReminderWindow(18.5), false);
  assert.equal(isEduReminderWindow(Number.NaN), false);
});

test("students who already solved today are never reminded", () => {
  assert.equal(pickEduReminder({ ...base, solvedToday: 1 }), null);
  assert.equal(pickEduReminder({ ...base, solvedToday: 5, streakDays: 6 }), null);
});

test("an active streak produces a streak reminder, even with no gap", () => {
  const reminder = pickEduReminder({ ...base, streakDays: 6, daysSinceLastActive: null });
  assert.equal(reminder.kind, "streak");
  assert.match(reminder.title, /سلسلتك/);
  assert.match(reminder.title, /أحمد/);
  assert.match(reminder.body, /6 أيام/);
});

test("a one-day streak asks to keep the chain going", () => {
  const reminder = pickEduReminder({ ...base, streakDays: 1, daysSinceLastActive: 0 });
  assert.equal(reminder.kind, "streak");
  assert.match(reminder.title, /كمّل سلسلتك/);
  assert.match(reminder.body, /يومين/);
});

test("inactive students get a nudge, but only within a week", () => {
  assert.equal(pickEduReminder({ ...base, daysSinceLastActive: 0 }), null);
  assert.equal(pickEduReminder({ ...base, daysSinceLastActive: 8 }), null);
  assert.equal(pickEduReminder({ ...base, daysSinceLastActive: null }), null);

  const yesterday = pickEduReminder({ ...base, daysSinceLastActive: 1 });
  assert.equal(yesterday.kind, "nudge");
  assert.match(yesterday.title, /إيدو وحشك/);

  const gap = pickEduReminder({ ...base, daysSinceLastActive: 3 });
  assert.equal(gap.kind, "nudge");
  assert.match(gap.body, /3 أيام/);
});

test("the reminder name is only the first word and survives blank input", () => {
  assert.equal(eduFirstName("أحمد محمود المهدي"), "أحمد");
  assert.equal(eduFirstName("   "), "بطل");
  assert.equal(eduFirstName(""), "بطل");
  assert.equal(eduFirstName(undefined), "بطل");
});

test("malformed counters never crash the scheduler", () => {
  assert.equal(pickEduReminder({ ...base, solvedToday: Number.NaN }), null);
  assert.equal(pickEduReminder({ ...base, solvedToday: Number.POSITIVE_INFINITY }), null);
  assert.equal(pickEduReminder({ ...base, streakDays: Number.NaN }).kind, "nudge");
  assert.equal(pickEduReminder({ ...base, streakDays: 3.7 }).kind, "streak");
});
