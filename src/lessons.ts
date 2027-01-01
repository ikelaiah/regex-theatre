import type { Case, Outcome } from "./workbench";
const row = (
  input: string,
  kind: Case["kind"] = "match",
  value = "",
  group = "",
): Case => ({ input, kind, value, group });
export const challenges = [
  {
    level: "Beginner",
    title: "Four-digit PIN",
    goal: "Accept exactly four ASCII digits, including leading zeros.",
    starter: "\\d+",
    solution: "^\\d{4}$",
    flags: "",
    hints: ["Anchor both ends of the input.", "Use {4} after a digit."],
    why: "The anchors keep extra characters out. The digit class consumes exactly four positions.",
    cases: [
      row("0072"),
      row("1234"),
      row("123", "none"),
      row("12345", "none"),
      row("x1234", "none"),
      row("1234 ", "none"),
    ],
  },
  {
    level: "Beginner",
    title: "Find hashtags",
    goal: "Find every # followed by one or more ASCII word characters. Include the # in the match.",
    starter: "#.",
    solution: "#\\w+",
    flags: "g",
    hints: [
      "Use a word character class.",
      "Repeat with + and enable global matching.",
    ],
    why: "The plus requires a nonempty tag. The g flag continues scanning after each match.",
    cases: [
      row("Try #hello!", "exact", "#hello"),
      row("#1 #two_2", "count", "2"),
      row("#", "none"),
      row("A #_7", "exact", "#_7"),
    ],
  },
  {
    level: "Intermediate",
    title: "Capture a date",
    goal: "Match YYYY-MM-DD and capture year, month and day by name. Check the format only.",
    starter: "^\\d{4}-\\d{2}-\\d{2}$",
    solution: "^(?<year>\\d{4})-(?<month>\\d{2})-(?<day>\\d{2})$",
    flags: "",
    hints: [
      "Keep the hyphens outside the groups.",
      "Wrap the first four digits in (?<year>…).",
    ],
    why: "Each named capture keeps one component. The pattern does not check calendar validity.",
    cases: [
      row("2026-05-09", "capture", "2026", "year"),
      row("1999-11-06", "capture", "11", "month"),
      row("2001-12-08", "capture", "08", "day"),
      row("20-11-01", "none"),
      row("2024/01/01", "none"),
    ],
  },
  {
    level: "Intermediate",
    title: "Repeated words",
    goal: "Find two consecutive identical words separated by whitespace. Match both words, case sensitively.",
    starter: "\\w+\\s+\\w+",
    solution: "\\b(\\w+)\\s+\\1\\b",
    flags: "",
    hints: [
      "Capture the first word, then refer to it again.",
      "Use word boundaries to avoid partial words.",
    ],
    why: "The numbered backreference reuses the first capture. Boundaries exclude partial repeats.",
    cases: [
      row("a very very tall tree", "exact", "very very"),
      row("go\tgo"),
      row("one two", "none"),
      row("cat cats", "none"),
      row("Go go", "none"),
    ],
  },
  {
    level: "Advanced",
    title: "Paired quotes",
    goal: "Match a complete string enclosed by matching single or double quotes. Allow the other quote inside. No escapes or embedded closing quotes.",
    starter: "^['\"]",
    solution: "^(['\"])(?:(?!\\1)[\\s\\S])*\\1$",
    flags: "",
    hints: [
      "Remember the opening delimiter with a group.",
      "Before consuming each character, rule out the captured delimiter with a negative lookahead.",
    ],
    why: "The lookahead keeps the closing delimiter out of the contents. The final backreference requires the same quote.",
    cases: [
      row("'hello'"),
      row('"it\'s"'),
      row('""'),
      row("'mixed\"", "none"),
      row("'a'b'", "none"),
      row("plain", "none"),
    ],
  },
  {
    level: "Advanced",
    title: "Reduce backtracking",
    goal: "Match only nonempty runs of lowercase a. Remove the nested repetition warning and check Performance.",
    starter: "^(a+)+$",
    solution: "^a+$",
    flags: "",
    hints: [
      "How many ways can the inner and outer repeats split the same text?",
      "One + can already consume the entire run.",
    ],
    why: "One repeat removes the competing ways to partition a run. Inspect the failing input in Performance to compare the work.",
    cases: [
      row("aaaaaaaaaa!", "none"),
      row("a"),
      row("aaaaa"),
      row("", "none"),
      row("A", "none"),
      row("ba", "none"),
    ],
  },
];
export function createLessons(
  load: (args: string[]) => void,
  pattern: HTMLInputElement,
  subject: HTMLTextAreaElement,
  flags: () => string,
) {
  const get = (id: string) => document.getElementById(id)!;
  const select = get("lessonPicker") as HTMLSelectElement;
  const cells: HTMLElement[] = [];
  let hint = 0;
  challenges.forEach((c, i) =>
    select.add(new Option(c.level + " · " + c.title, String(i))),
  );
  const current = () => challenges[select.selectedIndex];
  function draw() {
    const c = current();
    hint = 0;
    get("reveal").textContent = "Show solution";
    get("lessonGoal").textContent = c.goal;
    get("lessonHints").replaceChildren();
    get("lessonAnswer").hidden = true;
    get("lessonAnswer").textContent =
      "/" + c.solution + "/" + c.flags + " — " + c.why;
    get("lessonCases").replaceChildren();
    cells.length = 0;
    (get("hint") as HTMLButtonElement).disabled = false;
    (get("nextLesson") as HTMLButtonElement).disabled =
      select.selectedIndex === challenges.length - 1;
    for (const test of c.cases) {
      const b = document.createElement("button"),
        code = document.createElement("code"),
        out = document.createElement("b");
      code.textContent = JSON.stringify(test.input);
      b.append(
        code,
        document.createTextNode(
          {
            match: "Match",
            replace: "Output ",
            none: "No match",
            capture: test.group + " = ",
            count: "Count ",
            exact: "First match ",
          }[test.kind] + test.value,
        ),
        out,
      );
      b.title = "Open this input in the debugger below";
      b.onclick = () => {
        subject.value = test.input;
        subject.dispatchEvent(new Event("input"));
        subject.focus();
      };
      get("lessonCases").append(b);
      cells.push(out);
    }
  }
  const start = (solution = false) => {
    const c = current();
    load(["", solution ? c.solution : c.starter, c.flags, c.cases[0].input]);
    pattern.focus();
  };
  select.onchange = () => {
    draw();
    check?.();
  };
  get("startLesson").onclick = () => start();
  get("nextLesson").onclick = () => {
    select.selectedIndex++;
    draw();
    check?.();
  };
  get("hint").onclick = () => {
    const p = document.createElement("p");
    p.textContent = current().hints[hint++];
    get("lessonHints").append(p);
    (get("hint") as HTMLButtonElement).disabled =
      hint >= current().hints.length;
  };
  get("reveal").onclick = () => {
    const answer = get("lessonAnswer");
    answer.hidden = !answer.hidden;
    get("reveal").textContent = answer.hidden
      ? "Show solution"
      : "Hide solution";
  };
  get("useSolution").onclick = () => start(true);
  let check: (() => void) | undefined;
  draw();
  return {
    connect(fn: () => void) {
      check = fn;
    },
    payload: () => ({
      mode: "lesson",
      pattern: pattern.value,
      flags: flags(),
      cases: current().cases,
    }),
    show(message: string, outcomes?: Outcome[], nested = false) {
      cells.forEach((cell, i) => {
        const result = outcomes?.[i];
        cell.textContent = result ? (result.pass ? "✓ Pass" : "× Fail") : "…";
        cell.className = result?.pass ? "green" : "orange";
      });
      const needsWork =
        nested && select.selectedIndex === challenges.length - 1;
      get("lessonStatus").textContent = outcomes
        ? outcomes.filter((o) => o.pass).length +
          " of " +
          cells.length +
          " passed" +
          (needsWork
            ? " · Nested repetition remains"
            : outcomes.every((o) => o.pass)
              ? " · Complete!"
              : "")
        : message;
    },
  };
}
