import { evaluate, type Result, type Hit } from "./engine";
import { compareResults, summarize } from "./analysis";
import { simulate } from "./trace";

export const kinds = {
  match: "Match",
  none: "No match",
  exact: "First match",
  count: "Match count",
  capture: "Capture",
  replace: "Replacement output",
};
export type Case = {
  input: string;
  kind: keyof typeof kinds;
  template?: string;
  value: string;
  group: string;
};
export type Suite = {
  version: 1;
  pattern: string;
  flags: string;
  cases: Case[];
};
export const maxCases = 100;
export const maxInput = 10000;
export const maxFile = 2_000_000;

// Import data only. Reconstruct every object and never execute the imported pattern here.
export type FullDraft = Suite & {
  subject: string;
  replacement: string;
  comparison: { pattern: string; flags: string };
};
// Enough for 100 cases even when every character needs a JSON escape.
export const maxDraftBytes = 16_000_000;
function str(x: unknown, n: number): x is string {
  return typeof x === "string" && x.length <= n;
}
export function validFlags(flags: unknown) {
  return (
    str(flags, 8) &&
    !/[^gimsuyvd]/.test(flags) &&
    new Set(flags).size === flags.length &&
    !(flags.includes("u") && flags.includes("v"))
  );
}
export function readSuite(json: string): Suite | FullDraft {
  if (json.length > maxDraftBytes || new Blob([json]).size > maxDraftBytes)
    throw Error("Choose a draft up to 16 MB.");
  const raw = JSON.parse(json);
  if (
    raw?.version !== 1 ||
    !str(raw.pattern, 4096) ||
    /[\r\n]/.test(raw.pattern) ||
    !validFlags(raw.flags) ||
    !Array.isArray(raw.cases) ||
    raw.cases.length > maxCases
  )
    throw Error(
      "Expected version 1 JSON with a pattern, valid flags and up to 100 cases. Full drafts also need subject, replacement and comparison.",
    );
  const cases = raw.cases.map((row: Case, i: number) => {
    if (
      !row ||
      !str(row.input, maxInput) ||
      typeof row.kind !== "string" ||
      !Object.hasOwn(kinds, row.kind) ||
      !str(row.value, maxInput) ||
      (row.kind === "replace" && !str(row.template, 4096)) ||
      !str(row.group, 128) ||
      /[\r\n]/.test(row.group)
    )
      throw Error(
        "Invalid case " + (i + 1) + ". Check the input and expectation.",
      );
    return {
      input: row.input.replace(/\r\n?/g, "\n"),
      kind: row.kind,
      value: row.value.replace(/\r\n?/g, "\n"),
      group: row.group,
      ...(row.kind === "replace"
        ? { template: row.template!.replace(/\r\n?/g, "\n") }
        : {}),
    };
  });
  const suite: Suite = {
    version: 1,
    pattern: raw.pattern,
    flags: raw.flags,
    cases,
  };
  if (!("subject" in raw || "comparison" in raw || "replacement" in raw))
    return suite;
  if (!str(raw.subject, 100000))
    throw Error("Include a test string (subject) up to 100,000 characters.");
  if (!str(raw.replacement, 4096))
    throw Error("Include replacement text up to 4,096 characters.");
  // Pattern B and its flags are editable text. Incomplete flags must round-trip
  // even though the comparison runner cannot use them.
  if (
    !str(raw.comparison?.pattern, 4096) ||
    !str(raw.comparison?.flags, 8) ||
    /[\r\n]/.test(raw.comparison.pattern + raw.comparison.flags)
  )
    throw Error(
      "Use a single line for comparison pattern (up to 4,096 characters) and flags (up to 8).",
    );
  return {
    ...suite,
    subject: raw.subject.replace(/\r\n?/g, "\n"),
    replacement: raw.replacement.replace(/\r\n?/g, "\n"),
    comparison: {
      pattern: raw.comparison.pattern,
      flags: raw.comparison.flags,
    },
  };
}

