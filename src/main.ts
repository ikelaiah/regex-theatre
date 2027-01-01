import { createDirector } from "./director";
import { setupDraftImport } from "./draft-import";
import { createDraftGuard } from "./draft";
import { createCoach } from "./coach";
import { createWorkspace } from "./workspace";
import "./workspace.css";
import { setupWorkshop } from "./workshop";
import { createPlayer } from "./player";
import {
  createIcons,
  Replace,
  ListChecks,
  GitCompare,
  Upload,
  ShieldCheck,
  Download,
  Sun,
  Moon,
  Layers,
  ChevronDown,
  Copy,
  Trash2,
  ScanSearch,
  BookOpen,
  X,
  Check,
  Workflow,
  Minus,
  Plus,
  Maximize,
  Gauge,
  Route,
  RotateCcw,
  StepBack,
  StepForward,
  Play,
  Pause,
  Undo2,
} from "lucide";
import { startJob } from "./worker-job";
import type { Result, Token } from "./engine";

// Capture only the original static document, before any user interaction.
const clean = "<!doctype html>\n" + document.documentElement.outerHTML;
const $ = <T extends HTMLElement = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)!;
function element(tag: string, text = "", cls = "") {
  const el = document.createElement(tag);
  el.className = cls;
  el.textContent = text;
  return el;
}
function icons() {
  createIcons({
    icons: {
      Replace,
      ListChecks,
      GitCompare,
      Upload,
      ShieldCheck,
      Download,
      Sun,
      Moon,
      Layers,
      ChevronDown,
      Copy,
      Trash2,
      ScanSearch,
      BookOpen,
      X,
      Check,
      Workflow,
      Minus,
      Plus,
      Maximize,
      Gauge,
      Route,
      RotateCcw,
      StepBack,
      StepForward,
      Play,
      Pause,
      Undo2,
    },
  });
}
const pattern = $<HTMLInputElement>("#pattern"),
  subject = $<HTMLTextAreaElement>("#subject");
const syntax = $("#syntax"),
  highlights = $("#highlights"),
  lines = $("#lines"),
  results = $("#results"),
  tokens = $("#tokens");
