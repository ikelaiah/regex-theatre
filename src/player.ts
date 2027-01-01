import { createDiagram } from "./diagram";
import { createExplanation } from "./explanation";
import { createInspector } from "./inspector";
import { startJob } from "./worker-job";
import type { Result, Token } from "./engine";
import type { Step } from "./trace";

export function createPlayer() {
  const get = <T extends HTMLElement = HTMLElement>(id: string) =>
    document.getElementById(id) as T;
  const button = (id: string) => get<HTMLButtonElement>(id);
  const matches = button("matchesTab"),
    trace = button("traceTab"),
    play = button("play");
  const timeline = get<HTMLInputElement>("timeline"),
    speed = get<HTMLSelectElement>("speed");
  const pattern = get<HTMLInputElement>("pattern"),
    text = get<HTMLTextAreaElement>("subject");
  const syntax = get("syntax"),
    highlights = get("highlights"),
    tokens = get("tokens");
  const performanceTab = button("performanceTab");
  const tabs = [matches, trace, performanceTab];
  let current = matches;
  let selectionTrace = false;
  function jump(verified: Step[], at: number, selection = false) {
    selectionTrace = selection;
    get("simulation").textContent = selection
      ? "Selection simulation"
      : "Simulation";
    steps = verified;
    index = at;
    timeline.max = String(steps.length - 1);
    message("");
    switchTab(trace);
    trace.focus();
  }
  const diagram = createDiagram((range) => {
    const token = result?.tokens.find(
      (t) => t.start === range.start && t.end === range.end,
    );
    if (token) select(token);
  });
  const inspector = createInspector(jump);
  const explanation = createExplanation(jump);
  let active = false,
    steps: Step[] = [],
    index = 0,
    interval = 0,
    flags = "";
  let stopTrace: (() => void) | undefined, result: Result | undefined;
  let original: Node[] = [],
    marks: Node[] = [];
  let selected: Element | undefined;

  function pause() {
    clearInterval(interval);
    interval = 0;
    play.title = "Play";
    play.setAttribute("aria-label", "Play");
  }
  function cancel() {
    pause();
    stopTrace?.();
    stopTrace = undefined;
  }
  function message(value: string) {
    get("notice").textContent = value;
    get("notice").hidden = !value;
    get("player").hidden = !!value;
  }
  function reset(value: string) {
    explanation.reset();
    selectionTrace = false;
    get("simulation").textContent = "Simulation";
    cancel();
    steps = [];
    result = undefined;
    original = [];
    marks = [];
    selected = undefined;
    for (const id of ["tape", "metrics", "guide", "fragment", "checkLabel"])
      get(id).replaceChildren();
    message(value);
  }
  function ready(data: Result, options: string) {
    get("subject")
      .closest<HTMLElement>(".test")!
      .style.setProperty(
        "--rows",
        String(Math.min(4, text.value.split("\n").length)),
      );
    result = data;
    flags = options;
    original = Array.from(syntax.childNodes);
    marks = Array.from(highlights.childNodes);
    get("expand").hidden = current !== matches || !data.hits.length;
    explanation.ready(data, options);
    if (active) start();
  }
  function start() {
    if (!result) return;
    cancel();
    message("Preparing simulation…");
    const abort = document.createElement("button");
    abort.textContent = "Cancel simulation";
    function failed(reason: string) {
      message(reason);
      const retry = document.createElement("button");
      retry.textContent = "Retry simulation";
      retry.onclick = start;
      get("notice").append(retry);
    }
    abort.onclick = () => {
      cancel();
      failed("Simulation canceled.");
    };
    get("notice").append(abort);
    const { names, hits, limited } = result;
    stopTrace = startJob(
      {
        pattern: pattern.value,
        text: text.value,
        flags,
        native: { names, hits, limited },
      },
      ({ data }) => {
        if (data.error) return failed(data.error);
        steps = data;
        timeline.max = String(steps.length - 1);
        message("");
        render(0);
      },
      failed,
      "Trace stopped after 750 ms. Try a shorter test string.",
    );
  }
  function switchTab(target: HTMLButtonElement) {
    if (current === target) return;
    if (active && selectionTrace) {
      selectionTrace = false;
      steps = [];
      get("simulation").textContent = "Simulation";
    }
    if (target !== trace) diagram.leave();
    explanation.hide();
    current = target;
    const on = target === trace;
    get("performance").hidden = target !== performanceTab;
    inspector.show(target === performanceTab);
    active = on;
    cancel();
    for (const tab of tabs) {
      const chosen = tab === target;
      tab.setAttribute("aria-selected", String(chosen));
      tab.tabIndex = chosen ? 0 : -1;
    }
    get("trace").hidden = get("simulation").hidden = !on;
    get("results").hidden = target !== matches;
    get("expand").hidden = target !== matches || !result?.hits.length;
    if (on) {
      if (steps.length) render(index);
      else start();
    } else if (result) {
      selected?.classList.remove("current");
      syntax.replaceChildren(...original);
      highlights.replaceChildren(...marks);
      syntax.scrollLeft = pattern.scrollLeft;
      highlights.scrollTop = text.scrollTop;
      highlights.scrollLeft = text.scrollLeft;
      if (target === matches) explanation.show();
    }
  }
  for (const tab of tabs) {
    tab.onclick = () => switchTab(tab);
    tab.onkeydown = (e) => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
      e.preventDefault();
      const enabled = tabs.filter((tab) => !tab.disabled);
      const next =
        e.key === "Home"
          ? matches
          : e.key === "End"
            ? performanceTab
            : enabled[
                (enabled.indexOf(tab) +
                  (e.key === "ArrowRight" ? 1 : -1) +
                  enabled.length) %
                  enabled.length
              ];
      switchTab(next);
      next.focus();
    };
  }
  function nextEvent(kind: "Backtrack" | "Match") {
    for (let i = index + 1; i < steps.length; i++)
      if (steps[i].kind === kind) return i;
    return -1;
  }
  function follow(
    editor: HTMLElement,
    overlay: HTMLElement,
    focus: HTMLElement,
  ) {
    const box = focus.getBoundingClientRect(),
      frame = overlay.getBoundingClientRect();
    if (box.left < frame.left || box.right > frame.right)
      editor.scrollLeft += box.left - frame.left - frame.width / 3;
    if (editor === text && (box.top < frame.top || box.bottom > frame.bottom))
      editor.scrollTop += box.top - frame.top - frame.height / 2;
    overlay.scrollLeft = editor.scrollLeft;
    overlay.scrollTop = editor.scrollTop;
  }
  function highlight(s: Step) {
    const token = document.createElement("span");
    token.className = "traced";
    token.textContent = pattern.value.slice(s.start, s.end);
    syntax.replaceChildren(
      pattern.value.slice(0, s.start),
      token,
      pattern.value.slice(s.end),
    );
    // Split once at each boundary so overlapping captures and comparisons
    // share text, including when a lookahead captured the comparison itself.
    const main = s.check?.main ?? s.pos;
    const lo = Math.min(s.pos, s.to),
      hi = Math.max(s.pos, s.to);
    const source = s.comparison?.source;
    const boundaries = [
      ...new Set([
        0,
        text.value.length,
        s.origin,
        main,
        lo,
        hi,
        ...(source ?? []),
      ]),
    ].sort((a, b) => a - b);
    highlights.replaceChildren();
    for (const [i, start] of boundaries.entries()) {
      if (start === lo && lo === hi) {
        const caret = document.createElement("span");
        caret.className = "cursor";
        highlights.append(caret);
      }
      if (i === boundaries.length - 1) break;
      const piece = document.createElement("span");
      piece.textContent = text.value.slice(start, boundaries[i + 1]);
      if (start >= s.origin && start < main) piece.classList.add("consumed");
      if (start >= lo && start < hi) piece.classList.add("cursor");
      if (source && start >= source[0] && start < source[1])
        piece.classList.add("reference-source");
      highlights.append(piece);
    }
    highlights.append("\n");
    follow(pattern, syntax, token);
    follow(text, highlights, highlights.querySelector<HTMLElement>(".cursor")!);
    selected?.classList.remove("current");
    const row = result!.tokens.findIndex(
      (t) => t.start === s.start && t.end === s.end,
    );
    selected =
      tokens.querySelector<HTMLElement>('[data-index="' + row + '"]') ??
      undefined;
    const group = selected?.closest("details");
    if (group) group.open = true;
    if (selected) {
      selected.classList.add("current");
      const rect = selected.getBoundingClientRect(),
        frame = tokens.getBoundingClientRect();
      if (rect.top < frame.top || rect.bottom > frame.bottom)
        tokens.scrollTop += rect.top - frame.top - frame.height / 2;
    }
  }
  function tape(s: Step) {
    const strip = get("tape");
    strip.replaceChildren();
    const cells = Math.max(5, Math.floor(strip.clientWidth / 35));
    const value = text.value;
    // Keep offsets in UTF-16 while grouping surrogate pairs in Unicode mode.
    const focus = Math.min(s.pos, s.to);
    const positions: number[] = [];
    const unicode = /[uv]/.test(flags);
    for (
      let i = 0;
      i < value.length;
      i += unicode && value.codePointAt(i)! > 65535 ? 2 : 1
    )
      positions.push(i);
    positions.push(value.length);
    const from = Math.max(
      0,
      Math.min(
        positions.indexOf(focus) - Math.floor(cells / 2),
        positions.length - cells,
      ),
    );
    for (const i of positions.slice(from, from + cells)) {
      const cell = document.createElement("span"),
        offset = document.createElement("small");
      const char =
        unicode && i < value.length
          ? String.fromCodePoint(value.codePointAt(i)!)
          : value[i];
      if (i === value.length) cell.title = "End of input";
      cell.textContent =
        char === undefined
          ? "∎"
          : char === " "
            ? "·"
            : char === "\n"
              ? "↵"
              : char === "\t"
                ? "⇥"
                : char;
      offset.textContent = String(i);
      cell.append(offset);
      if (i >= s.origin && i < (s.check?.main ?? s.pos))
        cell.className = "consumed";
      if (i === focus) cell.className = "pointer";
      if (s.captures.some((range) => range && i >= range[0] && i < range[1]))
        cell.classList.add("captured");
      if (s.check?.saved === i) cell.classList.add("saved");
      const ref = s.comparison;
      if (ref?.source && i >= ref.source[0] && i < ref.source[1])
        cell.classList.add("reference-source");
      if (ref && i >= ref.target[0] && i < ref.target[1])
        cell.classList.add("compared");
      strip.append(cell);
    }
  }
  function render(i: number) {
    index = i;
    const s = steps[i];
    const end = i === steps.length - 1;
    if (end) pause();
    timeline.value = String(i);
    const label = "Step " + (i + 1) + " of " + steps.length;
    timeline.setAttribute("aria-valuetext", label);
    get("position").textContent = label;
    const hue =
      (
        {
          Backtrack: "orange",
          Mismatch: "accent",
          "No match": "accent",
          Try: "blue",
          Check: "blue",
          Failed: "accent",
          Compare: s.comparison?.matched ? "teal" : "accent",
          Repeat: "blue",
          Capture: "violet",
        } as Record<string, string>
      )[s.kind] || "teal";
    get("trace").style.setProperty("--state", "var(--" + hue + ")");
    get("highlights").style.setProperty("--state", "var(--" + hue + ")");
    get("event").textContent = (s.kind === "Backtrack" ? "↶ " : "") + s.kind;
    get("fragment").textContent = pattern.value.slice(s.start, s.end);
    get("guide").textContent = s.message;
    const { check, comparison } = s;
    get("checkBar").hidden = !check;
    get("checkLabel").textContent = check
      ? (check.backwards ? "← " : "→ ") +
        check.label +
        " · Saved at " +
        check.saved
      : "";
    button("skipCheck").hidden = !check || check.exit === index;
    const detail: string[] = [];
    if (check)
      detail.push(
        "Main cursor " + check.main + " · Saved cursor " + check.saved,
      );
    if (comparison) {
      const { source, target, matched, group } = comparison;
      detail.push(
        "Capture " + group + " · " + (source ? source.join("–") : "unmatched"),
        "Comparison " +
          target.join("–") +
          " · " +
          JSON.stringify(text.value.slice(...target)) +
          " · " +
          (matched ? "matched" : "failed"),
      );
    }
    get("metrics").textContent = [
      ...detail,
      "Start " +
        s.origin +
        " · Cursor " +
        s.pos +
        " · Pattern " +
        s.start +
        "–" +
        s.end,
      ...s.captures.map(
        (range, j) =>
          "Group " +
          (j + 1) +
          (result!.names[j] ? " (" + result!.names[j] + ")" : "") +
          " · " +
          (range
            ? range.join("–") + " " + JSON.stringify(text.value.slice(...range))
            : "unmatched"),
      ),
    ].join("\n");
    const focused = document.activeElement;
    button("prev").disabled = button("restart").disabled = !i;
    button("next").disabled = end;
    button("jump").disabled = nextEvent("Backtrack") < 0;
    button("nextMatch").disabled = nextEvent("Match") < 0;
    // Disabling the last available jump would otherwise drop keyboard focus.
    if (
      focused instanceof HTMLButtonElement &&
      focused.disabled &&
      focused.closest(".transport")
    )
      timeline.focus({ preventScroll: true });
    highlight(s);
    tape(s);
    diagram.step(steps, i);
  }
  function seek(i: number) {
    pause();
    render(Math.min(steps.length - 1, Math.max(0, i)));
  }
  button("skipCheck").onclick = () => {
    const check = steps[index]?.check;
    if (check) {
      seek(check.exit);
      timeline.focus({ preventScroll: true });
    }
  };
  button("prev").onclick = () => seek(index - 1);
  button("next").onclick = () => seek(index + 1);
  button("restart").onclick = () => seek(0);
  button("jump").onclick = () => seek(nextEvent("Backtrack"));
  button("nextMatch").onclick = () => seek(nextEvent("Match"));
  timeline.oninput = () => seek(timeline.valueAsNumber);
  function toggle() {
    if (interval) return pause();
    if (index === steps.length - 1) render(0);
    play.title = "Pause";
    play.setAttribute("aria-label", "Pause");
    interval = window.setInterval(
      () => render(index + 1),
      1100 / Number(speed.value),
    );
  }
  play.onclick = toggle;
  speed.onchange = () => {
    if (interval) {
      pause();
      toggle();
    }
  };
  get("trace").onkeydown = (e) => {
    if (!steps.length || e.target === speed || e.target === timeline) return;
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      seek(index + (e.key === "ArrowRight" ? 1 : -1));
    }
  };
  for (const editor of [text, pattern]) editor.addEventListener("focus", pause);
  window.addEventListener("resize", () => {
    if (active && steps.length) tape(steps[index]);
  });
  function select(token: Token) {
    if (!active || !steps.length) return;
    const at = steps.findIndex(
      (s) => s.kind !== "Try" && s.start === token.start && s.end === token.end,
    );
    if (at >= 0) seek(at);
    else pause();
  }
  return { reset, ready, select, inspector, explanation, diagram };
}
