import { RegExpParser, type AST } from "@eslint-community/regexpp";

export type Token = {
  start: number;
  end: number;
  label: string;
  color: string;
  depth: number;
};
export type Hit = { ranges: ([number, number] | undefined)[] };
export type Result = {
  tokens: Token[];
  names: string[];
  hits: Hit[];
  limited: boolean;
  elapsed: number;
};
const meanings: Record<string, string> = {
  "\\w": "Word character",
  "\\W": "Non-word character",
  "\\s": "Whitespace character",
  "\\S": "Non-whitespace character",
  "\\d": "Digit",
  "\\D": "Non-digit character",
  "\\b": "Word boundary",
  "\\B": "Non-word boundary",
  "^": "Start of input",
  $: "End of input",
  ".": "Any character except line breaks",
  "\\n": "Line feed",
  "\\r": "Carriage return",
  "\\t": "Tab",
  " ": "Space",
};
function describe(pattern: string, flags: string) {
  const tree = new RegExpParser().parsePattern(pattern, 0, pattern.length, {
    unicode: flags.includes("u"),
    unicodeSets: flags.includes("v"),
  });
  const tokens: Token[] = [],
    names: string[] = [];
  function add(
    start: number,
    end: number,
    label: string,
    color: string,
    depth: number,
  ) {
    tokens.push({ start, end, label, color, depth });
  }
  function alternatives(
    node:
      AST.Pattern | AST.Group | AST.CapturingGroup | AST.LookaroundAssertion,
    depth: number,
  ) {
    node.alternatives.forEach((part, i) => {
      if (i) add(part.start - 1, part.start, "Or", "orange", depth);
      for (const item of part.elements) visit(item, depth);
    });
  }
  function visit(n: AST.Element, depth: number) {
    const { start, end, raw } = n;
    const row = (label: string, color = "blue") =>
      add(start, end, label, color, depth);
    switch (n.type) {
      case "Quantifier": {
        visit(n.element, depth);
        const { min, max } = n;
        const label =
          min === 1 && max === Infinity
            ? "One or more"
            : min === 0 && max === Infinity
              ? "Zero or more"
              : min === 0 && max === 1
                ? "Zero or one"
                : min === max
                  ? "Exactly " + min
                  : max === Infinity
                    ? "At least " + min
                    : min + " to " + max + " times";
        add(
          n.element.end,
          end,
          label + (min === max ? "" : n.greedy ? " (greedy)" : " (lazy)"),
          "orange",
          depth,
        );
        break;
      }
      case "CapturingGroup":
      case "Group": {
        if (n.type === "CapturingGroup") {
          names.push(n.name || "");
          row(
            "Capture group " + names.length + (n.name ? " · " + n.name : ""),
            names.length % 2 ? "purple" : "green",
          );
        } else
          row(
            n.modifiers ? "Group with modified flags" : "Non-capturing group",
            "purple",
          );
        alternatives(n, depth + 1);
        break;
      }
      case "Assertion":
        if (n.kind === "lookahead" || n.kind === "lookbehind") {
          row((n.negate ? "Negative " : "Positive ") + n.kind, "purple");
          alternatives(n, depth + 1);
        } else
          row(
            (meanings[raw] || raw).replace(
              "input",
              flags.includes("m") ? "line" : "input",
            ),
            "purple",
          );
        break;
      case "CharacterClass":
      case "ExpressionCharacterClass":
        row((n.negate ? "Any character outside " : "Any item in ") + raw);
        break;
      case "Backreference":
        row("Backreference to group " + n.ref, "green");
        break;
      case "CharacterSet":
        row(
          raw === "." && flags.includes("s")
            ? "Any character"
            : meanings[raw] || "Unicode property " + raw,
        );
        break;
      case "Character":
        row(
          meanings[raw] || "Literal “" + String.fromCodePoint(n.value) + "”",
          "plain",
        );
    }
  }
  alternatives(tree, 0);
  return { tokens, names, tree };
}

export function evaluate(
  pattern: string,
  flags: string,
  text: string,
  beforeMatch?: (tree: AST.Pattern) => void,
): Result {
  const re = new RegExp(pattern, flags.includes("d") ? flags : flags + "d");
  const { tokens, names, tree } = describe(pattern, flags);
  beforeMatch?.(tree);
  const hits: Hit[] = [];
  const cap = Math.min(500, Math.floor(10000 / (names.length + 1)));
  // matchAll advances past empty matches using the engine's Unicode rules.
  const started = performance.now();
  const matches = re.global ? text.matchAll(re) : [re.exec(text)];
  for (const match of matches) {
    if (!match) break;
    if (hits.length === cap)
      return {
        hits,
        names,
        tokens,
        elapsed: performance.now() - started,
        limited: true,
      };
    hits.push({ ranges: Array.from(match.indices!) });
  }
  return {
    hits,
    names,
    tokens,
    elapsed: performance.now() - started,
    limited: false,
  };
}
