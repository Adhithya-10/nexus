// OriginKit Builder's comments on this page while it runs in the builder's preview (`next dev` only; bridge.tsx starts
// it). The builder sends the page's pins ("comment-pins"): each on a section (data-section-id) at fractions of its box,
// or on the page itself; this draws them in a layer of their own over the page, which never touches the page's markup or
// styles, and keeps them on their spots as the page scrolls, resizes and changes. In comment mode the element under the
// pointer is outlined and a click comments on it, its pin where it was pressed; a drag draws a dashed area and takes
// every element it touches, its pin on the area's top-left corner ("comment-place": `picks` the elements, `fw` and `fh`
// for an area); a pin pressed opens its thread ("comment-open"); the open one's spot is reported as it moves
// ("comment-spot"). What the open comment (and the new one) is about is outlined, and brought into view as it opens.
// The builder manages this file.

/** An area on a section (or the page, section null), as fractions of its box: its left, top, width and height. */
export interface PageArea {
  readonly fx: number;
  readonly fy: number;
  readonly fw: number;
  readonly fh: number;
}

export interface PinPick {
  readonly section: string;
  readonly path: string;
}

/** An element as "comment-place" names it: its section, its layer path there, its tag and its words. */
export interface PlacedPick extends PinPick {
  readonly tag: string;
  readonly text: string;
}

/** How comment mode takes elements: the bridge's own picking, so it takes what Select does. */
export interface Picking {
  readonly at: (target: Element | null) => Element | null;
  readonly within: (area: { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number }) => ReadonlyArray<Element>;
  readonly brief: (element: Element) => PlacedPick | undefined;
}

export interface PagePin {
  readonly id: string;
  readonly section: string | null;
  readonly fx: number;
  readonly fy: number;
  /** The area it's about: drawn dashed while it's open. */
  readonly area?: PageArea;
  readonly label: string;
  readonly mark: string;
  readonly tone: "unread" | "read" | "resolved";
  /** The elements it's about (section, layer path), in the order picked: open, each is outlined. */
  readonly picks?: ReadonlyArray<PinPick>;
  /** Its pin is at fx, fy (where it was pressed, its area's corner), not on its first element. */
  readonly own?: boolean;
  /** The author's photo, drawn in place of `mark`. */
  readonly picture?: string;
  /** It can be moved: pressed and moved past a few px, the pin is dragged and let go it says where it landed. */
  readonly canMove?: boolean;
}

export interface PinDraft {
  readonly section: string | null;
  readonly fx: number;
  readonly fy: number;
  readonly area?: PageArea;
  readonly picks?: ReadonlyArray<PinPick>;
  readonly own?: boolean;
}

type Post = (message: Record<string, unknown>) => void;
/** The element a layer path names under its section (the bridge's `layerElement`), or null once the page changed. */
type Find = (section: string, path: string) => Element | null;

// The builder's chrome colours for pins, spelled out: this page has its own theme, which the pins must never take
// (the builder's DESIGN.md "Comments" and the owner's comments design, measured 21 Dec 2026: comment-pin-fill,
// comment-new, comment-draft, comment-aim). Nothing here is the brand orange any more: the design marks a page in
// white and says "new to you" in its blue, and a dark hairline under each one keeps it readable over any page.
/** A pin at rest (`--pin-bg`), one resolved (the card's grey), and the face inside either. */
const SURFACE = "#2d2d30";
const RESOLVED = "#232325";
const FACE = "#3d3d40";
/** New to you, and the ring the open one wears (the design's `--cm-blue`). */
const NEW = "#77b5fb";
/** The new comment's pin until it is posted (`.cm-pin.draft`): the action white, no face. */
const DRAFT = "#f2f2f2";
/** What a comment is about, outlined or dashed (the design's `.cm-area`, `--viz-1`). */
const MARK = "#f2f2f3";
/** The pin's two drops, and the hairline each kind of pin wears inside its edge. */
const DROP = "0 1px 2px rgba(0,0,0,.4),0 6px 14px rgba(0,0,0,.3)";
const EDGE = "inset 0 0 0 1px rgba(255,255,255,.14)";
const NEW_EDGE = "inset 0 0 0 1px rgba(0,0,0,.12)";
const RING = `inset 0 0 0 2px ${NEW},${DROP}`;
const DRAFT_SHADOW = `inset 0 0 0 1px rgba(0,0,0,.1),0 1px 2px rgba(0,0,0,.3),0 2px 8px rgba(0,0,0,.16),${DROP}`;
/** What a pin wears round its edge: the open one's ring, else the hairline its fill asks for, over the two drops. */
const shadowOf = (pin: PagePin, open: string | null) => (pin.id === open ? RING : `${pin.tone === "unread" ? NEW_EDGE : EDGE},${DROP}`);
/** The pin's size, the design's: a 32px drop with a 26px face in it, its tip (bottom-left) on the spot. */
const PIN = 32;
/** The pointer in comment mode: the design's own small drop with a `+` in it, its tip where the comment would land. */
const CURSOR =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'%3E%3Cpath d='M2 22V12A10 10 0 1 1 12 22Z' fill='%23F2F2F2' stroke='%23141414' stroke-width='1.5'/%3E%3Cpath d='M12 8v8M8 12h8' stroke='%23141414' stroke-width='1.6' stroke-linecap='round'/%3E%3C/svg%3E\") 2 22, crosshair";

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

