import type { AST } from "@eslint-community/regexpp";

export type Phrase = { start: number; end: number; text: string };
export function narrate(tree: AST.Pattern, flags: string) {
  const parts: Phrase[] = [];
  const say = (node: Pick<AST.Node, "start" | "end">, text: string) =>
    parts.push({ start: node.start, end: node.end, text });
  const descriptions: Record<string, string> = {
    g: "Find successive matches",
    y: "Match only at the current position, starting at zero",
    i: "Ignore case",
    m: "Let anchors match line boundaries",
    s: "Let dots match line breaks",
    u: "Use Unicode code points",
    v: "Use Unicode code points and set operations",
    d: "Return match and capture indices",
  };
  for (const f of flags) if (descriptions[f]) say(tree, descriptions[f] + ". ");
  if (/[uv]/.test(flags) && flags.includes("i"))
    say(
      tree,
      "Unicode case folding can also match letters outside the written ranges. ",
    );
  if (flags.includes("g") && flags.includes("y"))
    say(tree, "Stop at the first gap between matches. ");
  let capture = 0;
  const whole =
    tree.alternatives.length === 1 &&
    !flags.includes("m") &&
    tree.raw.startsWith("^") &&
    tree.alternatives[0].elements.at(-1)?.raw === "$";
  function simple(node: AST.Element) {
    const atom = node.type === "Quantifier" ? node.element : node;
    if (atom.type === "CharacterSet" && atom.kind === "property") {
      return undefined;
    }
    const terms: Record<string, string> = {
      "\\d": "ASCII digit",
      "[0-9]": "ASCII digit",
      "\\D": "character outside 0–9",
      "\\w": "word character",
      "\\W": "non-word character",
      "\\s": "whitespace character",
      "\\S": "non-whitespace character",
      "[A-Z]": flags.includes("i")
        ? "letter in A–Z ignoring case"
        : "uppercase ASCII letter",
      "[a-z]": flags.includes("i")
        ? "letter in a–z ignoring case"
        : "lowercase ASCII letter",
      ".": flags.includes("s")
        ? "character"
        : "character other than a line break",
    };
    if (
      atom.type !== "CharacterSet" &&
      atom.type !== "CharacterClass" &&
      atom.type !== "Character"
    )
      return;
    const term =
      atom.type === "Character"
        ? "literal " + JSON.stringify(String.fromCodePoint(atom.value))
        : terms[atom.raw];
    if (!term) return;
    if (node.type !== "Quantifier")
      return (
        (term.startsWith("character ")
          ? "a "
          : /^[aeiou]/i.test(term)
            ? "an "
            : "a ") + term
      );
    const plural =
      node.max === 1
        ? term
        : term.startsWith("character ")
          ? term.replace("character ", "characters ")
          : term.startsWith("letter ")
            ? term.replace("letter ", "letters ")
            : term.startsWith("literal ")
              ? term.replace("literal ", "copies of ")
              : term + "s";
    const count =
      node.min === node.max
        ? "exactly " + node.min
        : node.max === Infinity
          ? node.min + " or more"
          : node.min + " to " + node.max;
    return (
      count +
      " " +
      plural +
      (node.min !== node.max && !node.greedy ? ", trying fewer first" : "")
    );
  }
  function sequence(
    n: AST.Pattern | AST.Group | AST.CapturingGroup | AST.LookaroundAssertion,
  ) {
    if (n.alternatives.length > 1) say(n, "Try the alternatives in order. ");
    n.alternatives.forEach((a, i) => {
      if (i)
        say(
          { start: a.start - 1, end: a.start },
          "If the previous branch fails, try this alternative. ",
        );
      if (!a.elements.length) say(a, "Match empty text. ");
      for (let j = 0; j < a.elements.length; j++) {
        const atom = a.elements[j];
        if (whole && n === tree && (j === 0 || j === a.elements.length - 1))
          continue;
        if (atom.type === "Character") {
          let value = String.fromCodePoint(atom.value),
            end = atom.end;
          while (j + 1 < a.elements.length) {
            const next = a.elements[j + 1];
            if (next.type !== "Character") break;
            value += String.fromCodePoint(next.value);
            end = next.end;
            j++;
          }
          say(
            { start: atom.start, end },
            "Match " + JSON.stringify(value) + ". ",
          );
        } else describe(atom);
      }
    });
  }
  function describe(n: AST.Element) {
    const phrase = simple(n);
    if (phrase) {
      say(n, "Match " + phrase + ". ");
      return;
    }
    switch (n.type) {
      case "Assertion":
        if (n.kind === "start" || n.kind === "end")
          say(
            n,
            "Require the " +
              n.kind +
              " of the input" +
              (flags.includes("m") ? " or a line" : "") +
              ". ",
          );
        else if (n.kind === "word")
          say(
            n,
            n.negate
              ? "Require a position without a word boundary. "
              : "Require a word boundary. ",
          );
        else if ("alternatives" in n) {
          say(
            n,
            (n.kind === "lookahead" ? "Look ahead" : "Look behind") +
              " without consuming text. The following must " +
              (n.negate ? "not " : "") +
              "match. ",
          );
          sequence(n);
          say(n, "End the check. ");
        }
        break;
      case "Group":
      case "CapturingGroup": {
        let name = "";
        if (n.type === "CapturingGroup") {
          capture++;
          name = n.name || "#" + capture;
          const branch = n.alternatives[0];
          if (n.alternatives.length === 1 && branch.elements.length === 1) {
            const value = simple(branch.elements[0]);
            if (value) {
              say(n, "Match " + value + " and save the text as " + name + ". ");
              return;
            }
          }
        }
        say(
          n,
          name
            ? "Start capture " + name + ". "
            : "Start a non-capturing group. ",
        );
        const outer = flags;
        if (n.type === "Group" && n.modifiers) {
          say(n, "This group changes local flags " + n.modifiers.raw + ". ");
          const [on, off = ""] = n.modifiers.raw.split("-");
          flags = [...new Set(flags + on)]
            .filter((f) => !off.includes(f))
            .join("");
        }
        sequence(n);
        flags = outer;
        say(n, name ? "Save this text as " + name + ". " : "End the group. ");
        break;
      }
      case "Quantifier": {
        const times =
          n.min === n.max
            ? "exactly " + n.min
            : n.max === Infinity
              ? n.min + " or more"
              : n.min + " to " + n.max;
        say(
          n,
          "Repeat the following " +
            times +
            " time" +
            (n.min === 1 && n.max === 1 ? "" : "s") +
            (n.min === n.max
              ? ""
              : n.greedy
                ? ", trying more first"
                : ", trying fewer first") +
            ". ",
        );
        describe(n.element);
        say(n, "End the repeated part. ");
        break;
      }
      case "Backreference":
        say(
          n,
          "Match the text of capture " +
            n.ref +
            " at this position, or empty text if the capture did not participate. ",
        );
        break;
      case "Character":
        say(n, "Match " + JSON.stringify(String.fromCodePoint(n.value)) + ". ");
        break;
      default: {
        if (n.type === "CharacterSet" && n.kind === "property")
          say(
            n,
            "Match " +
              (n.negate ? "outside" : "within") +
              " the Unicode property " +
              n.key +
              (n.value ? " = " + n.value : "") +
              ". ",
          );
        else say(n, "Match a member of the set " + n.raw + ". ");
      }
    }
  }
  if (whole) say(tree, "Match the entire input. ");
  sequence(tree);
  return parts;
}

