import { get, button, el, renderGrid } from "./grid";
import { startJob } from "./worker-job";
import { validateFiles, type FileResult } from "./workshop-model";
export function setupFiles(pattern: HTMLInputElement, flags: () => string) {
  const input = get<HTMLInputElement>("fileInput"),
    zone = get("dropZone"),
    list = get("fileList"),
    report = get("fileStatus"),
    results = get("fileResults"),
    mode = get<HTMLSelectElement>("fileMode");
  let files: File[] = [],
    stop: (() => void) | undefined;
  function reset(message: string) {
    stop?.();
    stop = undefined;
    results.replaceChildren();
    list.replaceChildren();
    for (const file of files)
      list.append(
        el("li", file.name + " · " + file.size.toLocaleString() + " bytes"),
      );
    report.textContent = message;
    button("runFiles").disabled = !files.length || !pattern.value;
    button("cancelFiles").hidden = true;
    button("clearFiles").disabled = !files.length;
  }
  function choose(next: File[]) {
    try {
      validateFiles(next);
      files = next;
      reset("Ready to scan " + files.length + " files.");
    } catch (e) {
      files = [];
      reset((e as Error).message);
    }
  }
  input.onchange = () => {
    choose(Array.from(input.files ?? []));
    input.value = "";
  };
  zone.ondragover = (e) => {
    e.preventDefault();
    zone.classList.add("drag");
  };
  zone.ondragleave = () => zone.classList.remove("drag");
  zone.ondrop = (e) => {
    e.preventDefault();
    zone.classList.remove("drag");
    choose(Array.from(e.dataTransfer?.files ?? []));
  };
  button("pickFiles").onclick = () => input.click();
  button("clearFiles").onclick = () => {
    files = [];
    reset("Files and results cleared.");
  };
  mode.onchange = () => reset("Mode changed. Run again to refresh results.");
  button("cancelFiles").onclick = () =>
    reset("Canceled. Partial results discarded.");
  button("runFiles").onclick = () => {
    reset("");
    button("runFiles").disabled = true;
    button("cancelFiles").hidden = false;
    let i = 0,
      failures = 0,
      partial = false;
    const rows: string[][] = [];
    function next() {
      if (i === files.length) {
        stop = undefined;
        button("cancelFiles").hidden = true;
        button("runFiles").disabled = false;
        report.textContent =
          "Finished · " +
          (i - failures) +
          " of " +
          i +
          " files scanned." +
          (partial ? " Some results are incomplete." : "");
        renderGrid(results, {
          columns: [
            "File",
            "Line",
            "Result",
            "Offset",
            "Match or unmatched input",
            "Line preview",
          ],
          rows,
        });
        return;
      }
      const file = files[i],
        item = list.children[i++];
      report.textContent =
        "Scanning " + i + " of " + files.length + " · " + file.name;
      function error(msg: string) {
        failures++;
        item.textContent = file.name + " · " + msg;
        next();
      }
      stop = startJob(
        {
          mode: "file",
          pattern: pattern.value,
          flags: flags(),
          byLine: mode.value === "line",
          file,
        },
        ({ data }) => {
          if (data.error) return error(data.error);
          const r = data as FileResult;
          rows.push(...r.rows);
          partial ||= r.clipped || r.limited;
          item.textContent =
            file.name +
            " · " +
            r.matches +
            " matches · " +
            r.lines +
            " matching lines" +
            (r.limited ? " · Scan limit reached" : "") +
            (r.clipped ? " · Output capped" : "");
          next();
        },
        error,
        "Timed out after 750 ms. Try a smaller file or a simpler pattern.",
      );
    }
    next();
  };
  let key = "";
  return () => {
    const current = JSON.stringify([pattern.value, flags()]);
    if (key !== current) {
      key = current;
      reset(
        files.length
          ? "Expression changed. Run again to refresh results."
          : "Choose UTF-8 text files to begin.",
      );
    }
  };
}
