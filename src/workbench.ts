import { evaluate, type Result, type Hit } from "./engine";
import { compareResults, summarize } from "./analysis";
import { simulate } from "./trace";

export const kinds = {
  match: "Match",
  none: "No match",
  exact: "First match",
  count: "Match count",
  capture: "Capture",
};
export type Case = {
  input: string;
  kind: keyof typeof kinds;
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
export function readSuite(json: string): Suite {
  const raw = JSON.parse(json);
  const str = (x: unknown, n: number) => typeof x === "string" && x.length <= n;
  if (
    raw?.version !== 1 ||
    !str(raw.pattern, 4096) ||
    /[\r\n]/.test(raw.pattern) ||
    !str(raw.flags, 8) ||
    /[^gimsuyvd]/.test(raw.flags) ||
    new Set(raw.flags).size !== raw.flags.length ||
    (raw.flags.includes("u") && raw.flags.includes("v")) ||
    !Array.isArray(raw.cases) ||
    raw.cases.length > maxCases
  )
    throw Error(
      "Expected a version 1 suite with a pattern, flags and up to 100 cases.",
    );
  const cases = raw.cases.map((row: Case, i: number) => {
    if (
      !row ||
      !str(row.input, maxInput) ||
      typeof row.kind !== "string" ||
      !Object.hasOwn(kinds, row.kind) ||
      !str(row.value, maxInput) ||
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
    };
  });
  return { version: 1, pattern: raw.pattern, flags: raw.flags, cases };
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
export function checkCase(row: Case, result: Result): Outcome {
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
    return { ...checkCase(row, result), matched: !!result.hits.length };
  });
}

export type Preview = { output: string; edits: [number, number][] };
export function replaceText(
  pattern: string,
  flags: string,
  text: string,
  template: string,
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
    let pos = 0;
    for (const token of template.matchAll(substitutions)) {
      append(template.slice(pos, token.index));
      const code = token[1];
      pos = token.index + token[0].length;
      if (code === "$") append("$");
      else if (code === "&") append(text.slice(start, end));
      else if (code === "`") append(text.slice(0, start));
      else if (code === "'") append(text.slice(end));
      else if (code.startsWith("<")) {
        const name = code.slice(1, -1);
        const index = name
          ? names.findIndex(
              (n, i) => n === name && hit.ranges[i + 1] !== undefined,
            )
          : -1;
        if (index >= 0) append(capture(hit, index + 1, text) ?? "");
      } else {
        let index = Number(code);
        if (index > names.length && code.length === 2) {
          index = Number(code[0]);
          pos--;
        }
        if (index > 0 && index <= names.length)
          append(capture(hit, index, text) ?? "");
        else append(template.slice(token.index, pos));
      }
    }
    append(template.slice(pos));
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
