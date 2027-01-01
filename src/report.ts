import { action, el, select } from "./grid";
import type { Report } from "./rehearsal-model";
import type { Rail } from "./rail-model";
import { renderRail } from "./rail-svg";

function path(r: Rail): string {
  switch (r.kind) {
    case "atom":
      return r.label;
    case "group":
      return r.label + " (" + path(r.body) + ")";
    case "sequence":
      return r.parts.map(path).join(" → ") || "empty";
    case "choice":
      return "[" + r.parts.map(path).join(" | ") + "]";
    case "repeat":
      return (
        "(" +
        path(r.body) +
        ") × " +
        r.min +
        "…" +
        (r.max === Infinity ? "∞" : r.max) +
        (r.greedy ? "" : " lazy")
      );
  }
}
const style = `body{font:16px/1.55 system-ui;color:#251622;max-width:960px;margin:3% auto;padding:1rem}h1,h2{color:#781739}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#f9f4ea;padding:1rem;border-radius:8px}svg{max-width:100%}text{text-anchor:middle;dominant-baseline:middle;font:13px monospace}.wire{stroke:#433347;fill:none;stroke-width:2}rect{fill:#fff6e8;stroke:#781739}.enclosure{fill:white}.assertion{stroke-dasharray:5 4}`;
function staticDiagram(root: Rail) {
  const noop = () => {};
  const { picture } = renderRail(
    root,
    760,
    new Set(),
    () => "",
    noop,
    noop,
    noop,
  );
  picture.querySelectorAll("[data-fold]").forEach((n) => n.remove());
  picture.querySelectorAll("[tabindex]").forEach((n) => {
    n.removeAttribute("tabindex");
    n.removeAttribute("role");
  });
  return picture;
}
export function reportView(body: HTMLElement, report: Report) {
  const options = el("div", "", "reportOptions"),
    preview = el("article", "", "reportPreview"),
    format = select("Report format", ["Markdown", "HTML"]);
  const fields = Object.entries(report.sections).map(([key, value]) => {
    const label = el("label"),
      check = el("input");
    check.type = "checkbox";
    check.checked = !key.startsWith("Private");
    label.append(check, key);
    options.append(label);
    check.onchange = render;
    return { key, value, check };
  });
  const download = action(
    "Download report",
    () => {
      const html = format.value === "HTML";
      const text = html
        ? `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>Regex Theatre investigation</title><style>${style}</style><body>${preview.innerHTML}</body></html>`
        : preview.textContent!;
      const a = el("a");
      a.href = URL.createObjectURL(
        new Blob([text], { type: html ? "text/html" : "text/markdown" }),
      );
      a.download = "regex-investigation." + (html ? "html" : "md");
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    },
    "primary",
  );
  function render() {
    const html = format.value === "HTML";
    preview.replaceChildren();
    const title = "Regex Theatre investigation";
    let md = "# " + title + "\n";
    if (html) preview.append(el("h1", title));
    for (const { key, value, check } of fields) {
      if (!check.checked) continue;
      let text = value;
      if (html) preview.append(el("h2", key));
      if (key === "Railroad diagram") {
        const { root, error } = report.diagram;
        if (root && html) {
          preview.append(staticDiagram(root));
          continue;
        }
        text = root
          ? "Start → " + path(root) + " → End"
          : (error ?? "Unavailable");
      }
      if (html) preview.append(el("pre", text));
      else {
        // A fence longer than any run in user text prevents Markdown injection.
        const fence = "~".repeat(
          (text.match(/~+/g) ?? []).reduce((n, s) => Math.max(n, s.length), 2) +
            1,
        );
        md +=
          "\n## " +
          key +
          "\n\n" +
          fence +
          "text\n" +
          text +
          "\n" +
          fence +
          "\n";
      }
    }
    if (!html) preview.append(el("pre", md));
    download.disabled = !fields.some((f) => f.check.checked);
  }
  const bar = el("div", "", "toolRow");
  bar.append(format, download);
  body.append(
    el(
      "p",
      "Review the preview before downloading. Patterns can contain secrets. Private inputs and values include the test string, captures and suite data. File scans are always excluded.",
    ),
    options,
    bar,
    el("strong", "Preview"),
    preview,
  );
  format.onchange = render;
  render();
}