const examples = {
  "Match text": [
    [
      "Email addresses",
      String.raw`(\w+)@(\w+\.\w+)`,
      "g",
      "Contact: hello@example.com\nSupport: help@studio.io\nFeedback: team@theatre.dev\nNo email on this line.",
    ],
    ["Optional plural", "(cat|dog)s?", "g", "cat dogs cats dog"],
  ],
  "Diagnose a mismatch": [
    ["Wrong date separator", String.raw`^\d{4}-\d{2}-\d{2}$`, "", "2026/03/15"],
    ["Missing digits", String.raw`ID-\d{4}`, "g", "ID-1234 and ID-12"],
    ["Failed match", "^a+b$", "", "aaac"],
  ],
  "Compare backtracking costs": [
    ["Nested repetition", "(a+)+$", "", "aaaaa!"],
    ["Overlapping alternatives", "(a|aa)+$", "", "aaaa"],
    ["Competing wildcards", ".*.*end", "", "a short line"],
  ],
  "Trace matching choices": [
    ["Greedy backtracking", "a+ab", "", "aaab"],
    ["Lazy repetition", "a+?b", "", "aaab"],
    ["Alternative paths", "(cat|car)s", "", "cars"],
  ],
  "Extract values": [
    [
      "Dates",
      String.raw`(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})`,
      "g",
      "Opening night: 2026-03-12\nFinal show: 2026-04-19",
    ],
    [
      "Repeated words",
      String.raw`\b(\w+)\s+\1\b`,
      "gi",
      "The the show must go on.\nEncore encore!",
    ],
    [
      "Hex colors",
      String.raw`#([a-f0-9]{6}|[a-f0-9]{3})\b`,
      "gi",
      "Curtain #bd3048\nLights #FA0",
    ],
  ],
  "Check surrounding text": [
    [
      "Positive lookahead",
      String.raw`\d+(?= seats)`,
      "g",
      "Row 3 has 12 seats.\nRow 4 has 8 seats.",
    ],
    ["Currency lookbehind", String.raw`(?<=\$)\d+`, "g", "$42 or 15 credits"],
    ["Negative lookbehind", String.raw`(?<!#)\b\w+\b`, "g", "#red blue"],
    ["Negative lookahead", String.raw`(?!(a)b)a\1`, "g", "ab ac"],
  ],
  "Validate text": [
    ["Password checks", String.raw`^(?=.*[A-Z])(?=.*\d).{8,}$`, "", "Stage123"],
    [
      "Paired quotes",
      String.raw`(?<quote>["']).*?\k<quote>`,
      "g",
      `"hello" and 'world'`,
    ],
  ],
};
const flags: Record<string, string> = {
  g: "Global · Find every match",
  i: "Ignore case",
  m: "Multiline · Let ^ and $ match line boundaries",
  s: "Dot matches newlines",
  u: "Unicode · A dot matches a whole code point, even beyond U+FFFF",
  v: "Unicode sets · [[a-z]&&[aeiou]] matches vowels",
  y: "Sticky · /a/y fails at 0 in “ba” instead of skipping b",
  d: "Indices · export match.indices, e.g. [0, 2] for “ab”. Positions always shown here.",
};
let active = "g";
function load([name, source, options, text]: string[]) {
  workspace.endInspection();
  resetClear();
  pattern.value = source;
  subject.value = text;
  active = options;
  if (sample) {
    guard.accept(
      "pattern",
      "flags",
      ...(sample === "cases" ? [] : (["subject"] as const)),
      ...(sample === "editors" ? [] : [sample]),
    );
    guard.loadedSample();
    sample = undefined;
  }
  subject.scrollTop = subject.scrollLeft = pattern.scrollLeft = 0;
  const lesson = name === "Missing digits";
  if (lesson) {
    workspace.investigate();
    $("#matchesTab").click();
  }
  update(lesson);
}
const search = $<HTMLInputElement>("#sampleSearch");
for (const [goal, items] of Object.entries(examples)) {
  const group = element("div");
  group.append(element("h3", goal));
  $("#sampleList").append(group);
  for (const example of items) {
    const b = element("button", example[0]);
    b.onclick = () => {
      if (!remember()) {
        closeMenus();
        $("#examples").focus();
        return;
      }
      load(example);
      $("#examples").focus();
      closeMenus();
    };
    if (example[0] === "Missing digits")
      $("#tryLesson").onclick = () => b.click();
    group.append(b);
  }
}
function filterExamples() {
  const term = search.value.trim().toLowerCase();
  $("#tryLesson").hidden = !!term;
  const list = $("#sampleList");
  for (const group of list.querySelectorAll<HTMLElement>(":scope > div")) {
    const goal = group.querySelector("h3")!.textContent!.toLowerCase();
    for (const button of group.querySelectorAll("button"))
      button.hidden =
        !(
          button.textContent === "Missing digits" &&
          ("lesson " + $("#tryLesson").textContent).toLowerCase().includes(term)
        ) &&
        !goal.includes(term) &&
        !button.textContent!.toLowerCase().includes(term);
    group.hidden = !group.querySelector("button:not([hidden])");
  }
  $("#noSamples").hidden = !!list.querySelector("button:not([hidden])");
  list.scrollTop = 0;
}
search.oninput = filterExamples;
search.onkeydown = (event) => {
  if (event.key !== "Enter" || event.isComposing) return;
  event.preventDefault();
  $("#sampleList button:not([hidden])")?.click();
};
for (const [flag, name] of Object.entries(flags)) {
  const b = element("button");
  b.append(element("code", flag), name);
  b.dataset.flag = flag;
  b.onclick = () => {
    active = active.includes(flag)
      ? active.replace(flag, "")
      : active.replace(flag === "u" ? "v" : flag === "v" ? "u" : "!", "") +
        flag;
    update();
  };
  $("#options").append(b);
}
function closeMenus() {
  document.querySelectorAll<HTMLElement>(".menu").forEach((m) => {
    m.hidden = true;
    m.previousElementSibling!.setAttribute("aria-expanded", "false");
  });
}
document.querySelectorAll<HTMLButtonElement>(".popup>button").forEach((b) => {
  b.onclick = () => {
    const menu = b.nextElementSibling as HTMLElement,
      show = menu.hidden;
    closeMenus();
    menu.hidden = !show;
    b.setAttribute("aria-expanded", String(show));
    if (show && menu.id === "samples") {
      search.value = "";
      filterExamples();
      if (
        matchMedia("(pointer: fine)").matches ||
        (document.activeElement === b && b.matches(":focus-visible"))
      )
        search.focus();
    }
  };
});
$("#toolsList").addEventListener(
  "click",
  (event) => {
    if ((event.target as Element).closest("button")) {
      closeMenus();
      $("#toolsToggle").focus();
    }
  },
  true,
);
document.addEventListener("click", (e) => {
  if (!(e.target as Element).closest(".popup")) closeMenus();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    const popup = document.querySelector<HTMLButtonElement>(
      '.popup > button[aria-expanded="true"]',
    );
    if (popup) {
      e.preventDefault();
      closeMenus();
      popup.focus();
    }
  }
});
const wideDialog = $<HTMLDialogElement>("#patternDialog");
const wide = $<HTMLTextAreaElement>("#wholePattern");
function expandPattern() {
  const { selectionStart, selectionEnd } = pattern;
  wide.value = pattern.value;
  wideDialog.showModal();
  wide.focus();
  wide.setSelectionRange(selectionStart, selectionEnd);
}
$("#expandPattern").onclick = $("#overflowHint").onclick = expandPattern;
$("#donePattern").onclick = () => wideDialog.close();
wideDialog.onclose = () => {
  pattern.setSelectionRange(wide.selectionStart, wide.selectionEnd);
  wide.value = "";
  sync();
};
wide.oninput = () => {
  // The compact field is single-line. Keep explicit line breaks as regex escapes.
  if (wide.value.includes("\n")) {
    const caret = wide.value
      .slice(0, wide.selectionStart)
      .replaceAll("\n", "\\n").length;
    const escaped = wide.value.replaceAll("\n", "\\n");
    if (escaped.length > pattern.maxLength) {
      wide.value = pattern.value;
      $("#wideError").textContent = "That edit exceeds 4,096 characters.";
      return;
    }
    wide.value = escaped;
    wide.setSelectionRange(caret, caret);
  }
  pattern.value = wide.value;
  update();
};
function showOverflow() {
  const left = pattern.scrollLeft > 1;
  const right =
    pattern.scrollWidth - pattern.clientWidth - pattern.scrollLeft > 1;
  $(".bar").classList.toggle("moreLeft", left);
  $(".bar").classList.toggle("moreRight", right);
  $("#overflowHint").hidden = !left && !right;
}
new ResizeObserver(showOverflow).observe(pattern);
document.fonts.ready.then(showOverflow);
function sync() {
  showOverflow();
  syntax.scrollLeft = pattern.scrollLeft;
  highlights.scrollLeft = subject.scrollLeft;
  highlights.scrollTop = subject.scrollTop;
  lines.scrollTop = subject.scrollTop;
}
pattern.onscroll = subject.onscroll = sync;
function drawTokens(list: Token[]) {
  const colors = Array(pattern.value.length).fill("plain");
  for (const t of list) colors.fill(t.color, t.start, t.end);
  syntax.replaceChildren();
  for (let i = 0; i < colors.length;) {
    let j = i + 1;
    while (colors[j] === colors[i]) j++;
    syntax.append(element("span", pattern.value.slice(i, j), colors[i]));
    i = j;
  }
  let runEnd = 0;
  let container: HTMLElement = tokens;
  for (const [index, t] of list.entries()) {
    if (index >= runEnd) {
      container = tokens;
      runEnd = index + 1;
      if (t.label.startsWith("Literal ")) {
        while (
          runEnd < list.length &&
          list[runEnd].label.startsWith("Literal ") &&
          list[runEnd].depth === t.depth &&
          list[runEnd].start === list[runEnd - 1].end
        )
          runEnd++;
        if (runEnd - index >= 6) {
          const group = element("details", "", "literalRun");
          const summary = element(
            "summary",
            runEnd - index + " literal characters",
          );
          summary.append(
            element("code", pattern.value.slice(t.start, list[runEnd - 1].end)),
          );
          group.append(summary);
          tokens.append(group);
          container = group;
        }
      }
    }
    const row = element("button", "", "token");
    row.dataset.index = String(index);
    row.classList.add(t.depth ? "nested" : "root");
    row.style.setProperty("--depth", String(Math.min(5, t.depth)));
    const chunk = pattern.value.slice(t.start, t.end);
    row.append(element("code", chunk, t.color), element("span", t.label));
    row.title = "Select " + chunk + " in the expression";
    row.onclick = () => {
      player.select(t);
      player.diagram.pick(t);
      pattern.focus();
      pattern.setSelectionRange(t.start, t.end);
    };
    container.append(row);
  }
  if (!list.length) tokens.textContent = "This pattern has no tokens.";
}
function showMatches({ hits, names, limited }: Result) {
  const text = subject.value;
  $("#count").removeAttribute("aria-label");
  $("#count").textContent = hits.length + (limited ? "+" : "");
  $("#expand").hidden = !hits.length;
  $("#expand").textContent = "Expand all";

  let last = 0;
  highlights.replaceChildren();
  hits.forEach(({ ranges }, i) => {
    const [start, end] = ranges[0]!;
    const mark = element("mark", text.slice(start, end));
    highlights.append(text.slice(last, start), mark);
    last = end;
    const details = document.createElement("details");
    details.open = i === 0;
    const summary = element("summary");
    summary.append(
      element("span", "Match " + (i + 1)),
      element("code", mark.textContent || "Empty match"),
      element("small", start + "–" + end),
    );
    details.append(summary);
    // Link each result to its exact occurrence, including duplicate strings.
    const emphasize = () =>
      mark.classList.toggle("linked", details.matches(":hover, :focus-within"));
    details.onmouseenter = details.onmouseleave = emphasize;
    summary.onfocus = summary.onblur = emphasize;
    const group = (
      name: string,
      range: (typeof ranges)[number],
      color: string,
    ) => {
      const row = element("div", "", "capture");
      const value = range ? text.slice(...range) : "";
      row.append(
        element("span", name, color),
        element(
          "code",
          range
            ? value.slice(0, 1024) + (value.length > 1024 ? "…" : "") ||
                "Empty string"
            : "Unmatched",
        ),
        element("small", range ? range.join("–") : "—"),
      );
      details.append(row);
    };
    if (!names.length) group("Full match", ranges[0], "blue");
    names.forEach((name, j) =>
      group(
        "Group " + (j + 1) + (name ? " · " + name : ""),
        ranges[j + 1],
        j % 2 ? "green" : "purple",
      ),
    );
    details.ontoggle = () => {
      $("#expand").textContent = results.querySelector("details:not([open])")
        ? "Expand all"
        : "Collapse all";
    };
    results.append(details);
  });
  highlights.append(text.slice(last) + "\n");
  if (limited)
    results.append(
      element("p", "Result limit reached. Narrow the pattern to see more."),
    );
}
$("#expand").onclick = () => {
  const open = !!results.querySelector("details:not([open])");
  results.querySelectorAll("details").forEach((d) => (d.open = open));
};
let cancelMatch: (() => void) | undefined, delay: number;
const player = createPlayer();
const workspace = createWorkspace(
  pattern,
  subject,
  () => active,
  load,
  remember,
  keep,
  () => guard.sync(),
  () => guard.accept("comparison"),
  () => guard.accept("pattern", "flags", "cases"),
  (draft) => reviewDraft(draft),
  info,
);
const coach = createCoach(workspace, load, flags);
const director = createDirector(workspace, load, info);
$("#openTrace").onclick = () => {
  workspace.investigate();
  const tab = $("#traceTab");
  tab.click();
  tab.focus({ preventScroll: true });
  // Keep both the input and the first step visible on short screens.
  const top = $(".bar").getBoundingClientRect().top;
  const controls =
    tab.getBoundingClientRect().bottom + (innerHeight >= 700 ? 325 : 195);
  if (controls > innerHeight || top < 0)
    window.scrollBy(0, Math.max(top - 12, controls - innerHeight));
};
// Keep a reversible history in memory. Browsing unchanged lessons does not fill it.
const drafts: ReturnType<typeof snapshot>[] = [];
const historyLimit = 10;
const historyDialog = $<HTMLDialogElement>("#draftHistory");
let draftNumber = 0;
let undoRestore = false;
// An imported draft is clean but should survive browsing lessons just like a manual edit.
let importedDraft = false;
let previousIndex = -1;
let copyRevision = 0;

