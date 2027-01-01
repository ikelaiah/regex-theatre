import { it, expect } from "vitest";
import { evaluate } from "./engine";
import { simulate } from "./trace";
import { recipes } from "./recipes";
import {
  captureTable,
  serialize,
  scanFile,
  validateFiles,
  spreadsheet,
} from "./workshop-model";
import { verifyEdit } from "./check-edit";
import { narrate } from "./director-model";

it("compares native ranges and Trace on 1080 deterministic cases", () => {
  const patterns = [
    "a",
    "a*?",
    "(?<word>\\w+)",
    "^(a|b)+$",
    "\\b\\w+\\b",
    "(?=a)",
    "(?<!b)a",
    "(a)?b\\1",
    "(a|ab)+",
    "[a-z]+",
    "a{0,2}b",
    "[^a]",
    "^.$",
    "(a*)b?",
    "(?<=a)b",
    "a(?!b)",
    "(a)?(b*)",
    "(\\w)\\1",
    "\\s+",
    ".",
  ];
  const inputs = [
    "",
    "ab",
    "baa",
    "A\nb",
    "😀aK",
    "aabb",
    "ab a",
    "aaabbb",
    "Ω\t9",
  ];
  let count = 0;
  for (const pattern of patterns)
    for (const flags of ["", "g", "gi", "gm", "gu", "y"])
      for (const text of inputs) {
        const re = new RegExp(pattern, flags + "d");
        const matches = re.global
          ? [...text.matchAll(re)]
          : [re.exec(text)].filter((m) => m !== null);
        const actual = evaluate(pattern, flags, text);
        expect(actual.hits).toEqual(
          matches.map((m) => ({ ranges: Array.from(m.indices!) })),
        );
        expect(simulate(pattern, flags, text, actual).length).toBeGreaterThan(
          0,
        );
        count++;
      }
  expect(count).toBe(1080);
});
it("checks every recipe with both examples", () => {
  expect(recipes.length).toBe(40);
  for (const r of recipes) {
    expect(
      evaluate(r.pattern, r.flags, r.yes).hits.length,
      r.title,
    ).toBeGreaterThan(0);
    expect(evaluate(r.pattern, r.flags, r.no).hits, r.title).toHaveLength(0);
    expect(r.limit && r.description && r.cost).toBeTruthy();
  }
  const port = new RegExp(recipes.find((r) => r.title === "TCP port")!.pattern);
  for (const n of [1, 59999, 60000, 64999, 65000, 65535, 65536, 70000])
    expect(port.test(String(n))).toBe(n <= 65535);
});
it("handles CRLF, offsets, empty matches and no-match records", () => {
  const text = "aa\r\nb\rca\n";
  const lines = scanFile("file", text, "a", "g", true);
  expect(lines.lines).toBe(2);
  expect(lines.matches).toBe(3);
  expect(lines.rows.map((r) => r[3])).toEqual(["0", "1", "4", "7"]);
  expect(scanFile("file", text, "a", "g", false).rows.at(-1)?.[1]).toBe("3");
  expect(scanFile("file", "🎭", "(?:)", "gu", false).matches).toBe(2);
  expect(scanFile("file", "xx", "z", "g", false).rows[0][2]).toBe("No match");
  expect(scanFile("file", "a".repeat(50100), "a", "g", false).limited).toBe(
    true,
  );
  expect(() => scanFile("file", "\0", "a", "g", false)).toThrow();
});
it("enforces all three file limits", () => {
  for (const sizes of [
    Array(11).fill(1),
    [10000001],
    [10000000, 10000000, 5000001],
  ])
    expect(() => validateFiles(sizes.map((size) => ({ size })))).toThrow();
  validateFiles([{ size: 10000000 }, { size: 10000000 }, { size: 5000000 }]);
});
it("protects spreadsheet fields while preserving nulls in JSON", () => {
  const text = "b";
  const data = captureTable(evaluate("(?<opt>a)?(a*)b", "", text), text);
  expect(data.rows[0].slice(-2)).toEqual([null, ""]);
  expect(JSON.parse(serialize(data, "JSON"))[0]["$1 · opt"]).toBeNull();
  for (const value of ["=1+1", "\t123", "  -22", "@SUM(A1)", "+1"])
    expect(spreadsheet(value)).toBe('"' + "'" + value + '"');
  expect(spreadsheet('a"b')).toBe('"a""b"');
});
it("detects capture, replacement, and test regressions", () => {
  const report = verifyEdit(
    "(a)",
    "(?:a)",
    "",
    "a",
    [{ input: "a", kind: "capture", group: "1", value: "a" }],
    "$1",
  );
  expect(report).toContain("Capture numbering");
  expect(report).toContain("Replacement output");
  expect(report).toContain("1 regressions");
});
it("explains Unicode properties and sticky global matching", () => {
  let words = "";
  evaluate(
    "\\p{Letter}+?",
    "guy",
    "雪",
    (tree) =>
      (words = narrate(tree, "guy")
        .map((x) => x.text)
        .join("")),
  );
  expect(words).toContain("Unicode property");
  expect(words).toContain("first gap");
  expect(words).toContain("trying fewer");
});
