import { serialize, type Grid, type Cell } from "./workshop-model";
export const get = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
export const button = (id: string) => get<HTMLButtonElement>(id);
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text = "",
  cls = "",
) {
  const n = document.createElement(tag);
  n.textContent = text;
  n.className = cls;
  return n;
}
export function action(title: string, click: () => void, cls = "") {
  const b = el("button", title, cls);
  b.onclick = click;
  return b;
}
export function select(label: string, values: string[]) {
  const s = el("select");
  s.setAttribute("aria-label", label);
  for (const v of values) s.add(new Option(v, v));
  return s;
}
export function searchField(label: string) {
  const f = el("input");
  f.type = "search";
  f.placeholder = label;
  f.autocomplete = "off";
  f.setAttribute("aria-label", label);
  return f;
}
export function renderGrid(
  root: HTMLElement,
  data: Grid,
  locate?: (row: Cell[]) => void,
) {
  const { columns, rows } = data;
  root.replaceChildren();
  if (!rows.length) {
    root.textContent = "No rows to display.";
    return;
  }
  const filter = searchField("Filter rows"),
    format = select("Export format", ["CSV", "TSV", "JSON"]),
    actions = el("div", "", "toolRow"),
    frame = el("div", "", "scrollGrid"),
    status = el("span", "", "fine"),
    feedback = el("span", "", "fine"),
    pager = el("div", "", "toolRow");
  const kind = select(
    "Show rows",
    locate
      ? ["All captures", "With unmatched groups", "With empty captures"]
      : ["Matches", "Non-matches", "All results"],
  );
  let visible = rows,
    page = 0,
    sort = -1,
    dir = 1;
  const collate = new Intl.Collator(undefined, { numeric: true });
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      feedback.textContent = "Copied";
    } catch {
      feedback.textContent = "Clipboard blocked. Use Export instead.";
    }
  }
  function save() {
    const type = format.value;
    const a = el("a");
    a.download =
      (locate ? "captures" : "file-results") + "." + type.toLowerCase();
    const content = serialize({ columns, rows: visible }, type);
    a.href = URL.createObjectURL(
      new Blob([content], { type: "application/octet-stream" }),
    );
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    feedback.textContent = "Exported " + visible.length + " rows.";
  }
  if (!locate && !rows.some((r) => r[2] === "Match")) kind.selectedIndex = 1;
  const download = action("Export", save, "primary");
  const prev = action("Previous", () => {
      page--;
      draw();
    }),
    next = action("Next", () => {
      page++;
      draw();
    });
  function draw() {
    frame.replaceChildren();
    feedback.textContent = "";
    const start = page * 25;
    prev.disabled = !page;
    next.disabled = start + 25 >= visible.length;
    download.disabled = !visible.length;
    status.textContent = visible.length
      ? start +
        1 +
        "–" +
        Math.min(start + 25, visible.length) +
        " of " +
        visible.length
      : "No matching rows";
    if (!visible.length) return;
    const table = el("table"),
      head = table.createTHead().insertRow(),
      body = table.createTBody();
    columns.forEach((key, i) => {
      const th = el("th");
      const order = action(
        key + (sort === i ? (dir === 1 ? " ↑" : " ↓") : ""),
        () => {
          dir = sort === i ? -dir : 1;
          sort = i;
          update();
        },
      );
      order.title = "Sort by " + key;
      th.setAttribute(
        "aria-sort",
        sort === i ? (dir === 1 ? "ascending" : "descending") : "none",
      );
      th.append(order);
      if (locate) {
        const b = action("Copy", () =>
          copy(visible.map((r) => r[i] ?? "").join("\n")),
        );
        b.setAttribute("aria-label", "Copy column " + key);
        th.append(b);
      }
      head.append(th);
    });
    for (const row of visible.slice(start, start + 25)) {
      const tr = body.insertRow();
      if (locate) tr.onclick = () => locate(row);
      row.forEach((x, i) => {
        const td = tr.insertCell();
        if (x === null) {
          td.textContent = "Unmatched";
          td.className = "absent";
          return;
        }
        const value =
          x === "" ? "Empty" : x.length > 360 ? x.slice(0, 360) + "…" : x;
        if (locate && i === 0) {
          const b = action("↗ " + value, () => locate(row));
          b.title = "Locate match " + value;
          b.addEventListener("click", (e) => e.stopPropagation());
          td.append(b);
        } else if (locate) {
          const b = action(value, () => copy(x));
          b.title = "Copy " + columns[i];
          b.addEventListener("click", (e) => e.stopPropagation());
          td.append(b);
        } else td.textContent = value;
        if (x === "") td.className = "emptyValue";
      });
    }
    frame.append(table);
  }
  function update() {
    page = 0;
    const q = filter.value.toLowerCase();
    visible = rows.filter((r) => {
      if (
        locate
          ? (kind.selectedIndex === 1 && !r.includes(null)) ||
            (kind.selectedIndex === 2 && !r.slice(4).includes(""))
          : kind.selectedIndex !== 2 &&
            r[2] !== ["Match", "No match"][kind.selectedIndex]
      )
        return false;
      return !q || r.some((x) => x?.toLowerCase().includes(q));
    });
    if (sort >= 0)
      visible.sort(
        (a, b) => dir * collate.compare(a[sort] ?? "", b[sort] ?? ""),
      );
    draw();
  }
  kind.onchange = filter.oninput = update;
  feedback.setAttribute("role", "status");
  actions.append(filter, kind, format, download);
  pager.append(prev, status, next, feedback);
  root.append(
    actions,
    frame,
    pager,
    el(
      "p",
      "Export includes all filtered rows. CSV and TSV quote fields and prefix potential formulas with an apostrophe. JSON preserves unmatched captures as null.",
      "fine",
    ),
  );
  update();
}