const guard = createDraftGuard(
  () => ({
    pattern: workspace.draftPattern().pattern,
    flags: [...workspace.draftPattern().flags].sort().join(""),
    subject: subject.value,
    template: $<HTMLTextAreaElement>("#template").value,
    comparison: JSON.stringify([
      $<HTMLInputElement>("#patternB").value,
      $<HTMLInputElement>("#flagsB").value,
    ]),
    cases: workspace.suite().cases,
  }),
  () => drafts.some((d) => d.dirty),
  (dirty, checkpointDirty) => {
    copyRevision++;
    const activeWork = currentWork();
    const previous = drafts.findIndex((d) => !sameWork(d.work, activeWork));
    $("#recovery").hidden = previous < 0;
    previousIndex = previous;
    $("#draftBar").hidden = !dirty && !checkpointDirty && previous < 0;
    $("#draftNotice").hidden = !dirty && !checkpointDirty;
    $("#copyStatus").textContent = "";
    if (previous >= 0) {
      const number = drafts[previous].number;
      $("#copyPrevious").title = "Copy draft #" + number + " as JSON";
      $("#restore").title = "Restore draft #" + number;
    }
    $("#copyWork").hidden = !dirty;
    const message = checkpointDirty
      ? dirty
        ? "Unsaved edits here and in History."
        : "Unsaved drafts in History."
      : "Unsaved work in this tab.";
    if ($("#draftMessage").textContent !== message)
      $("#draftMessage").textContent = message;
  },
);
let sample: "editors" | "cases" | "template" | "comparison" | undefined;
function currentWork() {
  return {
    ...workspace.suite(),
    ...workspace.draftPattern(),
    subject: subject.value,
    replacement: $<HTMLTextAreaElement>("#template").value,
    comparison: {
      pattern: $<HTMLInputElement>("#patternB").value,
      flags: $<HTMLInputElement>("#flagsB").value,
    },
  };
}
type Work = ReturnType<typeof currentWork>;
function sameWork(a: Work, b: Work) {
  return (
    a.pattern === b.pattern &&
    a.flags === b.flags &&
    a.subject === b.subject &&
    a.replacement === b.replacement &&
    a.comparison.pattern === b.comparison.pattern &&
    a.comparison.flags === b.comparison.flags &&
    a.cases.length === b.cases.length &&
    a.cases.every((c, i) => {
      const other = b.cases[i];
      return (
        c.input === other.input &&
        c.kind === other.kind &&
        c.value === other.value &&
        c.template === other.template &&
        c.group === other.group
      );
    })
  );
}
function snapshot() {
  const work = structuredClone(currentWork());
  const wasImported = importedDraft;
  const restoreWorkspace = workspace.snapshot();
  const restoreDraft = guard.checkpoint();
  const tab = document.querySelector<HTMLButtonElement>(
    '[role="tab"][aria-selected="true"]',
  );
  return {
    work,
    dirty: guard.dirty,
    number: ++draftNumber,
    time: new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }),
    restore() {
      restoreDraft(() => {
        importedDraft = wasImported;
        load(["", work.pattern, work.flags, work.subject]);
        restoreWorkspace();
        tab?.click();
      });
    },
  };
}
function updateHistory() {
  $("#historyCount").textContent = drafts.length ? String(drafts.length) : "";

  $("#restore span").textContent = undoRestore
    ? "Undo restore"
    : "Restore previous work";
  guard.sync();
}
function keep() {
  if (drafts[0] && sameWork(drafts[0].work, currentWork())) return true;
  if (drafts.length >= historyLimit) {
    if (
      !confirm(
        "History is full. Remove the oldest draft (#" +
          drafts.at(-1)!.number +
          ") to make room? Cancel to keep it.",
      )
    )
      return false;
    drafts.pop();
  }
  drafts.unshift(snapshot());
  undoRestore = false;
  updateHistory();
  return true;
}
function remember(kind: NonNullable<typeof sample> = "editors") {
  if (
    (!drafts.length ||
      importedDraft ||
      guard.editedSinceSample ||
      undoRestore) &&
    !keep()
  )
    return false;
  importedDraft = false;
  sample = kind;
  undoRestore = false;
  updateHistory();
  return true;
}
function restoreAt(index: number) {
  const current = snapshot();
  const [selected] = drafts.splice(index, 1);
  if (!drafts[0] || !sameWork(current.work, drafts[0].work))
    drafts.unshift(current);
  undoRestore = index !== 0 || !undoRestore;
  selected.restore();
  updateHistory();
  if (historyDialog.open) historyDialog.close();
  $("#restore").focus();
}
$("#restore").onclick = () => restoreAt(previousIndex);
async function copyDraft(
  draft: ReturnType<typeof snapshot>,
  button: HTMLElement,
) {
  const work = JSON.stringify(draft.work, null, 2);
  try {
    await navigator.clipboard.writeText(work);
    if (button === $("#copyPrevious") && draft !== drafts[previousIndex])
      return;
    const message = "Copied draft #" + draft.number + " as JSON.";
    if (button === $("#copyPrevious")) showCopyStatus(message);
    else if (historyDialog.open && button.isConnected)
      $("#historyStatus").textContent = message;
  } catch {
    info("Copy draft #" + draft.number, work);
  }
}

