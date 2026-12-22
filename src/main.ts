import { createWorkspace } from "./workspace";
import "./workspace.css";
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
const examples = [
  [
    "Email addresses",
    String.raw`(\w+)@(\w+\.\w+)`,
    "g",
    "Contact: hello@example.com\nSupport: help@studio.io\nFeedback: team@theatre.dev\nNo email on this line.",
  ],
  ["Optional plural", "(cat|dog)s?", "g", "cat dogs cats dog"],
  ["Wrong date separator", String.raw`^\d{4}-\d{2}-\d{2}$`, "", "2026/03/15"],
  ["Missing digits", String.raw`ID-\d{4}`, "g", "ID-1234 and ID-12"],
  ["Nested repetition", "(a+)+$", "", "aaaaa!"],
  ["Overlapping alternatives", "(a|aa)+$", "", "aaaa"],
  ["Competing wildcards", ".*.*end", "", "a short line"],
  ["Greedy backtracking", "a+ab", "", "aaab"],
  ["Lazy repetition", "a+?b", "", "aaab"],
  ["Alternative paths", "(cat|car)s", "", "cars"],
  ["Failed match", "^a+b$", "", "aaac"],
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
  [
    "Positive lookahead",
    String.raw`\d+(?= seats)`,
    "g",
    "Row 3 has 12 seats.\nRow 4 has 8 seats.",
  ],
  ["Currency lookbehind", String.raw`(?<=\$)\d+`, "g", "$42 or 15 credits"],
  ["Negative lookbehind", String.raw`(?<!#)\b\w+\b`, "g", "#red blue"],
  ["Password checks", String.raw`^(?=.*[A-Z])(?=.*\d).{8,}$`, "", "Stage123"],
  [
    "Paired quotes",
    String.raw`(?<quote>["']).*?\k<quote>`,
    "g",
    `"hello" and 'world'`,
  ],
  ["Negative lookahead", String.raw`(?!(a)b)a\1`, "g", "ab ac"],
];
const flags: Record<string, string> = {
  g: "Global",
  i: "Ignore case",
  m: "Multiline",
  s: "Dot matches newlines",
  u: "Unicode",
  v: "Unicode sets",
  y: "Sticky",
  d: "Indices (always shown)",
};
let active = "g";
function load([, source, options, text]: string[]) {
  pattern.value = source;
  subject.value = text;
  active = options;
  subject.scrollTop = subject.scrollLeft = pattern.scrollLeft = 0;
  update();
}
for (const example of examples) {
  const b = element("button", example[0]);
  b.onclick = () => {
    load(example);
    closeMenus();
  };
  $("#samples").append(b);
}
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
  };
});
document.addEventListener("click", (e) => {
  if (!(e.target as Element).closest(".popup")) closeMenus();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeMenus();
});
function sync() {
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
  for (const t of list) {
    const row = element("button", "", "token");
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
    tokens.append(row);
  }
  if (!list.length) tokens.textContent = "This pattern has no tokens.";
}
function showMatches({ hits, names, limited }: Result) {
  const text = subject.value;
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
const workspace = createWorkspace(pattern, subject, () => active, load, info);
function update() {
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
  $("#flags code").textContent = active || "flags";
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
  $("#count").textContent = "0";
  $("#expand").hidden = true;
  sync();
  function fail(msg: string) {
    $("#error").textContent = msg;
    player.diagram.error();
    player.inspector.fail(msg);
    player.reset("Resolve the error above to trace this expression.");
    if (msg.includes("stopped after")) player.explanation.timeout();
  }
  if (!pattern.value) {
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
          player.diagram.load(data.diagram);
          player.inspector.findings(data.findings);
          return;
        }
        if (data.error) return fail(data.error);
        drawTokens(data.tokens);
        player.diagram.ready(data.tokens);
        showMatches(data);
        player.ready(data, active);
        player.inspector.ready(data);
        sync();
      },
      fail,
      "Matching stopped after 750 ms. Try a simpler expression or shorter text.",
    );
  }, 100);
}
pattern.oninput = subject.oninput = update;
$("#clear").onclick = () => {
  subject.value = "";
  update();
  subject.focus();
};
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
    "Matching happens in this browser. Regex Theatre never sends or automatically saves your inputs. Export JSON writes the pattern, flags and test cases to a file you choose to download. Download offline saves a clean copy of the app.\n\nThe browser, extensions and clipboard are outside the app’s control. Clear sensitive inputs before leaving.",
  );
$("#reference").onclick = () => {
  info(
    "Quick reference",
    "JavaScript · Enter the pattern without surrounding slashes. Click a breakdown row to select its token. Ranges use zero-based UTF-16 offsets, excluding the end.\n\n",
  );
  for (const [key, label] of Object.entries({
    "\\d  \\w  \\s": "Digit, word character, whitespace",
    "[a-z]": "Lowercase ASCII letter",
    "^  $": "Start and end",
    "*  +  ?": "Zero or more, one or more, optional",
    "{n,m}": "Between n and m repetitions",
    "(…)  (?:…)": "Capture, group without capturing",
    "a|b": "Either a or b",
    "(?=…)": "Positive lookahead",
    "(?!…)": "Negative lookahead",
    "(?<=…)": "Positive lookbehind",
    "(?<!…)": "Negative lookbehind",
    "\\k<name>": "Repeat a named capture",
    "\\1": "Repeat the first capture",
    ...flags,
  })) {
    const row = element("div", "", "token");
    row.append(element("code", key, "purple"), label);
    $("article").append(row);
  }
};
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
load(examples[0]);
