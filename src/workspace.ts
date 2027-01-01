import { diff } from "./director-model";
import { createLessons } from "./lessons";
import { startJob } from "./worker-job";
import {
  differences,
  substitutionAdvice,
  kinds,
  maxCases,
  maxFile,
  maxInput,
  readSuite,
  validFlags,
  maxDraftBytes,
  type FullDraft,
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
  remember: (kind?: "cases" | "template" | "comparison") => boolean,
  keep: () => boolean,
  checkDraft: () => void,
  acceptComparison: () => void,
  acceptSuite: () => void,
  reviewDraft: (draft: FullDraft) => void,
  info: (title: string, body: string) => void,
) {
  const lessons = createLessons(
    (args) => {
      if (remember()) load(args);
    },
    pattern,
    subject,
    flags,
  );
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
  // Pattern B borrows the editor during diagnosis. Drafts retain the original A/B order.
  let inspection:
    | {
        original: string;
        index: number;
        comparing: boolean;
        a?: { pattern: string; flags: string };
        initialPattern: string;
        initialFlags: string;
        details: string;
      }
    | undefined;
  const savedExpectations = new WeakMap<
    Case,
    Partial<Record<Case["kind"], string>>
  >();
  function draftPattern() {
    return inspection?.a ?? { pattern: pattern.value, flags: flags() };
  }
  function endInspection() {
    inspection = undefined;
    get("caseContext").hidden = true;
    get("casePattern").textContent = get("caseDetails").textContent = "";
    main.removeAttribute("data-inspecting");
    button("copyInspection").hidden = true;
  }
  button("returnSuite").onclick = () => setMode("suite");
  function setMode(next: string) {
    if (next === mode) return;
    const returning = next === "suite" ? inspection : undefined;
    if (returning) {
      const input =
        subject.value === rows[returning.index]?.input
          ? returning.original
          : subject.value;
      const a = draftPattern();
      endInspection();
      load(["", a.pattern, a.flags, input]);
    }
    mode = next;
    for (const b of modes)
      b.setAttribute("aria-pressed", String(b.dataset.mode === mode));
    const suite = mode === "suite",
      replace = mode === "replace";
    main.dataset.workspace = mode;
    get("suite").hidden = !suite;
    get("learn").hidden = mode !== "learn";
    get("files").hidden = mode !== "files";
    document.querySelector<HTMLElement>(".columns")!.hidden =
      suite || mode === "files";
    get("replacePanel").hidden = get("guidePanel").hidden = !replace;
    document.querySelector<HTMLElement>(".breakdown")!.hidden = replace;
    get("investigation").hidden = replace;

    if (mode !== "investigate") button("matchesTab").click();
    if (replace || mode === "files") toggle(false);
    else refresh();
    if (returning) {
      if (returning.comparing) toggle(true, false);
      focusRow(returning.index);
    }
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
  function toggle(show: boolean, initialize = true) {
    compare.hidden = !show;
    button("compareToggle").setAttribute("aria-expanded", String(show));
    if (show && initialize && !other.value && !options.value) {
      other.value = pattern.value;
      options.value = flags();
      acceptComparison();
    }
    refresh();
    if (show && initialize) {
      other.focus();
      other.select();
    }
  }
  button("compareToggle").onclick = () => {
    if (inspection?.comparing) setMode("suite");
    else toggle(!!compare.hidden);
  };
  button("suiteTop").onclick = () => {
    button("exportSuite").focus({ preventScroll: true });
    get("suite").scrollIntoView({ block: "start" });
  };
  button("closeCompare").onclick = () => {
    toggle(false);
    button("compareToggle").focus();
  };
  function revealPattern() {
    const full = get("fullB");
    full.hidden =
      other.clientWidth === 0 || other.scrollWidth <= other.clientWidth;
    full.textContent = full.hidden ? "" : other.value;
  }
  new ResizeObserver(revealPattern).observe(other);
  const expandReport = button("showReport");
  expandReport.onclick = () => {
    const expanded = report.classList.toggle("expanded");
    expandReport.setAttribute("aria-expanded", String(expanded));
    expandReport.textContent = expanded
      ? "Collapse comparison"
      : "Show full comparison";
    if (!expanded) report.scrollTop = 0;
    report.scrollIntoView({ block: "start" });
  };
  new ResizeObserver(() => {
    expandReport.hidden =
      !report.classList.contains("expanded") &&
      report.scrollHeight <= report.clientHeight;
  }).observe(report);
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
    if (!remember("comparison")) return;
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
    if (!remember("template")) return;
    template.value = "$<first> $<last>";
    load([
      "",
      String.raw`(?<last>\w+), (?<first>\w+)`,
      "g",
      "Smith, Jane\nChen, Sam",
    ]);
    get("replacePanel").scrollIntoView({ block: "center" });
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
      showSubstitutions(captures);
      refresh();
    });
    b.append(node("code", key), node("span", hint));
    get("substitutions").append(b);
  }
  let captures: string[] | undefined;
  function showSubstitutions(names?: string[]) {
    captures = names;
    const labels = get("substitutions").querySelectorAll("span");
    labels[1].textContent =
      names && !names.length
        ? "No captures · inserts literal $1"
        : syntax[1][1];
    labels[2].textContent =
      names && !names.some(Boolean)
        ? "No named groups · inserts literal text"
        : syntax[2][1];
    const note = get("replacementNote");
    note.textContent = names ? substitutionAdvice(template.value, names) : "";
    note.hidden = !note.textContent;
  }
  template.addEventListener("input", () => showSubstitutions(captures));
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

  function inspect(row: Case, trace: boolean, side: number, outcome: Outcome) {
    const original = subject.value;
    if ((row.input !== original || side) && !keep()) return;
    const comparing = !compare.hidden;
    const a = side ? draftPattern() : undefined;
    const initialPattern = side ? other.value : pattern.value;
    const initialFlags = side ? options.value : flags();
    const index = rows.indexOf(row);
    const expected =
      kinds[row.kind] +
      (row.kind === "replace" ? " " + JSON.stringify(row.template) : "") +
      (row.kind === "capture" ? " " + row.group : "") +
      (["match", "none"].includes(row.kind)
        ? ""
        : " = " + JSON.stringify(row.value));
    const details = "Expected · " + expected + " / Actual · " + outcome.actual;
    toggle(false);
    setMode("investigate");
    load(["", initialPattern, initialFlags, row.input]);
    inspection = {
      original,
      index,
      comparing,
      a,
      initialPattern,
      initialFlags,
      details,
    };
    main.dataset.inspecting = side ? "B" : "A";
    get("caseContext").hidden = false;
    button("copyInspection").hidden = false;
    get("caseTitle").textContent =
      "Case " + (index + 1) + " · Pattern " + main.dataset.inspecting;
    updateInspection();
    checkDraft();
    const tab = button(trace ? "traceTab" : "matchesTab");
    tab.click();
    tab.focus({ preventScroll: true });
    get("subject").closest("section")!.scrollIntoView({ block: "start" });
  }
  function updateInspection() {
    if (!inspection) return;
    const { a, index, initialPattern, initialFlags, details } = inspection;
    if (a) {
      other.value = pattern.value;
      options.value = flags();
    }
    get("casePattern").textContent = "/" + pattern.value + "/" + flags();
    const edited =
      subject.value !== rows[index]?.input ||
      pattern.value !== initialPattern ||
      flags() !== initialFlags;
    get("caseDetails").textContent =
      (edited ? "Before edits · " : "") + details;
  }
  const removals: { row: Case; index: number }[] = [];
  function resetRemovals() {
    removals.length = 0;
    get("undoRow").hidden = true;
  }
  button("undoRemoval").onclick = () => {
    if (!removals.length || rows.length >= maxCases) return;
    const { row, index } = removals.pop()!;
    rows.splice(index, 0, row);
    redraw();
    focusRow(index);
  };
  function redraw() {
    get("fileMessage").textContent = "";
    cases.before(get("undoRow"));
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
      const replacement = field(
        row.template ?? template.value,
        (v) => {
          row.template = v;
          refresh();
        },
        true,
      );
      replacement.maxLength = 4096;
      const expect = node("div", "", "expectFields");
      const typeLabel = labeled("Expectation", kind);
      expect.append(typeLabel);
      function expectation() {
        while (typeLabel.nextElementSibling)
          typeLabel.nextElementSibling.remove();
        if (row.kind === "replace") {
          row.template = replacement.value;
          expect.append(labeled("Replacement", replacement));
        } else delete row.template;
        if (row.kind === "capture") expect.append(labeled("Group", group));
        if (!["none", "match"].includes(row.kind)) {
          const count = row.kind === "count";
          value.inputMode = count ? "numeric" : "text";
          value.placeholder = count ? "0" : "Empty string";
          expect.append(labeled(count ? "Count" : "Expected text", value));
        }
      }
      kind.onchange = () => {
        const saved = savedExpectations.get(row) ?? {};
        saved[row.kind] = row.value;
        savedExpectations.set(row, saved);
        row.kind = kind.value as Case["kind"];
        row.value = value.value = saved[row.kind] ?? "";
        expectation();
        refresh();
      };
      expectation();
      const actual = node("div", "", "outcomes");
      const tools = node("div", "", "caseActions");
      const duplicate = action("Duplicate", () => {
        const copy = { ...row };
        savedExpectations.set(copy, { ...savedExpectations.get(row) });
        rows.splice(i + 1, 0, copy);
        redraw();
        focusRow(i + 1);
      });
      duplicate.disabled = rows.length >= maxCases;
      tools.append(
        duplicate,
        action("Remove", () => {
          removals.push({ row, index: i });
          rows.splice(i, 1);
          redraw();
          if (rows.length) focusRow(Math.min(i, rows.length - 1));
          else button("addCase").focus();
        }),
      );
      card.append(labeled("Input " + (i + 1), input), expect, actual, tools);
      cases.append(card);
    });
    const last = removals.at(-1);
    const undo = get("undoRow");
    undo.hidden = !last;
    if (last) {
      cases.insertBefore(undo, cases.children[last.index] ?? null);
      get("removedLabel").textContent =
        "Removed case " +
        (last.index + 1) +
        (rows.length >= maxCases ? ". Suite full." : ".");
      button("undoRemoval").disabled = rows.length >= maxCases;
    }
    button("addCase").disabled = button("fromSubject").disabled =
      rows.length >= maxCases;
    refresh();
  }
  function focusRow(i: number) {
    cases.querySelectorAll(".caseRow")[i]?.querySelector("textarea")?.focus();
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
  function apply(data: Suite, reviewed = false) {
    if (
      !reviewed &&
      rows.length &&
      !confirm(
        "Replace your current cases, pattern and flags? Export JSON first to keep a copy.",
      )
    )
      return false;
    if (!remember("cases")) return false;
    resetRemovals();
    rows = data.cases;
    toggle(false);
    redraw();
    load(["", data.pattern, data.flags, subject.value]);
    get("fileMessage").textContent = "";
    return true;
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
      if (selected.size > maxDraftBytes)
        throw Error("Choose a draft up to 16 MB or a suite up to 2 MB.");
      const data = readSuite(await selected.text());
      if ("subject" in data) {
        get("fileMessage").textContent = "";
        reviewDraft(data);
        return;
      }
      if (selected.size > maxFile) throw Error("Choose a suite up to 2 MB.");
      apply(data);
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
    acceptSuite();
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
        const failed = Array.isArray(r)
          ? r.filter((o) => o.pass === false).length
          : 0;
        totals.push(
          prefix +
            (failed ? failed + " failed · " : "") +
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
      const failedIndex = rows.findIndex((_, j) =>
        results.some((r) => Array.isArray(r) && r[j].pass === false),
      );
      const jump = button("firstFailure");
      jump.hidden = failedIndex < 0;
      jump.onclick = () => focusRow(failedIndex);
      const complete = results.filter(Array.isArray).length === count;
      const clean =
        complete &&
        results.every((r) => Array.isArray(r) && r.every((o) => o.pass));
      const problem = results.some(
        (r) =>
          typeof r === "string" || (Array.isArray(r) && r.some((o) => !o.pass)),
      );
      for (const el of [status, get("comparisonCases")])
        el.dataset.state = clean ? "pass" : problem ? "warning" : "";
      status.replaceChildren(...totals.map((total) => node("span", total)));

      if (count === 2) {
        const summary = get("suiteDiff");
        summary.textContent = "Suite  ·  " + totals.join(" / ");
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
          const suffix = count === 1 ? "" : i ? " B" : " A";
          const actions = node("div", "", "inspectActions");
          actions.append(
            action("Investigate" + suffix, () =>
              inspect(rows[j], false, i, item),
            ),
            action("Trace" + suffix, () => inspect(rows[j], true, i, item)),
          );
          cell.append(actions);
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
    if (count === 2) {
      if (validFlags(options.value)) side(1, other.value, options.value);
      else {
        results[1] = "Check Flags B";
        show();
      }
    }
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
        report.classList.add("warning");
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
          "Test string · " +
            JSON.stringify(subject.value.slice(0, 100)) +
            (subject.value.length > 100 ? "…" : ""),
          "metricInput",
        ),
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
    document
      .querySelectorAll<HTMLElement>("#lintList [data-impact]")
      .forEach((n) => (n.textContent = n.dataset.impact!));
    updateInspection();
    checkDraft();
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
    get("suiteDiff").hidden = !comparing || !rows.length;
    get("suiteDiff").textContent = "Running suite…";
    status.dataset.state = get("comparisonCases").dataset.state = "";

    if (comparing) {
      if (source.value !== subject.value) source.value = subject.value;
      revealPattern();
      get("suiteContext").hidden = !suite || !rows.length;
      report.scrollTop = 0;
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
      const valid = validFlags(options.value);
      report.classList.toggle("warning", !valid);
      report.textContent = valid
        ? "Comparing…"
        : "Fix Flags B to compare. Use g, i, m, s, u, y, v or d once each. Choose either u or v.";
      options.setAttribute("aria-invalid", String(!valid));
      button("swapPatterns").disabled = !other.value || !valid;
    }
    if (suite) {
      button("firstFailure").hidden = true;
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
      if (comparing && validFlags(options.value)) compareRun();
    }, 180);
  }
  return {
    refresh,
    endInspection,
    draftPattern,
    showSubstitutions,
    remember,
    recipeSuite(data: Suite) {
      if (apply(data)) setMode("suite");
    },
    applySuite(data: Suite) {
      if (!apply(data, true)) return false;
      setMode("suite");
      return true;
    },
    restoreFull(data: FullDraft) {
      resetRemovals();
      rows = data.cases;
      template.value = data.replacement;
      other.value = data.comparison.pattern;
      options.value = data.comparison.flags;
      load(["", data.pattern, data.flags, data.subject]);
      redraw();
      refresh();
      get("fileMessage").textContent = "";
    },
    snapshot() {
      const state = {
        mode: inspection?.a ? "suite" : mode,
        comparing: inspection?.comparing ?? !compare.hidden,
        values: rows.map((row) => ({ ...savedExpectations.get(row) })),
        b: other.value,
        flags: options.value,
        template: template.value,
        cases: structuredClone(rows),
      };
      return () => {
        resetRemovals();
        rows = state.cases;
        rows.forEach((row, i) => savedExpectations.set(row, state.values[i]));
        template.value = state.template;
        setMode(state.mode);
        toggle(state.comparing);
        other.value = state.b;
        options.value = state.flags;
        redraw();
        refresh();
      };
    },
    suite: (): Suite => ({
      version: 1,
      pattern: pattern.value,
      flags: flags(),
      cases: rows,
    }),
    showSuite() {
      setMode("suite");
    },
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
      if (inspection?.a) setMode("suite");
      if (!keep()) return;
      if (mode === "replace" || mode === "files") setMode("investigate");
      load(["", a[0], a[1], subject.value]);
      other.value = b[0];
      options.value = b[1];
      toggle(true);
    },
    preview(value: string, recipeFlags?: string) {
      if (inspection?.a) setMode("suite");
      if (
        (other.value || options.value) &&
        (options.value !== (recipeFlags ?? flags()) ||
          (other.value !== pattern.value && other.value !== value)) &&
        (!confirm(
          "Save the current comparison in History and replace Pattern B and its flags with this suggestion?",
        ) ||
          !keep())
      )
        return;
      if (mode === "replace" || mode === "files") setMode("investigate");
      other.value = value;
      options.value = recipeFlags ?? flags();
      toggle(true);
      compare.scrollIntoView({ block: "nearest" });
    },
  };
}
