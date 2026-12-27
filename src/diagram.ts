import { key, renderRail } from "./rail-svg";
import type { Diagram, Range } from "./rail-model";
import type { Step } from "./trace";
import type { Token } from "./engine";

export function createDiagram(select: (r: Range) => void) {
  const get = (id: string) => document.getElementById(id)!;
  const toggle = get("railToggle"),
    body = get("railBody"),
    tools = get("railTools"),
    view = get("tracks"),
    hint = get("railHint"),
    follow = get("follow"),
    controls = get("railControls");
  const pattern = get("pattern") as HTMLInputElement;
  const collapsed = new Map<string, Range>();
  let model: Diagram = {},
    source = "",
    scale = 1,
    fit = true,
    following = false;
  let list: Token[] = [],
    selected: Range | undefined,
    steps: Step[] = [],
    at = 0;
  const intro = "Select a token to inspect it. Use − to collapse a group.";
  function info(s: string) {
    hint.textContent = s;
  }
  function describe(r: Range) {
    const item = list.find((t) => key(r) === key(t));
    return item ? source.slice(r.start, r.end) + " · " + item.label : "";
  }
  function locate(r: Range) {
    return view.querySelector<SVGGElement>('[data-token="' + key(r) + '"]');
  }
  function reveal(el: SVGGElement) {
    const frame = view.getBoundingClientRect(),
      rect = el.getBoundingClientRect();
    if (rect.left < frame.left || rect.right > frame.right)
      view.scrollLeft +=
        rect.left - frame.left - frame.width / 2 + rect.width / 2;
    if (rect.top < frame.top || rect.bottom > frame.bottom)
      view.scrollTop += rect.top - frame.top - frame.height / 2;
  }
  function pick(r: Range) {
    selected = r;
    if (body.hidden) return;
    for (const [id, group] of collapsed)
      if (group.start <= r.start && group.end >= r.end && key(r) !== id) {
        collapsed.delete(id);
        draw();
      }
    view.querySelector(".picked")?.classList.remove("picked");
    const el = locate(r);
    if (el) {
      el.classList.add("picked");
      reveal(el);
      info(describe(r) || el.getAttribute("aria-label")!);
    }
  }
  function choose(r: Range) {
    select(r);
    pick(r);
    if (get("large").getAttribute("aria-pressed") !== "true")
      pattern.focus({ preventScroll: true });
    pattern.setSelectionRange(r.start, r.end);
  }
  function fold(r: Range) {
    const id = key(r);
    if (collapsed.has(id)) collapsed.delete(id);
    else collapsed.set(id, r);
    draw();
    view
      .querySelector<SVGGElement>('[data-fold="' + id + '"]')
      ?.focus({ preventScroll: true });
  }
  function updateTrace() {
    if (!following || body.hidden || !model.root) return;
    const current = steps[at];
    const ready = !!current && get("notice").hidden;
    controls.hidden = !ready;
    if (!ready) {
      info(get("notice").textContent || "Preparing simulation…");
      return;
    }
    get("railPlay").textContent = get("play").getAttribute("aria-label");
    (get("railPrev") as HTMLButtonElement).disabled = at === 0;
    (get("railNext") as HTMLButtonElement).disabled = at === steps.length - 1;
    view
      .querySelectorAll(".visited,.now")
      .forEach((el) => el.classList.remove("visited", "now"));
    // Reconstruct the visited nodes for this attempt even when seeking backwards.
    const visited = new Set<string>();
    for (
      let j = at - 1;
      j >= 0 && steps[j].kind !== "Try" && current.kind !== "Try";
      j--
    ) {
      if (
        ["Accepted", "Passed", "Capture"].includes(steps[j].kind) ||
        steps[j].comparison?.matched
      )
        visited.add(key(steps[j]));
    }
    view.querySelectorAll<SVGGElement>("[data-token]").forEach((el) => {
      if (visited.has(el.dataset.token!)) el.classList.add("visited");
    });
    view.querySelectorAll<SVGPathElement>("[data-route]").forEach((path) => {
      const [start, end] = path.dataset.route!.split("-").map(Number);
      if (
        (current.start >= start && current.end <= end) ||
        (current.kind === "Backtrack" && current.end === start)
      )
        path.classList.add("now");
    });
    if (current.kind === "Backtrack" || current.kind === "Repeat")
      view
        .querySelector('[data-retry="' + key(current) + '"]')
        ?.classList.add("now");
    const state = get("trace").style.getPropertyValue("--state");
    view.style.setProperty("--route", state);
    const terminal = ["Try", "Match", "No match", "Complete"].includes(
      current.kind,
    );
    let el = terminal ? undefined : locate(current);
    if (!el && !terminal)
      for (const group of collapsed.values())
        if (
          group.start <= current.start &&
          group.end >= current.end &&
          locate(group)
        )
          el = locate(group);
    if (el) {
      el.classList.add("now");
      reveal(el);
    } else if (terminal)
      view
        .querySelectorAll(".terminal")
        [current.kind === "Try" ? 0 : 1]?.classList.add("now");
    info(
      at +
        1 +
        " / " +
        steps.length +
        " · " +
        (current.kind === "Backtrack" ? "↶ " : "") +
        current.kind +
        " — " +
        current.message,
    );
  }
  function draw() {
    if (body.hidden) return;
    if (!model.root) {
      controls.hidden = true;
      view.replaceChildren();
      info(model.error || "Enter a pattern to draw its paths.");
      return;
    }
    const width = Math.max(250, view.clientWidth - 26);
    const result = renderRail(
      model.root,
      Math.max(310, width),
      new Set(collapsed.keys()),
      describe,
      choose,
      fold,
      info,
    );
    if (fit) scale = Math.max(0.55, Math.min(1, width / result.width));
    result.picture.setAttribute("width", String(result.width * scale));
    result.picture.setAttribute("height", String(result.height * scale));
    view.replaceChildren(result.picture);
    get("fit").textContent = Math.round(scale * 100) + "%";
    info(intro);
    if (selected) locate(selected)?.classList.add("picked");
    updateTrace();
  }
  function setFollow(value: boolean) {
    following = value;
    follow.setAttribute("aria-pressed", String(value));
    controls.hidden = !value || !model.root;
    if (value) {
      if (get("traceTab").getAttribute("aria-selected") !== "true")
        get("traceTab").click();
      updateTrace();
    } else {
      draw();
    }
  }
  toggle.onclick = () => {
    if (get("large").getAttribute("aria-pressed") === "true") enlarge();
    const open = body.hidden;
    body.hidden = tools.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
    if (!open) setFollow(false);
    draw();
  };
  follow.onclick = () => setFollow(!following);
  for (const [id, src] of [
    ["railPrev", "prev"],
    ["railPlay", "play"],
    ["railNext", "next"],
  ]) {
    get(id).onclick = () => {
      get(src).click();
      updateTrace();
    };
  }
  function zoom(amount: number) {
    fit = false;
    scale = Math.max(0.4, Math.min(2.5, scale + amount));
    draw();
  }
  get("zoomIn").onclick = () => zoom(0.15);
  get("zoomOut").onclick = () => zoom(-0.15);
  get("fit").onclick = () => {
    fit = true;
    draw();
  };
  const rail = toggle.closest<HTMLElement>(".rail")!;
  const expanded = document.createElement("dialog");
  expanded.id = "expandedDiagram";
  expanded.setAttribute("aria-label", "Expanded railroad diagram");
  const anchor = document.createComment("Diagram position");
  rail.before(anchor);
  expanded.onkeydown = (event) => {
    if (event.key !== "Tab") return;
    const targets = Array.from(
      rail.querySelectorAll<HTMLElement | SVGElement>(
        'button:enabled,[tabindex="0"]',
      ),
    ).filter((el) => el.getClientRects().length);
    const first = targets[0],
      last = targets.at(-1);
    if (document.activeElement === (event.shiftKey ? first : last)) {
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus();
    }
  };
  expanded.oncancel = (event) => {
    event.preventDefault();
    enlarge();
  };
  function enlarge() {
    const on = rail.classList.toggle("large");
    if (on) {
      document.body.append(expanded);
      expanded.append(rail);
      expanded.showModal();
    } else {
      expanded.close();
      anchor.after(rail);
      expanded.remove();
    }
    get("large").focus({ preventScroll: true });
    get("large").setAttribute("aria-pressed", String(on));
    get("large").setAttribute(
      "aria-label",
      on ? "Restore diagram" : "Expand diagram",
    );
    get("large").title = on ? "Restore diagram" : "Expand diagram";
    draw();
  }
  get("large").onclick = enlarge;

  let drag: { x: number; y: number; left: number; top: number } | undefined;
  view.onpointerdown = (e) => {
    if (e.pointerType === "touch" || (e.target as Element).closest(".stop"))
      return;
    drag = {
      x: e.clientX,
      y: e.clientY,
      left: view.scrollLeft,
      top: view.scrollTop,
    };
    view.setPointerCapture(e.pointerId);
  };
  view.onpointermove = (e) => {
    if (drag) {
      view.scrollLeft = drag.left + drag.x - e.clientX;
      view.scrollTop = drag.top + drag.y - e.clientY;
    }
  };
  view.onlostpointercapture = () => {
    drag = undefined;
  };
  let previousWidth = 0;
  new ResizeObserver(() => {
    if (view.clientWidth !== previousWidth) {
      previousWidth = view.clientWidth;
      draw();
    }
  }).observe(view);
  new MutationObserver(updateTrace).observe(get("play"), {
    attributes: true,
    attributeFilter: ["aria-label"],
  });
  new MutationObserver(updateTrace).observe(get("notice"), { childList: true });
  function reset() {
    steps = [];
    selected = undefined;
    list = [];
    if (source !== pattern.value) {
      collapsed.clear();
      fit = true;
      source = pattern.value;
    }
    model = { error: source ? "Reading pattern…" : "" };
    view.replaceChildren();
    controls.hidden = true;
    draw();
  }
  function load(data: Diagram) {
    model = data;
    draw();
  }
  function ready(tokens: Token[]) {
    list = tokens;
    draw();
  }
  function error() {
    if (!model.root)
      load({ error: "Correct the expression above to draw its paths." });
  }
  function step(data: Step[], i: number) {
    steps = data;
    at = i;
    updateTrace();
  }
  function leave() {
    if (following) setFollow(false);
  }
  return { load, ready, error, reset, pick, step, leave };
}
