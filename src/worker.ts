import { railroad } from "./rail-model";
import { diagnose } from "./diagnose";
import { evaluate } from "./engine";
import { simulate } from "./trace";
import { inspect, summarize } from "./analysis";
onmessage = ({ data: { pattern, flags, text, native, mode, selection } }) => {
  let partial: ReturnType<typeof summarize> | undefined;
  try {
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
          ? (tree) =>
              postMessage({
                findings: inspect(tree, flags),
                diagram: railroad(tree),
              })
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
