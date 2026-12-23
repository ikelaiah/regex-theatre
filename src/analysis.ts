import { visitRegExpAST, type AST } from "@eslint-community/regexpp";
import type { Result } from "./engine";
import type { Step } from "./trace";

export type Finding = {
  start: number;
  end: number;
  title: string;
  reason: string;
  replacement?: string;
};
type Span = Pick<Finding, "start" | "end">;
function nullable(node: AST.Element): boolean {
  switch (node.type) {
    case "Assertion":
      return true;
    case "Quantifier":
      return node.min === 0 || nullable(node.element);
    case "Group":
    case "CapturingGroup":
      return node.alternatives.some((a) => a.elements.every(nullable));
    default:
      return false;
  }
}

// Structural hints only. No probing or generation of test strings.
export function inspect(tree: AST.Pattern, flags: string) {
  const findings: Finding[] = [];
  function warn(
    span: Span,
    title: string,
    reason: string,
    replacement?: string,
  ) {
    findings.push({
      start: span.start,
      end: span.end,
      title,
      reason,
      replacement,
    });
  }
  visitRegExpAST(tree, {
    onQuantifierEnter(q) {
      if (q.max !== Infinity) return;
      const body = q.element;
      const siblings = q.parent.elements;
      const i = siblings.indexOf(q);
      const next = siblings[i + 1];
      if (
        i === 0 &&
        q.parent.parent === tree &&
        !flags.includes("y") &&
        body.type === "CharacterSet" &&
        body.kind === "any" &&
        next
      ) {
        warn(
          q,
          "Unanchored wildcard",
          "A failed suffix can restart the wildcard at many positions. If the match must begin at the start, consider anchoring it.",
        );
      }
      if (
        next?.type === "Quantifier" &&
        next.max === Infinity &&
        body.raw === next.element.raw
      ) {
        const merge = q.raw === ".*" && next.raw === ".*";
        warn(
          { start: q.start, end: next.end },
          "Competing repetitions",
          "Both repetitions accept the same text. A later failure can make them retry different splits. Use one repetition when possible.",
          merge ? ".*" : undefined,
        );
      }
      if (body.type === "Backreference") {
        warn(
          q,
          "Repeated backreference",
          "Each repetition can compare a whole capture again. Check whether the capture length or repetition count can be bounded.",
        );
      }
      if (body.type !== "Group" && body.type !== "CapturingGroup") return;
      if (nullable(body))
        warn(
          q,
          "Repeated nullable group",
          "This group can match an empty string. JavaScript guards against endless empty repeats, but alternative paths may still require extra work. Require a consuming token when possible.",
        );
      const branches = body.alternatives;
      const inner = branches[0].elements[0];
      if (
        branches.length === 1 &&
        branches[0].elements.length === 1 &&
        inner?.type === "Quantifier" &&
        inner.max === Infinity
      ) {
        const collapse =
          q.min === 1 &&
          inner.min === 1 &&
          q.greedy &&
          inner.greedy &&
          ["Character", "CharacterClass", "CharacterSet"].includes(
            inner.element.type,
          );
        warn(
          q,
          "Nested repetition",
          "The inner and outer repeats can divide the same characters in many ways. If the suffix fails, retrying those divisions may cause excessive backtracking.",
          collapse ? body.raw : undefined,
        );
      }
      // Restrict prefix detection to literal alternatives. Sort to avoid pairwise scans.
      const literals = branches
        .filter(
          (b) =>
            b.elements.length &&
            b.elements.every((e) => e.type === "Character"),
        )
        .map((b) =>
          b.elements
            .map((e) => String.fromCodePoint((e as AST.Character).value))
            .join(""),
        )
        .sort();
      if (literals.some((s, i) => i > 0 && s.startsWith(literals[i - 1]))) {
        const [a, b] = literals;
        const simple =
          branches.length === 2 &&
          literals.length === 2 &&
          a.length === 1 &&
          b === a + a &&
          q.min === 1 &&
          q.greedy &&
          /^[a-zA-Z0-9]$/.test(a) &&
          (body.type === "CapturingGroup"
            ? !body.references.length
            : !body.modifiers);
        const opening = body.raw.slice(0, branches[0].start - body.start);
        warn(
          q,
          "Overlapping alternatives",
          "One branch starts with another branch. Under repetition, a failing suffix may cause retries of earlier choices. Try factoring the shared prefix." +
            (simple && body.type === "CapturingGroup"
              ? " This rewrite can change the captured text. Check any replacements and callers."
              : ""),
          simple ? opening + a + "+)" : undefined,
        );
      }
    },
  });
  return findings;
}

export function summarize(steps: Step[]) {
  const spots = new Map<string, Span & { count: number; index: number }>();
  let retries = 0;
  steps.forEach(({ kind, start, end }, index) => {
    if (kind !== "Backtrack") return;
    retries++;
    const key = start + "-" + end;
    const spot = spots.get(key) ?? { start, end, count: 0, index };
    spot.count++;
    spots.set(key, spot);
  });
  return {
    total: steps.length,
    retries,
    spots: [...spots.values()].sort((a, b) => b.count - a.count),
  };
}

export function compareResults(a: Result, b: Result) {
  if (a.limited || b.limited)
    return "Incomplete results. Narrow the input to compare all matches.";
  const same = (x: unknown, y: unknown) =>
    JSON.stringify(x) === JSON.stringify(y);
  if (
    !same(
      a.hits.map((h) => h.ranges[0]),
      b.hits.map((h) => h.ranges[0]),
    )
  )
    return "Match text or positions differ on this input.";
  if (!same(a.names, b.names) || !same(a.hits, b.hits))
    return "Match positions agree, but captures differ on this input.";
  if (!a.hits.length)
    return "Neither pattern matched. Try an input that matches to check captures.";
  return "Match text, positions and captures agree on this input only.";
}
