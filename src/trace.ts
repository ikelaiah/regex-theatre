import {
  RegExpParser,
  visitRegExpAST,
  type AST,
} from "@eslint-community/regexpp";
import type { Hit, Result } from "./engine";

type Path = { id: string; count: number; previous?: Path };
export type Observation = (id: string, count?: number) => void;
type State = { path?: Path; pos: number; captures: Hit["ranges"] };
type Span = { start: number; end: number };
type Check = {
  label: string;
  saved: number;
  main: number;
  backwards: boolean;
  exit: number;
};
type Comparison = {
  group: number;
  source?: [number, number];
  target: [number, number];
  matched: boolean;
};
export type Step = State &
  Span & {
    kind:
      | "Try"
      | "Check"
      | "Passed"
      | "Failed"
      | "Compare"
      | "Repeat"
      | "Accepted"
      | "Mismatch"
      | "Backtrack"
      | "Capture"
      | "Match"
      | "No match"
      | "Complete";
    check?: Check;
    optionalStop?: boolean;
    literal?: string;
    required?: { min: number; count: number };
    comparison?: Comparison;
    message: string;
    origin: number;
    to: number;
  };

const limit =
  "This simulation is too large. Shorten the input or simplify the pattern.";
export function simulate(
  source: string,
  flags: string,
  text: string,
  native: Pick<Result, "hits" | "names" | "limited">,
  onLimit?: (partial: Step[]) => void,
  startAt = 0,
  observe?: Observation,
) {
  if (native.limited)
    throw Error(
      "Incomplete native results. Shorten the test string before tracing.",
    );
  if (native.names.length > 64 || source.length > 1024 || text.length > 4096)
    throw Error(limit);
  const unicode = flags.includes("u") || flags.includes("v");
  const tree = new RegExpParser().parsePattern(source, 0, source.length, {
    unicode: flags.includes("u"),
    unicodeSets: flags.includes("v"),
  });
  const groups: AST.CapturingGroup[] = [];
  const atoms = new Map<AST.Element, RegExp>();
  visitRegExpAST(tree, {
    onCapturingGroupEnter(n) {
      groups.push(n);
    },
    onGroupEnter(n) {
      if (n.modifiers)
        throw Error("Local flag modifiers are not supported in Trace yet.");
    },
  });
  const steps: Step[] = [];
  let origin = startAt;
  // Assertions run synchronously to their first success. No suspended inner
  // choices are reachable after control returns to the enclosing sequence.
  let check: Check | undefined;
  const ordered = (a: number, b: number): [number, number] => [
    Math.min(a, b),
    Math.max(a, b),
  ];
  const retreat = (i: number) =>
    Math.max(
      0,
      i - (unicode && (text.codePointAt(i - 2) ?? 0) > 65535 ? 2 : 1),
    );
  const atomFlags = flags.replace(/[gyd]/g, "") + "y";

  const advance = (i: number) =>
    i + (unicode && (text.codePointAt(i) ?? 0) > 65535 ? 2 : 1);
  const quote = (s: string) =>
    "“" + (s.length > 28 ? s.slice(0, 28) + "…" : s) + "”";
  function emit(
    kind: Step["kind"],
    n: Span,
    state: State,
    message: string,
    to = state.pos,
  ) {
    if (steps.length >= 4000) {
      onLimit?.(steps);
      throw Error(
        "This simulation is too large. Stopped at 4,000 steps before verification.",
      );
    }
    steps.push({
      kind,
      check,
      start: n.start,
      end: n.end,
      origin,
      ...state,
      message,
      to,
    });
  }

  // Each yield offers a possible endpoint. Resuming the generator retries
  // earlier choices with the input position and captures restored.
  function* sequence(
    items: AST.Element[],
    i: number,
    state: State,
  ): Generator<State> {
    if (i === items.length) {
      yield state;
      return;
    }
    for (const next of run(items[i], state))
      yield* sequence(items, i + 1, next);
  }
  function* branches(
    node:
      AST.Pattern | AST.Group | AST.CapturingGroup | AST.LookaroundAssertion,
    state: State,
  ): Generator<State> {
    for (const [i, branch] of node.alternatives.entries()) {
      if (i)
        emit(
          "Backtrack",
          { start: branch.start - 1, end: branch.start },
          state,
          "The previous branch failed. Return to position " +
            state.pos +
            " and try the next alternative.",
        );
      const split = observe && node.alternatives.length > 1;
      const id = branch.start + "-" + branch.end;
      if (split) observe(id);
      for (const next of sequence(
        check?.backwards ? [...branch.elements].reverse() : branch.elements,
        0,
        split
          ? { ...state, path: { previous: state.path, id, count: 1 } }
          : state,
      )) {
        if (node.type !== "CapturingGroup") {
          yield next;
          continue;
        }
        const captures = next.captures.slice();
        const index = groups.indexOf(node);
        captures[index] = ordered(state.pos, next.pos);
        const saved = { ...next, captures };
        emit(
          "Capture",
          node,
          saved,
          "Group " +
            (index + 1) +
            " captured " +
            quote(text.slice(...captures[index])) +
            ".",
        );
        yield saved;
      }
    }
  }
  function* repeat(
    n: AST.Quantifier,
    state: State,
    count: number,
  ): Generator<State> {
    const span = { start: n.element.end, end: n.end };
    const id = span.start + "-" + span.end;
    const accepted = () =>
      observe ? { ...state, path: { id, count, previous: state.path } } : state;
    if (count >= n.min && !n.greedy) yield accepted();
    let returnedEnd = state.pos;
    if (count < n.max) {
      if (!n.greedy && count >= n.min)
        emit(
          "Backtrack",
          span,
          state,
          "The shorter match failed. Try one more repetition of " +
            quote(n.element.raw) +
            ".",
        );
      // Clear nested groups for each new iteration, leaving older paths intact.
      const captures = state.captures.slice();
      groups.forEach((g, i) => {
        if (g.start >= n.start && g.end <= n.end) captures[i] = undefined;
      });
      const before = steps.length;
      let advanced = false;
      for (const next of run(n.element, { ...state, captures })) {
        if (next.pos === state.pos && count >= n.min) continue;
        advanced = true;
        returnedEnd = next.pos;
        yield* repeat(n, next, count + 1);
      }
      // A failed extra iteration usually ends a repeat normally. Don't
      // present it as the reason an entire expression failed.
      if (!advanced) {
        for (let i = before; i < steps.length; i++) {
          if (count >= n.min) steps[i].optionalStop = true;
          else if (n.min > 1 && !steps[i].required)
            steps[i].required = { min: n.min, count };
        }
      }
    }
    if (count >= n.min && n.greedy) {
      if (returnedEnd !== state.pos)
        emit(
          "Backtrack",
          span,
          state,
          "The longer match failed. Give back one repetition of " +
            quote(n.element.raw) +
            " and try the rest from position " +
            state.pos +
            ".",
          returnedEnd,
        );
      yield accepted();
    }
  }
  function assertion(
    n: AST.LookaroundAssertion,
    state: State,
  ): State | undefined {
    const outer = check;
    const backwards = n.kind === "lookbehind";
    const label = (n.negate ? "Negative " : "Positive ") + n.kind;
    check = {
      label,
      backwards,
      saved: state.pos,
      main: outer?.main ?? state.pos,
      exit: -1,
    };
    emit(
      "Check",
      n,
      state,
      label +
        ". Check " +
        (backwards ? "left" : "right") +
        " from position " +
        state.pos +
        ". The pattern must " +
        (n.negate ? "not " : "") +
        "match here.",
    );
    const inner = branches(n, state).next().value as State | undefined;
    const passed = Boolean(inner) !== n.negate;
    const restored = passed && inner ? { ...inner, pos: state.pos } : state;
    check.exit = steps.length;
    emit(
      passed ? "Passed" : "Failed",
      n,
      restored,
      label +
        (passed ? " passed" : " failed") +
        (inner
          ? " because the inner pattern matched."
          : " because the inner pattern did not match.") +
        " Restore the cursor to " +
        state.pos +
        ".",
    );
    check = outer;
    return passed ? restored : undefined;
  }

  function compare(n: AST.Backreference, state: State): State | undefined {
    const candidates = (n.ambiguous ? n.resolved : [n.resolved]).map((g) =>
      groups.indexOf(g),
    );
    const index =
      candidates.find((i) => state.captures[i] !== undefined) ?? candidates[0];
    const source = state.captures[index];
    const expected = source ? text.slice(...source) : "";
    const end = state.pos + (check?.backwards ? -1 : 1) * expected.length;
    const target = ordered(state.pos, Math.max(0, Math.min(text.length, end)));
    const actual = text.slice(...target);
    let matched = actual === expected;
    if (!matched && flags.includes("i") && actual.length === expected.length) {
      // Encode every unit literally and let JS apply its own Unicode case folding.
      const literal = expected
        .split("")
        .map((c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"))
        .join("");
      matched = new RegExp(literal, atomFlags).test(actual);
    }
    const name = groups[index].name;
    const group = "Group " + (index + 1) + (name ? " (" + name + ")" : "");
    const message = !source
      ? group +
        " did not participate. Its reference succeeds without consuming text."
      : !expected
        ? group + " captured an empty string. The cursor stays here."
        : group +
          " captured " +
          quote(expected) +
          ". " +
          quote(actual) +
          (matched ? " matches" : " does not match") +
          (flags.includes("i") ? " ignoring case" : "") +
          ".";
    emit(
      "Compare",
      n,
      state,
      message,
      check?.backwards ? target[0] : target[1],
    );
    steps[steps.length - 1].comparison = {
      group: index + 1,
      source,
      target,
      matched,
    };
    if (matched) return { ...state, pos: end };
  }

  function* run(n: AST.Element, state: State): Generator<State> {
    if (n.type === "CapturingGroup" || n.type === "Group") {
      yield* branches(n, state);
      return;
    }
    if (n.type === "Quantifier") {
      const rule =
        n.min === n.max
          ? "Match exactly " + n.min + " repetitions."
          : n.greedy
            ? "Greedy repetition tries as many as possible, then gives some back if needed."
            : "Lazy repetition starts with the minimum and adds more only if needed.";
      emit("Repeat", { start: n.element.end, end: n.end }, state, rule);
      observe?.(n.element.end + "-" + n.end);
      yield* repeat(n, state, 0);
      return;
    }
    if (
      n.type === "Assertion" &&
      (n.kind === "lookahead" || n.kind === "lookbehind")
    ) {
      const passed = assertion(n, state);
      if (passed) yield passed;
      return;
    }
    if (n.type === "Backreference") {
      const next = compare(n, state);
      if (next) yield next;
      return;
    }
    // Sticky native tests preserve JS class, boundary and case-folding rules.
    const reverse = check?.backwards && n.type !== "Assertion";
    let atom = atoms.get(n);
    if (!atom) {
      // A sticky lookbehind over one atom reads exactly the preceding character
      // (or string in a Unicode set), preserving original input offsets.
      atom = new RegExp(reverse ? "(?<=(" + n.raw + "))" : n.raw, atomFlags);
      atoms.set(n, atom);
    }
    atom.lastIndex = state.pos;
    const hit = atom.exec(text);
    const ok = !!hit;
    const end = hit
      ? reverse
        ? state.pos - hit[1].length
        : atom.lastIndex
      : reverse
        ? retreat(state.pos)
        : Math.min(text.length, advance(state.pos));
    const current =
      reverse && state.pos === 0
        ? "the start of input"
        : !reverse && state.pos === text.length
          ? "the end of input"
          : quote(text.slice(...ordered(state.pos, end)));
    if (!ok) {
      emit(
        "Mismatch",
        n,
        state,
        n.raw === "\\d" && current === "the end of input"
          ? "Expected a digit at the end of the input."
          : quote(n.raw) + " fails at " + current + ".",
        end,
      );
      if (n.type === "Character")
        steps[steps.length - 1].literal = String.fromCodePoint(n.value);
      return;
    }
    emit(
      "Accepted",
      n,
      state,
      n.type === "Assertion"
        ? quote(n.raw) + " holds at this position without consuming text."
        : quote(n.raw) +
            " matches " +
            current +
            (reverse ? ". Move left to position " : ". Advance to position ") +
            end +
            ".",
      end,
    );
    yield { ...state, pos: end };
  }

  const hits: Hit[] = [];
  while (origin <= text.length) {
    const initial: State = {
      pos: origin,
      captures: Array(groups.length).fill(undefined),
    };
    emit(
      "Try",
      tree,
      initial,
      "Try the pattern starting at position " + origin + ".",
    );
    const match = branches(tree, initial).next().value as State | undefined;
    if (!match) {
      if (flags.includes("y") || origin === text.length) break;
      origin = advance(origin);
      continue;
    }
    for (let p = match.path; p; p = p.previous) observe?.(p.id, p.count);
    hits.push({ ranges: [[origin, match.pos], ...match.captures] });
    emit(
      "Match",
      tree,
      match,
      "Match " +
        hits.length +
        " found" +
        (origin === match.pos
          ? " at position " + origin + " (empty match)"
          : origin + 1 === match.pos
            ? " at position " + origin
            : " at positions " + origin + "–" + (match.pos - 1)) +
        ". Cursor at " +
        match.pos +
        ".",
    );
    if (!flags.includes("g")) break;
    origin = match.pos === origin ? advance(origin) : match.pos;
  }
  if (JSON.stringify(hits) !== JSON.stringify(native.hits))
    throw Error(
      "Simulation differs from JavaScript. Use Matches for the verified result.",
    );
  const last = steps.at(-1)!;
  if (last.kind !== "Match") {
    origin = last.origin;
    emit(
      hits.length ? "Complete" : "No match",
      tree,
      { pos: origin, captures: [] },
      hits.length
        ? "No more matches. Found " + hits.length + " in total."
        : flags.includes("y")
          ? "No complete match at position " + origin + "."
          : "No starting position produced a complete match.",
    );
  }
  return steps;
}
