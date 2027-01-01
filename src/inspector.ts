import { startJob } from "./worker-job";
import { summarize, compareResults, type Finding } from "./analysis";
import type { Result } from "./engine";
import type { Step } from "./trace";

type Report = {
  stats?: ReturnType<typeof summarize>;
  partial?: ReturnType<typeof summarize>;
  error?: string;
};
function el(tag: string, text = "", cls = "") {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = text;
  return node;
}
function action(label: string, click: () => void, cls = "outline") {
  const button = document.createElement("button");
  button.textContent = label;
  button.className = cls;
  button.onclick = click;
  return button;
}
const time = (r: Result) =>
  r.elapsed < 0.1 ? "<0.1 ms" : r.elapsed.toFixed(1) + " ms";
function counts(report: Report) {
  const stats = report.stats ?? report.partial;
  const suffix = report.partial ? "+" : "";
  return stats ? [stats.total + suffix, stats.retries + suffix] : ["—", "—"];
}

export function createInspector(jump: (steps: Step[], index: number) => void) {
  const root = document.getElementById("performance")!;
  const badge = document.getElementById("warnings")!;
  const pattern = document.getElementById("pattern") as HTMLInputElement;
  const subject = document.getElementById("subject") as HTMLTextAreaElement;
  const measured = el("div"),
    analysis = el("div"),
    hotspots = el("div");
  let source = "",
    flags = "",
    visible = false;
  let original: Result | undefined;
  let requested = false;
  let baseline: Report = {};
  const jobs = new Set<() => void>();
  function run<T>(
    pattern: string,
    done: (data: T | { error: string; partial?: Report["partial"] }) => void,
    native?: Result,
    mode = "stats",
  ) {
    function finish(data: Parameters<typeof done>[0]) {
      jobs.delete(cancel);
      done(data);
    }
    const cancel = startJob(
      {
        pattern,
        text: subject.value,
        flags,
        mode,
        native: native && {
          hits: native.hits,
          names: native.names,
          limited: native.limited,
        },
      },
      ({ data }) => finish(data),
      (error) => finish({ error }),
      (native ? "Simulation" : "Matching") + " stopped after 750 ms.",
    );
    jobs.add(cancel);
  }
  function reset(options: string) {
    jobs.forEach((cancel) => cancel());
    jobs.clear();
    original = undefined;
    baseline = {};
    requested = false;
    source = pattern.value;
    flags = options;
    badge.hidden = true;
    badge.textContent = "";
    root.replaceChildren(measured, hotspots, analysis);
    measured.replaceChildren(
      el(
        "p",
        source ? "Checking expression…" : "Enter an expression to inspect it.",
      ),
    );
    hotspots.replaceChildren();
    analysis.replaceChildren();
  }
  function findings(items: Finding[]) {
    badge.hidden = !items.length;
    badge.textContent = items.length ? String(items.length) : "";
    badge.setAttribute("aria-label", items.length + " potential concerns");
    analysis.replaceChildren(el("h3", "Pattern checks"));
    if (!items.length)
      analysis.append(
        el(
          "p",
          "No common warning signs detected. These checks cannot rule out slow matching.",
        ),
      );
    for (const item of items.slice(0, 20)) {
      const block = el("div", "", "finding");
      const fragment = action(
        source.slice(item.start, item.end),
        () => {
          pattern.focus();
          pattern.setSelectionRange(item.start, item.end);
        },
        "fragment",
      );
      fragment.title = "Select this part of the expression";
      block.append(el("strong", item.title), fragment, el("p", item.reason));
      if (item.replacement !== undefined) {
        const suggestion =
          source.slice(0, item.start) +
          item.replacement +
          source.slice(item.end);
        const output = el("div");
        output.setAttribute("role", "status");
        const compare = action("Compare patterns", () => {
          compare.hidden = true;
          output.replaceChildren(el("p", "Checking the suggestion…"));
          run<Result>(suggestion, (data) => {
            if ("error" in data) {
              output.replaceChildren(el("p", data.error));
              compare.hidden = false;
              return;
            }
            const candidate: Result = data;
            run<Report>(
              suggestion,
              (report) => {
                output.replaceChildren(
                  el(
                    "p",
                    original
                      ? compareResults(original, candidate)
                      : "The original result is unavailable. Equivalence cannot be checked.",
                  ),
                );
                const before = counts(baseline),
                  after = counts(report);
                const table = document.createElement("table");
                const values = [
                  ["", "Original", "Suggested"],
                  [
                    "Matches",
                    original
                      ? String(original.hits.length) +
                        (original.limited ? "+" : "")
                      : "—",
                    candidate.hits.length + (candidate.limited ? "+" : ""),
                  ],
                  [
                    "Match time",
                    original ? time(original) : "—",
                    time(candidate),
                  ],
                  ["Steps", before[0], after[0]],
                  ["Backtracks", before[1], after[1]],
                ];
                for (const [i, row] of values.entries()) {
                  const tr = table.insertRow();
                  row.forEach((v, j) =>
                    tr.append(el(!i || !j ? "th" : "td", v)),
                  );
                }
                output.append(table);
                if (report.error)
                  output.append(
                    el(
                      "p",
                      report.partial
                        ? "Suggested simulation reached the step limit."
                        : report.error,
                    ),
                  );
                output.append(
                  action("Use suggestion", () => {
                    pattern.value = suggestion;
                    pattern.dispatchEvent(new Event("input"));
                    pattern.focus();
                  }),
                );
              },
              candidate,
            );
          });
        });
        compare.disabled = true;
        compare.classList.add("compare");
        block.append(
          el("h4", "Suggested pattern"),
          el("code", suggestion, "rewrite"),
          el(
            "p",
            "This may change captures or matches on other inputs. Compare before replacing.",
          ),
          compare,
          output,
        );
      }
      analysis.append(block);
    }
    if (items.length > 20)
      analysis.append(el("p", "Showing the first 20 findings."));
  }
  function metrics(report: Report, verified?: Step[], pending = false) {
    if (!pending)
      analysis
        .querySelectorAll<HTMLButtonElement>(".compare")
        .forEach((b) => (b.disabled = false));
    baseline = report;
    const [steps, retries] = counts(report);
    const row = el("div", "", "stats");
    for (const [name, value] of [
      ["Match time", original ? time(original) : "—"],
      ["Trace steps", steps],
      ["Backtracks", retries],
    ]) {
      const metric = el("div");
      metric.append(el("span", name), el("b", value));
      row.append(metric);
    }
    measured.replaceChildren(
      row,
      action("Compare with another expression", () => {
        const trigger = document.getElementById("compareToggle")!;
        if (trigger.getAttribute("aria-expanded") !== "true") trigger.click();
        document
          .getElementById("comparison")!
          .scrollIntoView({ block: "start" });
        document.getElementById("patternB")!.focus({ preventScroll: true });
      }),
    );
    if (pending)
      measured.append(
        el("p", "Counting simulated steps…"),
        action("Cancel simulation", () => {
          jobs.forEach((cancel) => cancel());
          jobs.clear();
          metrics({ error: "Simulation canceled." });
        }),
      );
    if (report.error && original)
      measured.append(
        action("Retry simulation", () => {
          requested = false;
          measure();
        }),
      );
    if (report.error)
      measured.append(
        el(
          "p",
          report.partial
            ? "Stopped at 4,000 steps. Counts are partial and unverified."
            : report.error,
          "limit",
        ),
      );
    if (original)
      measured.append(
        el(
          "p",
          "Native JavaScript · One local run including match collection" +
            (original.limited ? " up to the result limit" : "") +
            ". Times vary. Step and backtrack counts come from the simulation.",
        ),
      );
    hotspots.replaceChildren();
    const summary = report.stats ?? report.partial;
    if (!summary?.spots.length) return;
    hotspots.append(el("h3", "Backtracking hotspots"));
    for (const spot of summary.spots.slice(0, 5)) {
      const line = el("div", "", "hotspot");
      const token = source.slice(spot.start, spot.end);
      const fill = el("span", "", "meter");
      fill.style.setProperty(
        "--share",
        (100 * spot.count) / summary.retries + "%",
      );
      line.append(
        action(
          token || "Empty",
          () => {
            pattern.focus();
            pattern.setSelectionRange(spot.start, spot.end);
          },
          "spotToken",
        ),
        el("span", "at " + spot.start),
        fill,
        el("b", String(spot.count)),
      );
      if (verified)
        line.append(
          action("View in Trace", () => jump(verified, spot.index), "view"),
        );
      hotspots.append(line);
    }
  }
  function measure() {
    if (!visible || !original || requested) return;
    requested = true;
    metrics({}, undefined, true);
    run<Step[]>(
      source,
      (data) => {
        if ("error" in data) metrics(data);
        else metrics({ stats: summarize(data) }, data);
      },
      original,
      "inspect",
    );
  }
  function ready(result: Result) {
    original = result;
    measure();
  }
  function show(on: boolean) {
    visible = on;
    measure();
  }
  function fail(error: string) {
    metrics({ error });
  }
  return { reset, findings, ready, show, fail };
}
