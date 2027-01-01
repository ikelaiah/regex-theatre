import {
  maxDraftBytes,
  readSuite,
  validFlags,
  maxFile,
  kinds,
  type FullDraft,
  type Suite,
} from "./workbench";

const get = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
export function setupDraftImport(
  current: () => FullDraft,
  restore: (draft: FullDraft) => boolean,
  suiteOnly: (data: Suite) => boolean,
) {
  const history = get<HTMLDialogElement>("draftHistory");
  const dialog = get<HTMLDialogElement>("draftImport");
  const file = get<HTMLInputElement>("draftFile");
  const text = get<HTMLTextAreaElement>("draftText");
  const fields = get("importFields");
  const error = get("importError");
  let pending: FullDraft | Suite | undefined;
  let fromSuite = false;
  let request = 0;
  function show(draft?: FullDraft | Suite) {
    pending = draft;
    const full = draft && "subject" in draft;
    error.textContent = "";
    fields.replaceChildren();
    get("importTitle").textContent = !draft
      ? "Import draft"
      : full
        ? "Review draft"
        : "Review test suite";
    get("importSource").hidden = get("reviewJSON").hidden = !!draft;
    get("importReview").hidden = !draft;
    get("confirmImport").hidden = !full;
    get("backImport").hidden = !draft || fromSuite;
    get("onlySuite").hidden = !draft || (!fromSuite && !!full);
    get("onlySuite").textContent = full ? "Suite only" : "Import suite";
    if (!draft) return;
    get("importSummary").textContent = fromSuite
      ? "This file contains a full draft. Suite only imports the pattern, flags and cases."
      : full
        ? "Check the contents before restoring."
        : "This suite replaces the pattern, flags and cases. Your other editors stay unchanged.";
    get("importScope").textContent =
      (full ? "Restore replaces all editors and test cases. " : "") +
      "Your current work stays available in History.";
    function field(label: string) {
      const dt = document.createElement("dt"),
        dd = document.createElement("dd");
      dt.textContent = label;
      fields.append(dt, dd);
      return dd;
    }
    function row(label: string, value: string) {
      const dd = field(label);
      if (!value) {
        const empty = document.createElement("em");
        empty.textContent = "(empty)";
        dd.append(empty);
        return;
      }
      const sample = Array.from(value.slice(0, 100)).slice(0, 48).join("");
      const preview = document.createElement("span");
      preview.textContent = value;
      dd.append(preview);
      if (sample.length < value.length || value.split("\n").length > 3) {
        const more = document.createElement("button");
        more.type = "button";
        function expand(open: boolean) {
          preview.textContent = open
            ? value
            : sample.split("\n").slice(0, 3).join("\n") + "…";
          more.textContent = open ? "Show less" : "Show all";
          more.setAttribute("aria-expanded", String(open));
          more.setAttribute("aria-label", more.textContent + " · " + label);
          preview.classList.toggle("expanded", open);
        }
        expand(false);
        more.onclick = () =>
          expand(more.getAttribute("aria-expanded") !== "true");
        dd.append(more);
      }
    }
    row("Pattern", "/" + draft.pattern + "/" + draft.flags);
    if (full) {
      row("Test string", draft.subject);
      row("Replacement", draft.replacement);
      row(
        "Comparison",
        draft.comparison.pattern || draft.comparison.flags
          ? "/" + draft.comparison.pattern + "/" + draft.comparison.flags
          : "",
      );
      if (!validFlags(draft.comparison.flags))
        get("importScope").textContent +=
          " Fix Flags B in Compare before it can run.";
    }
    const cases = field("Test cases");
    if (!draft.cases.length) cases.textContent = "0";
    else {
      const details = document.createElement("details"),
        summary = document.createElement("summary");
      summary.textContent =
        "View " +
        draft.cases.length +
        (draft.cases.length === 1 ? " case" : " cases");
      details.append(summary);
      details.ontoggle = () => {
        if (!details.open || details.childElementCount > 1) return;
        for (const [i, c] of draft.cases.entries()) {
          const line = document.createElement("p");
          line.textContent =
            i +
            1 +
            ". " +
            JSON.stringify(c.input) +
            "\n" +
            kinds[c.kind] +
            (c.kind === "replace" ? " " + JSON.stringify(c.template) : "") +
            (c.kind === "capture" ? " " + c.group : "") +
            (["none", "match"].includes(c.kind)
              ? ""
              : " · " + JSON.stringify(c.value));
          details.append(line);
        }
      };
      cases.append(details);
    }
    get("cancelImport").focus();
    dialog.scrollTop = 0;
  }
  function parse(json: string) {
    const data = readSuite(json);
    if (!("subject" in data) && new Blob([json]).size > maxFile)
      throw Error("Choose a suite up to 2 MB.");
    show(data);
  }
  function fail(e: unknown) {
    error.textContent =
      e instanceof SyntaxError
        ? "Invalid JSON. Paste a complete draft or suite, or choose a valid JSON file."
        : e instanceof Error
          ? e.message
          : "Unable to read that draft.";
  }
  function open(draft?: FullDraft) {
    fromSuite = !!draft;
    text.value = "";
    show(draft);
    dialog.showModal();
  }
  get("importDraft").onclick = () => open();
  get("cancelImport").onclick = () => dialog.close();
  dialog.onclose = () => {
    request++;
    text.value = "";
    fields.replaceChildren();
    pending = undefined;
    error.textContent = "";
  };
  get("chooseDraft").onclick = () => file.click();
  file.onchange = async () => {
    const selected = file.files?.[0];
    file.value = "";
    if (!selected) return;
    const id = ++request;
    try {
      if (selected.size > maxDraftBytes)
        throw Error("Choose a draft up to 16 MB.");
      const json = await selected.text();
      if (id === request && dialog.open) parse(json);
    } catch (e) {
      if (id === request) fail(e);
    }
  };
  text.oninput = () => {
    request++;
    error.textContent = "";
  };
  get("reviewJSON").onclick = () => {
    request++;
    try {
      parse(text.value);
    } catch (e) {
      fail(e);
    }
  };
  get("backImport").onclick = () => {
    show();
    text.focus();
  };
  get("onlySuite").onclick = () => {
    if (!pending) return;
    if (!suiteOnly(pending)) return;
    dialog.close();
    history.close();
    get("suiteStatus").scrollIntoView({ block: "nearest" });
  };
  get("confirmImport").onclick = () => {
    if (!pending || !("subject" in pending) || !restore(pending)) return;
    dialog.close();
    history.close();
    get("historyButton").focus();
  };
  get("exportDraft").onclick = () => {
    const a = document.createElement("a");
    const blob = new Blob([JSON.stringify(current(), null, 2)], {
      type: "application/json",
    });
    a.href = URL.createObjectURL(blob);
    a.download = "regex-theatre-draft.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    get("historyStatus").textContent =
      "Requested download of regex-theatre-draft.json.";
  };
  return open;
}
