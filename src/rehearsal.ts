import { get, button, el, action, select } from "./grid";
import { startJob } from "./worker-job";
import type { createWorkspace } from "./workspace";
import { key, renderRail } from "./rail-svg";
import type { Rail, Range } from "./rail-model";
import {
  describePoint,
  type Coverage,
  type Point,
  type Report,
  type Request,
  type debugReplacement,
} from "./rehearsal-model";
import { reportView } from "./report";
import "./rehearsal.css";
type Workspace = ReturnType<typeof createWorkspace>;
function bar(...children: HTMLElement[]) {
  const div = el("div", "", "toolRow");
  div.append(...children);
  return div;
}
export function setupRehearsal(
  work: Workspace,
  open: (title: string, kind: string) => void,
) {
  const modal = get<HTMLDialogElement>("workshop"),
    body = get("workshopBody");
  let stop: (() => void) | undefined;
  modal.addEventListener("close", () => {
    if (!modal.open) stop?.();
  });
  function run<T>(
    id: string,
    title: string,
    show: (req: Request, data: T) => void,
  ) {
    button(id).onclick = () => {
      stop?.();
      open(title, id);
      const value = (id: string) => get<HTMLInputElement>(id).value;
      const req = {
        ...work.suite(),
        text: value("subject"),
        template: value("template"),
        other: get("comparison").hidden ? "" : value("patternB"),
        otherFlags: value("flagsB"),
      };
      if (!req.pattern) {
        body.textContent = "Enter an expression first.";
        return;
      }
      if (id === "coverage" && !req.cases.length) {
        body.append(
          el("p", "Add test cases to see which paths they exercise."),
          action("Generate cases", () => {
            modal.close();
            button("generate").click();
          }),
        );
        return;
      }
      const fail = (reason: string) => {
        body.replaceChildren(
          el("p", reason),
          action("Retry", () => button(id).click()),
        );
      };
      body.append(
        el("span", "Checking in this browser…"),
        action("Cancel", () => {
          stop?.();
          modal.close();
        }),
      );
      stop = startJob(
        { ...req, mode: id },
        ({ data }) => {
          if (!modal.open) return;
          body.replaceChildren();
          if (data.error) fail(data.error);
          else show(req, data);
        },
        fail,
        "Time limit reached. Try a shorter input or fewer cases.",
      );
    };
  }
  run<Coverage>("coverage", "Test coverage", (req, data) =>
    coverageView(body, modal, req, data),
  );
  run<ReturnType<typeof debugReplacement>>(
    "debugReplace",
    "Replacement debugger",
    (req, data) => {
      const { steps, edits, output, limited } = data;
      if (!steps.length) {
        body.textContent = "No matches. The output is unchanged.";
        return;
      }
      const before = el("pre"),
        after = el("pre"),
        status = el("strong"),
        detail = el("div", "", "cueDetail"),
        tokens = el("div", "", "toolRow");
      status.setAttribute("role", "status");
      let index = 0;
      const prev = action("Previous", () => step(index - 1)),
        next = action("Next", () => step(index + 1), "primary");
      const which = select(
        "Go to match",
        Array.from(new Set(steps.map((s) => "Match " + s.match))),
      );
      which.onchange = () =>
        step(steps.findIndex((s) => s.match === which.selectedIndex + 1));
      function mark(pre: HTMLElement, str: string, range?: [number, number]) {
        if (!range) {
          pre.textContent = str;
          return;
        }
        const [a, b] = range;
        pre.replaceChildren(
          str.slice(0, a),
          el("mark", str.slice(a, b) || "∅"),
          str.slice(b),
        );
      }
      function step(i: number) {
        const s = steps[i];
        if (!s) return;
        const change =
          !tokens.childElementCount || steps[index].match !== s.match;
        index = i;
        prev.disabled = !i;
        next.disabled = i === steps.length - 1;
        which.selectedIndex = s.match - 1;
        status.textContent = "Step " + (i + 1) + " of " + steps.length;
        if (change) {
          tokens.replaceChildren();
          steps.forEach((t, j) => {
            if (t.match !== s.match) return;
            const b = action(t.token || "Delete", () => step(j));
            b.dataset.step = String(j);
            b.onmouseenter = b.onfocus = () => mark(before, req.text, t.source);
            b.onmouseleave = b.onblur = () =>
              mark(before, req.text, steps[index].source);
            tokens.append(b);
          });
        }
        for (const b of tokens.children)
          b.setAttribute(
            "aria-pressed",
            String((b as HTMLElement).dataset.step === String(i)),
          );
        mark(before, req.text, s.source);
        mark(after, output, s.output);
        detail.replaceChildren(
          el("b", s.meaning),
          el("code", JSON.stringify(s.token) + " → " + JSON.stringify(s.value)),
        );
      }
      const add = action("Add output test", () => {
        modal.close();
        work.showSuite();
        work.append([
          {
            input: req.text,
            kind: "replace",
            group: "",
            template: req.template,
            value: output,
          },
        ]);
      });
      add.disabled =
        req.cases.length >= 100 ||
        req.text.length > 10000 ||
        output.length > 10000;
      const diff = el("details");
      diff.append(el("summary", "Changes across " + edits.length + " matches"));

      for (const [i, [a, b]] of edits.entries()) {
        const line = el("div", "", "cueDetail");
        line.append(
          el("b", "Match " + (i + 1)),
          el(
            "code",
            JSON.stringify(data.originals[i]) +
              " → " +
              JSON.stringify(output.slice(a, b)),
          ),
        );
        diff.append(line);
      }
      body.append(
        bar(which, prev, next, status),
        el("b", "Before"),
        before,
        tokens,
        detail,
        el("b", "After · full output"),
        after,
        diff,
        bar(
          add,
          el(
            "small",
            add.disabled
              ? "Tests allow 100 cases and 10,000 characters per field."
              : "Review this expected output in Test Suite.",
          ),
        ),
      );
      if (limited)
        body.prepend(el("p", "Showing the first 1,000 substitution steps."));
      step(0);
    },
  );
  run<Report>("report", "Investigation report", (_, data) =>
    reportView(body, data),
  );
}
function coverageView(
  body: HTMLElement,
  modal: HTMLDialogElement,
  req: Request,
  data: Coverage,
) {
  const { diagram, rows, skipped, total } = data;
  const hit = rows.filter((r) => r.cases.length).length;
  body.append(
    el(
      "strong",
      rows.length
        ? hit +
            " of " +
            rows.length +
            " branches and quantifiers used in matches"
        : "No alternatives or quantifiers to measure",
    ),
    el(
      "p",
      total -
        skipped.length +
        " of " +
        total +
        " cases simulated and checked against JavaScript. Solid tracks contributed to matches. Dashed tracks show other paths. Counts include zero repetitions.",
    ),
  );
  if (skipped.length) {
    const details = el("details");
    details.append(
      el("summary", "Incomplete coverage · " + skipped.length + " skipped"),
      el("pre", skipped.join("\n")),
    );
    body.append(details);
  }
  const rail = el("div", "", "cueRail"),
    list = el("div", "", "cueList"),
    source = el("pre"),
    detail = el("div", "", "cueDetail"),
    collapsed = new Set<string>();
  const tone = (p: Point) =>
    p.cases.length ? "covered" : skipped.length ? "unknown" : "missed";
  source.className = "cuePattern";
  const stops = [
    ...new Set([
      0,
      req.pattern.length,
      ...rows.flatMap((r) => [r.start, r.end]),
    ]),
  ].sort((a, b) => a - b);
  const segments = stops.slice(1).map((end, i) => {
    const start = stops[i],
      text = req.pattern.slice(start, end);
    const point = rows.filter((r) => r.start <= start && r.end >= end).at(-1);
    const token = point
      ? action(text, () => pick(point), tone(point))
      : el("span", text);
    if (point) token.title = describePoint(point, !!skipped.length);
    source.append(token);
    return { start, end, token };
  });
  function drawSource(a: number, b: number) {
    for (const { start, end, token } of segments) {
      const from = Math.max(a, start),
        to = Math.min(b, end);
      token.classList.toggle("selected", from === start && to === end);
      if (from < to && (from !== start || to !== end))
        token.replaceChildren(
          req.pattern.slice(start, from),
          el("mark", req.pattern.slice(from, to)),
          req.pattern.slice(to, end),
        );
      else token.textContent = req.pattern.slice(start, end);
    }
  }
  function pick(p: Range) {
    drawSource(p.start, p.end);
    const row =
      rows.find((r) => key(r) === key(p)) ??
      rows.filter((r) => r.start <= p.start && r.end >= p.end).at(-1);
    const jump = action("Select in editor", () => {
      modal.close();
      const f = get<HTMLInputElement>("pattern");
      f.focus();
      f.setSelectionRange(p.start, p.end);
    });
    detail.replaceChildren(
      el("code", req.pattern.slice(p.start, p.end) || "Empty alternative"),
      jump,
    );
    if (row) {
      const generate = action("Generate edge cases", () => {
        modal.close();
        const b = button("generate");
        b.dataset.target = key(row);
        b.click();
        delete b.dataset.target;
      });
      detail.append(el("span", describePoint(row, !!skipped.length)), generate);
    }
    for (const b of list.children)
      b.setAttribute(
        "aria-pressed",
        String(b === list.children[rows.indexOf(row!)]),
      );
    rail
      .querySelectorAll("[data-token]")
      .forEach((n) =>
        n.classList.toggle("picked", n.getAttribute("data-token") === key(p)),
      );
  }
  function draw(root: Rail) {
    const { picture, width, height } = renderRail(
      root,
      Math.max(300, body.clientWidth - 110),
      collapsed,
      () => "",
      pick,
      (r) => {
        if (collapsed.has(key(r))) collapsed.delete(key(r));
        else collapsed.add(key(r));
        draw(root);
      },
      () => {},
    );
    picture.setAttribute("width", String(width));
    picture.setAttribute("height", String(height));
    rail.replaceChildren(picture);
    for (const n of picture.querySelectorAll<SVGElement>(
      "[data-route],[data-token]",
    )) {
      const id = n.dataset.route ?? n.dataset.token!;
      const [start, end] = id.split("-").map(Number);
      const point =
        rows.find((r) => key(r) === id) ??
        rows
          .filter((r) => !r.repeat && r.start <= start && r.end >= end)
          .at(-1);
      if (!point) continue;
      n.classList.add(tone(point));
      if (n.dataset.route) n.onclick = () => pick(point);
      else
        n.setAttribute(
          "aria-label",
          n.getAttribute("aria-label") +
            " · " +
            describePoint(point, !!skipped.length),
        );
    }
  }
  for (const p of rows) {
    const b = action("", () => pick(p), tone(p));
    b.append(
      el("code", (p.repeat ? "Repeat · " : "Branch · ") + p.label),
      el("small", describePoint(p, !!skipped.length)),
    );
    list.append(b);
  }
  body.append(source, detail, rail, list);
  if (diagram.root) draw(diagram.root);
  else rail.textContent = diagram.error ?? "Diagram unavailable.";
  if (rows.length) pick(rows.find((p) => !p.cases.length) ?? rows[0]);
}