$("#copyPrevious").onclick = () =>
  copyDraft(drafts[previousIndex], $("#copyPrevious"));
function renderHistory() {
  const list = $("#draftList");
  list.replaceChildren();
  $("#capacity").textContent = drafts.length + " of " + historyLimit;
  if (!drafts.length)
    list.append(
      element(
        "li",
        "Keep a draft here or load an example to return to your work later.",
      ),
    );
  drafts.forEach((draft, i) => {
    const item = element("li");
    const { pattern, flags, subject, cases } = draft.work;
    const title = element("h3", "Draft #" + draft.number + " · " + draft.time);
    if (draft.dirty) title.append(element("span", "Unsaved"));
    const preview = element("code", "/" + pattern + "/" + flags);
    const details = document.createElement("details");
    const description = element(
      "p",
      (subject || "Empty test string").slice(0, 100) +
        (subject.length > 100 ? "…" : "") +
        " · " +
        cases.length +
        (cases.length === 1 ? " case" : " cases"),
    );
    details.append(element("summary", "View all fields", "draftPreview"));
    details.ontoggle = () => {
      if (details.open && !details.querySelector("pre")) {
        const json = element("pre", JSON.stringify(draft.work, null, 2));
        json.tabIndex = 0;
        details.append(json);
      }
    };
    const extra = [];
    if (draft.work.replacement)
      extra.push("Replace with " + draft.work.replacement.slice(0, 48));
    if (draft.work.comparison.pattern)
      extra.push(
        "Compare /" +
          draft.work.comparison.pattern.slice(0, 48) +
          "/" +
          draft.work.comparison.flags,
      );
    if (cases.length) extra.push("First case · " + cases[0].input.slice(0, 48));
    const actions = element("div", "", "draftActions");
    const copy = element("button", "Copy");
    copy.onclick = () => copyDraft(draft, copy);
    const restore = element("button", "Restore");
    restore.onclick = () => restoreAt(i);
    if (sameWork(draft.work, currentWork())) {
      restore.textContent = "Current";
      restore.setAttribute("disabled", "");
    }
    const discard = element("button", "Discard");
    discard.onclick = () => {
      if (
        !confirm(
          "Discard draft #" +
            draft.number +
            " from this tab? This cannot be undone.",
        )
      )
        return;
      drafts.splice(i, 1);
      if (i === 0) undoRestore = false;
      updateHistory();
      renderHistory();
      $("#historyStatus").textContent =
        "Discarded draft #" + draft.number + ".";
      $("#keepDraft").focus();
    };
    actions.append(copy, restore, discard);
    for (const button of [copy, restore, discard]) {
      button.setAttribute(
        "aria-label",
        button.textContent + " draft #" + draft.number,
      );
    }
    item.append(title, preview, description);
    if (extra.length) item.append(element("p", extra.join(" · ")));
    item.append(details, actions);
    list.append(item);
  });
}
$("#keepDraft").onclick = () => {
  const first = drafts[0];
  if (!keep()) return;
  renderHistory();
  $("#historyStatus").textContent =
    drafts[0] === first
      ? "Already the latest draft."
      : "Kept draft #" + drafts[0].number + " in this tab.";
  $("#draftList").scrollTop = 0;
};
$("#historyButton").onclick = () => {
  $("#historyStatus").textContent = "";
  renderHistory();
  historyDialog.showModal();
  $("#draftList").scrollTop = 0;
};
$("#closeHistory").onclick = () => historyDialog.close();
historyDialog.onclose = () => $("#draftList").replaceChildren();
const reviewDraft = setupDraftImport(
  currentWork,
  (draft) => {
    if (!sameWork(currentWork(), draft) && !keep()) return false;
    undoRestore = false;
    importedDraft = true;
    workspace.restoreFull(draft);
    guard.accept(
      "pattern",
      "flags",
      "subject",
      "template",
      "comparison",
      "cases",
    );
    guard.loadedSample();
    updateHistory();
    clearTimeout(copyTimer);
    $("#draftBar").hidden = false;
    $("#draftBar").append($("#copyStatus"));
    $("#copyStatus").textContent = "Full draft restored.";
    return true;
  },
  (data) => keep() && workspace.applySuite(data),
);
function syntaxAdvice(error: string, source: string, flags: string) {
  if (!error.startsWith("Invalid regular expression")) return;
  const reason = error.includes(": ")
    ? error.split(": ").at(-1)!
    : "Check the expression syntax.";
  // Skip escaped delimiters and parentheses inside character classes.
  const groups: number[] = [],
    classes: number[] = [];
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (ch === "\\") i++;
    else if (ch === "[" && (!classes.length || flags.includes("v")))
      classes.push(i);
    else if (classes.length) {
      if (ch === "]") classes.pop();
    } else if (ch === "(") groups.push(i);
    else if (ch === ")" && groups.pop() === undefined)
      return { message: "Remove the extra ) or add an opening (.", at: i };
  }
  if (reason.includes("Unterminated character class"))
    return {
      message: "Add ] to close the character class.",
      at: classes.at(-1) ?? -1,
    };
  if (reason.includes("Unterminated group"))
    return { message: "Add ) to close the group.", at: groups.at(-1) ?? -1 };
  if (reason.includes("Nothing to repeat"))
    return {
      message: "Put a character or group before the repetition operator.",
      at: -1,
    };
  if (reason.includes("Range out of order"))
    return {
      message: "Put the smaller character first in the range, as in [a-z].",
      at: -1,
    };
  return { message: reason, at: -1 };
}
function traceAvailability(available: boolean) {
  for (const id of ["openTrace", "traceTab", "follow"]) {
    const control = $<HTMLButtonElement>("#" + id);
    control.disabled = !available;
    if (available) control.removeAttribute("aria-describedby");
    else control.setAttribute("aria-describedby", "error");
  }
}
const workshop = setupWorkshop(workspace, load, () => guard.discard());
function update(lesson = false) {
  workshop.reset();
  coach.reset();
  director.reset();
  workspace.showSubstitutions();
  workspace.refresh();
  player.diagram.reset();
  player.inspector.reset(active);
  player.reset(
    pattern.value
      ? "Checking expression…"
      : "Enter an expression to start tracing.",
  );
  cancelMatch?.();
  cancelMatch = undefined;
  clearTimeout(delay);
  $("#flags code").textContent = active || "–";
  $("#flags").setAttribute("aria-label", "Regex flags · " + (active || "none"));
  document
    .querySelectorAll<HTMLElement>("[data-flag]")
    .forEach((b) =>
      b.setAttribute("aria-pressed", String(active.includes(b.dataset.flag!))),
    );
  $("#length").textContent = subject.value.length + " chars";
  lines.textContent = subject.value
    .split("\n")
    .map((_, i) => i + 1)
    .join("\n");
  syntax.textContent = pattern.value;
  highlights.textContent = subject.value + "\n";
  results.replaceChildren();
  tokens.replaceChildren();
  $("#error").textContent = "";
  $("#wideError").textContent = "";
  pattern.removeAttribute("aria-invalid");
  pattern.removeAttribute("aria-describedby");
  $<HTMLButtonElement>("#clear").disabled = !subject.value;
  const count = $("#count");
  count.textContent = pattern.value ? "…" : "—";
  count.setAttribute(
    "aria-label",
    pattern.value ? "Checking pattern" : "Enter a pattern",
  );
  $<HTMLButtonElement>("#openTrace").disabled = true;
  if (pattern.value) tokens.append(element("p", "Checking pattern…"));
  $("#expand").hidden = true;
  sync();
  function fail(msg: string) {
    coach.fail();
    director.fail();
    const error = $("#error");
    const advice = syntaxAdvice(msg, pattern.value, active);
    if (advice) {
      msg = "Invalid pattern. " + advice.message;
      error.textContent = msg;
      if (advice.at >= 0) {
        const at = advice.at;
        syntax.replaceChildren(
          pattern.value.slice(0, at),
          element("span", pattern.value[at], "invalidToken"),
          pattern.value.slice(at + 1),
        );
        sync();
        const locate = element("button", "Show symbol");
        locate.onclick = () => {
          pattern.focus();
          pattern.setSelectionRange(at, at + 1);
        };
        error.append(locate);
      }
    } else error.textContent = msg;
    if (advice) {
      pattern.setAttribute("aria-invalid", "true");
      pattern.setAttribute("aria-describedby", "error");
    }
    count.textContent = "—";
    count.setAttribute("aria-label", "Match count unavailable");
    $("#wideError").textContent = msg;
    tokens.replaceChildren(element("p", msg));
    if ($("#traceTab").getAttribute("aria-selected") === "true")
      $("#matchesTab").click();
    traceAvailability(false);
    results.append(
      element(
        "p",
        advice
          ? "Fix the pattern to see matches and enable Trace."
          : "No result was confirmed. Trace is unavailable.",
      ),
    );
    player.diagram.error();
    player.inspector.fail(msg);
    player.reset("Resolve the error above to trace this expression.");
    if (msg.includes("stopped after")) {
      player.explanation.timeout();
      const retry = element("button", "Retry matching");
      retry.onclick = () => update();
      $("#error").append(retry);
    }
  }
  if (!pattern.value) {
    if ($("#traceTab").getAttribute("aria-selected") === "true")
      $("#matchesTab").click();
    traceAvailability(false);
    $("#error").textContent = "Enter a pattern to enable Trace.";
    tokens.append(
      element("p", "Enter a regular expression to see its breakdown."),
    );
    return;
  }
  delay = window.setTimeout(() => {
    cancelMatch = startJob(
      {
        mode: "edit",
        pattern: pattern.value,
        text: subject.value,
        flags: active,
      },
      ({ data }) => {
        if (data.findings) {
          coach.show(data.hints);
          director.show(data.narration);
          player.diagram.load(data.diagram);
          player.inspector.findings(data.findings);
          return;
        }
        if (data.error) return fail(data.error);
        traceAvailability(true);
        tokens.replaceChildren();
        drawTokens(data.tokens);
        player.diagram.ready(data.tokens);
        workspace.showSubstitutions(data.names);
        workshop.ready(data);
        showMatches(data);
        player.ready(data, active);
        if (lesson) {
          const start = subject.value.lastIndexOf("ID-12");
          subject.setSelectionRange(start, subject.value.length);
          player.explanation.explainRange([start, subject.value.length], true);
        }
        player.inspector.ready(data);
        sync();
      },
      fail,
      "Matching stopped after 750 ms. Try a simpler expression or shorter text.",
    );
  }, 100);
}
let cleared = "";
let nativeClear = false;
function resetClear() {
  cleared = "";
  $("#undoClear").hidden = true;
  $("#clear").hidden = false;
}
pattern.oninput = () => update();
subject.oninput = () => {
  resetClear();
  update();
};
$("#clear").onclick = () => {
  if (!subject.value) return;
  const text = subject.value;
  subject.focus();
  subject.select();
  // Use a native edit so the browser can also redo the deletion.
  nativeClear = !!document.execCommand?.("delete");
  if (!nativeClear) {
    subject.value = "";
    update();
  }
  cleared = text;
  $("#clear").hidden = true;
  $("#undoClear").hidden = false;
};
function undoClear() {
  subject.focus();
  const text = cleared;
  if (!text || subject.value) return;
  if (nativeClear && document.execCommand?.("undo") && subject.value === text)
    return;
  subject.value = text;
  subject.dispatchEvent(new Event("input", { bubbles: true }));
}
$("#undoClear").onclick = undoClear;
subject.addEventListener("keydown", (event) => {
  if (
    cleared &&
    (event.ctrlKey || event.metaKey) &&
    !event.shiftKey &&
    event.key.toLowerCase() === "z"
  ) {
    event.preventDefault();
    undoClear();
  }
});
$("#copy").onclick = async () => {
  const escaped = pattern.value.replace(/\\.|\//g, (part) =>
    part === "/" ? "\\/" : part,
  );
  const value = "/" + (escaped || "(?:)") + "/" + active;
  try {
    await navigator.clipboard.writeText(value);
  } catch {
    info("Copy expression", value);
    return;
  }
  $("#copy").innerHTML = '<i data-lucide="check"></i>';
  icons();
  setTimeout(() => {
    $("#copy").innerHTML = '<i data-lucide="copy"></i>';
    icons();
  }, 1200);
};
let copyTimer: number;
function showCopyStatus(message: string) {
  clearTimeout(copyTimer);
  const notice = $("#draftNotice");
  (notice.hidden ? $("#draftBar") : notice).append($("#copyStatus"));
  $("#copyStatus").textContent = message;
  copyTimer = window.setTimeout(() => {
    $("#copyStatus").textContent = "";
  }, 2500);
}
$("#copyInspection").onclick = $("#copyWork").onclick = async () => {
  const revision = ++copyRevision;
  const work = JSON.stringify(currentWork(), null, 2);
  try {
    await navigator.clipboard.writeText(work);
    if (revision !== copyRevision) return;
    if (historyDialog.open)
      $("#historyStatus").textContent = "Copied current work as JSON.";
    else showCopyStatus("Copied current work as JSON.");
  } catch {
    info("Copy current work", work);
  }
};
$("#download").onclick = () => {
  const a = document.createElement("a");
  a.href = import.meta.env.DEV
    ? "/download"
    : URL.createObjectURL(
        new Blob([clean], { type: "text/html;charset=utf-8" }),
      );
  a.download = "regex-theatre.html";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
};
const dialog = $<HTMLDialogElement>("dialog");
function info(title: string, body: string) {
  $("dialog h2").textContent = title;
  $("article").textContent = body;
  dialog.showModal();
}
$("dialog button").onclick = () => dialog.close();
$("#privacy").onclick = () =>
  info(
    "Local only",
    "Matching happens in this browser. Versions records patterns and flags in memory until disabled, cleared or reloaded. Regex Theatre never sends your inputs or automatically saves them to disk. Test Suite exports the pattern, flags and cases. History exports a complete draft, including the test string, replacement and comparison. Imported JSON stays in this browser. Download app saves a clean copy without your work. Copy current work includes the active editors, comparison, replacement and test cases.\n\nThe browser, extensions and clipboard are outside the app’s control. History and Undo clear keep temporary copies in this tab. Refresh or close the tab to discard them. Copy previous and Copy in History include the same fields as Copy current work for the chosen draft.",
  );
function theme(dark: boolean) {
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  $("#theme").innerHTML = dark
    ? '<i data-lucide="sun"></i>'
    : '<i data-lucide="moon"></i>';
  icons();
}
const system = matchMedia("(prefers-color-scheme: dark)");
system.onchange = () => theme(system.matches);
$("#theme").onclick = () => {
  system.onchange = null;
  theme(document.documentElement.dataset.theme !== "dark");
};
theme(system.matches);
sample = "editors";
load(examples["Match text"][0]);
