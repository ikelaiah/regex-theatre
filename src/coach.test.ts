import { it, expect } from "vitest";
import { generate, lint, type Hint } from "./coach-engine";
import { inspect } from "./analysis";
import { evaluate } from "./engine";
import { library, insertion } from "./library";
import { snippet, tasks } from "./export-code";
import type { Suite } from "./workbench";

function review(pattern: string, flags = "") {
  let result: Hint[] = [];
  evaluate(
    pattern,
    flags,
    "",
    (tree) => (result = lint(tree, flags, inspect(tree, flags))),
  );
  return result;
}
it("locates punctuation, repeated characters and alternatives by source range", () => {
  expect(review("^[A-z]")[0]).toMatchObject({
    start: 2,
    end: 5,
    replacement: "A-Za-z",
  });
  expect(review("[abcabc]")[0]).toMatchObject({
    start: 4,
    end: 5,
    replacement: "",
  });
  expect(review("^foo|bar$")[0].replacement).toBe("^(?:foo|bar)$");
  expect(review("^foo$|^bar$")).toEqual([]);
  expect(review("a{1}")[0].replacement).toBe("a");
  expect(review("[a-zA-Z0-9_]", "iu")[0].replacement).toBe("\\w");
  expect(review("(a+)+$")[0].level).toBe("Warning");
});
it("preserves referenced and named groups", () => {
  expect(review("(a)(b)\\2")).toEqual([]);
  expect(review("(?<foo>bar)")).toEqual([]);
  expect(review("(abc)")[0].replacement).toBe("(?:abc)");
});
it("samples fixed length boundaries and resets global matching per input", () => {
  const pattern = "^ORD-(?<id>\\d{4})$";
  const rows = generate(pattern, "g", "");
  expect(generate(pattern, "g", "")).toEqual(rows);
  expect(rows.some((r) => r.matched)).toBe(true);
  for (const size of [3, 4, 5])
    expect(
      rows.some((r) => new RegExp("^ORD-\\d{" + size + "}$").test(r.input)),
    ).toBe(true);
  expect(
    rows.every((r) => new RegExp(pattern, "g").test(r.input) === r.matched),
  ).toBe(true);
  expect(rows.length).toBeLessThanOrEqual(32);
});
it("handles references, Unicode, invalid patterns and large bounds", () => {
  expect(generate("(?<=pre)word(?=!)", "", "").some((r) => r.matched)).toBe(
    true,
  );
  expect(
    generate("^(A|B)\\1$", "y", "").some((r) => r.input === "BB" && r.matched),
  ).toBe(true);
  expect(generate("\\p{Letter}", "u", "").some((r) => r.matched)).toBe(true);
  expect(
    generate("a{9999999}", "", "").every((r) => r.input.length <= 256),
  ).toBe(true);
  expect(() => generate("[", "", "")).toThrow();
});
it("validates every reference entry with JavaScript", () => {
  for (const [, , label, source, yes, no, , flags] of library) {
    const re = new RegExp(source, flags);
    expect(re.test(yes), label).toBe(true);
    expect(re.test(no), label).toBe(false);
  }
  expect(insertion(["Quantifiers", "+"], "ab")).toBe("(?:ab)+");
  expect(insertion(["Groups", "(…)"], "$&")).toBe("($&)");
});
const suite: Suite = {
  version: 1,
  pattern: "(?<id>a)",
  flags: "g",
  cases: [{ input: "a", kind: "capture", value: "a", group: "id" }],
};
it("quotes inputs and replacements and exports named assertions", () => {
  for (const task of tasks) {
    const code = snippet(suite, '"/</script>\n', "</script>", task, true);
    expect(code).not.toContain("</script>");
    expect(code).toContain("input: string");
  }
  expect(snippet(suite, "", "", "Unit tests", false)).toContain(
    'match?.groups?.["id"]',
  );
  expect(snippet({ ...suite, flags: "" }, "", "", "Find all", false)).toContain(
    '"g"',
  );
});
it("avoids fusing escapes with adjacent tokens when simplifying repetitions", () => {
  for (const pattern of [
    String.raw`(a)\1{1}2`,
    String.raw`\x4{1}1`,
    String.raw`\0{1}7`,
  ]) {
    expect(
      review(pattern).some((h) => h.title === "Redundant repetition"),
    ).toBe(false);
  }
  expect(review(String.raw`(a|aa)+\1`)[0].replacement).toBeUndefined();
  expect(review("[^A-z]")[0].reason).toContain("excludes");
  expect(review(String.raw`\[A-z\]`)).toEqual([]);
});
it("checks simplifications against native matching across flags and Unicode folds", () => {
  for (const source of [
    "[a-zA-Z0-9_]",
    "[abcabc]",
    "[^aa]",
    "a{1}",
    "[0-9]{1}x",
  ]) {
    for (const flags of ["", "i", "u", "iu", "g", "y"]) {
      const hint = review(source, flags)[0];
      const proposed =
        source.slice(0, hint.start) + hint.replacement + source.slice(hint.end);
      for (const text of [
        "",
        "a",
        "B",
        "_",
        "9x",
        "K",
        "ſ",
        "İ",
        "é",
        "🙂",
        "!a",
      ]) {
        expect(new RegExp(proposed, flags).exec(text)).toEqual(
          new RegExp(source, flags).exec(text),
        );
      }
    }
  }
});
