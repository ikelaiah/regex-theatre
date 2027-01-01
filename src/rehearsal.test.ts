import { it, expect } from "vitest";
import { coverage, debugReplacement, investigate } from "./rehearsal-model";
import { runSuite, readSuite, type Suite } from "./workbench";
import { generate, lint, type Hint } from "./coach-engine";
import { evaluate } from "./engine";
import { snippet } from "./export-code";
import { verifyEdit } from "./check-edit";
function suite(pattern: string, ...inputs: string[]): Suite {
  return {
    version: 1,
    pattern,
    flags: "g",
    cases: inputs.map((input) => ({
      kind: "match",
      group: "",
      value: "",
      input,
    })),
  };
}
it("collects successful paths after backtracking and records zero and multiple repetitions", () => {
  const { rows, skipped } = coverage(suite("^(a|ab)c*$", "ab", "abcc", "ad"));
  expect(skipped).toEqual([]);
  expect(rows[0].attempts).toEqual([1, 2, 3]);
  expect(rows[0].cases).toEqual([]);
  expect(rows[1].cases).toEqual([1, 2]);
  expect(rows[2].counts).toEqual([0, 2]);
});
it("tracks nested choices, positive assertions, skipped traces and global matches", () => {
  const c = coverage(suite("(?=(a|b))(?:a|b)+?", "ab", "a".repeat(4097)));
  expect(c.skipped).toHaveLength(1);
  expect(c.rows.every((p) => p.cases.join() === "1")).toBe(true);
  expect(c.rows.find((p) => p.repeat)!.counts).toEqual([1]);
});
it("generates targeted boundaries without changing sibling repetitions", () => {
  const inputs = generate("^A{2}-[0-9]{2,4}$", "g", "").map((c) => c.input);
  for (const input of [
    "AA-1",
    "AA-11111",
    "AA-１１",
    "AA11",
    "AA--11",
    "AA-11\u200b",
    "AA-11\n",
    "aa-11",
    " \t",
  ])
    expect(inputs).toContain(input);
  expect(
    generate("(a|b|c|d|e|f|g|h)", "", "", "15-16").some((r) => r.input === "h"),
  ).toBe(true);
});
it("checks reviewed refactors against native captures, preserving lazy bounds and lexical separators", () => {
  for (const pattern of [
    "[0-9]{1,}?",
    "a{0,1}",
    "(?:word)",
    "cat|car",
    "(?:cat|car)+",
  ]) {
    let hints: Hint[] = [];
    evaluate(pattern, "gi", "", (tree) => (hints = lint(tree, "gi", [])));
    expect(hints.length).toBeGreaterThan(0);
    for (const h of hints) {
      expect(h.rule).toBe(true);
      const b =
        pattern.slice(0, h.start) + h.replacement + pattern.slice(h.end);
      for (const t of ["", "CARcat", "word", "12", "Aa", "４"])
        expect(evaluate(b, "gi", t).hits).toEqual(
          evaluate(pattern, "gi", t).hits,
        );
    }
  }
  for (const p of ["(?:ab)+", "\\x(?:ab)", "(?<id>ab)"])
    evaluate(p, "", "", (tree) =>
      expect(lint(tree, "", []).some((h) => h.rule)).toBe(false),
    );
});
it("follows actual substitutions, including unmatched groups and two-digit fallbacks", () => {
  const t = "$12:$<a>:$<missing>:$$:$&:$99:$'",
    $ = debugReplacement("(?<a>a)?b", "g", "b ab", t);
  expect($.output).toBe("b ab".replace(/(?<a>a)?b/g, t));
  expect($.steps[0].meaning).toMatch(/Unmatched/);
  expect($.steps.some((x) => x.meaning === "Missing named capture")).toBe(true);
  expect(
    $.steps.find((x) => x.match === 2 && x.token === "$1")?.source,
  ).toEqual([2, 3]);
  expect($.steps.every((x) => x.value === $.output.slice(...x.output))).toBe(
    true,
  );
  expect(debugReplacement("a", "g", "aa", "").steps).toHaveLength(2);
});
it("round trips per-case replacements, exports tests, reports impact and handles limits", () => {
  const s = suite("(a)", "aa");
  s.cases[0] = {
    ...s.cases[0],
    kind: "replace",
    template: "$1!",
    value: "a!a!",
  };
  expect(readSuite(JSON.stringify(s))).toEqual(s);
  expect(runSuite(s.pattern, s.flags, s.cases)[0].pass).toBe(true);
  expect(snippet(s, "", "", "Unit tests", false)).toContain(
    'input.replace(pattern, "$1!")',
  );
  expect(verifyEdit("(a)", "a", "g", "", s.cases, "")).toContain(
    "1 regressions",
  );
  s.cases[0].input = "a".repeat(501);
  expect(runSuite(s.pattern, s.flags, s.cases)[0].pass).toBeNull();
  delete s.cases[0].template;
  expect(() => readSuite(JSON.stringify(s))).toThrow();
});
it("keeps sensitive inputs and captures in the optional section", () => {
  const r = investigate({
    ...suite("(.+)", "privateCASE"),
    text: "privateDATA",
    template: "secret",
    other: "z",
    otherFlags: "g",
  });
  for (const [k, v] of Object.entries(r.sections))
    if (!k.startsWith("Private"))
      expect(v).not.toMatch(/privateCASE|privateDATA|secret/);
  expect(r.sections["Private inputs and values"]).toContain("privateDATA");
});
