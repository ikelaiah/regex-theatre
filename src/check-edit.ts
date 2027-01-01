import { evaluate } from "./engine";
import { replaceText, checkCase, type Case } from "./workbench";
export function verifyEdit(
  pattern: string,
  proposed: string,
  flags: string,
  text: string,
  cases: Case[],
  template: string,
) {
  const issues = new Set<string>();
  let changed = 0,
    regressed = 0,
    fixed = 0;
  for (const [i, row] of [null, ...cases].entries()) {
    const input = row?.input ?? text;
    const a = evaluate(pattern, flags, input),
      b = evaluate(proposed, flags, input);
    const spans = (r: typeof a) =>
      JSON.stringify(r.hits.map((h) => h.ranges[0]));
    if (a.limited || b.limited) issues.add("Incomplete matches");
    if (spans(a) !== spans(b)) {
      issues.add("Match positions or counts change");
      changed++;
    } else if (JSON.stringify(a.hits) !== JSON.stringify(b.hits)) {
      issues.add("Captured text or positions change");
      changed++;
    }
    if (JSON.stringify(a.names) !== JSON.stringify(b.names))
      issues.add("Capture numbering or names change");
    if (row) {
      const before = checkCase(row, a, pattern, flags).pass,
        after = checkCase(row, b, proposed, flags).pass;
      if (before === null || after === null) issues.add("Incomplete tests");
      else if (before && !after) regressed++;
      else if (!before && after) fixed++;
    }
    for (const replacement of new Set([
      template,
      ...(row?.kind === "replace" ? [row.template!] : []),
    ])) {
      try {
        if (
          replaceText(pattern, flags, input, replacement).output !==
          replaceText(proposed, flags, input, replacement).output
        )
          issues.add("Replacement output changes");
      } catch {
        issues.add("Replacement check incomplete");
      }
    }
  }
  return [
    issues.size ? [...issues].join(". ") + "." : "No differences observed.",
    changed +
      " changed inputs out of " +
      (cases.length + 1) +
      ". " +
      cases.length +
      " suite cases · " +
      regressed +
      " regressions · " +
      fixed +
      " fixes.",
    "Examples cannot prove equivalence.",
  ].join(" ");
}
