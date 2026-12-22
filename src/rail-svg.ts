import type { Rail, Range } from "./rail-model";
export const key = (r: Range) => r.start + "-" + r.end;
export const short = (s: string) => (s.length > 23 ? s.slice(0, 20) + "…" : s);

function svg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number> = {},
) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}
function box(w: number, h: number, input = h / 2, output = input) {
  return { w, h, input, output, g: svg("g") };
}
type Box = ReturnType<typeof box>;
function put(parent: Box, child: Box, x: number, y: number) {
  child.g.setAttribute("transform", "translate(" + x + " " + y + ")");
  parent.g.append(child.g);
}
function wire(parent: Box, d: string, cls = "") {
  const path = svg("path", { d, class: "wire " + cls });
  parent.g.append(path);
  return path;
}
function arrow(b: Box, x: number, y: number, back = false) {
  const delta = back ? 4 : -4;
  wire(
    b,
    "M" +
      (x + delta) +
      " " +
      (y - 4) +
      " L" +
      x +
      " " +
      y +
      " l" +
      delta +
      " 4",
  );
}
function text(b: Box, label: string, x: number, y: number, cls = "") {
  const t = svg("text", { x, y: y + 1, class: cls });
  t.textContent = label;
  b.g.append(t);
}
function line(b: Box, x: number, y: number, end: number) {
  if (x !== end) wire(b, "M" + x + " " + y + " H" + end);
}
const width = (label: string) => Math.max(38, short(label).length * 8.3 + 20);
export function renderRail(
  root: Rail,
  available: number,
  collapsed: Set<string>,
  describe: (range: Range) => string,
  choose: (range: Range) => void,
  fold: (range: Range) => void,
  info: (s: string) => void,
) {
  function button(
    r: Range,
    label: string,
    tone: string,
    hint: string,
    collapse = false,
  ) {
    const w = width(label),
      b = box(w, 32);
    const id = key(r);
    const desc = collapse
      ? (collapsed.has(id) ? "Expand " : "Collapse ") + hint
      : describe(r) || hint;
    b.g.setAttribute("class", "stop " + tone);
    b.g.setAttribute("tabindex", "0");
    b.g.setAttribute("role", "button");
    b.g.setAttribute("aria-label", desc);
    if (collapse) {
      b.g.dataset.fold = id;
      b.g.setAttribute("aria-expanded", String(!collapsed.has(id)));
    } else b.g.dataset.token = id;
    const title = svg("title");
    title.textContent = desc;
    b.g.append(
      title,
      svg("rect", { width: w, height: 32, rx: tone === "anchor" ? 16 : 7 }),
    );
    text(b, short(label), w / 2, 16);
    const activate = () => (collapse ? fold(r) : choose(r));
    b.g.onclick = activate;
    b.g.onkeydown = (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        activate();
      }
    };
    b.g.onmouseenter = b.g.onfocus = () => info(desc);
    return b;
  }
  // Each subdiagram has separate entry and exit heights so wrapped lines can
  // participate in a larger group or branch without crossing other tracks.
  function sequence(parts: Rail[], budget: number): Box {
    if (!parts.length) {
      const empty = box(62, 40);
      line(empty, 0, 20, 62);
      arrow(empty, 35, 20);
      text(empty, "empty", 31, 5, "caption");
      return empty;
    }
    const rows: Box[][] = [[]];
    let used = 0;
    for (const part of parts) {
      const child = layout(part, budget - 32);
      if (used && used + 24 + child.w > Math.max(170, budget - 32)) {
        rows.push([]);
        used = 0;
      }
      rows.at(-1)!.push(child);
      used += child.w + (used ? 24 : 0);
    }
    const lines = rows.map((children) => {
      let x = 0,
        y = 0,
        top = 0,
        bottom = 0;
      const slots = children.map((child) => {
        const slot = { x, y: y - child.input, child };
        top = Math.min(top, slot.y);
        bottom = Math.max(bottom, slot.y + child.h);
        x += child.w + 24;
        y = slot.y + child.output;
        return slot;
      });
      const row = box(x - 24, bottom - top, -top, y - top);
      for (const { x, y, child } of slots) {
        if (x) {
          line(row, x - 24, y - top + child.input, x);
          arrow(row, x - 8, y - top + child.input);
        }
        put(row, child, x, y - top);
      }
      return row;
    });
    if (lines.length === 1) return lines[0];
    const w = Math.max(...lines.map((l) => l.w)) + 32,
      h = lines.reduce((acc, l) => acc + l.h + 30, -30);
    const b = box(
      w,
      h,
      lines[0].input,
      h - lines.at(-1)!.h + lines.at(-1)!.output,
    );
    let y = 0;
    lines.forEach((row, i) => {
      put(b, row, 16, y);
      if (!i) line(b, 0, b.input, 16);
      if (i === lines.length - 1) line(b, 16 + row.w, b.output, w);
      else {
        const mid = y + row.h + 15;
        wire(
          b,
          "M" +
            (16 + row.w) +
            " " +
            (y + row.output) +
            " H" +
            (w - 10) +
            " q8 0 8 8 V" +
            (mid - 8) +
            " q0 8 -8 8 H10 q-8 0 -8 8 V" +
            (y + row.h + 30 + lines[i + 1].input - 8) +
            " q0 8 8 8 H16",
        );
        arrow(b, w / 2, mid, true);
      }
      y += row.h + 30;
    });
    return b;
  }
  function layout(n: Rail, budget: number): Box {
    switch (n.kind) {
      case "atom":
        return button(n, n.label, n.tone, n.hint);
      case "sequence":
        return sequence(n.parts, budget);
      case "choice": {
        const choices = n.parts.map((p) => layout(p, budget - 80));
        const w = Math.max(...choices.map((c) => c.w)) + 80;
        const h = choices.reduce((v, c) => v + c.h + 40, -40);
        const b = box(w, h);
        let y = 0;
        for (const [i, c] of choices.entries()) {
          const x = (w - c.w) / 2,
            entry = y + c.input,
            exit = y + c.output;
          wire(
            b,
            "M0 " +
              b.input +
              " C30 " +
              b.input +
              " 10 " +
              entry +
              " 40 " +
              entry +
              " H" +
              x,
          ).dataset.route = key(n.parts[i]);
          wire(
            b,
            "M" +
              (x + c.w) +
              " " +
              exit +
              " H" +
              (w - 40) +
              " C" +
              (w - 10) +
              " " +
              exit +
              " " +
              (w - 30) +
              " " +
              b.output +
              " " +
              w +
              " " +
              b.output,
          ).dataset.route = key(n.parts[i]);
          arrow(b, x - 4, entry);
          put(b, c, x, y);
          y += c.h;
          if (i < choices.length - 1) {
            const end = n.parts[i + 1].start;
            const or = button(
              { start: end - 1, end },
              "or",
              "junction",
              "Alternative",
            );
            put(b, or, (w - or.w) / 2, y + 4);
            y += 40;
          }
        }
        return b;
      }
      case "group": {
        const folded = collapsed.has(key(n));
        const tag = button(
          n,
          n.label,
          n.assertion ? "anchor" : "group",
          n.label,
        );
        const toggle = button(n, folded ? "+" : "−", "fold", n.label, true);
        const child = folded ? null : layout(n.body, budget - 36);
        const w = Math.max(tag.w + toggle.w + 24, (child?.w ?? 0) + 36);
        const b = box(
          w,
          child ? child.h + 62 : 44,
          child ? child.input + 46 : 22,
          child ? child.output + 46 : 22,
        );
        b.g.append(
          svg("rect", {
            x: 0,
            y: 0,
            width: w,
            height: b.h,
            rx: 12,
            class: "enclosure" + (n.assertion ? " assertion" : ""),
          }),
        );
        put(b, tag, 8, 6);
        put(b, toggle, w - toggle.w - 8, 6);
        if (child) {
          const x = (w - child.w) / 2;
          line(b, 0, b.input, x);
          line(b, x + child.w, b.output, w);
          put(b, child, x, 46);
        }
        return b;
      }
      case "repeat": {
        const c = layout(n.body, budget - 66);
        const count =
          n.min === n.max
            ? n.min + " times"
            : n.max === Infinity
              ? n.min + " or more"
              : n.min === 0 && n.max === 1
                ? "optional"
                : n.min + " to " + n.max;
        const tag = button(
          n,
          count + (n.min === n.max ? "" : n.greedy ? "" : " · lazy"),
          "repeat",
          count,
        );
        const w = Math.max(c.w + 66, tag.w + (n.max > 1 ? 88 : 44)),
          x = (w - c.w) / 2,
          y = n.min === 0 ? 32 : 0;
        const loop = n.max > 1;
        const h = y + c.h + (loop ? 52 : 40);
        const b = box(w, h, y + c.input, y + c.output);
        if (n.max !== 0) {
          line(b, 0, b.input, x);
          line(b, x + c.w, b.output, w);
        } else c.g.setAttribute("opacity", ".45");
        if (n.min === 0) {
          wire(
            b,
            "M0 " +
              b.input +
              " H5 Q15 " +
              b.input +
              " 15 " +
              (b.input - 10) +
              " V18 Q15 8 25 8 H" +
              (w - 25) +
              " q10 0 10 10 V" +
              (b.output - 10) +
              " q0 10 10 10 H" +
              w,
          ).dataset.retry = loop ? "" : key(n);
          arrow(b, w / 2, 8);
        }
        if (loop) {
          const bottom = y + c.h + 24;
          wire(
            b,
            "M" +
              (w - 10) +
              " " +
              b.output +
              " q-10 0 -10 10 V" +
              (bottom - 10) +
              " q0 10 -10 10 H30 q-10 0 -10 -10 V" +
              (b.input + 10) +
              " q0 -10 -10 -10",
          ).dataset.retry = key(n);
          arrow(b, 36, bottom, true);
        }
        put(b, c, x, y);
        put(b, tag, (w - tag.w) / 2, h - 36);
        return b;
      }
    }
  }
  const content = layout(root, available - 100);
  const frame = box(content.w + 100, content.h + 44);
  const first = content.input + 22,
    last = content.output + 22;
  line(frame, 20, first, 50);
  arrow(frame, 41, first);
  line(frame, frame.w - 50, last, frame.w - 20);
  arrow(frame, frame.w - 28, last);
  for (const [x, y, word] of [
    [16, first, "Start"],
    [frame.w - 16, last, "End"],
  ] as const) {
    frame.g.append(svg("circle", { cx: x, cy: y, r: 5, class: "terminal" }));
    text(frame, word, x, y + 19, "caption");
  }
  put(frame, content, 50, 22);
  const picture = svg("svg", {
    viewBox: "0 0 " + frame.w + " " + frame.h,
    role: "group",
    "aria-label": "Regex paths from start to end",
  });
  picture.append(frame.g);
  return { picture, width: frame.w, height: frame.h };
}
