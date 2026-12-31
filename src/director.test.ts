import { it, expect } from "vitest";
import { narrate, diff, character, type Phrase } from "./director-model";
import { challenges } from "./lessons";
import { evaluate } from "./engine";
import { runSuite } from "./workbench";
function explain(pattern: string, flags = "") {
  let phrases: Phrase[] = [];
  evaluate(pattern, flags, "", (tree) => (phrases = narrate(tree, flags)));
  return phrases;
}
it("keeps capture sentences linked to their exact source", () => {
  const p = "^(?<prefix>[A-Z]{2,4})-(?<id>\\d{4})$";
  const phrases = explain(p);
  expect(phrases.map((x) => x.text).join("")).toContain(
    "Match 2 to 4 uppercase ASCII letters and save the text as prefix.",
  );
  expect(phrases[3].text).toContain("4 ASCII digits");
  expect(p.slice(phrases[3].start, phrases[3].end)).toBe("(?<id>\\d{4})");
  expect(
    explain(p, "im")
      .map((x) => x.text)
      .join(""),
  ).not.toContain("entire input");
  expect(
    explain("(?<=(a|b))\\1", "ig")
      .map((x) => x.text)
      .join(""),
  ).toContain("capture 1");
});
it("distinguishes literals, assertions, repetitions and Unicode", () => {
  const value = explain("^(?!(?:a|b)).+?$", "ms")
    .map((x) => x.text)
    .join("");
  for (const expected of [
    "line boundaries",
    "not match",
    "alternatives",
    "trying fewer first",
  ])
    expect(value).toContain(expected);
  expect(explain("\\^abc\\$")[0].text).toContain("^abc$");
});
it("reconstructs both patterns including emoji and long fallback diffs", () => {
  for (const [a, b] of [
    ["a(b|c)x", "z(b|d)y"],
    ["x", "x"],
    ["😀", "😄"],
    ["", "abc"],
    ["a".repeat(4096), "b".repeat(4096)],
  ]) {
    const parts = diff(a, b);
    expect(
      parts
        .filter((x) => x.kind !== "add")
        .map((x) => x.text)
        .join(""),
    ).toBe(a);
    expect(
      parts
        .filter((x) => x.kind !== "remove")
        .map((x) => x.text)
        .join(""),
    ).toBe(b);
  }
});
it("identifies invisible and supplementary code points", () => {
  for (const c of [" ", "\t", "\n", "\r", "\u00a0", "\u200b", "\ufeff"])
    expect(character(c).symbol).not.toBe(c);
  expect(character("😀").code).toBe("U+1F600");
  expect(character("\r").escape).toBe("\\r");
});
it("checks all practice solutions with the native engine", () => {
  for (const c of challenges) {
    expect(
      runSuite(c.solution, c.flags, c.cases).every((o) => o.pass),
      c.title,
    ).toBe(true);
  }
});