function capture(hit: Hit, i: number, text: string) {
  const range = hit.ranges[i];
  return range && text.slice(...range);
}
function quote(s: string) {
  return JSON.stringify(s.length > 80 ? s.slice(0, 77) + "…" : s);
}
export type Outcome = {
  pass: boolean | null;
  matched?: boolean;
  actual: string;
};
export function checkCase(
  row: Case,
  result: Result,
  pattern?: string,
  flags = "",
): Outcome {
  if (row.kind === "replace") {
    if (pattern === undefined || row.template === undefined)
      return { pass: null, actual: "Missing replacement settings" };
    try {
      const output = replaceText(
        pattern,
        flags,
        row.input,
        row.template,
      ).output;
      return { pass: output === row.value, actual: quote(output) };
    } catch (e) {
      return { pass: null, actual: (e as Error).message };
    }
  }
  const { hits, limited, names } = result;
  const { kind, value, input, group } = row;
  const first = hits[0];
  const count = hits.length;
  const actual =
    count +
    (limited ? "+" : "") +
    " match" +
    (count === 1 && !limited ? "" : "es");
  if (kind === "count") {
    if (!/^\d+$/.test(value))
      return { pass: null, actual: "Enter a whole number" };
    return {
      pass: limited ? null : count === Number(value),
      actual: limited ? actual + " · incomplete" : actual,
    };
  }
  if (kind === "match" || kind === "none")
    return {
      pass: kind === "match" ? !!first : !first,
      actual: first
        ? actual + " · " + quote(capture(first, 0, input)!)
        : actual,
    };
  let i = 0;
  if (kind === "capture") {
    i = /^[1-9]\d*$/.test(group)
      ? Number(group)
      : group
        ? names.findIndex(
            (name, index) =>
              name === group && first?.ranges[index + 1] !== undefined,
          ) + 1 || names.indexOf(group) + 1
        : 0;
    if (!i || i > names.length)
      return { pass: false, actual: "Unknown capture" };
  }
  if (!first) return { pass: false, actual: "No match" };
  const got = capture(first, i, input);
  return {
    pass: got === value,
    actual: got === undefined ? "Unmatched capture" : quote(got),
  };
}
export function runSuite(pattern: string, flags: string, cases: Case[]) {
  return cases.map((row) => {
    const result = evaluate(pattern, flags, row.input);
    return {
      ...checkCase(row, result, pattern, flags),
      matched: !!result.hits.length,
    };
  });
}

