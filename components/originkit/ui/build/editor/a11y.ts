// Keyboard and screen-reader access for the two canvases. Each part and wire is a focusable role="button" with an
// accessible name; keys on a focused item act on that item (or on the whole selection when the item is part of it)
// through the same pure commands as the pointer, handed to `commit` so every key is one undo step.
//
//   Enter / Space   select the item (Shift adds or removes it); Space on a selected switch toggles it
//   Arrow keys      move one grid step (schematic) or one hole (breadboard); Shift moves five
//   R               rotate 90°
//   Delete / ⌫      delete
//
// Keys the item handles are stopped here, so the editor's window-level shortcuts never run twice. Everything else
// (Escape, ⌘Z, ⌘D, F, +/−, 1–6, ?) bubbles to the editor as before.

import type { KeyboardEvent as ReactKeyboardEvent } from "react";

import { deleteItems, moveBb, moveSch, rotate, setParam } from "@/lib/nexus/circuit/edit";
import type { CircuitDoc, End } from "@/lib/nexus/circuit/model";
import type { Netlist } from "@/lib/nexus/circuit/nets";
import { paramOf, specOf } from "@/lib/nexus/circuit/parts";
import { accessibleName } from "./bb-geometry";
import { EMPTY_SEL, type Selection } from "./types";

/** Focus ring colour (the cyan accent). */
export const FOCUS_RING = "#22d3ee";
/** Grid steps (schematic) or holes (breadboard) moved by Shift + arrow. */
export const BIG_STEP = 5;

/** "R1 resistor 1kΩ" — the same name the breadboard gives a part. */
export const partLabel = accessibleName;

function endLabel(doc: CircuitDoc, e: End): string {
  if (e.t === "pin") {
    const p = doc.parts.find((x) => x.id === e.part);
    if (!p) return "a missing pin";
    const pin = specOf(p.kind)?.pins.find((x) => x.id === e.pin);
    return `${p.ref} ${pin?.name ?? e.pin}`;
  }
  if (e.t === "hole") return `hole ${e.hole}`;
  return "a junction";
}

/** "Wire from R1 1 to D1 anode, net N2" (schematic) or "Jumper from hole a12 to hole f12, net VCC" (breadboard). */
export function wireLabel(doc: CircuitDoc, netlist: Netlist, l: { readonly a: End; readonly b: End }, noun = "Wire"): string {
  const pinOf = [l.a, l.b].find((e) => e.t === "pin");
  const net = pinOf && pinOf.t === "pin" ? netlist.ofPin.get(`p:${pinOf.part}.${pinOf.pin}`) : undefined;
  const netText = net ? `, net ${net.ground ? "ground" : net.name}` : "";
  return `${noun} from ${endLabel(doc, l.a)} to ${endLabel(doc, l.b)}${netText}`;
}

/** The id to focus after `id` is removed from the ordered list `ids` (the next one, else the previous one). */
export function neighbour(ids: ReadonlyArray<string>, id: string, removed: ReadonlySet<string>): string | null {
  const i = ids.indexOf(id);
  if (i < 0) return null;
  for (let j = i + 1; j < ids.length; j++) if (!removed.has(ids[j])) return ids[j];
  for (let j = i - 1; j >= 0; j--) if (!removed.has(ids[j])) return ids[j];
  return null;
}

export type ItemContext = {
  readonly view: "sch" | "bb";
  readonly doc: CircuitDoc;
  readonly selection: Selection;
  commit(next: CircuitDoc, message?: string): void;
  select(sel: Selection): void;
  notify(message: string, tone?: "info" | "warn" | "error"): void;
};

/** What a handled key did: `deleted` lists the removed item ids so the view can move focus to a neighbour. */
export type ItemKeyResult = { readonly handled: boolean; readonly deleted?: Selection };

const NOT_HANDLED: ItemKeyResult = { handled: false };

function arrow(key: string): [number, number] | null {
  switch (key) {
    case "ArrowLeft":
      return [-1, 0];
    case "ArrowRight":
      return [1, 0];
    case "ArrowUp":
      return [0, -1];
    case "ArrowDown":
      return [0, 1];
  }
  return null;
}

