import { it, expect } from "vitest";
import { evaluate } from "./engine";
import { diagnose, type Selection } from "./diagnose";
const check = (
  pattern: string,
  text: string,
  flags = "",
  selection?: Selection,
) => diagnose(pattern, flags, text, evaluate(pattern, flags, text), selection);
it("ranks the longest consumed prefix and points to the exact failing step", () => {
  const d = check("^\\d{4}-\\d{2}-\\d{2}$", "2026/03/15");
  expect(d.steps[d.failures[0].index]).toMatchObject({
    pos: 4,
    kind: "Mismatch",
  });
  expect(d.failures[0].reason).toContain('Expected "-" but found "/"');
});
it("ignores successful assertion internals and normal repetition stops", () => {
  const d = check("(?!z)\\d+X", "abc12Y");
  expect(d.failures[0].reason).toContain('Expected "X"');
  expect(d.steps[d.failures[0].index].origin).toBe(3);
});
it("describes failed assertions, comparisons and insufficient repetitions", () => {
  expect(check("a(?=b)", "ac").failures[0].reason).toContain(
    "lookahead failed",
  );
  expect(check("(a)\\1", "ab").failures[0].reason).toContain("does not match");
  expect(check("ID-\\d{4}", "ID-12").failures[0].reason).toContain("2 of 4");
});
it("keeps alternatives separate and explains flag-related differences", () => {
  expect(check("ab|ac", "ax").failures).toHaveLength(2);
  for (const [pattern, text, flag] of [
    ["Hello", "hello", "i"],
    ["a$", "a\nb", "m"],
    ["a.b", "a\nb", "s"],
  ]) {
    expect(check(pattern, text).failures[0].hint).toContain(flag + " flag");
  }
});
it("evaluates from the selection start in the original input", () => {
  expect(check("^cat", "cat cat", "g", [4, 7]).failures[0].reason).toContain(
    "start of",
  );
  expect(check("cat$", "cat cat", "g", [0, 3]).failures[0].reason).toContain(
    "end of",
  );
  expect(
    check("(?<=:)cat(?=!)", ":cat! :cat!", "g", [7, 10]).outcome,
  ).toContain("entire selection");
  expect(check("\\bcat", "cat xcat", "g", [5, 8]).failures[0].reason).toContain(
    "word boundary",
  );
  expect(check("cat", "cat cat", "", [4, 7]).outcome).toContain("Without g");
  expect(check("cat", "cat cat", "g", [4, 6]).outcome).toContain(
    "extends past",
  );
});
it("falls back on the existing bounded simulation limit", () => {
  expect(() => check("(a+)+$", "a".repeat(13) + "!")).toThrow(/too large/);
});
