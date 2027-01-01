import type { Case } from "./workbench";

type Draft = {
  pattern: string;
  flags: string;
  subject: string;
  template: string;
  comparison: string;
  cases: Case[];
};

function warn(event: BeforeUnloadEvent) {
  event.preventDefault();
  event.returnValue = true;
}

// A clean baseline is either a demo, an import, or the fields in an export.
// Compare values so undoing an edit also removes the warning.
export function createDraftGuard(
  read: () => Draft,
  hasUnsavedHistory: () => boolean,
  showUnsaved: (dirty: boolean, checkpointDirty: boolean) => void,
) {
  let clean = structuredClone(read());
  let dirty = false;
  let loading = false;

  // Unrelated edits (for example, a replacement template) may remain
  // dirty across several samples. Keep the original checkpoint in that case.
  let sample: Draft | undefined;
  function differs(current: Draft, baseline: Draft) {
    return (
      current.pattern !== baseline.pattern ||
      current.flags !== baseline.flags ||
      current.subject !== baseline.subject ||
      current.template !== baseline.template ||
      current.comparison !== baseline.comparison ||
      current.cases.length !== baseline.cases.length ||
      current.cases.some((row, i) => {
        const saved = baseline.cases[i];
        return (
          row.input !== saved.input ||
          row.kind !== saved.kind ||
          row.value !== saved.value ||
          row.template !== saved.template ||
          row.group !== saved.group
        );
      })
    );
  }

  function sync() {
    if (loading) return;
    dirty = differs(read(), clean);
    const checkpointDirty = hasUnsavedHistory();
    showUnsaved(dirty, checkpointDirty);
    if (dirty || checkpointDirty) window.addEventListener("beforeunload", warn);
    else window.removeEventListener("beforeunload", warn);
  }

  function accept(...keys: (keyof Draft)[]) {
    const current = read();
    for (const key of keys)
      Object.assign(clean, { [key]: structuredClone(current[key]) });
    sync();
  }

  return {
    discard() {
      loading = true;
      window.removeEventListener("beforeunload", warn);
    },
    sync,
    accept,
    loadedSample() {
      sample = dirty ? structuredClone(read()) : undefined;
    },
    get dirty() {
      return dirty;
    },
    get editedSinceSample() {
      return dirty && (!sample || differs(read(), sample));
    },
    checkpoint() {
      const saved = structuredClone(clean);
      return (restore: () => void) => {
        loading = true;
        try {
          restore();
          clean = saved;
          sample = undefined;
        } finally {
          loading = false;
          sync();
        }
      };
    },
  };
}
