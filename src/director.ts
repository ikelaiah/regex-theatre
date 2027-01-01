import "./director.css";
import { character, type Phrase } from "./director-model";
import type { createWorkspace } from "./workspace";
const get = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const btn = (id: string) => get<HTMLButtonElement>(id);
const make = (label: string, fn: () => void) => {
  const b = document.createElement("button");
  b.textContent = label;
  b.onclick = fn;
  return b;
};
type Version = [string, string];
function historyTools(
  work: ReturnType<typeof createWorkspace>,
  pattern: HTMLInputElement,
  subject: HTMLTextAreaElement,
  load: (args: string[]) => void,
) {
  const modal = get<HTMLDialogElement>("versions"),
    tracking = get<HTMLInputElement>("tracking");
  const a = get<HTMLSelectElement>("versionA"),
    b = get<HTMLSelectElement>("versionB");
  const entries: Version[] = [],
    saved: Version[] = [];
  let cursor = -1,
    lastTyped = 0,
    typing = false,
    restoring = false;
  const current = (): Version => [pattern.value, work.suite().flags];
  const equal = (x: Version | undefined, y: Version) =>
    x?.[0] === y[0] && x[1] === y[1];
  pattern.addEventListener(
    "input",
    (e) => {
      typing =
        e instanceof InputEvent &&
        (e.data?.length ?? 0) <= 1 &&
        [
          "insertText",
          "deleteContentBackward",
          "deleteContentForward",
        ].includes(e.inputType);
    },
    true,
  );
  function record() {
    const merge = typing;
    typing = false;
    if (restoring || !tracking.checked) return;
    const next = current();
    if (equal(entries[cursor], next)) return;
    if (
      merge &&
      lastTyped &&
      Date.now() - lastTyped < 650 &&
      cursor === entries.length - 1
    )
      entries[cursor] = next;
    else {
      entries.splice(cursor + 1);
      entries.push(next);
      if (entries.length > 50) entries.shift();
      cursor = entries.length - 1;
    }
    lastTyped = merge ? Date.now() : 0;
  }
  function move(index: number) {
    if (!entries[index] || !tracking.checked) return;
    cursor = index;
    lastTyped = 0;
    restoring = true;
    const [p, f] = entries[index];
    load(["", p, f, subject.value]);
    restoring = false;
    if (modal.open) draw();
  }
  function draw() {
    lastTyped = 0;
    const list = get("versionList");
    list.replaceChildren();
    a.replaceChildren();
    b.replaceChildren();
    const all = [...saved, ...entries];
    const display = all.map(
      ([p, f], i) =>
        (i < saved.length ? "★ " : "") + (i + 1) + "  /" + p + "/" + f,
    );
    for (let i = all.length - 1; i >= 0; i--) {
      const row = document.createElement("div"),
        code = document.createElement("code");
      const index = i - saved.length;
      code.textContent = display[i];
      row.append(code);
      if (index >= 0 && index === cursor) row.append("Current");
      else
        row.append(
          make("Restore", () => {
            if (index < 0) load(["", ...all[i], subject.value]);
            else move(index);
            modal.close();
          }),
        );
      if (index < 0)
        row.append(
          make("Remove", () => {
            saved.splice(i, 1);
            draw();
          }),
        );
      list.append(row);
      if (all[i][0])
        for (const menu of [a, b]) menu.add(new Option(display[i], String(i)));
    }
    btn("undoVersion").disabled = cursor <= 0;
    btn("redoVersion").disabled = cursor >= entries.length - 1;
    btn("bookmark").disabled =
      !tracking.checked ||
      !pattern.value ||
      saved.length >= 20 ||
      saved.some((x) => equal(x, current()));
    btn("clearVersions").disabled = !all.length;
    btn("compareVersions").disabled = a.length < 2;
    if (a.length > 1) a.selectedIndex = 1;
    btn("compareVersions").onclick = () => {
      modal.close();
      if (document.querySelector("main.focused")) btn("focusMode").click();
      work.compareVersions(all[Number(a.value)], all[Number(b.value)]);
    };
    if (!all.length)
      list.textContent = tracking.checked
        ? "No history yet. Edit the pattern to begin."
        : "History is off.";
  }
  function clear() {
    saved.length = entries.length = 0;
    cursor = -1;
    lastTyped = 0;
    draw();
  }
  tracking.onchange = () => {
    clear();
    if (tracking.checked) {
      record();
      draw();
    }
  };
  btn("clearVersions").onclick = clear;
  btn("bookmark").onclick = () => {
    saved.push(current());
    draw();
  };
  btn("undoVersion").onclick = () => move(cursor - 1);
  btn("redoVersion").onclick = () => move(cursor + 1);
  btn("backDrafts").onclick = () => {
    modal.close();
    btn("historyButton").click();
  };
  btn("versionsButton").onclick = () => {
    get<HTMLDialogElement>("draftHistory").close();
    draw();
    modal.showModal();
  };
  btn("closeVersions").onclick = () => modal.close();
  return { record, step: (i: number) => move(cursor + i) };
}
function characters(subject: HTMLTextAreaElement) {
  const panel = get("invisibles"),
    toggle = btn("invisibleToggle"),
    view = get("glyphs"),
    detail = get("charDetail");
  let page = 0,
    last = "",
    pasted = "",
    raw = "",
    offsets: number[] = [];
  const size = 200;
  // HTML textareas normalize CRLF and CR to LF. Inspect the original pasted text
  // separately until the next edit, without changing the native match offsets.
  subject.addEventListener("paste", (e) => {
    const text = e.clipboardData?.getData("text/plain") ?? "";
    pasted = "";
    if (!text.includes("\r")) return;
    const original =
      subject.value.slice(0, subject.selectionStart) +
      text +
      subject.value.slice(subject.selectionEnd);
    if (original.length <= 200000) {
      pasted = original;
      setTimeout(() => {
        if (
          pasted === original &&
          original.replace(/\r\n?/g, "\n") !== subject.value
        )
          pasted = "";
      }, 0);
    }
  });
  subject.addEventListener(
    "input",
    (e) => {
      if (!(e instanceof InputEvent) || e.inputType !== "insertFromPaste")
        pasted = "";
    },
    true,
  );
  function draw() {
    view.replaceChildren();
    detail.textContent = "";
    const start = page * size,
      stop = Math.min(offsets.length, start + size);
    for (let i = start; i < stop; i++) {
      const pos = offsets[i],
        c = raw.slice(pos, offsets[i + 1]),
        data = character(c);
      const cell = make(data.symbol, () => {
        view.querySelector(".chosen")?.classList.remove("chosen");
        cell.classList.add("chosen");
        detail.textContent =
          data.name +
          " · " +
          data.code +
          " · " +
          data.escape +
          " · UTF-16 offset " +
          pos;
      });
      cell.title = data.name + " · " + data.code;
      cell.className = c === data.symbol ? "visibleChar" : "hiddenChar";
      cell.tabIndex = i === start ? 0 : -1;
      cell.onkeydown = (e) => {
        const step =
          e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
        const next = view.querySelectorAll("button")[
          i - start + step
        ] as HTMLButtonElement;
        if (step && next) {
          e.preventDefault();
          cell.tabIndex = -1;
          next.tabIndex = 0;
          next.focus();
          next.click();
        }
      };
      view.append(cell);
      if (c === "\n") {
        const br = document.createElement("span");
        br.className = "rowBreak";
        view.append(br);
      }
    }
    get("charPage").textContent = stop
      ? start + 1 + "–" + stop + " of " + offsets.length
      : "Empty input";
    btn("charPrev").disabled = !page;
    btn("charNext").disabled = stop === offsets.length;
    if (raw !== subject.value)
      detail.textContent =
        "Original paste · Matching uses the editor’s normalized line feeds.";
    else if (stop)
      detail.textContent =
        "Select a character for its code point and regex escape.";
  }
  function refresh() {
    if (last !== subject.value) {
      last = subject.value;
      page = 0;
      if (pasted.replace(/\r\n?/g, "\n") !== last) pasted = "";
    }
    if (!panel.hidden && raw === (pasted || last) && view.childElementCount)
      return;
    if (panel.hidden) {
      raw = "";
      view.replaceChildren();
      return;
    }
    raw = pasted || last;
    offsets = [];
    for (let i = 0; i < raw.length; i += raw.codePointAt(i)! > 65535 ? 2 : 1)
      offsets.push(i);
    draw();
  }
  toggle.onclick = () => {
    panel.hidden = !panel.hidden;
    toggle.setAttribute("aria-expanded", String(!panel.hidden));
    toggle.textContent = panel.hidden
      ? "¶ Show invisible characters"
      : "¶ Hide invisible characters";
    refresh();
  };
  btn("charPrev").onclick = () => {
    page--;
    draw();
  };
  btn("charNext").onclick = () => {
    page++;
    draw();
  };
  return refresh;
}
export function createDirector(
  work: ReturnType<typeof createWorkspace>,
  load: (args: string[]) => void,
  info: (title: string, body: string) => void,
) {
  const pattern = get<HTMLInputElement>("pattern"),
    subject = get<HTMLTextAreaElement>("subject");
  const history = historyTools(work, pattern, subject, load),
    refreshChars = characters(subject);
  const plain = get("plain"),
    phrases = get("phrases"),
    content = get("breakdownContent");
  function collapse(value: boolean) {
    content.hidden = value;
    btn("collapsePanel").textContent = value ? "Expand" : "Collapse";
    btn("collapsePanel").setAttribute("aria-expanded", String(!value));
  }
  btn("collapsePanel").onclick = () => collapse(!content.hidden);
  btn("plainToggle").onclick = () => {
    collapse(false);
    plain.hidden = !plain.hidden;
    get("tokens").hidden = !plain.hidden;
    btn("plainToggle").setAttribute("aria-pressed", String(!plain.hidden));
    btn("plainToggle").textContent = plain.hidden
      ? "Plain English"
      : "Token view";
  };
  let parts: Phrase[] = [];
  function highlight() {
    if (plain.hidden) return;
    const pos = pattern.selectionStart ?? 0;
    const exact = parts.findIndex(
      (p) => p.start === pos && p.end === pattern.selectionEnd,
    );
    let best = exact;
    if (best < 0)
      parts.forEach((p, i) => {
        if (
          p.start <= pos &&
          pos < p.end &&
          (best < 0 || parts[best].end - parts[best].start > p.end - p.start)
        )
          best = i;
      });
    phrases.querySelector(".chosen")?.classList.remove("chosen");
    phrases.children[best]?.classList.add("chosen");
  }
  pattern.addEventListener("selectionchange", highlight);
  function show(items: Phrase[]) {
    parts = items;
    phrases.replaceChildren();
    btn("copyEnglish").disabled = !items.length;
    for (const item of items) {
      const b = make(item.text.trim(), () => {
        pattern.focus();
        pattern.setSelectionRange(item.start, item.end);
        highlight();
      });
      b.title = pattern.value.slice(
        item.start,
        Math.min(item.end, item.start + 120),
      );
      phrases.append(b, document.createTextNode(" "));
    }
  }
  btn("copyEnglish").onclick = async () => {
    const md =
      "### Regex explanation\n\n    /" +
      pattern.value +
      "/" +
      work.suite().flags +
      "\n\n" +
      parts
        .map((p) => p.text)
        .join("")
        .replace(/[\\`*_<>\[\]]/g, "\\$&");
    try {
      await navigator.clipboard.writeText(md);
      btn("copyEnglish").textContent = "Copied";
    } catch {
      info("Copy Markdown", md);
    }
  };
  const main = document.querySelector("main")!;
  btn("focusMode").onclick = () => {
    const active = main.classList.toggle("focused");
    btn("focusMode").setAttribute("aria-pressed", String(active));
    btn("focusMode").title = active
      ? "Exit focus · Escape"
      : "Focus mode · Alt+F";
    if (active) work.investigate();
    btn("focusMode").setAttribute(
      "aria-label",
      active ? "Exit focus mode" : "Focus mode",
    );
  };
  const analysis = get("investigation"),
    switcher = btn("toggleAnalysis");
  function toggleAnalysis(hide: boolean) {
    analysis.classList.toggle("folded", hide);
    switcher.textContent = hide ? "Show analysis" : "Hide analysis";
    switcher.setAttribute("aria-expanded", String(!hide));
  }
  switcher.onclick = () =>
    toggleAnalysis(!analysis.classList.contains("folded"));
  for (const key of [
    "follow",
    "matchesTab",
    "traceTab",
    "performanceTab",
    "explain",
  ])
    get(key).addEventListener("click", () => toggleAnalysis(false));
  btn("shortcuts").onclick = () =>
    info(
      "Keyboard shortcuts",
      "Ctrl / ⌘ + K    Search commands\nAlt + P    Focus the expression\nAlt + I     Inspect characters\nAlt + H    Pattern history\nAlt + Z / Y    Undo / redo a version\nAlt + F    Focus mode\nEscape    Exit focus mode\n← / →    Explore characters in the inspector",
    );
  document.addEventListener("keydown", (e) => {
    if (document.querySelector("dialog[open]") || e.isComposing) return;
    if (e.key === "Escape" && main.classList.contains("focused"))
      btn("focusMode").click();
    if (!e.altKey || e.ctrlKey || e.metaKey) return;
    const commands: Record<string, () => void> = {
      p: () => pattern.focus(),
      i: () => btn("invisibleToggle").click(),
      h: () => btn("versionsButton").click(),
      z: () => history.step(-1),
      y: () => history.step(1),
      f: () => btn("focusMode").click(),
    };
    const action = commands[e.key.toLowerCase()];
    if (action) {
      e.preventDefault();
      action();
    }
  });
  return {
    show,
    reset() {
      history.record();
      refreshChars();
      show([]);
      phrases.textContent = pattern.value
        ? "Reading expression…"
        : "Enter a pattern to explain it.";
      btn("copyEnglish").textContent = "Copy Markdown";
    },
    fail() {
      if (!parts.length)
        phrases.textContent =
          "Resolve the expression error to see an explanation.";
    },
  };
}
