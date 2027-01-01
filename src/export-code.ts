import type { Suite } from "./workbench";
export const tasks = [
  "Match",
  "Validate entire input",
  "Extract captures",
  "Find all",
  "Replace",
  "Unit tests",
];
const quote = (s: string) =>
  JSON.stringify(s)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
export function snippet(
  { pattern, flags, cases }: Suite,
  input: string,
  template: string,
  task: string,
  ts: boolean,
) {
  const tests = task === "Unit tests";
  if (tests && !cases.length)
    throw Error("Add cases in Test Suite to generate unit tests.");
  if (tests && cases.some((c) => c.kind === "count" && !/^\d+$/.test(c.value)))
    throw Error("Enter whole numbers for all match counts.");
  if (task === "Find all" && !flags.includes("g")) flags += "g";
  if (task === "Validate entire input") {
    // Sticky from index zero and an absolute end check, even in multiline mode.
    flags = flags.replace(/[gy]/g, "") + "y";
    pattern = "(?:" + pattern + ")(?![\\s\\S])";
  }
  const regex = "new RegExp(" + quote(pattern) + ", " + quote(flags) + ")";
  const line = (name: string, value: string) =>
    "const " + name + (ts ? ": string" : "") + " = " + quote(value) + ";\n";
  if (tests) {
    const blocks = cases.map(({ input, kind, group, value, template }, i) => {
      let test = "";
      if (kind === "replace")
        test =
          "assert.equal(input.replace(pattern, " +
          quote(template!) +
          "), " +
          quote(value) +
          ");";
      else if (kind === "count")
        test =
          "assert.equal(" +
          (flags.includes("g")
            ? "Array.from(input.matchAll(pattern)).length"
            : "Number(pattern.test(input))") +
          ", " +
          Number(value) +
          ");";
      else if (kind === "none" || kind === "match")
        test = "assert.equal(pattern.test(input), " + (kind === "match") + ");";
      else {
        const index =
          kind === "exact"
            ? "[0]"
            : /^[1-9]\d*$/.test(group)
              ? "[" + Number(group) + "]"
              : ".groups?.[" + quote(group) + "]";
        test =
          "const match = pattern.exec(input);\n  assert.equal(match?." +
          (index.startsWith(".") ? index.slice(1) : index) +
          ", " +
          quote(value) +
          ");";
      }
      return (
        'test("Case ' +
        (i + 1) +
        " · " +
        kind +
        '", () => {\n  ' +
        line("input", input) +
        "  const pattern = " +
        regex +
        ";\n  " +
        test +
        "\n});"
      );
    });
    return (
      'import { test } from "node:test";\nimport { strict as assert } from "node:assert";\n\n' +
      blocks.join("\n\n")
    );
  }
  const body: Record<string, string> = {
    Match: "const match = pattern.exec(input);\nconsole.log(match);",
    "Validate entire input":
      "const valid = pattern.test(input);\nconsole.log(valid);",
    "Extract captures":
      "const match = pattern.exec(input);\nif (match) {\n  console.log(match.slice(1), match.groups);\n}",
    "Find all":
      "const matches = Array.from(input.matchAll(pattern));\nconsole.log(matches);",
    Replace:
      line("replacement", template) +
      "console.log(input.replace(pattern, replacement));",
  };
  return line("input", input) + "const pattern = " + regex + ";\n" + body[task];
}
