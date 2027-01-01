import { setupRehearsal } from "./rehearsal";
import "./workshop.css";
import type { createWorkspace } from "./workspace";
import type { Result } from "./engine";
import {
  get,
  button,
  el,
  action,
  select,
  searchField,
  renderGrid,
} from "./grid";
import { setupFiles } from "./files";
import { captureTable } from "./workshop-model";
import { recipes } from "./recipes";
export function setupWorkshop(
  work: ReturnType<typeof createWorkspace>,
  load: (args: string[]) => void,
  discard: () => void,
) {
  const modal = get<HTMLDialogElement>("workshop"),
    body = get("workshopBody"),
    pattern = get<HTMLInputElement>("pattern"),
    subject = get<HTMLTextAreaElement>("subject");
  const files = setupFiles(pattern, () => work.suite().flags);
  let result: Result | undefined;
  const main = document.querySelector("main")!;
  function exitFocus() {
    if (main.classList.contains("focused")) button("focusMode").click();
  }
  function open(title: string, kind: string) {
    get("workshopTitle").textContent = title;
    body.replaceChildren();
    body.onkeydown = null;
    modal.dataset.tool = kind;
    if (!modal.open) modal.showModal();
    modal.scrollTop = 0;
  }
  setupRehearsal(work, open);
  button("closeWorkshop").onclick = () => modal.close();
  modal.addEventListener("close", () => {
    if (!modal.open) body.replaceChildren();
  });
  function captures() {
    open("Capture table", "captures");
    if (!result?.hits.length) {
      body.textContent = result
        ? "No matches. Try another input or adjust the pattern."
        : "Wait for matching to finish or check the expression.";
      return;
    }
    const data = captureTable(result, subject.value),
      host = el("div");
    body.append(
      el(
        "p",
        "Select a match number to locate it in the editor. Select a value to copy it. Long previews are shortened.",
        "fine",
      ),
    );
    if (data.limited)
      body.append(
        el(
          "p",
          "Partial table · Only retained results are available for export.",
          "orange",
        ),
      );
    body.append(host);
    renderGrid(host, data, (row) => {
      modal.close();
      work.investigate();
      button("matchesTab").click();
      const pos = Number(row[1]);
      subject.focus();
      subject.setSelectionRange(pos, Number(row[2]));
      subject.scrollTop = Math.max(
        0,
        (subject.value.slice(0, pos).split("\n").length - 2) *
          parseFloat(getComputedStyle(subject).lineHeight),
      );
      subject.scrollIntoView({ block: "center" });
    });
  }
  button("captures").onclick = captures;
  button("recipes").onclick = () => {
    open("Recipe library", "recipes");
    const search = searchField("Search 40 recipes"),
      category = select("Recipe category", [
        "All categories",
        ...new Set(recipes.map((r) => r.category)),
      ]);
    const bar = el("div", "", "toolRow"),
      layout = el("div", "", "recipeLayout"),
      choices = el("div", "", "recipeChoices"),
      detail = el("div", "", "recipeDetail");
    bar.append(search, category);
    layout.append(choices, detail);
    body.append(bar, layout);
    function view(r: (typeof recipes)[number], b: HTMLButtonElement) {
      choices.querySelector(".picked")?.classList.remove("picked");
      b.classList.add("picked");
      const actions = el("div", "", "toolRow");
      actions.append(
        action(
          "Investigate",
          () => {
            modal.close();
            if (!work.remember()) return;
            exitFocus();
            work.investigate();
            load(["", r.pattern, r.flags, r.yes]);
          },
          "primary",
        ),
        action("Compare", () => {
          modal.close();
          exitFocus();
          work.preview(r.pattern, r.flags);
        }),
        action("Test Suite", () => {
          modal.close();
          exitFocus();
          work.recipeSuite({
            version: 1,
            pattern: r.pattern,
            flags: r.flags,
            cases: [
              { input: r.yes, kind: "match", value: "", group: "" },
              { input: r.no, kind: "none", value: "", group: "" },
            ],
          });
        }),
      );
      detail.replaceChildren(
        el("small", r.category),
        el("h3", r.title),
        el("code", "/" + r.pattern + "/" + r.flags),
        el("p", r.description),
        el("p", "✓ Matches " + JSON.stringify(r.yes), "green"),
        el("p", "× No match " + JSON.stringify(r.no), "orange"),
        el("p", r.limit),
        el("p", r.cost, "fine"),
        actions,
      );
    }
    function filter() {
      choices.replaceChildren();
      detail.replaceChildren();
      for (const r of recipes) {
        if (
          (category.selectedIndex && category.value !== r.category) ||
          ![r.title, r.description, r.category, r.pattern]
            .join(" ")
            .toLowerCase()
            .includes(search.value.trim().toLowerCase())
        )
          continue;
        const b = action(r.title, () => view(r, b));
        choices.append(b);
        if (choices.childElementCount === 1) view(r, b);
      }
      if (!choices.childElementCount)
        choices.textContent = "No recipes found. Try a different search.";
      choices.scrollTop = 0;
    }
    category.onchange = search.oninput = filter;
    filter();
    search.focus();
  };
  button("clearSession").onclick = () => {
    if (
      !confirm(
        "Clear all editors, drafts, versions, files, results and test cases in this tab? This cannot be undone. Downloaded files and clipboard contents stay unchanged.",
      )
    )
      return;
    discard();
    document
      .querySelectorAll<HTMLInputElement>("input,textarea")
      .forEach((x) => {
        if (x.type !== "range") x.value = "";
      });
    location.reload();
  };
  get<HTMLInputElement>("split").oninput = (e) =>
    main.style.setProperty(
      "--split",
      (e.target as HTMLInputElement).value + "%",
    );
  const mode = (name: string) =>
    document
      .querySelector<HTMLButtonElement>('[data-mode="' + name + '"]')!
      .click();
  button("refactor").onclick = () => {
    if (get("lintList").hidden) button("lintToggle").click();
    button("lintToggle").focus();
    get("lintList").scrollIntoView({ block: "nearest" });
  };
  const commands: [string, () => void][] = [
    ["Investigate pattern", () => mode("investigate")],
    [
      "Trace pattern",
      () => {
        work.investigate();
        button("openTrace").click();
      },
    ],
    [
      "Performance inspector",
      () => {
        work.investigate();
        button("performanceTab").click();
        get("performance").scrollIntoView({ block: "nearest" });
      },
    ],
    ["Open capture table", () => button("captures").click()],
    ["Load local files", () => mode("files")],
    ["Search recipes", () => button("recipes").click()],
    [
      "Test coverage",
      () => {
        mode("suite");
        button("coverage").click();
      },
    ],
    [
      "Generate edge cases",
      () => {
        mode("suite");
        button("generate").click();
      },
    ],
    [
      "Debug replacement",
      () => {
        mode("replace");
        button("debugReplace").click();
      },
    ],
    ["Investigation report", () => button("report").click()],
    ["Refactoring suggestions", () => button("refactor").click()],
    ["Replace text", () => mode("replace")],
    ["Open test suite", () => mode("suite")],
    ["Learn with challenges", () => mode("learn")],
    [
      "Compare patterns",
      () => {
        mode("investigate");
        if (get("comparison").hidden) button("compareToggle").click();
        get("patternB").focus();
      },
    ],
    [
      "Inspect invisible characters",
      () => {
        work.investigate();
        if (get("invisibles").hidden) button("invisibleToggle").click();
        get("invisibles").scrollIntoView({ block: "nearest" });
      },
    ],
    [
      "Explain in plain English",
      () => {
        work.investigate();
        if (get("plain").hidden) button("plainToggle").click();
        else if (get("breakdownContent").hidden)
          button("collapsePanel").click();
        get("plain").scrollIntoView({ block: "nearest" });
      },
    ],
    ...Object.entries({
      builder: "Open regex builder",
      historyButton: "Draft history",
      versionsButton: "Pattern versions",
      exportCode: "Export JavaScript or TypeScript",
      library: "Search syntax reference",
      expandPattern: "Expand pattern editor",
      lintToggle: "Toggle linter",
      focusMode: "Toggle focus mode",
      theme: "Toggle theme",
      download: "Download offline app",
      shortcuts: "Keyboard shortcuts",
      clearSession: "Clear all session data",
    }).map(([id, name]): [string, () => void] => [
      name,
      () => button(id).click(),
    ]),
  ];
  button("commands").onclick = () => {
    open("Commands", "commands");
    const input = searchField("Search commands"),
      list = el("div", "", "commandList");
    body.append(input, list);
    function filter() {
      list.replaceChildren();
      for (const [name, run] of commands) {
        if (!name.toLowerCase().includes(input.value.trim().toLowerCase()))
          continue;
        list.append(
          action(name, () => {
            modal.close();
            if (name !== "Toggle focus mode") exitFocus();
            run();
          }),
        );
      }
      if (!list.childElementCount) list.textContent = "No commands found.";
    }
    input.oninput = filter;
    body.onkeydown = (e) => {
      if (modal.dataset.tool !== "commands") return;
      const options = [input, ...list.querySelectorAll("button")],
        i = options.indexOf(document.activeElement as HTMLInputElement);
      if (e.key === "Enter" && i === 0) list.querySelector("button")?.click();
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        options[
          (i + options.length + (e.key === "ArrowDown" ? 1 : -1)) %
            options.length
        ].focus();
      }
    };
    filter();
    input.focus();
  };
  document.addEventListener("keydown", (e) => {
    if (
      (e.ctrlKey || e.metaKey) &&
      e.key.toLowerCase() === "k" &&
      !document.querySelector("dialog[open]")
    ) {
      e.preventDefault();
      button("commands").click();
    }
  });
  return {
    reset() {
      files();
      result = undefined;
    },
    ready(r: Result) {
      result = r;
      if (modal.open && modal.dataset.tool === "captures") captures();
    },
  };
}
