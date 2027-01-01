import {
  RegExpParser,
  visitRegExpAST,
  type AST,
} from "@eslint-community/regexpp";
import type { Finding } from "./analysis";

export type Hint = Finding & {
  rule?: boolean;
  level: "Warning" | "Suggestion" | "Info";
};
export function lint(
  tree: AST.Pattern,
  flags: string,
  performance: Finding[],
): Hint[] {
  const hints: Hint[] = performance.map((f) => ({ ...f, level: "Warning" }));
  const groups: AST.CapturingGroup[] = [];
  let numericRef = false;
  function add(
    node: Pick<AST.Node, "start" | "end">,
    level: Hint["level"],
    title: string,
    reason: string,
    replacement?: string,
  ) {
    hints.push({
      start: node.start,
      end: node.end,
      level,
      title,
      reason,
      replacement,
    });
  }
  function rule(
    node: AST.Node,
    title: string,
    reason: string,
    replacement: string,
  ) {
    if (hints.length >= 30) return;
    const next =
      tree.raw.slice(0, node.start) + replacement + tree.raw.slice(node.end);
    try {
      new RegExp(next, flags);
    } catch {
      return;
    }
    add(node, "Suggestion", title, reason, replacement);
    hints[hints.length - 1].rule = true;
  }
  const branches = tree.alternatives;
  if (
    branches.length > 1 &&
    branches.every((a) => a.elements.some((n) => n.type !== "Assertion")) &&
    branches[0].elements[0]?.raw === "^" &&
    branches.at(-1)?.elements.at(-1)?.raw === "$" &&
    branches.every((a, i) =>
      a.elements.every(
        (n) =>
          n.type !== "Assertion" ||
          (i === 0 && n.start === 0) ||
          (i === branches.length - 1 && n.end === tree.end),
      ),
    )
  ) {
    add(
      tree,
      "Warning",
      "Anchors apply to separate alternatives",
      "The leading ^ applies to the first branch and the trailing $ to the last. Group the alternatives if both anchors should apply to every branch.",
      "^(?:" + tree.raw.slice(1, -1) + ")$",
    );
  }
  visitRegExpAST(tree, {
    onGroupEnter(n) {
      if (
        n.modifiers ||
        n.parent.type === "Quantifier" ||
        !/^\(\?:[a-zA-Z]{1,64}\)$/.test(n.raw)
      )
        return;
      // Keep delimiters where removing them could complete an escape.
      if (/[\\{}]/.test(tree.raw.slice(0, n.start))) return;
      rule(
        n,
        "Remove unnecessary grouping",
        "This literal sequence has no alternatives, captures or attached quantifier.",
        n.raw.slice(3, -1),
      );
    },
    onAlternativeEnter(n) {
      const siblings = n.parent.alternatives;
      if (!siblings || siblings.length !== 2 || siblings[0] !== n) return;
      const b = siblings[1],
        prefix = n.raw.slice(0, -1);
      if (
        /^[a-zA-Z]{2,64}$/.test(n.raw) &&
        /^[a-zA-Z]+$/.test(b.raw) &&
        b.raw.slice(0, -1) === prefix &&
        n.raw !== b.raw
      )
        rule(
          { ...n, end: b.end },
          "Factor a shared prefix",
          "These two literal alternatives differ only in the final letter.",
          prefix + "[" + n.raw.at(-1) + b.raw.at(-1) + "]",
        );
    },
    onBackreferenceEnter(n) {
      if (typeof n.ref === "number") numericRef = true;
    },
    onCapturingGroupEnter(n) {
      groups.push(n);
    },
    onCharacterClassRangeEnter(n) {
      if (n.raw === "A-z")
        add(
          n,
          "Warning",
          "Punctuation in A-z",
          n.parent.negate
            ? "This negated class excludes six punctuation characters between Z and a, including underscore. Split the range to exclude just the letters in this range."
            : "This range includes six punctuation characters between Z and a, including underscore. Split it to target letters.",
          "A-Za-z",
        );
    },
    onCharacterClassEnter(n) {
      if (n.raw === "[0-9]" && n.parent.type !== "CharacterClass")
        rule(
          n,
          "Use the digit shorthand",
          "JavaScript matches exactly ASCII digits with either spelling.",
          "\\d",
        );
      if (
        !n.negate &&
        /^\[(?:a-zA-Z|A-Za-z)0-9_\]$/.test(n.raw) &&
        !flags.includes("v")
      )
        add(
          n,
          "Suggestion",
          "Use the word shorthand",
          "JavaScript’s word class includes ASCII letters, digits and underscore. Unicode case folding can include extra letters with i and u.",
          "\\w",
        );
      const seen = new Set<string>();
      for (const el of n.elements) {
        if (el.type !== "Character" && el.type !== "CharacterClassRange")
          continue;
        if (seen.has(el.raw)) {
          const safe = /^\[\^?[a-zA-Z0-9_]+\]$/.test(n.raw);
          add(
            el,
            "Suggestion",
            "Duplicate class member",
            "Repeating a member does not add any characters to the set.",
            safe ? "" : undefined,
          );
          break;
        }
        seen.add(el.raw);
      }
    },
    onQuantifierEnter(n) {
      const form = n.raw.slice(n.element.raw.length);
      if (/^\{(?:1,|0,1|0,)\}\??$/.test(form))
        rule(
          n,
          "Shorten a quantifier",
          "The shorthand preserves both repetition bounds and greediness.",
          n.element.raw +
            (n.min ? "+" : n.max === 1 ? "?" : "*") +
            (n.greedy ? "" : "?"),
        );
      if (n.min !== 1 || n.max !== 1) return;
      // Removing the separator can turn a backreference and digit into
      // a different escape, or complete a legacy escape such as \x41.
      if (
        n.end < tree.end &&
        (n.element.type === "Backreference" ||
          (n.element.type === "Character" &&
            /[\\{}]/.test(tree.raw.slice(0, n.start + 1))))
      )
        return;
      add(
        n,
        "Suggestion",
        "Redundant repetition",
        "This token already matches once.",
        n.element.raw,
      );
    },
  });
  if (!numericRef)
    for (const n of groups) {
      if (!n.name && !n.references.length)
        add(
          n,
          "Info",
          "Do you need this capture?",
          "Keep this group to extract its text from each match. If you only need grouping, try a non-capturing group. Check replacements, tests and code first because capture numbers can change.",
          "(?:" + n.raw.slice(1),
        );
    }
  const priority = { Warning: 0, Suggestion: 1, Info: 2 };
  return hints
    .sort((a, b) => priority[a.level] - priority[b.level] || a.start - b.start)
    .slice(0, 30);
}

