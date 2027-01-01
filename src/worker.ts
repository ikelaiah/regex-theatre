import { coverage, investigate, debugReplacement } from "./rehearsal-model";
declare const FileReaderSync: {
  new (): { readAsArrayBuffer(file: File): ArrayBuffer };
};
import { scanFile } from "./workshop-model";
import { verifyEdit } from "./check-edit";
import { narrate } from "./director-model";
import { generate, lint } from "./coach-engine";
import { replaceText, runSuite, compareInput } from "./workbench";
import { railroad } from "./rail-model";
import { diagnose } from "./diagnose";
import { evaluate } from "./engine";
import { simulate } from "./trace";
import { inspect, summarize } from "./analysis";
onmessage = ({
  data: {
    pattern,
    flags,
    text,
    native,
    mode,
    selection,
    cases,
    template,
    file,
    byLine,
    proposed,
    target,
    other,
    otherFlags,
  },
}) => {
  let partial: ReturnType<typeof summarize> | undefined;
  try {
    if (mode === "coverage")
      return postMessage(coverage({ version: 1, pattern, flags, cases }));
    if (mode === "report")
      return postMessage(
        investigate({
          version: 1,
          pattern,
          flags,
          cases,
          text,
          other,
          otherFlags,
          template,
        }),
      );
    if (mode === "debugReplace")
      return postMessage(debugReplacement(pattern, flags, text, template));
    if (mode === "file") {
      const reader = new FileReaderSync();
      const bytes = reader.readAsArrayBuffer(file);
      const value = new TextDecoder("utf-8", {
        fatal: true,
        ignoreBOM: true,
      }).decode(bytes);
      return postMessage(scanFile(file.name, value, pattern, flags, byLine));
    }
    if (mode === "verify")
      return postMessage({
        report: verifyEdit(pattern, proposed, flags, text, cases, template),
      });
    if (mode === "generate")
      return postMessage({
        candidates: generate(pattern, flags, text, target),
      });
    if (mode === "replace")
      return postMessage(replaceText(pattern, flags, text, template));
    if (mode === "lesson") {
      let nested = false;
      evaluate(pattern, flags, "", (tree) => {
        nested = inspect(tree, flags).some(
          (h) => h.title === "Nested repetition",
        );
      });
      return postMessage({ nested, outcomes: runSuite(pattern, flags, cases) });
    }
    if (mode === "suite")
      return postMessage({ outcomes: runSuite(pattern, flags, cases) });
    if (mode === "compare")
      return postMessage(compareInput(pattern, flags, text));
    if (mode === "diagnose") {
      postMessage(diagnose(pattern, flags, text, native, selection));
      return;
    }
    if (native) {
      const steps = simulate(pattern, flags, text, native, (steps) => {
        partial = summarize(steps);
      });
      postMessage(mode === "stats" ? { stats: summarize(steps) } : steps);
    } else {
      const result = evaluate(
        pattern,
        flags,
        text,
        mode === "edit"
          ? (tree) => {
              const findings = inspect(tree, flags);
              postMessage({
                findings,
                narration: narrate(tree, flags),
                hints: lint(tree, flags, findings),
                diagram: railroad(tree),
              });
            }
          : undefined,
      );
      postMessage(result);
    }
  } catch (error) {
    postMessage({
      partial,
      error:
        error instanceof RangeError
          ? "Too many nested steps. Simplify the expression."
          : (error as Error).message,
    });
  }
};
postMessage({ ready: true });
