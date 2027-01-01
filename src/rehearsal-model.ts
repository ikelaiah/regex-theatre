import { visitRegExpAST, type AST } from "@eslint-community/regexpp";
import { evaluate } from "./engine";
import { simulate } from "./trace";
import { inspect, compareResults, summarize } from "./analysis";
import { lint } from "./coach-engine";
import { railroad, type Diagram } from "./rail-model";
import { narrate } from "./director-model";
import {
  runSuite,
  replaceText,
  type Suite,
  type Substitution,
} from "./workbench";

export type Point = {
  start: number;
  end: number;
  label: string;
  repeat: boolean;
  cases: number[];
  attempts: number[];
  counts: number[];
};
export function coverage({ pattern, flags, cases }: Suite) {
  const points = new Map<string, Point>();
  let diagram: Diagram = {};
  function point(start: number, end: number, label: string, repeat = false) {
    points.set(start + "-" + end, {
      start,
      end,
      label,
      repeat,
      cases: [],
      attempts: [],
      counts: [],
    });
  }
  evaluate(pattern, flags, "", (tree) => {
    diagram = railroad(tree);
    visitRegExpAST(tree, {
      onAlternativeEnter(n) {
        if ((n.parent.alternatives?.length ?? 0) > 1)
          point(n.start, n.end, n.raw || "Empty alternative");
      },
      onQuantifierEnter(n) {
        point(n.element.end, n.end, n.raw, true);
      },
    });
  });
  const skipped: string[] = [];
  for (const [i, row] of cases.entries()) {
    const observed = new Map<string, Set<number>>();
    try {
      const result = evaluate(pattern, flags, row.input);
      simulate(pattern, flags, row.input, result, undefined, 0, (id, count) => {
        if (!observed.has(id)) observed.set(id, new Set());
        if (count !== undefined) observed.get(id)!.add(count);
      });
    } catch (e) {
      skipped.push("Case " + (i + 1) + " · " + (e as Error).message);
      continue;
    }
    for (const [id, counts] of observed) {
      const p = points.get(id);
      if (!p) continue;
      if (!counts.size) {
        p.attempts.push(i + 1);
        continue;
      }
      p.cases.push(i + 1);
      if (p.repeat)
        for (const n of counts) if (!p.counts.includes(n)) p.counts.push(n);
    }
  }
  const rows = [...points.values()];
  for (const row of rows) row.counts.sort((a, b) => a - b);
  return { rows, diagram, skipped, total: cases.length };
}
export type Coverage = ReturnType<typeof coverage>;
export function describePoint(p: Point, incomplete: boolean) {
  const state = p.cases.length
    ? "Matched in " + p.cases.join(", ")
    : incomplete
      ? "Unknown"
      : p.attempts.length
        ? "Attempted only"
        : "Unreached";
  return (
    state +
    (p.counts.length ? " · repetitions " + p.counts.join(", ") : "") +
    (p.attempts.length
      ? " · tried without a match in " + p.attempts.join(", ")
      : "")
  );
}
export function debugReplacement(
  pattern: string,
  flags: string,
  text: string,
  template: string,
) {
  const steps: Substitution[] = [];
  const preview = replaceText(pattern, flags, text, template, steps);
  const originals = evaluate(pattern, flags, text).hits.map((h) =>
    text.slice(...h.ranges[0]!),
  );
  return {
    ...preview,
    originals,
    steps: steps.slice(0, 1000),
    limited: steps.length > 1000,
  };
}
export type Request = Suite & {
  text: string;
  other: string;
  otherFlags: string;
  template: string;
};
export function investigate(req: Request) {
  const { pattern, flags, text, cases, other, otherFlags } = req;
  let explanation = "",
    advice = "";
  const result = evaluate(pattern, flags, text, (tree: AST.Pattern) => {
    explanation = narrate(tree, flags)
      .map((x) => x.text)
      .join("\n");
    advice =
      lint(tree, flags, inspect(tree, flags))
        .map(
          (h) =>
            h.level +
            " · " +
            h.title +
            " (" +
            h.start +
            "–" +
            h.end +
            ")\n" +
            h.reason,
        )
        .join("\n") || "No findings under the current rules.";
  });
  let performance = "Trace unavailable for this input.";
  try {
    const { total, retries } = summarize(
      simulate(pattern, flags, text, result),
    );
    performance = total + " simulated steps · " + retries + " backtracks";
  } catch (error) {
    performance += " " + (error as Error).message;
  }
  const tests = runSuite(pattern, flags, cases);
  let comparison = "No comparison selected.";
  if (other)
    try {
      const changed = runSuite(other, otherFlags, cases);
      const outcomes = tests.flatMap((t, i) =>
        t.pass === changed[i].pass
          ? []
          : [
              "Case " +
                (i + 1) +
                " · " +
                (t.pass === null || changed[i].pass === null
                  ? "Incomplete comparison"
                  : t.pass
                    ? "Regression"
                    : "Fixed"),
            ],
      );
      comparison =
        "/" +
        other +
        "/" +
        otherFlags +
        "\n" +
        compareResults(result, evaluate(other, otherFlags, text)) +
        (cases.length
          ? "\n" + (outcomes.join("\n") || "Suite outcomes unchanged.")
          : "");
    } catch {
      comparison = "Unable to run Pattern B.";
    }
  const status = tests.map(
    (t, i) =>
      "Case " +
      (i + 1) +
      " · " +
      cases[i].kind +
      " · " +
      (t.pass === null ? "Incomplete" : t.pass ? "Pass" : "Fail"),
  );
  const summary =
    result.hits.length +
    (result.limited ? "+ (incomplete)" : "") +
    " matches · " +
    result.names.length +
    " capture groups";
  const values: string[] = [];
  let size = 0;
  outer: for (const [i, h] of result.hits.entries()) {
    for (const [j, r] of h.ranges.entries()) {
      const value =
        i +
        1 +
        " · " +
        (j ? "$" + j : "Match") +
        " " +
        (r ? JSON.stringify(text.slice(...r)) : "unmatched");
      size += value.length;
      if (size > 180000) {
        values.push("Values truncated.");
        break outer;
      }
      values.push(value);
    }
  }
  const checks = coverage(req);
  const detail = checks.rows.map(
    (p) => p.label + " · " + describePoint(p, !!checks.skipped.length),
  );
  return {
    diagram: checks.diagram,
    sections: {
      Expression: "/" + pattern + "/" + flags,
      "Plain English": explanation,
      "Railroad diagram": "",
      "Matches and captures": summary,
      Linter: advice,
      Performance: performance,
      "Test results": status.join("\n") || "No test cases.",
      Coverage: cases.length
        ? [...checks.skipped, ...detail].join("\n") ||
          "No branches or quantifiers."
        : "No test cases.",
      Comparison: comparison,
      "Private inputs and values": [
        "Test string",
        text,
        ...values,
        ...cases.map((c, i) => "Case " + (i + 1) + " " + JSON.stringify(c)),
      ].join("\n"),
    },
  };
}
export type Report = ReturnType<typeof investigate>;
