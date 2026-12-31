import { diff } from "./director-model";
import { createLessons } from "./lessons";
import { startJob } from "./worker-job";
import {
  differences,
  kinds,
  maxCases,
  maxFile,
  maxInput,
  readSuite,
  type Case,
  type Outcome,
  type Preview,
  type Side,
  type Suite,
} from "./workbench";

const get = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const button = (id: string) => get<HTMLButtonElement>(id);
function node<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text = "",
  cls = "",
) {
  const n = document.createElement(tag);
  n.textContent = text;
  n.className = cls;
  return n;
}
function action(text: string, handler: () => void) {
  const b = node("button", text);
  b.onclick = handler;
  return b;
}
function labeled(text: string, field: HTMLElement) {
  const label = node("label", text);
  label.append(field);
  return label;
}
function field(value: string, change: (v: string) => void, multi = false) {
  const el = multi ? node("textarea") : node("input");
  el.value = value;
  el.spellcheck = false;
  el.autocomplete = "off";
  el.maxLength = multi ? maxInput : 128;
  if (el instanceof HTMLTextAreaElement) el.rows = 2;
  el.oninput = () => change(el.value);
  return el;
}
function table(headers: string[], rows: string[][]) {
  const t = node("table");
  for (const [i, row] of [headers, ...rows].entries()) {
    const tr = t.insertRow();
    row.forEach((v, j) => tr.append(node(i && j ? "td" : "th", v)));
    if (i && row[1] !== row[2]) tr.className = "diff";
  }
  return t;
}
const blank = (input = ""): Case => ({
  input,
  kind: "match",
  value: "",
  group: "",
});

