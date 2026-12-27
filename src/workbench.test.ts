import { it, expect } from "vitest";
import {
  compareInput,
  differences,
  readSuite,
  replaceText,
  substitutionAdvice,
  runSuite,
  type Case,
} from "./workbench";

const row: Case = { input: "a1 a2", kind: "match", group: "", value: "" };
it("checks match, absence, first exact match, count and named or numbered captures", () => {
  const cases: Case[] = [
    row,
    { ...row, input: "none", kind: "none" },
    { ...row, kind: "exact", value: "a1" },
    { ...row, kind: "count", value: "2" },
    { ...row, kind: "capture", value: "1", group: "n" },
    { ...row, kind: "capture", value: "1", group: "1" },
  ];
  expect(runSuite("a(?<n>[0-9])", "g", cases).map((o) => o.pass)).toEqual(
    Array(6).fill(true),
  );
  expect(runSuite("a(?<n>[0-9])", "", cases)[3].pass).toBe(false);
});
it("distinguishes absent captures, empty matches and limited counts", () => {
  const empty: Case = { ...row, input: "", kind: "capture", group: "1" };
  expect(runSuite("(x)?", "", [empty])[0].pass).toBe(false);
  expect(runSuite("(x*)", "", [empty])[0].pass).toBe(true);
  expect(
    runSuite("(?:)", "gu", [
      { ...row, input: "😀", kind: "count", value: "2" },
    ])[0].pass,
  ).toBe(true);
  expect(
    runSuite(".", "g", [
      { ...row, input: "x".repeat(501), kind: "count", value: "500" },
    ])[0].pass,
  ).toBeNull();
});
it("rejects invalid imports and strips unrelated properties", () => {
  const raw = {
    version: 1,
    pattern: "a",
    flags: "g",
    cases: [row],
    other: "extra",
  };
  expect(readSuite(JSON.stringify(raw))).not.toHaveProperty("other");
  for (const bad of [
    { flags: "gg" },
    { flags: "uv" },
    { pattern: "x\ny" },
    { cases: [{ ...row, kind: "constructor" }] },
    { cases: Array(101).fill(row) },
    { cases: [null] },
    { version: 2 },
  ])
    expect(() => readSuite(JSON.stringify({ ...raw, ...bad }))).toThrow();
});
it("agrees with native substitutions and handles literal dollars and missing groups", () => {
  for (const source of ["(a)(b)?", "(?<x>a)(?<y>b)?", "a", "(?=a)"]) {
    const text = "ab-a";
    for (const template of [
      "$$ $1 $02 $12 $00 $99 $& $` $'",
      "$<x>/$<y>:$<missing>",
      "$<unknown$&>",
      "<b>$&</b>",
      "",
    ]) {
      expect(replaceText(source, "g", text, template).output).toBe(
        text.replace(new RegExp(source, "g"), template),
      );
    }
  }
});
it("marks inserted spans, even for deletions and zero-width matches", () => {
  expect(replaceText("a", "g", "a-a", "book")).toEqual({
    output: "book-book",
    edits: [
      [0, 4],
      [5, 9],
    ],
  });
  expect(replaceText("a", "", "a-a", "")).toEqual({
    output: "-a",
    edits: [[0, 0]],
  });
  expect(replaceText("(?=a)", "g", "aa", "!").edits).toEqual([
    [0, 1],
    [2, 3],
  ]);
});
it("limits expansions before constructing large output", () => {
  expect(() => replaceText("x", "g", "x".repeat(501), "")).toThrow(
    /many matches/,
  );
  expect(() => replaceText("x", "g", "x".repeat(500), "$'".repeat(4))).toThrow(
    /250,000/,
  );
});
it("compares match positions, capture names and simulation counts", () => {
  const a = compareInput("(?<n>a)", "g", "aba");
  const b = compareInput("(a)", "", "aba");
  const c = compareInput("(a)", "g", "aba");
  expect(a.stats?.total).toBeGreaterThan(0);
  expect(differences(a.result, b.result, "aba").lines).toContainEqual([
    "Match 2",
    '"a" [2–3]',
    "Absent",
  ]);
  expect(differences(a.result, c.result, "aba").report).toContain(
    "captures differ",
  );
});

it("validates complete draft fields and preserves unfinished patterns", () => {
  const draft = {
    version: 1,
    pattern: "(",
    flags: "gi",
    cases: [row],
    subject: "a\r\nb",
    replacement: "$1\r\n",
    comparison: { pattern: "[", flags: "g" },
  };
  expect(readSuite(JSON.stringify(draft))).toEqual({
    ...draft,
    subject: "a\nb",
    replacement: "$1\n",
  });
  for (const bad of [
    { subject: "s".repeat(100001) },
    { replacement: "$".repeat(4097) },
    { comparison: null },
    { comparison: { flags: "ggggggggg", pattern: "x" } },
    { comparison: { flags: "u\nv", pattern: "x" } },
    { comparison: { flags: "g", pattern: "x\ny" } },
    { comparison: { flags: "g", pattern: "x".repeat(4097) } },
    { subject: undefined },
    { comparison: { pattern: "x", flags: 1 } },
    { replacement: undefined },
  ])
    expect(() => readSuite(JSON.stringify({ ...draft, ...bad }))).toThrow();
});
it("accepts drafts at editor limits and strips unrelated nested data", () => {
  const draft = {
    version: 1,
    pattern: "a".repeat(4096),
    flags: "",
    cases: [row],
    subject: "🦊".repeat(50000),
    replacement: "a".repeat(4096),
    comparison: { pattern: "", flags: "", extra: "ignore" },
  };
  const restored = readSuite(JSON.stringify(draft));
  expect(restored).toMatchObject({
    subject: draft.subject,
    comparison: { pattern: "", flags: "" },
  });
  expect(restored).not.toHaveProperty("comparison.extra");
});
it("explains missing and partial capture substitutions without flagging escaped dollars", () => {
  expect(substitutionAdvice("$$1 $& $01", [""])).toBe("");
  expect(substitutionAdvice("$12", [""])).toContain("literal 2");
  expect(substitutionAdvice("$<x>", [""])).toContain("literal");
  expect(substitutionAdvice("$<x>", ["n"])).toContain("empty text");
  expect(substitutionAdvice("$<x>", ["x"])).toBe("");
});
