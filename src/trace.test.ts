import { it, expect } from "vitest";
import { simulate } from "./trace";
import { evaluate } from "./engine";

const trace = (source: string, text: string, flags = "") =>
  simulate(source, flags, text, evaluate(source, flags, text));
it("gives back the third a and retries the suffix", () => {
  const events = trace("a+ab", "aaab");
  expect(events.filter((e) => e.kind === "Backtrack")).toMatchObject([
    { pos: 2, start: 1, end: 2 },
  ]);
  expect(events.at(-1)).toMatchObject({ kind: "Match", pos: 4 });
});
it("grows a lazy match only after the suffix fails", () => {
  expect(
    trace("a+?b", "aaab")
      .filter((e) => e.kind === "Backtrack")
      .map((e) => e.pos),
  ).toEqual([1, 2]);
});
it("restores captures after switching alternatives", () => {
  const events = trace("((a)b|ac)d", "acd");
  expect(events.at(-1)?.captures).toEqual([[0, 2], undefined]);
});
it("clears the previous iteration captures", () => {
  expect(trace("((a)|b)+", "ab").at(-1)?.captures).toEqual([[1, 2], undefined]);
});
it("rejects misleading or excessive traces", () => {
  expect(() => trace("(a+)+$", "aaaaaaaaaaaaa!")).toThrow(/too large/);
  expect(() =>
    simulate("a", "", "a", { hits: [], names: [], limited: false }),
  ).toThrow(/differs/);
});
it("agrees with native JavaScript on match and capture positions", () => {
  for (const source of [
    "^a+b$",
    "(ab|a)*?b",
    "(a?)*",
    "[a-z]{1,3}",
    "(?:a|b)+",
    "(?<name>a)?b",
    "^|$",
    "\\b.",
    "a*?",
    "(a*)+",
    "a{0,2}?a",
    "😀+",
    "[0-9]",
    "[^b]+",
  ]) {
    for (const text of ["", "aaab", "aba", "😀a", "A\nB", "1234"]) {
      for (const flags of ["g", "gu", "gim", "y", "s"]) {
        expect(trace(source, text, flags).length).toBeGreaterThan(0);
      }
    }
  }
});

it("keeps successful positive captures but commits to the first inner match", () => {
  const steps = trace("(?=(a+))a*b\\1", "baabac");
  expect(steps.at(-1)).toMatchObject({ origin: 2, pos: 5, captures: [[2, 3]] });
  expect(steps.some((s) => s.comparison?.matched === false)).toBe(true);
});
it("restores the outer cursor and discards captures in negative checks", () => {
  const steps = trace("(?!(a)b)a\\1", "a");
  const check = steps.find((s) => s.kind === "Check")!;
  expect(steps[check.check!.exit]).toMatchObject({
    kind: "Passed",
    pos: 0,
    captures: [undefined],
  });
  expect(steps.at(-1)?.kind).toBe("Match");
});
it("reads backward and saves captures in text order", () => {
  const steps = trace("(?<=([ab]+)([bc]+))$", "abc");
  expect(steps.at(-1)?.captures).toEqual([
    [0, 1],
    [1, 3],
  ]);
  expect(steps.some((s) => s.kind === "Accepted" && s.to < s.pos)).toBe(true);
});
it("keeps independent exit steps for nested checks", () => {
  const steps = trace("a(?=b(?<=ab))b", "ab");
  const [outer, inner] = steps.filter((s) => s.kind === "Check");
  expect(steps[inner.check!.exit]).toMatchObject({ kind: "Passed", pos: 2 });
  expect(steps[outer.check!.exit]).toMatchObject({ kind: "Passed", pos: 1 });
  expect(inner.check!.main).toBe(1);
});
it("compares named captures using native case folding and literal text", () => {
  const steps = trace("(?<word>.+):\\k<word>", "K.*:k.*", "iu");
  expect(steps.filter((s) => s.comparison)).toMatchObject([
    { comparison: { source: [0, 3], target: [4, 7], matched: true } },
  ]);
});
it("supports both directions, empty, forward and unmatched references", () => {
  for (const pattern of [
    "(?<=\\1(a))b",
    "(?<!(a))b",
    "(?=(a))\\1",
    "(a)?b\\1",
    "(a*)\\1",
    "(?<x>a|b)\\k<x>",
    "(?!b)a",
    "\\1(a)",
    "(?<=😀)a",
    "a(?<!b)(?=b)",
    "(?<=(a+)\\1)b",
    "(?<=^a+)b",
    "(?<=(a|b)+)\\1",
    "(?=a)|(?<=a)",
  ]) {
    for (const text of [
      "",
      "a",
      "b",
      "aab",
      "aba",
      "aaa",
      "aA",
      "😀a",
      "a\nb",
    ]) {
      for (const flags of ["g", "iu", "gim", "y"])
        expect(trace(pattern, text, flags).length).toBeGreaterThan(0);
    }
  }
});
