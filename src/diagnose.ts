import { simulate, type Step } from "./trace";
import type { Result } from "./engine";

export type Selection = [number, number];
type Native = Pick<Result, "hits" | "limited" | "names">;
export type Failure = { index: number; reason: string; hint?: string };
export type Diagnosis = {
  steps: Step[];
  failures: Failure[];
  outcome?: string;
};

function display(value: string) {
  if (!value) return "the end of input";
  if (value === " ") return "a space";
  if (value === "\t") return "a tab";
  if (value === "\n") return "a line break";
  return JSON.stringify(value.length > 40 ? value.slice(0, 40) + "…" : value);
}

function explain(
  s: Step,
  index: number,
  pattern: string,
  text: string,
  flags: string,
): Failure {
  const token = pattern.slice(s.start, s.end);
  const actual = text.slice(s.pos, s.to);
  const newline = /[\r\n\u2028\u2029]/;
  let hint: string | undefined;
  let reason = s.message;
  if (s.kind === "Mismatch") {
    const names: Record<string, string> = {
      "\\d": "a digit",
      "\\D": "a non-digit",
      "\\w": "a word character",
      "\\W": "a non-word character",
      "\\s": "whitespace",
      "\\S": "a non-whitespace character",
      "\\t": "a tab",
      "\\n": "a line break",
      ".": flags.includes("s")
        ? "any character"
        : "a character other than a line break",
    };
    const expected =
      s.literal !== undefined
        ? display(s.literal)
        : (names[token] ?? "a character matching " + token);
    reason = "Expected " + expected + " but found " + display(actual) + ".";
    if (token === "^" || token === "$") {
      const start = token === "^";
      reason =
        "Expected the " +
        (start ? "start" : "end") +
        " of " +
        (flags.includes("m") ? "a line" : "the input") +
        " here.";
      if (
        !flags.includes("m") &&
        newline.test(text[start ? s.pos - 1 : s.pos] ?? "")
      )
        hint =
          "If each line is separate, the m flag lets anchors match line boundaries.";
    } else if (token === "\\b" || token === "\\B") {
      reason =
        token === "\\b"
          ? "Expected a word boundary here."
          : "A word boundary occurs here, but the pattern excludes it.";
    } else if (token === "." && newline.test(actual) && !flags.includes("s"))
      hint = "The s flag lets a dot match line breaks.";
    else if (
      actual &&
      s.literal !== undefined &&
      s.literal !== actual &&
      !flags.includes("i") &&
      s.literal.toLowerCase() === actual.toLowerCase()
    )
      hint =
        "The letters differ in case. Consider the i flag if case should be ignored.";
  }
  if (s.required)
    reason +=
      " Completed " +
      s.required.count +
      " of " +
      s.required.min +
      " required repetitions.";
  return { index, reason, hint };
}

export function diagnose(
  pattern: string,
  flags: string,
  text: string,
  native: Native,
  selection?: Selection,
): Diagnosis {
  let target = native,
    options = flags;
  const start = selection?.[0] ?? 0;
  if (selection) {
    // Keep the entire input for assertions and boundaries. Sticky mode fixes
    // the attempt's start without manufacturing a new beginning or end.
    options = flags.replace(/[gyd]/g, "") + "yd";
    const re = new RegExp(pattern, options);
    re.lastIndex = start;
    const hit = re.exec(text);
    if (hit && hit.index !== start)
      throw Error("Select whole Unicode characters and try again.");
    target = {
      names: native.names,
      limited: false,
      hits: hit ? [{ ranges: Array.from(hit.indices!) }] : [],
    };
  }
  const steps = simulate(pattern, options, text, target, undefined, start);
  if (selection && target.hits.length) {
    const end = target.hits[0].ranges[0]![1];
    let outcome =
      end === selection[1]
        ? "The pattern matches the entire selection."
        : end === start
          ? "The pattern matches an empty string at the selection start."
          : end < selection[1]
            ? "The match ends at position " +
              end +
              ", before the selection ends."
            : "The match extends past the selection to position " + end + ".";
    if (!native.hits.some((h) => h.ranges[0]![0] === start)) {
      if (native.limited) outcome += " The original result list was truncated.";
      else if (!flags.includes("g") && native.hits.length)
        outcome += " Without g, the search stops after the first match.";
      else if (flags.includes("y"))
        outcome += " Sticky matching only tries the current search position.";
      else if (
        native.hits.some(
          (h) => h.ranges[0]![0] < start && h.ranges[0]![1] > start,
        )
      )
        outcome +=
          " This start overlaps an earlier match. Global matches cannot overlap.";
    }
    return { steps, outcome, failures: [] };
  }

  const candidates: number[] = [];
  for (let i = 0; i < steps.length; i++) {
    const s = steps[i];
    // Only the enclosing assertion determines whether the outer path fails.
    if (s.kind === "Check") {
      i = s.check!.exit;
      if (steps[i].kind === "Failed" && !steps[i].optionalStop)
        candidates.push(i);
    } else if (
      !s.optionalStop &&
      (s.kind === "Mismatch" || s.comparison?.matched === false)
    )
      candidates.push(i);
  }
  const progress = (i: number) => steps[i].pos - steps[i].origin;
  candidates.sort((a, b) => progress(b) - progress(a) || a - b);
  const failures: Failure[] = [];
  const seen = new Set<string>();
  for (const i of candidates) {
    const s = steps[i];
    // When part of the input matched, discard noise from starts that failed immediately.
    if (progress(i) === 0 && progress(candidates[0]) > 0) break;
    const key = s.start + "-" + s.end;
    if (seen.has(key)) continue;
    seen.add(key);
    failures.push(explain(s, i, pattern, text, flags));
    if (failures.length === 4) break;
  }
  return { steps, failures };
}
