import { it, expect } from "vitest";
import { inspect, summarize, compareResults } from "./analysis";
import { evaluate } from "./engine";
import { simulate } from "./trace";
function warnings(pattern: string) {
  let titles: string[] = [];
  evaluate(pattern, "", "", (tree) => {
    titles = inspect(tree, "").map((f) => f.title);
  });
  return titles;
}
it("recognizes the six warning types", () => {
  expect(warnings("(a+)+$")).toContain("Nested repetition");
  expect(warnings("(aa|a)+$")).toContain("Overlapping alternatives");
  expect(warnings(".*.*end")).toContain("Competing repetitions");
  expect(warnings("(\\w*\\s*)+")).toContain("Repeated nullable group");
  expect(warnings(".*foo")).toContain("Unanchored wildcard");
  expect(warnings("(.+)\\1+")).toContain("Repeated backreference");
  for (const pattern of ["^.*foo", "(ab|ac)+", "a+b+", "^(ab)+$"])
    expect(warnings(pattern)).toEqual([]);
});
it("points hotspots to actual backtracking events", () => {
  const source = "(a+)+$",
    text = "aaaaa!";
  const trace = simulate(source, "", text, evaluate(source, "", text));
  const stats = summarize(trace);
  expect(stats.spots.length).toBe(2);
  expect(stats.retries).toBe(stats.spots.reduce((n, s) => n + s.count, 0));
  for (const spot of stats.spots)
    expect(trace[spot.index]).toMatchObject({
      kind: "Backtrack",
      start: spot.start,
      end: spot.end,
    });
});
it("reports a step limit separately from a verified trace", () => {
  const source = "(a+)+$",
    text = "a".repeat(13) + "!";
  let total = 0;
  expect(() =>
    simulate(
      source,
      "",
      text,
      evaluate(source, "", text),
      (steps) => (total = summarize(steps).total),
    ),
  ).toThrow();
  expect(total).toBe(4000);
});
it("compares ranges, captures and incomplete results", () => {
  const run = (p: string) => evaluate(p, "", "aaaa");
  expect(compareResults(run("(a|aa)+$"), run("(a+)$"))).toContain(
    "captures differ",
  );
  expect(compareResults(run("(a+)+$"), run("(a+)$"))).toContain("agree");
  expect(compareResults(run("aa"), run("aaa"))).toContain("positions differ");
  expect(compareResults({ ...run("a"), limited: true }, run("a"))).toContain(
    "Incomplete",
  );
});