const sectionBox = (id: string): DOMRect | undefined => {
  const element = document.querySelector(`[data-section-id="${CSS.escape(id)}"]`);
  return element instanceof HTMLElement ? element.getBoundingClientRect() : undefined;
};

/** The box fractions are of, in the viewport now: its section's, or the whole page's (scrolled). */
const frameOf = (section: string | null): { left: number; top: number; width: number; height: number } | undefined => {
  if (section === null) {
    const root = document.documentElement;
    return { left: 0, top: -window.scrollY, width: root.clientWidth, height: root.scrollHeight };
  }
  const box = sectionBox(section);
  return box === undefined || box.height === 0 ? undefined : box;
};

/** An area in the viewport now, or undefined when its section isn't on the page. */
const areaBox = (section: string | null, area: PageArea) => {
  const box = frameOf(section);
  if (box === undefined) return undefined;
  return { left: box.left + area.fx * box.width, top: box.top + area.fy * box.height, width: area.fw * box.width, height: area.fh * box.height };
};

/** The section holding a viewport point (the comments' layer takes no pointer, so it's the page's). */
const sectionAt = (x: number, y: number): HTMLElement | null => {
  const under = document.elementFromPoint(x, y);
  const section = under instanceof Element ? under.closest("[data-section-id]") : null;
  return section instanceof HTMLElement ? section : null;
};

/** A drag shorter than this is a click: a comment on the element under it. */
const DRAG = 4;
/** A pin pressed and moved this far is dragged; less than that still opens it (the builder's PIN_DRAG_SLOP). */
const PIN_DRAG = 3;
/** The most elements a comment is about (the builder's COMMENT_PICKS_MAX). */
const MAX_PICKS = 20;
/** How long an opened comment is kept in view against the builder's own scroll to its section, and how long the page is still first. */
const BRING_MS = 2000;
const STILL_MS = 160;

/** Where a pin is in the viewport now: its own spot, or its first element's top right; undefined when its section isn't on the page. */
const spotOf = (pin: PinDraft, find: Find): { x: number; y: number } | undefined => {
  const first = pin.own === true ? undefined : pin.picks?.[0];
  const element = first === undefined ? null : find(first.section, first.path);
  if (element !== null) {
    const box = element.getBoundingClientRect();
    if (box.width > 0 || box.height > 0) return { x: box.right, y: box.top };
  }
  if (pin.section === null) {
    const root = document.documentElement;
    return { x: pin.fx * root.clientWidth, y: pin.fy * root.scrollHeight - window.scrollY };
  }
  const box = sectionBox(pin.section);
  if (box === undefined || box.height === 0) return undefined;
  return { x: box.left + pin.fx * box.width, y: box.top + pin.fy * box.height };
};

/** A box laid over an element as it is now; hidden with none, or one that shows nothing. */
const cover = (box: HTMLElement, element: Element | null | undefined) => {
  const rect = element?.getBoundingClientRect();
  if (rect === undefined || (rect.width === 0 && rect.height === 0)) {
    box.style.display = "none";
    return;
  }
  Object.assign(box.style, { display: "block", width: `${rect.width}px`, height: `${rect.height}px`, transform: `translate(${rect.left}px, ${rect.top}px)` });
};