export type Candidate = { input: string; reason: string; matched: boolean };
// Build short witnesses from the syntax tree, then use the native engine as the oracle.
export function generate(
  pattern: string,
  flags: string,
  text: string,
  target?: string,
) {
  if (!pattern) throw Error("Enter an expression first.");
  const re = new RegExp(pattern, flags);
  const tree = new RegExpParser().parsePattern(pattern, 0, pattern.length, {
    unicode: flags.includes("u"),
    unicodeSets: flags.includes("v"),
  });
  const inputs = new Map<string, string>();
  function add(input: string, reason: string) {
    if (
      input.length <= 256 &&
      !input.includes("\r") &&
      !inputs.has(input) &&
      inputs.size < 32
    )
      inputs.set(input, reason);
  }
  const seeds = new Set<string>();
  type Probe = { node: AST.Node; count: number; reason: string };
  const probes: Probe[] = [];
  function probe(node: AST.Node, count: number, reason: string) {
    if (count < 0 || count > 256) return;
    const start = node.type === "Quantifier" ? node.element.end : node.start;
    const item = { node, count, reason };
    if (target === start + "-" + node.end) probes.unshift(item);
    else if (probes.length < 12) probes.push(item);
  }
  visitRegExpAST(tree, {
    onQuantifierEnter(n) {
      for (const [count, label] of [
        [n.min - 1, "Below minimum"],
        [n.min, "Minimum"],
        [n.max, "Maximum"],
        [n.max + 1, "Above maximum"],
        [n.min + 1, "One above minimum"],
      ] as const)
        probe(n, count, label + " · " + n.raw + " × " + count);
    },
    onAlternativeEnter(n) {
      const all = n.parent.alternatives;
      if (all && all.length > 1)
        probe(n, all.indexOf(n), "Branch · " + (n.raw || "empty"));
    },
  });
  for (let pass = 0; pass < 6 + probes.length; pass++) {
    const probeCase = probes[pass - 6],
      variant = pass < 6 ? pass : 0;
    let budget = 2048;
    const captured = new Map<AST.CapturingGroup, string>();
    function sample(n: AST.Node): string {
      if (--budget < 0) throw Error("This pattern is too complex to sample.");
      switch (n.type) {
        case "Assertion":
          // Also try consuming the context of positive assertions on alternate passes.
          // The full expression still decides whether the candidate matches.
          if (!("alternatives" in n) || n.negate || variant % 2 === 0)
            return "";
          return n.alternatives[0].elements.map(sample).join("").slice(0, 256);
        case "Pattern":
        case "Group":
        case "CapturingGroup": {
          const branch =
            n.alternatives.find(
              (a) =>
                probeCase &&
                a.start <= probeCase.node.start &&
                a.end >= probeCase.node.end,
            ) ?? n.alternatives[variant % n.alternatives.length];
          const value = branch.elements.map(sample).join("").slice(0, 256);
          if (n.type === "CapturingGroup") captured.set(n, value);
          return value;
        }
        case "Quantifier": {
          const unit = sample(n.element);
          const count =
            probeCase?.node === n
              ? probeCase.count
              : [
                  Math.max(n.min, Math.min(1, n.max)),
                  n.min,
                  Math.min(n.max, n.min + 1),
                  Math.min(n.max, 8),
                  Math.max(0, n.min - 1),
                  Number.isFinite(n.max) ? n.max + 1 : 3,
                ][variant];
          return unit.repeat(Math.min(count, 256)).slice(0, 256);
        }
        case "Backreference":
          return (
            captured.get(
              Array.isArray(n.resolved) ? n.resolved[0] : n.resolved,
            ) ?? ""
          );
        case "Character":
          return String.fromCodePoint(n.value);
        case "CharacterClass":
        case "ExpressionCharacterClass":
        case "CharacterSet": {
          const pool = [..."1aA0zZ9_ -!éΩ漢🙂\n\t"];
          if (n.type === "CharacterClass")
            for (const el of n.elements) {
              if (el.type === "CharacterClassRange")
                pool.push(
                  String.fromCodePoint(el.min.value),
                  String.fromCodePoint(el.max.value),
                );
              if (el.type === "Character")
                pool.push(String.fromCodePoint(el.value));
            }
          const test = new RegExp(n.raw, flags.replace(/[gyd]/g, ""));
          const choices = pool.filter((c) => test.test(c));
          return choices[variant % choices.length] ?? "a";
        }
        default:
          return "";
      }
    }
    const seed = sample(tree);
    if (probeCase) {
      if (
        seed.length < 256 &&
        !seed.includes("\r") &&
        !inputs.get(seed)?.includes(" · ")
      )
        inputs.set(seed, probeCase.reason);
      continue;
    }
    add(
      seed,
      [
        "Typical path",
        "Minimum or alternate",
        "One more or alternate",
        "Upper sample",
        "Short boundary sample",
        "Long boundary sample",
      ][variant],
    );
    if (variant < 3) seeds.add(seed);
  }
  add("", "Empty input");
  const typical = [...seeds][0] ?? "";
  add(" \t", "Whitespace only");
  add(
    typical.replace(/\d/g, (d) => String.fromCharCode(65296 + Number(d))),
    "Full-width digits",
  );
  add(typical + "\u200b", "Zero-width space");
  add(typical + " ", "Trailing space");
  add(typical + "\n", "Trailing newline");
  add("!\n" + typical + "\n!", "Embedded line");
  add(typical.replace(/[-_:/. ,@]/, ""), "Missing delimiter");
  add(typical.replace(/[-_:/. ,@]/, "$&$&"), "Repeated delimiter");
  add(typical.toLowerCase(), "Lowercase");
  add(typical.toUpperCase(), "Uppercase");
  add(typical + "🙂", "Unicode suffix");
  add("!", "Punctuation");
  add(text, "Current input");
  for (const seed of seeds) {
    const chars = Array.from(seed);
    add(chars.slice(0, -1).join(""), "Shorter by one");
    add(seed + (chars.at(-1) ?? "0"), "Longer by one");
    add(seed.replace(/[0-9]/g, "0"), "Zero digits");
    add(seed.toLowerCase(), "Lowercase");
    add(seed.toUpperCase(), "Uppercase");
    add(seed.replace(/\d/, "A"), "Letter for a digit");
    add(" " + seed, "Leading space");
    add(seed + "\n", "Trailing newline");
    add(chars.slice(1).join(""), "Missing prefix character");
  }
  for (const line of text.split("\n", 4)) add(line, "Input line");
  return Array.from(inputs, ([input, reason]) => {
    re.lastIndex = 0;
    return { input, reason, matched: re.test(input) };
  });
}