export function createWorkspace(
  pattern: HTMLInputElement,
  subject: HTMLTextAreaElement,
  flags: () => string,
  load: (args: string[]) => void,
  info: (title: string, body: string) => void,
) {
  const lessons = createLessons(load, pattern, subject, flags);
  lessons.connect(refresh);
  const main = document.querySelector("main")!;
  const modes = Array.from(
    document.querySelectorAll<HTMLButtonElement>("[data-mode]"),
  );
  const template = get<HTMLTextAreaElement>("template");
  const source = get<HTMLTextAreaElement>("compareSubject");
  const other = get<HTMLInputElement>("patternB"),
    options = get<HTMLInputElement>("flagsB");
  const compare = get("comparison"),
    report = get("comparisonReport"),
    status = get("suiteStatus"),
    cases = get("cases");
  let mode = "investigate",
    rows: Case[] = [],
    output = "",
    delay = 0;
  const jobs = new Set<() => void>();
  function run<T>(
    payload: object,
    done: (value: T) => void,
    fail: (msg: string) => void,
  ) {
    const stop = startJob(
      payload,
      ({ data }) => {
        jobs.delete(stop);
        if (data.error) fail(data.error);
        else done(data);
      },
      (msg) => {
        jobs.delete(stop);
        fail(msg);
      },
      "Stopped after 750 ms. Try a simpler expression or less text.",
    );
    jobs.add(stop);
  }
  function setMode(next: string) {
    if (next === mode) return;
    mode = next;
    for (const b of modes)
      b.setAttribute("aria-pressed", String(b.dataset.mode === mode));
    const suite = mode === "suite",
      replace = mode === "replace";
    main.dataset.workspace = mode;
    get("suite").hidden = !suite;
    get("learn").hidden = mode !== "learn";
    document.querySelector<HTMLElement>(".columns")!.hidden = suite;
    get("replacePanel").hidden = get("guidePanel").hidden = !replace;
    document.querySelector<HTMLElement>(".breakdown")!.hidden = replace;
    get("investigation").hidden = replace;

    if (mode !== "investigate") button("matchesTab").click();
    if (replace) toggle(false);
    else refresh();
  }
  modes.forEach((b) => (b.onclick = () => setMode(b.dataset.mode!)));
  // Following a diagram requires the playback controls to be visible.
  button("follow").addEventListener(
    "click",
    () => {
      if (mode !== "investigate") setMode("investigate");
    },
    true,
  );
  function toggle(show: boolean) {
    compare.hidden = !show;
    button("compareToggle").setAttribute("aria-expanded", String(show));
    if (show && !other.value) {
      other.value = pattern.value;
      options.value = flags();
    }
    refresh();
    if (show) {
      other.focus();
      other.select();
    }
  }
  button("compareToggle").onclick = () => toggle(!!compare.hidden);
  button("closeCompare").onclick = () => {
    toggle(false);
    button("compareToggle").focus();
  };
  other.oninput = options.oninput = template.oninput = () => refresh();
  source.oninput = () => {
    subject.value = source.value;
    subject.dispatchEvent(new Event("input"));
  };
  button("swapPatterns").onclick = () => {
    const b = other.value,
      f = options.value;
    other.value = pattern.value;
    options.value = flags();
    load(["", b, f, subject.value]);
  };
  button("compareSample").onclick = () => {
    other.value = String.raw`(\d{4})[-/](\d{2})[-/](\d{2})`;
    options.value = "g";
    load([
      "",
      String.raw`(\d{4})-(\d{2})-(\d{2})`,
      "g",
      "2026-03-15 and 2026/03/16",
    ]);
  };
  button("replaceSample").onclick = () => {
    template.value = "$<first> $<last>";
    load([
      "",
      String.raw`(?<last>\w+), (?<first>\w+)`,
      "g",
      "Smith, Jane\nChen, Sam",
    ]);
  };
  const syntax = [
    ["$&", "Entire match"],
    ["$1", "First capture · $1 to $99"],
    ["$<name>", "Named capture"],
    ["$$", "Literal dollar sign"],
    ["$`", "Text before the match"],
    ["$'", "Text after the match"],
  ];
  for (const [key, hint] of syntax) {
    const b = action("", () => {
      if (
        template.value.length +
          key.length -
          (template.selectionEnd - template.selectionStart) >
        template.maxLength
      )
        return;
      const at = template.selectionStart;
      template.setRangeText(key, at, template.selectionEnd, "end");
      template.focus();
      if (key === "$<name>") template.setSelectionRange(at + 2, at + 6);
      refresh();
    });
    b.append(node("code", key), hint);
    get("substitutions").append(b);
  }
  button("copyResult").onclick = async () => {
    const snapshot = output;
    try {
      await navigator.clipboard.writeText(snapshot);
      if (output === snapshot)
        get("replaceStatus").textContent = "Output copied";
    } catch {
      info("Copy output", snapshot);
    }
  };
  function replace() {
    const line = get("replaceStatus"),
      out = get("output");
    run<Preview>(
      {
        mode: "replace",
        pattern: pattern.value,
        flags: flags(),
        text: subject.value,
        template: template.value,
      },
      (data) => {
        output = data.output;
        let pos = 0;
        for (const [a, b] of data.edits) {
          out.append(output.slice(pos, a), node("mark", output.slice(a, b)));
          pos = b;
        }
        out.append(output.slice(pos));
        line.textContent =
          data.edits.length +
          " replacement" +
          (data.edits.length === 1 ? "" : "s") +
          (output === "" ? " · Empty output" : "");
        button("copyResult").disabled = false;
      },
      (e) => (line.textContent = e),
    );
  }

  function inspect(row: Case, trace: boolean) {
    toggle(false);
    setMode("investigate");
    load(["", pattern.value, flags(), row.input]);
    const tab = button(trace ? "traceTab" : "matchesTab");
    tab.click();
    tab.focus({ preventScroll: true });
    get("subject").closest("section")!.scrollIntoView({ block: "start" });
  }
  function redraw() {
    get("fileMessage").textContent = "";
    cases.replaceChildren();
    rows.forEach((row, i) => {
      const card = node("div", "", "caseRow");
      const input = field(
        row.input,
        (v) => {
          row.input = v;
          refresh();
        },
        true,
      );
      const kind = node("select");
      for (const [key, label] of Object.entries(kinds))
        kind.add(new Option(label, key));
      kind.value = row.kind;
      const group = field(row.group, (v) => {
        row.group = v;
        refresh();
      });
      group.placeholder = "1 or name";
      const value = field(
        row.value,
        (v) => {
          row.value = v;
          refresh();
        },
        true,
      );
      const expect = node("div", "", "expectFields");
      function expectation() {
        expect.replaceChildren(labeled("Expectation", kind));
        if (row.kind === "capture") expect.append(labeled("Group", group));
        if (!["none", "match"].includes(row.kind)) {
          const count = row.kind === "count";
          value.inputMode = count ? "numeric" : "text";
          value.placeholder = count ? "0" : "Empty string";
          expect.append(labeled(count ? "Count" : "Expected text", value));
        }
      }
      kind.onchange = () => {
        row.kind = kind.value as Case["kind"];
        row.value = value.value = "";
        expectation();
        refresh();
      };
      expectation();
      const actual = node("div", "", "outcomes");
      const tools = node("div", "", "caseActions");
      const duplicate = action("Duplicate", () => {
        rows.splice(i + 1, 0, { ...row });
        redraw();
        focusRow(i + 1);
      });
      duplicate.disabled = rows.length >= maxCases;
      tools.append(
        action("Investigate", () => inspect(row, false)),
        action("Trace", () => inspect(row, true)),
        duplicate,
        action("Remove", () => {
          rows.splice(i, 1);
          redraw();
        }),
      );
      card.append(labeled("Input " + (i + 1), input), expect, actual, tools);
      cases.append(card);
    });
    button("addCase").disabled = button("fromSubject").disabled =
      rows.length >= maxCases;
    refresh();
  }
  function focusRow(i: number) {
    cases.children[i]?.querySelector("textarea")?.focus();
  }
  function add(text: string) {
    if (text.length > maxInput) {
      get("fileMessage").textContent =
        "Each case accepts up to 10,000 characters.";
      return;
    }
    rows.push(blank(text));
    redraw();
    focusRow(rows.length - 1);
  }
  button("addCase").onclick = () => add("");
  button("fromSubject").onclick = () => add(subject.value);
  function apply(data: Suite) {
    if (
      rows.length &&
      !confirm(
        "Replace your current cases, pattern and flags? Export JSON first to keep a copy.",
      )
    )
      return;
    rows = data.cases;
    toggle(false);
    redraw();
    load(["", data.pattern, data.flags, subject.value]);
    get("fileMessage").textContent = "";
  }
  button("suiteSample").onclick = () =>
    apply({
      version: 1,
      pattern: String.raw`^ORD-(?<id>\d{4})$`,
      flags: "",
      cases: [
        blank("ORD-1024"),
        { ...blank("ORD-12"), kind: "none" },
        { ...blank("ORD-0072"), kind: "capture", group: "id", value: "0072" },
        { ...blank("ORD-3020"), kind: "exact", value: "ORD-3020" },
        { ...blank("ORD-0001"), kind: "count", value: "1" },
        blank("ORD-12345"),
      ],
    });
  const file = get<HTMLInputElement>("suiteFile");
  button("importSuite").onclick = () => file.click();
  file.onchange = async () => {
    const selected = file.files?.[0];
    file.value = "";
    if (!selected) return;
    try {
      if (selected.size > maxFile) throw Error("Choose a suite under 2 MB.");
      apply(readSuite(await selected.text()));
    } catch (e) {
      get("fileMessage").textContent =
        "Import failed. " +
        (e instanceof SyntaxError
          ? "Choose a valid JSON file."
          : (e as Error).message);
    }
  };
  button("exportSuite").onclick = () => {
    const data: Suite = {
      version: 1,
      pattern: pattern.value,
      flags: flags(),
      cases: rows,
    };
    get("fileMessage").textContent = "";
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: "application/json",
    });
    if (blob.size > maxFile) {
      get("fileMessage").textContent =
        "Suite exceeds 2 MB. Shorten your cases before exporting.";
      return;
    }
    const a = node("a");
    a.href = URL.createObjectURL(blob);
    a.download = "regex-theatre-tests.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  };
  type Batch = { outcomes: Outcome[] };
  function suiteRun() {
    const results: (Outcome[] | string | undefined)[] = [];
    const count = compare.hidden ? 1 : 2;
    function show() {
      const totals: string[] = [];
      for (let i = 0; i < count; i++) {
        const r = results[i];
        const prefix = count === 1 ? "" : i ? "B · " : "A · ";
        totals.push(
          prefix +
            (!r
              ? "Running…"
              : typeof r === "string"
                ? r
                : r.filter((o) => o.pass).length +
                  " of " +
                  rows.length +
                  " passed" +
                  (r.some((o) => o.pass === null) ? " · incomplete" : "")),
        );
      }
      status.textContent = totals.join("   /   ");
      if (count === 2) {
        const summary = get("comparisonCases");
        summary.textContent = "Suite  ·  " + status.textContent;
        const [a, b] = results;
        if (Array.isArray(a) && Array.isArray(b)) {
          const changes: string[][] = [];
          a.forEach((x, i) => {
            const y = b[i],
              tags: string[] = [];
            if (!x.matched && y.matched) tags.push("New match");
            if (x.matched && !y.matched) tags.push("Lost match");
            if (x.pass === true && y.pass === false) tags.push("Regression");
            if (x.pass === false && y.pass === true) tags.push("Fixed");
            if (tags.length)
              changes.push([
                "#" +
                  (i + 1) +
                  " " +
                  JSON.stringify(rows[i].input.slice(0, 60)),
                tags.join(" · "),
              ]);
          });
          if (changes.length)
            summary.append(
              table(["Suite input", "Change from A to B"], changes),
            );
          else
            summary.append(
              node(
                "p",
                "No changes in match presence or pass/fail status among completed checks.",
                "fine",
              ),
            );
        }
      }
      cases.querySelectorAll(".outcomes").forEach((cell, j) => {
        cell.replaceChildren();
        for (let i = 0; i < count; i++) {
          const r = results[i];
          if (!Array.isArray(r)) continue;
          const item = r[j];
          const label =
            item.pass === null ? "Incomplete" : item.pass ? "Pass" : "Fail";
          cell.append(
            node(
              "b",
              (count === 1 ? "" : i ? "B · " : "A · ") + label,
              item.pass ? "green" : "orange",
            ),
            node("code", item.actual),
          );
        }
      });
    }
    function side(i: number, p: string, f: string) {
      if (!p) {
        results[i] = "Enter a pattern";
        show();
        return;
      }
      run<Batch>(
        { mode: "suite", pattern: p, flags: f, cases: rows },
        (data) => {
          results[i] = data.outcomes;
          show();
        },
        (e) => {
          results[i] = e;
          show();
        },
      );
    }
    side(0, pattern.value, flags());
    if (count === 2) side(1, other.value, options.value);
  }
  function compareRun() {
    if (!pattern.value || !other.value) {
      report.textContent = "Enter both patterns to compare.";
      return;
    }
    const pair: (Side | string)[] = [];
    function done(i: number, result: Side | string) {
      pair[i] = result;
      const [a, b] = pair;
      if (!a || !b) return;
      if (typeof a === "string" || typeof b === "string") {
        report.textContent = pair
          .map((r, j) =>
            typeof r === "string" ? (j ? "B · " : "A · ") + r : "",
          )
          .filter(Boolean)
          .join(" · ");
        return;
      }
      const { report: summary, lines } = differences(
        a.result,
        b.result,
        subject.value,
      );
      const count = (s: Side) =>
        String(s.result.hits.length) + (s.result.limited ? "+" : "");
      report.replaceChildren(
        node(
          "p",
          (!a.result.hits.length && b.result.hits.length
            ? "New match · "
            : a.result.hits.length && !b.result.hits.length
              ? "Lost match · "
              : "") + summary,
        ),
        ...(JSON.stringify(a.result.names) !== JSON.stringify(b.result.names)
          ? [
              node(
                "p",
                "Captures changed · A " +
                  (a.result.names
                    .map((n, i) => n || "#" + (i + 1))
                    .join(", ") || "none") +
                  " → B " +
                  (b.result.names
                    .map((n, i) => n || "#" + (i + 1))
                    .join(", ") || "none"),
                "fine",
              ),
            ]
          : []),
        table(
          ["Test string", "Pattern A", "Pattern B"],
          [
            ["Matches", count(a), count(b)],
            [
              "Capture groups",
              String(a.result.names.length),
              String(b.result.names.length),
            ],
            [
              "Simulated steps",
              String(a.stats?.total ?? "—"),
              String(b.stats?.total ?? "—"),
            ],
            [
              "Backtracks",
              String(a.stats?.retries ?? "—"),
              String(b.stats?.retries ?? "—"),
            ],
          ],
        ),
      );
      for (const [i, s] of [a, b].entries())
        if (s.reason)
          report.append(node("p", (i ? "B" : "A") + " · " + s.reason, "fine"));
      if (lines.length)
        report.append(
          table(["Differences · first 50", "Pattern A", "Pattern B"], lines),
        );
    }
    for (const [i, p, f] of [
      [0, pattern.value, flags()],
      [1, other.value, options.value],
    ] as const)
      run<Side>(
        { mode: "compare", pattern: p, flags: f, text: subject.value },
        (data) => done(i, data),
        (e) => done(i, e),
      );
  }
  function refresh() {
    clearTimeout(delay);
    jobs.forEach((cancel) => cancel());
    jobs.clear();
    const suite = mode === "suite",
      replaceMode = mode === "replace",
      comparing = !compare.hidden;
    if (replaceMode) {
      output = "";
      get("output").replaceChildren();
      button("copyResult").disabled = true;
      get("replaceStatus").textContent = pattern.value
        ? "Updating…"
        : "Enter a pattern";
    }
    get("comparisonCases").hidden = !comparing || !rows.length;
    get("comparisonCases").textContent = "Running suite…";
    if (comparing) {
      if (source.value !== subject.value) source.value = subject.value;
      get("patternA").textContent = "/" + pattern.value + "/" + flags();
      const visual = get("patternDiff");
      visual.replaceChildren();
      const edits = diff(
        get("patternA").textContent!,
        "/" + other.value + "/" + options.value,
      );
      for (const side of ["remove", "add"]) {
        const line = node("div"),
          code = node("code");
        line.append(node("b", side === "remove" ? "A −" : "B +"), code);
        for (const e of edits)
          if (e.kind === "same" || e.kind === side)
            code.append(
              node(
                e.kind === "same" ? "span" : side === "remove" ? "del" : "ins",
                e.text,
              ),
            );
        visual.append(line);
      }
      report.textContent = "Comparing…";
      button("swapPatterns").disabled =
        !other.value ||
        /[^gimsuyvd]/.test(options.value) ||
        new Set(options.value).size !== options.value.length ||
        (options.value.includes("u") && options.value.includes("v"));
    }
    if (suite) {
      status.textContent = rows.length
        ? "Running…"
        : "Add a case or try the example.";
      cases.querySelectorAll(".outcomes").forEach((el) => el.replaceChildren());
    }
    const learning = mode === "learn";
    if (learning)
      lessons.show(
        pattern.value ? "Checking…" : "Enter a pattern or load a starter.",
      );
    if (!suite && !replaceMode && !comparing && !learning) return;
    delay = window.setTimeout(() => {
      if (replaceMode && pattern.value) replace();
      if ((suite || comparing) && rows.length) suiteRun();
      if (learning && pattern.value)
        run<Batch & { nested: boolean }>(
          lessons.payload(),
          (data) => lessons.show("", data.outcomes, data.nested),
          (msg) => lessons.show(msg),
        );
      if (comparing) compareRun();
    }, 180);
  }
  return {
    refresh,
    suite: (): Suite => ({
      version: 1,
      pattern: pattern.value,
      flags: flags(),
      cases: rows,
    }),
    append(extra: Case[]) {
      const first = rows.length;
      rows.push(...extra.slice(0, maxCases - first));
      redraw();
      focusRow(first);
    },
    investigate() {
      setMode("investigate");
    },
    compareVersions(a: string[], b: string[]) {
      if (mode === "replace") setMode("investigate");
      load(["", a[0], a[1], subject.value]);
      other.value = b[0];
      options.value = b[1];
      toggle(true);
    },
    preview(value: string) {
      if (
        !compare.hidden &&
        other.value !== pattern.value &&
        other.value !== value &&
        !confirm("Replace the current Pattern B with this suggestion?")
      )
        return;
      if (mode === "replace") setMode("investigate");
      other.value = value;
      options.value = flags();
      toggle(true);
      compare.scrollIntoView({ block: "nearest" });
    },
  };
}
