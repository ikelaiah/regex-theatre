import "./coach.css";
import type { createWorkspace } from "./workspace";
import type { Candidate, Hint } from "./coach-engine";
import { startJob } from "./worker-job";
import { maxCases, type Case } from "./workbench";
import { library, insertion } from "./library";
import { tasks, snippet } from "./export-code";

const get = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text = "",
  cls = "",
) {
  const n = document.createElement(tag);
  n.textContent = text;
  n.className = cls;
  return n;
}
function action(label: string, fn: () => void, cls = "") {
  const b = el("button", label, cls);
  b.onclick = fn;
  return b;
}
function select(label: string, options: string[]) {
  const s = el("select");
  s.setAttribute("aria-label", label);
  options.forEach((o) => s.add(new Option(o, o)));
  return s;
}
export function createCoach(
  work: ReturnType<typeof createWorkspace>,
  load: (args: string[]) => void,
  flags: Record<string, string>,
) {
  const pattern = get<HTMLInputElement>("pattern"),
    subject = get<HTMLTextAreaElement>("subject"),
    modal = get<HTMLDialogElement>("coach"),
    body = get("coachBody");
  let stop: (() => void) | undefined;
  function open(title: string) {
    get("coachTitle").textContent = title;
    body.replaceChildren();
    modal.showModal();
    modal.scrollTop = 0;
  }
  get("closeCoach").onclick = () => modal.close();
  modal.onclose = () => {
    stop?.();
    stop = undefined;
    renderCode = undefined;
  };
  const list = get("lintList"),
    count = get("lintCount"),
    toggle = get("lintToggle");
  toggle.onclick = () => {
    list.hidden = !list.hidden;
    toggle.setAttribute("aria-expanded", String(!list.hidden));
  };
  let verifyStop: (() => void) | undefined;
  let pending: HTMLButtonElement | undefined;
  function cancelCheck() {
    verifyStop?.();
    verifyStop = undefined;
    if (pending) {
      pending.disabled = false;
      pending.textContent = "Check impact";
      pending = undefined;
    }
  }
  let ready = false;
  let renderCode: (() => void) | undefined;
  function reset() {
    cancelCheck();
    ready = false;
    count.textContent = "";
    list.textContent = pattern.value
      ? "Checking expression…"
      : "Enter a pattern to check it.";
  }
  function fail() {
    if (!ready) list.textContent = "Resolve the expression error to check it.";
  }
  function show(hints: Hint[]) {
    ready = true;
    renderCode?.();
    const tips = hints.every((h) => h.level === "Info");
    count.classList.toggle("tips", tips);
    count.textContent = hints.length
      ? String(hints.length) +
        (hints.length === 30 ? "+" : "") +
        (tips ? (hints.length === 1 ? " tip" : " tips") : "")
      : "";
    list.textContent = hints.length
      ? ""
      : "No issues found by the current rules.";
    const source = pattern.value;
    const groups = new Map<string, HTMLDivElement>();
    for (const h of hints) {
      const key = JSON.stringify([h.level, h.title, h.reason]);
      const row = groups.get(key) ?? el("div", "", "hint"),
        label = el("b", h.level, "level"),
        code = el("code"),
        title = el("strong", h.title);
      const mark = el("span", source.slice(h.start, h.end), "lintSpan");
      code.append(
        (h.start > 16 ? "…" : "") +
          source.slice(Math.max(0, h.start - 16), h.start),
        mark,
        source.slice(h.end, h.end + 16) +
          (source.length > h.end + 16 ? "…" : ""),
      );
      const focus = action("Select " + h.start + "–" + h.end, () => {
        pattern.focus();
        pattern.setSelectionRange(h.start, h.end);
      });
      const tools = el("div", "", "coachLine");
      tools.append(focus);
      if (!groups.has(key)) {
        groups.set(key, row);
        list.append(row);
        row.append(label, title, el("p", h.reason));
      }
      row.append(code, tools);
      if (h.replacement !== undefined) {
        const proposed =
          source.slice(0, h.start) + h.replacement + source.slice(h.end);
        if (proposed.length <= pattern.maxLength) {
          const impact = h.rule
            ? "Verified by rule · JavaScript syntax"
            : h.level === "Info"
              ? "Behavior-sensitive · Changes capture numbering and may affect replacements"
              : h.level === "Warning"
                ? "Requires review · May change matches or captures"
                : "Requires review · Simplification · verify against examples";
          const status = el("p", impact, "impact");
          status.setAttribute("role", "status");
          status.dataset.impact = impact;
          const check = action("Check impact", () => {
            if (pending === check) {
              cancelCheck();
              status.textContent = impact;
              return;
            }
            cancelCheck();
            const suite = work.suite(),
              template = get<HTMLTextAreaElement>("template").value;
            const snapshot = JSON.stringify([suite, template]);
            pending = check;
            check.textContent = "Cancel check";
            const finish = (msg: string) => {
              cancelCheck();
              status.textContent =
                JSON.stringify([
                  work.suite(),
                  get<HTMLTextAreaElement>("template").value,
                ]) === snapshot
                  ? msg
                  : "Inputs changed. Check again.";
            };
            verifyStop = startJob(
              {
                ...suite,
                mode: "verify",
                proposed,
                text: subject.value,
                template,
              },
              ({ data }) => finish(data.error || data.report),
              finish,
              "Check timed out. No equivalence established.",
            );
          });
          row.append(status);
          tools.append(
            check,
            action("Try in Compare", () => work.preview(proposed), "primary"),
            el("code", h.replacement || "Remove duplicate"),
          );
        }
      }
    }
  }
  function browse(builder: boolean) {
    const start = pattern.selectionStart ?? 0,
      end = pattern.selectionEnd ?? start,
      selected = pattern.value.slice(start, end);
    open(builder ? "Pattern builder" : "Regex reference");
    const search = el("input"),
      results = el("div", "", "catalog"),
      detail = el("div", "", "lesson"),
      layout = el("div", "", "shelf"),
      filters = el("div", "", "coachLine");
    search.type = "search";
    search.placeholder = "Search syntax or terms";
    search.setAttribute("aria-label", "Search syntax or terms");
    search.autocomplete = "off";
    const category = select("Category", [
      "All topics",
      ...new Set(library.map((e) => e[0])),
    ]);
    filters.append(search, category);
    results.setAttribute("role", "group");
    results.setAttribute(
      "aria-label",
      "Preview syntax. Use up and down arrows to browse, then Tab for actions.",
    );
    layout.append(results, detail);
    body.append(filters, layout);
    if (!builder)
      body.append(
        el(
          "p",
          "Flags · " +
            Object.entries(flags)
              .map(([k, v]) => k + " " + v)
              .join("  ·  "),
          "fine",
        ),
      );
    function insert(entry: string[]) {
      const value = insertion(entry, selected);
      if (
        pattern.value.length + value.length - selected.length >
        pattern.maxLength
      ) {
        detail.append(el("p", "This exceeds the 4,096 character limit."));
        return;
      }
      modal.close();
      pattern.setRangeText(value, start, end, "end");
      const f = work.suite().flags;
      if (entry[7] && !/[uv]/.test(f))
        document.querySelector<HTMLButtonElement>('[data-flag="u"]')!.click();
      else pattern.dispatchEvent(new Event("input"));
      pattern.focus();
      if (entry[1].includes("…") && !selected)
        pattern.setSelectionRange(
          start + value.length - 1,
          start + value.length - 1,
        );
    }
    function view(entry: string[], b: HTMLButtonElement) {
      const [category, , name, demo, yes, no, note, f = ""] = entry;
      results.querySelectorAll("button").forEach((item) => {
        item.classList.toggle("chosen", item === b);
        item.tabIndex = item === b ? 0 : -1;
        item.setAttribute("aria-pressed", String(item === b));
      });
      detail.replaceChildren(
        el("small", category),
        el("h3", name),
        el("code", "/" + demo + "/" + f),
        el("p", "✓ Matches " + JSON.stringify(yes), "positive"),
        el("p", "× No match " + JSON.stringify(no)),
        el("p", note),
      );
      const tools = el("div", "", "coachLine");
      tools.append(
        action(
          f && !/[uv]/.test(work.suite().flags)
            ? "Insert + enable u"
            : "Insert",
          () => insert(entry),
          "primary",
        ),
        action("Try it", () => {
          if (
            (pattern.value || subject.value) &&
            !confirm(
              "Load this example in Investigate? This replaces your pattern, flags and test string.",
            )
          )
            return;
          if (!work.remember()) return;
          modal.close();
          work.investigate();
          load(["", demo, f, yes]);
          pattern.focus();
        }),
      );
      if (builder) {
        const preview = el("code", "", "insertionPreview");
        preview.tabIndex = -1;
        const mark = el("mark", insertion(entry, selected));
        preview.append(
          pattern.value.slice(0, start),
          mark,
          pattern.value.slice(end),
        );
        detail.append(
          el(
            "small",
            selected ? "After replacing selection" : "After insertion",
          ),
          preview,
        );
        preview.scrollTop = Math.max(0, mark.offsetTop - 20);
      }
      detail.append(tools);
    }
    function filter() {
      results.replaceChildren();
      detail.replaceChildren();
      for (const item of library) {
        if (
          (category.selectedIndex && category.value !== item[0]) ||
          !(search.value.trim().startsWith("\\")
            ? item[1].includes(search.value.trim())
            : item
                .join(" ")
                .toLowerCase()
                .includes(search.value.trim().toLowerCase()))
        )
          continue;
        const b = action("", () => view(item, b));
        b.append(el("code", item[1]), item[2]);
        b.onfocus = () => view(item, b);
        b.onkeydown = (event) => {
          const target = {
            ArrowDown: b.nextElementSibling,
            ArrowUp: b.previousElementSibling,
            Home: results.firstElementChild,
            End: results.lastElementChild,
          }[event.key];
          if (target instanceof HTMLButtonElement) {
            event.preventDefault();
            target.focus();
          }
        };
        results.append(b);
        if (results.childElementCount === 1) view(item, b);
      }
      if (!results.childElementCount)
        results.textContent = "No entries found. Try a shorter search.";
      results.scrollTop = 0;
    }
    category.onchange = search.oninput = filter;
    filter();
    search.focus();
  }
  get("builder").onclick = () => browse(true);
  get("reference").onclick = get("library").onclick = () => browse(false);
  get("exportCode").onclick = () => {
    open("Export code");
    const language = select("Language", ["JavaScript", "TypeScript"]),
      task = select("Operation", tasks),
      code = el("textarea"),
      tools = el("div", "", "coachLine"),
      note = el("p", "", "fine");
    code.readOnly = true;
    code.spellcheck = false;
    code.setAttribute("aria-label", "Generated code");
    task.value =
      ({ replace: "Replace", suite: "Unit tests" } as Record<string, string>)[
        document.querySelector("main")!.dataset.workspace ?? ""
      ] ?? "Match";
    const copy = action(
      "Copy code",
      async () => {
        try {
          await navigator.clipboard.writeText(code.value);
          copy.textContent = "Copied";
        } catch {
          code.select();
          copy.textContent = "Copy selection manually";
        }
      },
      "primary",
    );
    function render() {
      copy.textContent = "Copy code";
      copy.disabled = true;
      code.value = "";
      try {
        if (!ready)
          throw Error("Enter a valid pattern and wait for the syntax check.");
        code.value = snippet(
          work.suite(),
          subject.value,
          get<HTMLTextAreaElement>("template").value,
          task.value,
          language.selectedIndex === 1,
        );
        note.textContent =
          (
            {
              "Unit tests":
                "Uses Node’s test runner and includes your suite inputs.",
              "Find all": "Adds g to enumerate matches.",
              "Validate entire input":
                "Uses sticky matching at zero and checks the absolute end.",
            } as Record<string, string>
          )[task.value] ?? "Includes your current input.";
        copy.disabled = false;
      } catch (e) {
        note.textContent = (e as Error).message;
      }
    }
    renderCode = language.onchange = task.onchange = render;
    tools.append(language, task, copy);
    body.append(
      tools,
      note,
      code,
      el(
        "p",
        "Review sensitive text before copying. Exported code runs without the Theatre worker timeout.",
        "fine",
      ),
    );
    render();
  };
  get("generate").onclick = () => {
    open("Generate test cases");
    const { pattern, flags, cases } = work.suite(),
      room = maxCases - cases.length;
    if (!room) {
      body.textContent = "Suite full. Remove cases to make room.";
      return;
    }
    body.textContent = "Checking candidates…";
    stop = startJob(
      {
        mode: "generate",
        target: get("generate").dataset.target,
        pattern,
        flags,
        text: subject.value,
      },
      ({ data }) => {
        if (data.error) {
          body.textContent = data.error;
          return;
        }
        body.textContent = "";
        const chosen = new Set<Case>(),
          table = el("div", "", "candidates");
        const headings = el("div", "", "candidate headings");
        headings.append(
          el("strong", "Input"),
          el("strong", "Observed"),
          el("strong", "Expected"),
        );
        table.append(headings);
        const add = action(
          "Add selected",
          () => {
            modal.close();
            work.append([...chosen]);
          },
          "primary",
        );
        const filter = select("Filter generated cases", [
          "All cases",
          "Matching",
          "Nonmatching",
        ]);
        const picks: {
          row: HTMLElement;
          check: HTMLInputElement;
          entry: Case;
          matched: boolean;
        }[] = [];
        const tools = el("div", "", "coachLine candidateTools");
        const selectVisible = action("Select visible", () => {
          for (const item of picks) {
            if (chosen.size >= room) break;
            if (item.row.hidden) continue;
            item.check.checked = true;
            chosen.add(item.entry);
          }
          update();
        });
        const clear = action("Clear all", () => {
          for (const item of picks) item.check.checked = false;
          chosen.clear();
          update();
        });
        tools.append(filter, selectVisible, clear);
        filter.onchange = () => {
          for (const item of picks)
            item.row.hidden =
              filter.selectedIndex !== 0 &&
              item.matched !== (filter.selectedIndex === 1);
          table.scrollTop = 0;
          update();
        };
        const remaining = el("small");
        remaining.setAttribute("role", "status");
        function update() {
          remaining.textContent =
            chosen.size > room
              ? "Deselect " + (chosen.size - room) + " to fit"
              : room - chosen.size + " spaces left";
          clear.disabled = !chosen.size;
          const available = picks.filter(
            (p) => !p.row.hidden && !p.check.checked,
          ).length;
          selectVisible.disabled = !available || chosen.size >= room;
          selectVisible.textContent =
            available > room - chosen.size && chosen.size < room
              ? "Select first " + (room - chosen.size)
              : "Select visible";
          add.disabled = !chosen.size || chosen.size > room;
          add.textContent = "Add selected (" + chosen.size + ")";
        }
        for (const {
          input,
          reason,
          matched,
        } of data.candidates as Candidate[]) {
          const row = el("div", "", "candidate"),
            check = el("input"),
            expect = select("Expected for " + JSON.stringify(input), [
              "Match",
              "No match",
            ]),
            label = el("label");
          check.type = "checkbox";
          expect.selectedIndex = matched ? 0 : 1;
          const entry: Case = {
            input,
            kind: matched ? "match" : "none",
            value: "",
            group: "",
          };
          check.onchange = () => {
            if (check.checked) chosen.add(entry);
            else chosen.delete(entry);
            update();
          };
          expect.onchange = () => {
            entry.kind = expect.selectedIndex ? "none" : "match";
            check.checked = true;
            chosen.add(entry);
            update();
          };
          const desc = el("span");
          desc.append(
            el("code", JSON.stringify(input)),
            el(
              "small",
              reason +
                (cases.some((c) => c.input === input)
                  ? " · Already in suite"
                  : ""),
            ),
          );
          label.append(check, desc);
          row.append(
            label,
            el(
              "span",
              matched ? "✓ Match" : "× No match",
              matched ? "positive" : "",
            ),
            expect,
          );
          picks.push({ row, check, entry, matched });
          table.append(row);
        }
        update();
        const candidates: Candidate[] = data.candidates;
        const hits = candidates.filter((c) => c.matched).length;
        const summary = el(
          "strong",
          hits + " matching · " + (candidates.length - hits) + " nonmatching",
        );
        body.append(summary);
        body.append(
          el(
            "p",
            "Scroll to review cases. Filtering keeps your selections. Sampling can miss paths.",
            "fine",
          ),
          tools,
          table,
        );
        const footer = el("div", "", "coachLine generatorFooter");
        footer.append(remaining, add);
        body.append(footer);
      },
      (msg) => (body.textContent = msg),
      "Sampling stopped after 750 ms. Try a simpler pattern.",
    );
  };
  return { show, reset, fail };
}