const toggleIn = (list: ReadonlyArray<string>, id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

function done(e: ReactKeyboardEvent, r: ItemKeyResult = { handled: true }): ItemKeyResult {
  e.preventDefault();
  e.stopPropagation();
  return r;
}

/** Keys on a focused part. Returns handled: false for keys left to the editor's own shortcuts. */
export function partKey(e: ReactKeyboardEvent, id: string, c: ItemContext): ItemKeyResult {
  if (e.metaKey || e.ctrlKey || e.altKey) return NOT_HANDLED;
  const sel = c.selection;
  const inSel = sel.parts.includes(id);
  // The focused part, or the whole selection when the part belongs to it (as the pointer would move it).
  const target: Selection = inSel ? sel : { ...EMPTY_SEL, parts: [id] };
  const part = c.doc.parts.find((p) => p.id === id);
  if (!part) return NOT_HANDLED;

  if (e.key === "Enter" || e.key === " ") {
    if (e.key === " " && inSel && part.kind === "switch" && !e.shiftKey) {
      const closed = paramOf(part, "closed") !== true;
      const r = setParam(c.doc, id, "closed", closed);
      if (r.ok) c.commit(r.doc, `${part.ref} ${closed ? "closed" : "opened"}.`);
      return done(e);
    }
    if (e.repeat) return done(e);
    c.select(e.shiftKey ? { ...sel, parts: toggleIn(sel.parts, id) } : { ...EMPTY_SEL, parts: [id] });
    return done(e);
  }

  const dir = arrow(e.key);
  if (dir) {
    const step = e.shiftKey ? BIG_STEP : 1;
    const [dx, dy] = [dir[0] * step, dir[1] * step];
    if (!inSel) c.select(target);
    if (c.view === "sch") {
      c.commit(moveSch(c.doc, target.parts, dx, dy, target.nodes));
      return done(e);
    }
    let d = c.doc;
    let msg: string | undefined;
    for (const pid of target.parts) {
      const p = d.parts.find((x) => x.id === pid);
      if (!p?.bb) continue;
      const r = moveBb(d, pid, { ...p.bb, x: p.bb.x + dx, y: p.bb.y + dy });
      if (r.ok) d = r.doc;
      msg = r.message ?? msg;
    }
    if (d !== c.doc) c.commit(d, msg);
    else if (msg) c.notify(msg, "warn");
    return done(e);
  }

  if (e.key === "r" || e.key === "R") {
    if (!inSel) c.select(target);
    let d = c.doc;
    let msg: string | undefined;
    for (const pid of target.parts) {
      const r = rotate(d, pid, c.view);
      if (r.ok) d = r.doc;
      msg = r.message ?? msg;
    }
    if (d !== c.doc) c.commit(d, msg);
    else if (msg) c.notify(msg, "warn");
    return done(e);
  }

  if (e.key === "Delete" || e.key === "Backspace") {
    c.commit(deleteItems(c.doc, target));
    c.select(EMPTY_SEL);
    return done(e, { handled: true, deleted: target });
  }
  return NOT_HANDLED;
}

/** Keys on a focused wire (schematic wire or breadboard jumper): select, delete; moving and rotating need a part. */
export function wireKey(e: ReactKeyboardEvent, id: string, c: ItemContext): ItemKeyResult {
  if (e.metaKey || e.ctrlKey || e.altKey) return NOT_HANDLED;
  const sel = c.selection;
  const inSel = sel.links.includes(id);
  if (e.key === "Enter" || e.key === " ") {
    if (!e.repeat) c.select(e.shiftKey ? { ...sel, links: toggleIn(sel.links, id) } : { ...EMPTY_SEL, links: [id] });
    return done(e);
  }
  if (e.key === "Delete" || e.key === "Backspace") {
    const target: Selection = inSel ? sel : { ...EMPTY_SEL, links: [id] };
    c.commit(deleteItems(c.doc, target));
    c.select(EMPTY_SEL);
    return done(e, { handled: true, deleted: target });
  }
  // Arrows and R on a wire that is not selected would move or rotate some other selection: swallow them.
  if (!inSel && (arrow(e.key) || e.key === "r" || e.key === "R")) return done(e);
  return NOT_HANDLED;
}
