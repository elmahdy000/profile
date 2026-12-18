const fs = require("node:fs"),
  ts = require("typescript"),
  assert = require("node:assert/strict"),
  test = require("node:test");
const file =
  require.resolve("../artifacts/dr-mahmoud/src/components/platform/EduToday.tsx");
const local = require("node:module").createRequire(file);
const React = local("react"),
  render = local("react-dom/server").renderToStaticMarkup;
const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
    jsx: ts.JsxEmit.ReactJSX,
  },
}).outputText;
for (const track of ["ar", "en"]) {
  const en = track === "en";
  const card = {
    term: en ? "Cloud computing" : "الحوسبة السحابية",
    meaning: en ? "Remote services" : "خدمات عن بعد",
    lesson: "L1",
    translation: "معنى المصطلح",
    focused: true,
  };
  for (const show of [false, true]) {
    test(
      "EduToday " +
        track +
        " " +
        (show
          ? "reveals definition and translation"
          : "hides definition and translation"),
      () => {
        const out = {};
        let i = 0;
        new Function("exports", "require", code)(out, (id) =>
          id === "react"
            ? {
                ...React,
                useState(v) {
                  i++;
                  return [
                    i === 1 ? { track, card } : i === 2 ? show : v,
                    () => {},
                  ];
                },
                useEffect() {},
              }
            : id.includes("kholasa")
              ? {}
              : local(id),
        );
        const html = render(
          React.createElement(out.EduToday, {
            track,
            name: "Test",
            today: 3,
            streak: 2,
            next: "Next",
            launch() {},
          }),
        );
        assert.ok(html.includes(card.term));
        assert.equal(html.includes(card.meaning), show);
        assert.equal(html.includes(card.translation), show);
        assert.ok(html.includes("Next"));
        assert.ok(html.includes(en ? "لغات •" : "عربي •"));
      },
    );
  }
}
