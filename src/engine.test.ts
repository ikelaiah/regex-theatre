import { expect, it } from "vitest";
import { evaluate } from "./engine";
it("maps named and optional captures to original offsets", () => {
  const r = evaluate("(?<word>a)(b)?", "gi", "A ab");
  expect(r.names).toEqual(["word", ""]);
  expect(r.hits.map((h) => h.ranges)).toEqual([
    [[0, 1], [0, 1], undefined],
    [
      [2, 4],
      [2, 3],
      [3, 4],
    ],
  ]);
});
it("handles non-global, sticky and no-match cases", () => {
  expect(evaluate("a", "", "aaa").hits).toHaveLength(1);
  expect(evaluate("a", "gy", " a").hits).toHaveLength(0);
});
it("advances over Unicode code points for empty matches", () => {
  expect(evaluate("(?:)", "gu", "😀").hits.map((h) => h.ranges[0])).toEqual([
    [0, 0],
    [2, 2],
  ]);
});
it("limits large outputs", () => {
  const r = evaluate("a", "g", "a".repeat(501));
  expect(r.limited).toBe(true);
  expect(r.hits).toHaveLength(500);
});
it("explains lookarounds, lazy repetition and alternation", () => {
  const pattern = "(?=a)(a+?|b)";
  const { tokens } = evaluate(pattern, "", "aaaa");
  expect(tokens.map((t) => pattern.slice(t.start, t.end))).toEqual([
    "(?=a)",
    "a",
    "(a+?|b)",
    "a",
    "+?",
    "|",
    "b",
  ]);
  expect(tokens[4].label).toContain("lazy");
});
it("reports invalid patterns", () =>
  expect(() => evaluate("[", "g", "")).toThrow());