// Compare code points, keeping quadratic work bounded for long expressions.
export function diff(left: string, right: string) {
  const a = Array.from(left),
    b = Array.from(right);
  let start = 0,
    last = a.length,
    end = b.length;
  while (start < last && a[start] === b[start]) start++;
  while (last > start && end > start && a[last - 1] === b[end - 1]) {
    last--;
    end--;
  }
  const parts: { kind: "same" | "add" | "remove"; text: string }[] = [];
  function emit(kind: (typeof parts)[number]["kind"], text: string) {
    if (!text) return;
    const prev = parts.at(-1);
    if (prev?.kind === kind) prev.text += text;
    else parts.push({ kind, text });
  }
  emit("same", a.slice(0, start).join(""));
  const n = last - start,
    m = end - start;
  if (n * m > 500000 || !n || !m) {
    emit("remove", a.slice(start, last).join(""));
    emit("add", b.slice(start, end).join(""));
  } else {
    const w = m + 1,
      d = new Uint16Array((n + 1) * w);
    for (let i = n - 1; i >= 0; i--)
      for (let j = m - 1; j >= 0; j--) {
        const k = i * w + j;
        d[k] =
          a[i + start] === b[j + start]
            ? 1 + d[k + w + 1]
            : Math.max(d[k + 1], d[k + w]);
      }
    let i = 0,
      j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && a[i + start] === b[j + start]) {
        emit("same", a[start + i++]);
        j++;
      } else if (j === m || (i < n && d[i * w + j + w] >= d[i * w + j + 1]))
        emit("remove", a[start + i++]);
      else emit("add", b[start + j++]);
    }
  }
  emit("same", a.slice(last).join(""));
  return parts;
}
const invisible: Record<string, [string, string, string?]> = {
  " ": ["·", "Space"],
  "\t": ["→", "Horizontal tab", "\\t"],
  "\n": ["↵", "Line feed", "\\n"],
  "\r": ["␍", "Carriage return", "\\r"],
  "\u00a0": ["NBSP", "Non-breaking space"],
  "\u200b": ["ZWSP", "Zero-width space"],
  "\ufeff": ["BOM", "Byte order mark / zero-width no-break space"],
  "\u200c": ["ZWNJ", "Zero-width non-joiner"],
  "\u200d": ["ZWJ", "Zero-width joiner"],
  "\u00ad": ["SHY", "Soft hyphen"],
  "\u2028": ["LS", "Line separator"],
  "\u2029": ["PS", "Paragraph separator"],
  "\u2060": ["WJ", "Word joiner"],
};
export function character(c: string) {
  const hex = c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0");
  const [symbol, name, escape] =
    invisible[c] ??
    (/[\p{Cc}\p{Cf}\p{Zs}]/u.test(c)
      ? ["U+" + hex, "Control, formatting or space character"]
      : [c, "Visible character"]);
  return {
    symbol,
    name,
    code: "U+" + hex,
    escape:
      escape ?? (hex.length > 4 ? "\\u{" + hex + "} (u or v)" : "\\u" + hex),
  };
}
