import { RegExpParser } from "@eslint-community/regexpp";
import { it, expect } from "vitest";
import { railroad } from "./rail-model";
const model = (raw: string) => railroad(new RegExpParser().parsePattern(raw));
it("preserves branches, source offsets and repetition priority", () => {
  expect(model("(cat|dog)s??").root).toMatchObject({
    kind: "sequence",
    parts: [
      {
        kind: "group",
        label: "Group 1",
        body: {
          kind: "choice",
          parts: [
            { start: 1, end: 4 },
            { start: 5, end: 8 },
          ],
        },
      },
      { kind: "repeat", min: 0, max: 1, greedy: false, start: 10, end: 12 },
    ],
  });
});
it("distinguishes zero-width checks and named references", () => {
  expect(model("(?<x>a)(?<=a)\\k<x>").root).toMatchObject({
    parts: [
      { label: "Group 1 · x" },
      { assertion: true, label: "← Positive lookbehind" },
      { tone: "ref", label: "↗ x" },
    ],
  });
});
it("retains empty paths and limits overly large diagrams", () => {
  expect(model("a|").root).toMatchObject({
    parts: [{ end: 1 }, { parts: [] }],
  });
  expect(model("a".repeat(500)).error).toContain("too large");
});