export type Preview = { output: string; edits: [number, number][] };
export type Substitution = {
  match: number;
  token: string;
  meaning: string;
  value: string;
  source?: [number, number];
  output: [number, number];
};
export function replaceText(
  pattern: string,
  flags: string,
  text: string,
  template: string,
  steps?: Substitution[],
): Preview {
  const { hits, names, limited } = evaluate(pattern, flags, text);
  if (limited)
    throw Error("Too many matches to preview safely. Shorten the input.");
  const named = names.some(Boolean);
  const edits: [number, number][] = [];
  let last = 0,
    output = "";
  function append(part: string) {
    if (output.length + part.length > 250000)
      throw Error(
        "Replacement exceeds 250,000 characters. Shorten the text or replacement.",
      );
    output += part;
  }
  const substitutions = named
    ? /\$(\$|&|`|'|\d\d?|<[^>]*>)/g
    : /\$(\$|&|`|'|\d\d?)/g;
  for (const hit of hits) {
    const [start, end] = hit.ranges[0]!;
    append(text.slice(last, start));
    const from = output.length;
    // Track substitution spans while bounding expansion, including repeated prefixes and suffixes.
    function record(
      token: string,
      meaning: string,
      start: number,
      source?: [number, number],
    ) {
      if (steps && steps.length < 1001)
        steps.push({
          match: edits.length + 1,
          token,
          meaning,
          value: output.slice(start),
          source,
          output: [start, output.length],
        });
    }
    function literal(s: string) {
      if (!s) return;
      const start = output.length;
      append(s);
      record(s, "Literal text", start);
    }
    let pos = 0;
    for (const token of template.matchAll(substitutions)) {
      literal(template.slice(pos, token.index));
      const at = output.length;
      let meaning = "Literal dollar",
        source: [number, number] | undefined;
      function group(index: number) {
        source = hit.ranges[index];
        meaning = source ? "Capture " + index : "Unmatched capture " + index;
        append(capture(hit, index, text) ?? "");
      }
      const code = token[1];
      pos = token.index + token[0].length;
      if (code === "$") append("$");
      else if (code === "&") {
        meaning = "Full match";
        source = [start, end];
        append(text.slice(start, end));
      } else if (code === "`") {
        meaning = "Prefix";
        source = [0, start];
        append(text.slice(0, start));
      } else if (code === "'") {
        meaning = "Suffix";
        source = [end, text.length];
        append(text.slice(end));
      } else if (code.startsWith("<")) {
        const name = code.slice(1, -1);
        const index = name
          ? names.findIndex(
              (n, i) => n === name && hit.ranges[i + 1] !== undefined,
            )
          : -1;
        if (index >= 0) group(index + 1);
        else if (name && names.includes(name)) group(names.indexOf(name) + 1);
        else meaning = "Missing named capture";
      } else {
        let index = Number(code);
        if (index > names.length && code.length === 2) {
          index = Number(code[0]);
          pos--;
        }
        if (index > 0 && index <= names.length) group(index);
        else {
          meaning = "Missing reference · kept literally";
          append(template.slice(token.index, pos));
        }
      }
      record(template.slice(token.index, pos), meaning, at, source);
    }
    literal(template.slice(pos));
    if (!template) record("", "Delete match", from, [start, end]);
    edits.push([from, output.length]);
    last = end;
  }
  append(text.slice(last));
  // Only materialize the native result after validating the expansion budget.
  const native = text.replace(new RegExp(pattern, flags), template);
  if (native !== output)
    throw Error("Cannot highlight this substitution reliably.");
  return { output: native, edits };
}

export function compareInput(pattern: string, flags: string, text: string) {
  const result = evaluate(pattern, flags, text);
  let stats: { total: number; retries: number } | undefined;
  let reason = "";
  try {
    const { total, retries } = summarize(
      simulate(pattern, flags, text, result),
    );
    stats = { total, retries };
  } catch (e) {
    reason = (e as Error).message;
  }
  return { result, stats, reason };
}
export type Side = ReturnType<typeof compareInput>;
export function differences(a: Result, b: Result, text: string) {
  const report = compareResults(a, b);
  const lines: string[][] = [];
  for (let i = 0; i < Math.max(a.hits.length, b.hits.length); i++) {
    const left = a.hits[i],
      right = b.hits[i];
    for (
      let j = 0;
      j < Math.max(left?.ranges.length ?? 0, right?.ranges.length ?? 0);
      j++
    ) {
      const describe = (hit: Hit, names: string[]) => {
        if (!hit || j >= hit.ranges.length) return "Absent";
        const r = hit.ranges[j];
        const name = names[j - 1];
        return (
          (name ? name + " · " : "") +
          (r ? quote(text.slice(...r)) + " [" + r.join("–") + "]" : "Unmatched")
        );
      };
      const x = describe(left, a.names),
        y = describe(right, b.names);
      if (x !== y)
        lines.push(["Match " + (i + 1) + (j ? " · Group " + j : ""), x, y]);
      if (lines.length === 50) return { report, lines };
    }
  }
  return { report, lines };
}

// Explain native replacement behavior without changing the replacement itself.
export function substitutionAdvice(template: string, names: string[]) {
  const notes = new Set<string>();
  const named = names.some(Boolean);
  for (const [token, code] of template.matchAll(/\$(\$|\d\d?|<[^>]*>)/g)) {
    if (code === "$") continue;
    if (code.startsWith("<")) {
      const name = code.slice(1, -1);
      if (!named)
        notes.add(
          token + " stays literal because this pattern has no named groups.",
        );
      else if (!name || !names.includes(name))
        notes.add(
          token + " inserts empty text because this group does not exist.",
        );
    } else {
      const index = Number(code);
      if (index > 0 && index <= names.length) continue;
      if (
        code.length === 2 &&
        Number(code[0]) > 0 &&
        Number(code[0]) <= names.length
      )
        notes.add(
          token +
            " uses $" +
            code[0] +
            " followed by a literal " +
            code[1] +
            ".",
        );
      else
        notes.add(
          token + " stays literal because there is no capture " + index + ".",
        );
    }
  }
  return [...notes].join(" ");
}