const areaOfRect = (rect: { left: number; top: number; width: number; height: number }) => ({ left: rect.left, top: rect.top, right: rect.left + rect.width, bottom: rect.top + rect.height });

/** An element a comment can be about, as the builder asks for it ("comment-aim"): its box in the viewport, and its layer. */
export interface AimedAt {
  readonly box: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  readonly section?: string;
  readonly path?: string;
  readonly tag?: string;
  readonly text?: string;
}

/**
 * The element a comment would be about at a point in the page's viewport, or null where there's none (the frame's own
 * background, outside every section). The Canvas asks for a frame of its own as the pointer moves over it in comment
 * mode, since the board takes the presses itself and draws the outline; the page only measures. The same picking
 * comment mode uses here, so the two take the same element.
 */
export const aimedElement = (at: { readonly x: number; readonly y: number }, picking: Picking): AimedAt | null => {
  const element = picking.at(document.elementFromPoint(at.x, at.y));
  if (element === null) return null;
  const rect = element.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return null;
  return { box: { x: rect.left, y: rect.top, width: rect.width, height: rect.height }, ...picking.brief(element) };
};

export function startComments(post: Post, find: Find, picking: Picking) {
  let pins: ReadonlyArray<PagePin> = [];
  let mode = false;
  let open: string | null = null;
  let draft: PinDraft | null = null;
  let lastSpot = "";
  let frame = 0;

  const layer = document.createElement("div");
  layer.setAttribute("data-originkit-comments", "");
  // Over everything the page draws; the layer itself takes no pointer, its pins do.
  layer.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:2147483646;contain:strict;";
  // Comment mode takes the page's presses, never its wheel: a layer over the page would stop the browser's own scrolling
  // (and a page's inner scrollers) and made scrolling lag (14 Dec 2026). So no cover: presses, clicks and the rest are
  // taken from the window as they start (capture), and the page shows a crosshair, pins their pointer.
  const look = document.createElement("style");
  look.textContent = [
    `html[data-originkit-commenting],html[data-originkit-commenting] *{cursor:${CURSOR}!important}`,
    "html[data-originkit-commenting] [data-originkit-comments] button{cursor:pointer!important}",
    "html[data-originkit-drawing] *{user-select:none!important}",
    // Only a pin you place yourself moves in, from 80% about its own centre (the design's `cm-place`); the page's own
    // pins are simply there. The drop rides on `transform`, so the entrance is `scale`, which composes with it.
    "@keyframes originkit-comment-place{from{opacity:0;scale:.8}}",
    "@media (prefers-reduced-motion:reduce){[data-originkit-comment-draft]{animation-name:originkit-comment-fade!important}}",
    "@keyframes originkit-comment-fade{from{opacity:0}}",
  ].join("");
  document.head.append(look);
  // What the open comment is about, outlined (under the pins).
  const outlines = document.createElement("div");
  outlines.style.cssText = "position:absolute;inset:0;pointer-events:none;";
  layer.append(outlines);
  document.body.append(layer);

  // The area being drawn: dashed in the design's white, a faint wash inside (the same look an open comment's area has).
  // 1.5px, with a faint dark line either side, so it shows on a page of any colour (white, grey, washed-out).
  const areaStyle = `position:absolute;left:0;top:0;box-sizing:border-box;border:1.5px dashed ${MARK};background:rgba(255,255,255,.05);border-radius:4px;box-shadow:0 0 0 1px rgba(0,0,0,.28),inset 0 0 0 1px rgba(0,0,0,.28);pointer-events:none;`;
  const drawing = document.createElement("div");
  drawing.style.cssText = `${areaStyle}display:none;`;
  layer.append(drawing);
  // What a press would take: the element under the pointer, or while an area is drawn each one it touches.
  const marks: Array<HTMLElement> = [];
  let caught: ReadonlyArray<Element> = [];
  const pickStyle = `position:absolute;left:0;top:0;box-sizing:border-box;border:1.5px solid ${MARK};border-radius:2px;box-shadow:0 0 0 1px rgba(0,0,0,.28);pointer-events:none;will-change:transform;`;
  const showCaught = () => {
    while (marks.length < caught.length) {
      const box = document.createElement("div");
      box.style.cssText = `${pickStyle}display:none;`;
      marks.push(box);
      outlines.append(box);
    }
    marks.forEach((box, index) => cover(box, caught[index]));
  };
  let from: { readonly x: number; readonly y: number; readonly id: number } | null = null;
  const rectOf = (x: number, y: number) => {
    const start = from!;
    return { left: Math.min(start.x, x), top: Math.min(start.y, y), width: Math.abs(x - start.x), height: Math.abs(y - start.y) };
  };
  // A pin being dragged, and the one just let go, which stays where it was dropped until the builder's answer brings the
  // pins again (`set`): its pin, its area and its card follow the pointer.
  let moving: { readonly id: string; readonly start: { readonly x: number; readonly y: number }; readonly pointer: number; readonly element: HTMLElement; dx: number; dy: number; moved: boolean } | null = null;
  let dropped: { readonly id: string; readonly dx: number; readonly dy: number } | null = null;
  /** How far the pin of a thread is from where its anchor puts it, while it's being moved. */
  const shift = (id: string | null) => (moving !== null && moving.moved && moving.id === id ? moving : dropped?.id === id ? dropped : { dx: 0, dy: 0 });

  /**
   * Where a press, a drag or a dropped pin landed, as the builder takes it: the section holding it (or the page), the
   * spot as fractions of that box, the elements it's about and where it is in the viewport.
   */
  const landedAt = (rect: { left: number; top: number; width: number; height: number }, at: { readonly x: number; readonly y: number }, dragged: boolean) => {
    // What it's about: every element the area touches, or the one under the point.
    const pressed = dragged ? null : picking.at(document.elementFromPoint(at.x, at.y));
    const elements = dragged ? picking.within(areaOfRect(rect)) : pressed === null ? [] : [pressed];
    const picks = elements.flatMap((each) => picking.brief(each) ?? []).slice(0, MAX_PICKS);
    // An area is on the section holding its top-left corner when it stays inside it, else on the page as a whole.
    const element = sectionAt(at.x + 1, at.y + 1);
    let section: string | null = element?.dataset.sectionId ?? null;
    let box = section === null ? undefined : frameOf(section);
    if (dragged && box !== undefined && (rect.left + rect.width > box.left + box.width + 1 || rect.top + rect.height > box.top + box.height + 1)) {
      section = null;
      box = undefined;
    }
    const basis = box ?? frameOf(null)!;
    const fx = clamp01((at.x - basis.left) / Math.max(1, basis.width));
    const fy = clamp01((at.y - basis.top) / Math.max(1, basis.height));
    return {
      section,
      fx,
      fy,
      ...(picks.length === 0 ? {} : { picks }),
      ...(dragged ? { fw: Math.min(1 - fx, rect.width / Math.max(1, basis.width)), fh: Math.min(1 - fy, rect.height / Math.max(1, basis.height)) } : {}),
      x: at.x,
      y: at.y,
    };
  };

  /** A press of the page's own while comment mode is on (a pin takes its own). */
  const ours = (event: Event) => mode && !(event.target instanceof Element && event.target.closest("[data-originkit-comments]") !== null);
  const onDown = (event: PointerEvent) => {
    if (!ours(event)) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.button !== 0) return;
    from = { x: event.clientX, y: event.clientY, id: event.pointerId };
    // The drag follows the pointer past the page's edge.
    document.documentElement.setPointerCapture(event.pointerId);
    document.documentElement.setAttribute("data-originkit-drawing", "");
  };
  const onMove = (event: PointerEvent) => {
    // A pin pressed and moved: it's being dragged, not the page being marked.
    if (moving !== null) {
      if (event.pointerId !== moving.pointer) return;
      const dx = event.clientX - moving.start.x;
      const dy = event.clientY - moving.start.y;
      if (!moving.moved && Math.hypot(dx, dy) < PIN_DRAG) return;
      if (!moving.moved) {
        moving.moved = true;
        document.documentElement.setAttribute("data-originkit-drawing", "");
        caught = [];
        showCaught();
      }
      moving.dx = dx;
      moving.dy = dy;
      event.preventDefault();
      place();
      return;
    }
    if (from === null) {
      // Over the page: the element a click would comment on. Over a pin, none.
      const element = ours(event) && event.target instanceof Element ? picking.at(event.target) : null;
      if (element !== (caught[0] ?? null)) {
        caught = element === null ? [] : [element];
        showCaught();
      }
      return;
    }
    if (event.pointerId !== from.id) return;
    event.preventDefault();
    const rect = rectOf(event.clientX, event.clientY);
    if (rect.width < DRAG && rect.height < DRAG) return;
    caught = picking.within(areaOfRect(rect)).slice(0, MAX_PICKS);
    showCaught();
    Object.assign(drawing.style, { display: "block", width: `${rect.width}px`, height: `${rect.height}px`, transform: `translate(${rect.left}px, ${rect.top}px)` });
  };
  // The pointer leaves the page (onto the builder): nothing under it.
  const onOut = (event: PointerEvent) => {
    if (from !== null || event.relatedTarget !== null || caught.length === 0) return;
    caught = [];
    showCaught();
  };
  const finish = (event: PointerEvent, cancelled: boolean) => {
    if (from === null || event.pointerId !== from.id) return;
    event.preventDefault();
    event.stopPropagation();
    const rect = rectOf(event.clientX, event.clientY);
    from = null;
    document.documentElement.removeAttribute("data-originkit-drawing");
    drawing.style.display = "none";
    caught = [];
    showCaught();
    if (cancelled) return;
    const dragged = rect.width >= DRAG || rect.height >= DRAG;
    // A point: where it was pressed. An area: its top-left corner.
    const at = dragged ? { x: rect.left, y: rect.top } : { x: event.clientX, y: event.clientY };
    post({ type: "comment-place", ...landedAt(rect, at, dragged) });
  };
  /**
   * A dragged pin let go: where it landed, as a click there would place a new comment ("comment-moved"). It stays there
   * until the builder's Move has been answered and the pins come again; refused, it goes back where it was.
   */
  let justMoved = false;
  const dropPin = (event: PointerEvent, cancelled: boolean): boolean => {
    if (moving === null || event.pointerId !== moving.pointer) return false;
    const was = moving;
    moving = null;
    document.documentElement.removeAttribute("data-originkit-drawing");
    if (!was.moved) return false;
    event.preventDefault();
    event.stopPropagation();
    // The pin holds the pointer, so its click comes next: it must not open the card as well.
    justMoved = true;
    setTimeout(() => {
      justMoved = false;
    }, 0);
    if (cancelled) {
      place();
      return true;
    }
    dropped = { id: was.id, dx: was.dx, dy: was.dy };
    const at = { x: event.clientX, y: event.clientY };
    // An area comment keeps its area, moved with its pin (its pin is the area's top-left corner); a comment on a whole
    // section has no area of its own, so dropped it is about where it landed.
    const pin = pins.find((each) => each.id === was.id);
    const area = pin?.own === true && pin.area !== undefined ? areaBox(pin.section, pin.area) : undefined;
    const rect = area === undefined ? { left: at.x, top: at.y, width: 0, height: 0 } : { left: area.left + was.dx, top: area.top + was.dy, width: area.width, height: area.height };
    // Out of the way while it's measured, so the page under the pointer says what the pin landed on, not the pin.
    was.element.style.visibility = "hidden";
    const landed = area === undefined ? landedAt(rect, at, false) : landedAt(rect, { x: rect.left, y: rect.top }, true);
    was.element.style.visibility = "";
    post({ type: "comment-moved", id: was.id, ...landed });
    place();
    return true;
  };
  const onUp = (event: PointerEvent) => {
    if (dropPin(event, false)) return;
    finish(event, false);
  };
  const onCancel = (event: PointerEvent) => {
    if (dropPin(event, true)) return;
    finish(event, true);
  };
  // What a press goes on to fire (a link's click, a menu's mousedown, focus, a drag of a picture) never reaches the page.
  const swallow = (event: Event) => {
    if (!ours(event)) return;
    event.preventDefault();
    event.stopPropagation();
  };
  const SWALLOWED = ["mousedown", "mouseup", "click", "dblclick", "auxclick", "contextmenu", "dragstart"] as const;
  window.addEventListener("pointerdown", onDown, true);
  window.addEventListener("pointermove", onMove, true);
  document.addEventListener("pointerout", onOut, true);
  window.addEventListener("pointerup", onUp, true);
  window.addEventListener("pointercancel", onCancel, true);
  for (const type of SWALLOWED) window.addEventListener(type, swallow, { capture: true, passive: false });

  const pinElement = (pin: PagePin | null): HTMLElement => {
    const element = document.createElement(pin === null ? "div" : "button");
    // The drop's fill says what it is: new to you the design's blue, resolved the card's grey, else the pin's graphite;
    // the new comment's own pin is the action white, bare.
    const fill = pin === null ? DRAFT : pin.tone === "unread" ? NEW : pin.tone === "resolved" ? RESOLVED : SURFACE;
    const edge = pin === null ? DRAFT_SHADOW : shadowOf(pin, open);
    element.style.cssText = [
      "position:absolute",
      "left:0",
      "top:0",
      `width:${PIN}px`,
      `height:${PIN}px`,
      "box-sizing:border-box",
      "padding:3px",
      "border-radius:999px 999px 999px 0",
      `background:${fill}`,
      "display:flex",
      "align-items:center",
      "justify-content:center",
      `box-shadow:${edge}`,
      "pointer-events:auto",
      "cursor:pointer",
      "border:0",
      // Never its place: every frame puts it on its spot, so a slide there trailed a scroll and ran in from the corner
      // each time the pins were drawn again (23 Dec 2026).
      "transition:box-shadow 150ms",
      "will-change:transform",
    ].join(";");
    if (pin === null) {
      element.style.pointerEvents = "none";
      element.setAttribute("data-originkit-comment-draft", "");
      element.style.animation = "originkit-comment-place 200ms cubic-bezier(0.32,0.72,0,1) both";
      return element;
    }
    // The author's initial in a 26px face, as the builder's pins have it, ringed in the pin's own fill.
    const face = document.createElement("span");
    face.style.cssText = `width:26px;height:26px;border-radius:999px;display:flex;align-items:center;justify-content:center;background:${FACE};color:#fff;font:500 11px/1 Inter,ui-sans-serif,system-ui,sans-serif;${pin.tone === "resolved" ? "opacity:.55;" : ""}`;
    if (typeof pin.picture === "string" && pin.picture.startsWith("https://")) {
      const photo = document.createElement("img");
      photo.src = pin.picture;
      photo.alt = "";
      photo.referrerPolicy = "no-referrer";
      photo.style.cssText = "width:100%;height:100%;border-radius:999px;object-fit:cover;display:block;";
      // A photo that won't load leaves the initial.
      photo.addEventListener("error", () => photo.replaceWith(document.createTextNode(pin.mark)));
      face.append(photo);
    } else face.textContent = pin.mark;
    element.append(face);
    element.setAttribute("aria-label", pin.label);
    element.setAttribute("data-comment-pin", pin.id);
    element.addEventListener("pointerdown", (raw) => {
      const event = raw as PointerEvent;
      event.preventDefault();
      event.stopPropagation();
      // Moved past a few px it's dragged; let go where it was pressed, its click opens it as before.
      if (pin.canMove !== true || event.button !== 0) return;
      moving = { id: pin.id, start: { x: event.clientX, y: event.clientY }, pointer: event.pointerId, element, dx: 0, dy: 0, moved: false };
      // On the pin itself, so the drag follows the pointer past the page's edge and a press that doesn't move still
      // ends in the pin's own click (capture on the page would take that click from it).
      element.setPointerCapture(event.pointerId);
    });
    element.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (justMoved) return;
      const box = element.getBoundingClientRect();
      post({ type: "comment-open", id: pin.id, x: box.right, y: box.top });
    });
    return element;
  };

  let drawn: Array<{ readonly pin: PagePin | null; readonly element: HTMLElement }> = [];
  const build = () => {
    for (const each of drawn) each.element.remove();
    drawn = pins.map((pin) => ({ pin, element: pinElement(pin) }));
    if (draft !== null) drawn.push({ pin: null, element: pinElement(null) });
    for (const each of drawn) layer.append(each.element);
    if (mode) document.documentElement.setAttribute("data-originkit-commenting", "");
    else document.documentElement.removeAttribute("data-originkit-commenting");
    place();
  };

  // The open comment's area and the new one's, dashed round what they're about.
  const areas = [document.createElement("div"), document.createElement("div")];
  for (const each of areas) {
    each.style.cssText = `${areaStyle}display:none;will-change:transform;`;
    outlines.append(each);
  }
  const showAreas = () => {
    const openPin = pins.find((each) => each.id === open);
    const shown = [openPin?.area === undefined ? undefined : { section: openPin.section, area: openPin.area }, draft?.area === undefined ? undefined : { section: draft.section, area: draft.area }];
    shown.forEach((each, index) => {
      const element = areas[index]!;
      const rect = each === undefined ? undefined : areaBox(each.section, each.area);
      if (rect === undefined) {
        element.style.display = "none";
        return;
      }
      // The open comment's area comes along while its pin is dragged.
      const by = index === 0 ? shift(open) : { dx: 0, dy: 0 };
      Object.assign(element.style, { display: "block", width: `${rect.width}px`, height: `${rect.height}px`, transform: `translate(${rect.left + by.dx}px, ${rect.top + by.dy}px)` });
    });
  };

  // The elements of the comment being written, else the open one's. One alone has a faint wash; several without an area
  // are numbered in the order picked.
  let outlined: { readonly key: string; readonly boxes: ReadonlyArray<{ readonly box: HTMLElement; readonly pick: PinPick }> } = { key: "", boxes: [] };
  const outline = () => {
    showAreas();
    showCaught();
    const about = draft ?? pins.find((each) => each.id === open);
    const picks = about?.picks ?? [];
    const numbered = picks.length > 1 && about?.area === undefined;
    const key = `${numbered} ${about?.area === undefined} ${picks.map((each) => `${each.section}/${each.path}`).join()}`;
    if (key !== outlined.key) {
      for (const each of outlined.boxes) each.box.remove();
      outlined = {
        key,
        boxes: picks.map((pick, index) => {
          const box = document.createElement("div");
          box.setAttribute("data-comment-about", "");
          box.style.cssText = `${pickStyle}${picks.length === 1 && about?.area === undefined ? "background:rgba(255,255,255,.04);" : ""}`;
          if (numbered) {
            const badge = document.createElement("span");
            badge.textContent = String(index + 1);
            badge.style.cssText = `position:absolute;left:-9px;top:-9px;min-width:18px;height:18px;padding:0 4px;box-sizing:border-box;border-radius:999px;background:${DRAFT};color:#141414;font:600 11px/18px Inter,ui-sans-serif,system-ui,sans-serif;text-align:center;box-shadow:0 0 0 1px rgba(0,0,0,.28);`;
            box.append(badge);
          }
          outlines.append(box);
          return { box, pick };
        }),
      };
    }
    for (const { box, pick } of outlined.boxes) cover(box, find(pick.section, pick.path));
  };

  // An opened comment comes into view: once the page is still (the builder scrolls to its section as well, and a page
  // just opened settles), and for a moment after, unless the person scrolls or presses first.
  let bringing: { readonly until: number; y: number; still: number } | null = null;
  const LETS_GO = ["wheel", "pointerdown", "keydown", "touchstart"] as const;
  const letGo = () => {
    bringing = null;
  };
  for (const type of LETS_GO) window.addEventListener(type, letGo, { capture: true, passive: true });
  /** What the open comment is about, in the viewport now: its area, its first element, else its pin's spot. */
  const openRect = (): { top: number; height: number } | undefined => {
    const pin = pins.find((each) => each.id === open);
    if (pin === undefined) return undefined;
    const area = pin.area === undefined ? undefined : areaBox(pin.section, pin.area);
    if (area !== undefined) return area;
    const first = pin.picks?.[0];
    const box = first === undefined ? undefined : find(first.section, first.path)?.getBoundingClientRect();
    if (box !== undefined && box.height > 0) return box;
    const spot = spotOf(pin, find);
    return spot === undefined ? undefined : { top: spot.y - PIN, height: PIN };
  };
  const bringOpen = () => {
    if (bringing === null) return;
    const now = performance.now();
    if (now > bringing.until) {
      bringing = null;
      return;
    }
    if (Math.abs(window.scrollY - bringing.y) > 1) {
      bringing.y = window.scrollY;
      bringing.still = now;
      return;
    }
    if (now - bringing.still < STILL_MS) return;
    const rect = openRect();
    if (rect === undefined) return;
    const seen = Math.min(rect.top + rect.height, window.innerHeight) - Math.max(rect.top, 0);
    if (seen >= Math.min(rect.height, window.innerHeight / 3) - 1) return;
    bringing.still = now;
    const over = Math.max(window.innerHeight * 0.15, (window.innerHeight - rect.height) / 2);
    window.scrollBy({ top: rect.top - over, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  };

  const place = () => {
    outline();
    for (const { pin, element } of drawn) {
      const at = spotOf(pin ?? draft!, find);
      if (at === undefined) {
        element.style.display = "none";
        continue;
      }
      // A pin being dragged is drawn where the pointer has taken it.
      const by = shift(pin?.id ?? null);
      const spot = { x: at.x + by.dx, y: at.y + by.dy };
      element.style.display = "flex";
      // The pin's tip (its bottom-left corner) on the spot.
      element.style.transform = `translate(${spot.x}px, ${spot.y - PIN}px)`;
      if (pin !== null) element.style.boxShadow = shadowOf(pin, open);
      // The new comment's pin drops in about its own centre (the design's `cm-place`); a placed pin grows from its tip.
      element.style.transformOrigin = pin === null ? "50% 50%" : "0 100%";
    }
    // Where the card goes: the new comment's pin while there's one (id "draft", one started from a menu has no click to
    // say it), else the open pin's.
    const id = draft !== null ? "draft" : open;
    if (id !== null) {
      const pin = draft !== null ? draft : pins.find((each) => each.id === open);
      const at = pin === undefined ? undefined : spotOf(pin, find);
      // The card follows the pin it belongs to while that pin is dragged.
      const by = draft !== null ? { dx: 0, dy: 0 } : shift(open);
      const spot = at === undefined ? undefined : { x: at.x + by.dx, y: at.y + by.dy };
      const key = spot === undefined ? `${id} none` : `${id} ${Math.round(spot.x)},${Math.round(spot.y)}`;
      if (key !== lastSpot) {
        lastSpot = key;
        post({ type: "comment-spot", id, spot: spot === undefined ? null : { x: spot.x + PIN, y: spot.y - PIN } });
      }
    }
  };

  // Each frame while there are pins (or comment mode, whose outline follows its element): sections move with the page's
  // own animations, lazy pictures and edits, which no one event says; the work is a few rects.
  const tick = () => {
    frame = 0;
    if (drawn.length === 0 && !mode) return;
    bringOpen();
    place();
    frame = requestAnimationFrame(tick);
  };
  const run = () => {
    if (frame === 0 && (drawn.length > 0 || mode)) frame = requestAnimationFrame(tick);
  };

  return {
    set(next: { readonly pins: ReadonlyArray<PagePin>; readonly mode: boolean; readonly open: string | null; readonly draft: PinDraft | null }) {
      // The builder has answered the Move (it sends the pins again either way): a dropped pin takes its anchor's spot.
      dropped = null;
      pins = next.pins;
      mode = next.mode;
      if (!mode) caught = [];
      const opened = next.open !== open;
      if (opened) lastSpot = "";
      open = next.open;
      // A new comment out of sight (one started from a menu, on a section further down): its section comes into view.
      const started = draft === null && next.draft !== null ? next.draft : null;
      draft = next.draft;
      if (started?.section != null) {
        const box = sectionBox(started.section);
        if (box !== undefined && (box.bottom < 0 || box.top > window.innerHeight)) {
          document.querySelector(`[data-section-id="${CSS.escape(started.section)}"]`)?.scrollIntoView({ block: "center" });
        }
      }
      if (opened) bringing = open === null ? null : { until: performance.now() + BRING_MS, y: window.scrollY, still: performance.now() };
      build();
      run();
    },
    stop() {
      if (frame !== 0) cancelAnimationFrame(frame);
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointermove", onMove, true);
      document.removeEventListener("pointerout", onOut, true);
      for (const type of LETS_GO) window.removeEventListener(type, letGo, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onCancel, true);
      for (const type of SWALLOWED) window.removeEventListener(type, swallow, true);
      document.documentElement.removeAttribute("data-originkit-commenting");
      document.documentElement.removeAttribute("data-originkit-drawing");
      look.remove();
      layer.remove();
    },
  };
}
