import { startJob } from "./worker-job";
import type { Result } from "./engine";
import type { Step } from "./trace";
import type { Diagnosis, Selection } from "./diagnose";

function node(tag: string, label = "", cls = "") {
  const el = document.createElement(tag);
  el.className = cls;
  el.textContent = label;
  return el;
}
function action(label: string, fn: () => void, cls = "outline") {
  const b = node("button", label, cls);
  b.onclick = fn;
  return b;
}
export function createExplanation(
  jump: (steps: Step[], index: number, selected: boolean) => void,
) {
  const get = (id: string) => document.getElementById(id)!;
  const subject = get("subject") as HTMLTextAreaElement;
  const pattern = get("pattern") as HTMLInputElement;
  const results = get("results");
  const panel = node("div", "", "explanation");
  panel.setAttribute("aria-live", "polite");
  const explain = get("explain");
  const highlights = get("highlights");
  let stopDiagnosis: (() => void) | undefined;
  let result: Result | undefined,
    flags = "";
  let failure: Step | undefined;
  let focusRow: Element | undefined;

  function cancel() {
    stopDiagnosis?.();
    stopDiagnosis = undefined;
  }
  function clear() {
    cancel();
    panel.remove();
    panel.replaceChildren();
    failure = undefined;
    focusRow?.classList.remove("problem");
    focusRow = undefined;
  }
  function reset() {
    clear();
    result = undefined;
    explain.hidden = true;
  }
  function show() {
    if (!failure || results.hidden) return;
    const s = failure;
    const row = result?.tokens.findIndex(
      (t) => t.start === s.start && t.end === s.end,
    );
    focusRow?.classList.remove("problem");
    focusRow =
      get("tokens").querySelector('[data-index="' + row + '"]') ?? undefined;
    focusRow?.classList.add("problem");
    if (result?.hits.length) return;
    const value = subject.value;
    highlights.replaceChildren(
      value.slice(0, s.origin),
      node("span", value.slice(s.origin, s.pos), "consumed"),
      node("span", value.slice(s.pos, s.to), "miss"),
      value.slice(s.to) + "\n",
    );
    highlights.scrollLeft = subject.scrollLeft;
    highlights.scrollTop = subject.scrollTop;
  }
  function hide() {
    focusRow?.classList.remove("problem");
  }
  function incomplete(reason: string) {
    panel.replaceChildren(
      node("h3", "Incomplete analysis"),
      node("p", reason),
      action("View Performance", () => get("performanceTab").click()),
    );
  }
  function render(data: Diagnosis, selection?: Selection, choice = 0) {
    const { steps, outcome, failures } = data;
    panel.replaceChildren();
    const title = node("div", "", "whyTitle");
    title.append(
      node(
        "h3",
        selection ? "Selection " + selection.join("–") : "Why didn’t it match?",
      ),
    );
    if (selection)
      title.append(
        action(
          "Dismiss",
          () => {
            clear();
            explain.focus();
          },
          "dismiss",
        ),
      );
    else title.append(node("span", "No matches", "whyBadge"));
    panel.append(title);
    if (selection)
      panel.append(
        node(
          "p",
          "Checked from position " + selection[0] + " in the full input.",
          "scope",
        ),
      );
    const trace = (i: number) => jump(steps, i, !!selection);
    if (outcome) {
      panel.append(
        node("p", outcome),
        action("View in Trace", () => trace(steps.length - 1)),
      );
      return;
    }
    const item = failures[choice];
    if (!item) {
      incomplete("No single failed check could be isolated.");
      return;
    }
    const s = steps[item.index];
    failure = s;
    const source = pattern.value.slice(s.start, s.end);
    const text = subject.value;
    const start = Math.max(0, s.pos - 24);
    const end = Math.min(text.length, Math.max(s.pos + 16, s.to));
    const preview = node("div", "", "failurePreview");
    const before = text.slice(start, Math.max(start, s.origin));
    const matched = text.slice(Math.max(start, s.origin), s.pos);
    const at = text.slice(s.pos, s.to);
    preview.append(
      start ? "…" : "",
      before,
      node("span", matched, "consumed"),
      node("span", at, "miss"),
      text.slice(s.to, end),
      end < text.length ? "…" : "",
    );
    const heading = node("div", "", "whyLocation");
    heading.append(
      node("code", source),
      node("span", "Position " + s.pos + " · Attempt from " + s.origin),
    );
    panel.append(heading, preview, node("p", item.reason, "reason"));
    if (item.hint)
      panel.append(node("p", "Possible fix · " + item.hint, "hint"));
    const actions = node("div", "", "whyActions");
    actions.append(
      action("View in Trace", () => trace(item.index)),
      action(
        "Highlight token",
        () => {
          pattern.focus();
          pattern.setSelectionRange(s.start, s.end);
          const group = focusRow?.closest("details");
          if (group) group.open = true;
          focusRow?.scrollIntoView({ block: "nearest" });
        },
        "tokenLink",
      ),
    );
    panel.append(actions);
    if (failures.length > 1) {
      const alternatives = node("div", "", "otherAttempts");
      alternatives.hidden = true;
      const toggle = action(
        "Other possible causes (" + (failures.length - 1) + ")",
        () => {
          alternatives.hidden = !alternatives.hidden;
          toggle.setAttribute("aria-expanded", String(!alternatives.hidden));
        },
        "otherToggle",
      );
      toggle.setAttribute("aria-expanded", "false");
      failures.forEach((f, i) => {
        if (i === choice) return;
        alternatives.append(
          action(
            "Position " + steps[f.index].pos + " · " + f.reason,
            () => {
              render(data, selection, i);
              panel.querySelector("button")?.focus();
            },
            "otherChoice",
          ),
        );
      });
      panel.append(toggle, alternatives);
    }
    show();
  }
  function request(selection?: Selection, lesson = false) {
    if (!result) return;
    clear();
    results.prepend(panel);
    results.scrollTop = 0;
    panel.append(node("p", "Checking failed attempts…"));
    const { names, hits, limited } = result;
    stopDiagnosis = startJob(
      {
        mode: "diagnose",
        pattern: pattern.value,
        text: subject.value,
        flags,
        selection,
        native: { names, hits, limited },
      },
      ({ data }) => {
        if (data.error) return incomplete(data.error);
        render(data, selection);
        if (selection && !lesson && matchMedia("(max-width: 760px)").matches) {
          panel.scrollIntoView({ block: "start" });
        }
        if (lesson) {
          const title = panel.querySelector("h3");
          if (!title || !panel.querySelector(".scope")) return;
          title.textContent = "Why ID-12 fails";
          title.tabIndex = -1;
          panel.querySelector(".scope")!.textContent =
            "The pattern requires 4 digits after the prefix. ID-1234 has all 4, but ID-12 has only 2.";
          panel
            .querySelector(".scope")!
            .prepend(node("code", pattern.value), " · ");
          if (
            document.activeElement === get("examples") ||
            document.activeElement === document.body
          ) {
            title.focus({ preventScroll: true });
            panel.scrollIntoView({ block: "nearest" });
          }
        }
      },
      incomplete,
      "Diagnosis stopped after 750 ms. Try a shorter input.",
    );
  }
  explain.onclick = () => {
    const { selectionStart: start, selectionEnd: end } = subject;
    get("matchesTab").click();
    if (start === end) {
      clear();
      results.prepend(panel);
      results.scrollTop = 0;
      panel.append(
        node(
          "p",
          "Select the text you expected to match, then choose Explain selection.",
        ),
      );
      subject.focus();
      return;
    }
    request([start, end]);
  };
  function ready(data: Result, options: string) {
    result = data;
    flags = options;
    explain.hidden = !data.hits.length;
    if (!data.hits.length) request();
  }
  function timeout() {
    results.prepend(panel);
    incomplete("Matching timed out. No result was confirmed.");
  }
  return { ready, reset, show, hide, timeout, explainRange: request };
}
