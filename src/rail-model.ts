import type { AST } from "@eslint-community/regexpp";

export type Range = { start: number; end: number };
export type Rail = Range &
  (
    | { kind: "atom"; label: string; tone: string; hint: string }
    | { kind: "group"; label: string; body: Rail; assertion: boolean }
    | { kind: "repeat"; body: Rail; min: number; max: number; greedy: boolean }
    | { kind: "choice" | "sequence"; parts: Rail[] }
  );
export type Diagram = { root?: Rail; error?: string };

export function railroad(pattern: AST.Pattern): Diagram {
  let count = 0,
    number = 0;
  function branch(
    node:
      AST.Pattern | AST.Group | AST.CapturingGroup | AST.LookaroundAssertion,
    depth: number,
  ): Rail {
    count += node.alternatives.length - 1;
    if (count > 450) throw Error("Too many branches");
    const parts = node.alternatives.map((a) => ({
      kind: "sequence" as const,
      start: a.start,
      end: a.end,
      parts: a.elements.map((e) => visit(e, depth)),
    }));
    return parts.length === 1
      ? parts[0]
      : {
          kind: "choice",
          start: parts[0].start,
          end: parts.at(-1)!.end,
          parts,
        };
  }
  function visit(n: AST.Element, depth: number): Rail {
    if (++count > 450 || depth > 20) throw Error("Too complex");
    const { start, end, raw } = n;
    if (n.type === "Quantifier")
      return {
        kind: "repeat",
        start: n.element.end,
        end,
        min: n.min,
        max: n.max,
        greedy: n.greedy,
        body: visit(n.element, depth + 1),
      };
    if (
      n.type === "Group" ||
      n.type === "CapturingGroup" ||
      (n.type === "Assertion" &&
        (n.kind === "lookahead" || n.kind === "lookbehind"))
    ) {
      const assertion = n.type === "Assertion";
      const label =
        n.type === "CapturingGroup"
          ? "Group " + ++number + (n.name ? " · " + n.name : "")
          : n.type === "Group"
            ? n.modifiers
              ? "Modified flags"
              : "Non-capturing"
            : (n.kind === "lookahead" ? "→ " : "← ") +
              (n.negate ? "Negative " : "Positive ") +
              n.kind;
      return {
        kind: "group",
        start,
        end,
        label,
        assertion,
        body: branch(n, depth + 1),
      };
    }
    const tone =
      n.type === "Assertion"
        ? "anchor"
        : n.type === "Backreference"
          ? "ref"
          : n.type === "Character"
            ? "literal"
            : "set";
    const label =
      n.type === "Backreference" ? "↗ " + n.ref : raw === " " ? "space" : raw;
    return {
      kind: "atom",
      start,
      end,
      label,
      tone,
      hint: n.type === "Backreference" ? "Reuse group " + n.ref : raw,
    };
  }
  try {
    if (pattern.raw.length > 2048) throw Error("Too long");
    return { root: branch(pattern, 0) };
  } catch {
    return {
      error:
        "This diagram is too large. Try a shorter pattern or fewer nested groups.",
    };
  }
}
