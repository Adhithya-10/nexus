// Editing commands on the canonical document. Every command is a pure function (doc, args) → result, so the editor's
// undo/redo (history.ts) stores document snapshots and every view edits the same model.
//
// Breadboard seating rule: a board part dropped with every lead over a free hole is seated, and one "seat" link per
// lead is written (lead ↔ hole). If any lead misses a hole, or a hole is already used, the part keeps its breadboard
// position but is NOT inserted (no seat links), and the command says why. One lead or wire end per hole.

import { holeAt, holeById, onBoard } from "./board.ts";
import {
  endKey,
  linkTouchesPart,
  nextRef,
  nextRot,
  rotateOffset,
  sameEnd,
  uid,
  type BbPlacement,
  type CircuitDoc,
  type End,
  type JunctionNode,
  type Link,
  type ParamValue,
  type Part,
  type Rot,
  type SchPlacement,
} from "./model.ts";
import { schPinPos } from "./nets.ts";
import { checkParam, defaultParams, specOf } from "./parts.ts";

export type EditResult = { readonly doc: CircuitDoc; readonly ok: boolean; readonly message?: string; readonly id?: string };

const ok = (doc: CircuitDoc, id?: string, message?: string): EditResult => ({ doc, ok: true, id, message });
const fail = (doc: CircuitDoc, message: string): EditResult => ({ doc, ok: false, message });

const ids = (doc: CircuitDoc) => new Set<string>([...doc.parts.map((p) => p.id), ...doc.links.map((l) => l.id), ...doc.nodes.map((n) => n.id)]);

// ---------- Hole occupancy ----------

/** Holes in use, excluding the given link ids. */
export function occupiedHoles(doc: CircuitDoc, exceptLinks: ReadonlySet<string> = new Set()): Map<string, string> {
  const m = new Map<string, string>();
  for (const l of doc.links) {
    if (exceptLinks.has(l.id)) continue;
    for (const e of [l.a, l.b]) if (e.t === "hole") m.set(e.hole, l.id);
  }
  return m;
}

/** Where each lead of a board part would land, given a placement. */
export function leadHoles(kind: string, bb: BbPlacement): Array<{ pin: string; x: number; y: number }> {
  const spec = specOf(kind);
  if (!spec) return [];
  return spec.pins.map((p) => {
    const [dx, dy] = rotateOffset(p.bb[0], p.bb[1], bb.rot);
    return { pin: p.id, x: bb.x + dx, y: bb.y + dy };
  });
}

/** Removes a part's seat links and, if it is a board part over the board, tries to seat it again. */
export function reseat(doc: CircuitDoc, partId: string): EditResult {
  const part = doc.parts.find((p) => p.id === partId);
  if (!part) return fail(doc, "No such part");
  const links = doc.links.filter((l) => !(l.kind === "seat" && linkTouchesPart(l, partId)));
  let next: CircuitDoc = { ...doc, links };
  const spec = specOf(part.kind);
  if (!spec || spec.bb !== "board" || !part.bb) return ok(next, partId);
  const leads = leadHoles(part.kind, part.bb);
  if (!leads.some((l) => onBoard(l.x, l.y))) return ok(next, partId, `${part.ref} is beside the board, not inserted.`);
  const used = occupiedHoles(next);
  const seats: Link[] = [];
  const taken = ids(next);
  for (const l of leads) {
    const hole = holeAt(l.x, l.y, doc.board.splitRails);
    if (!hole || Math.abs(hole.x - l.x) > 1e-6 || Math.abs(hole.y - l.y) > 1e-6)
      return ok(next, partId, `${part.ref} is not inserted: its ${spec.pins.find((p) => p.id === l.pin)?.name ?? l.pin} lead is not over a hole.`);
    if (used.has(hole.id)) return ok(next, partId, `${part.ref} is not inserted: hole ${hole.label} is already used.`);
    const id = uid("s", taken);
    taken.add(id);
    seats.push({ id, kind: "seat", a: { t: "pin", part: partId, pin: l.pin }, b: { t: "hole", hole: hole.id } });
  }
  next = { ...next, links: [...next.links, ...seats] };
  return ok(next, partId);
}

export const isSeated = (doc: CircuitDoc, partId: string) => doc.links.some((l) => l.kind === "seat" && linkTouchesPart(l, partId));

// ---------- Parts ----------

/** First free schematic slot on a coarse grid that does not overlap existing parts. */
export function freeSchSlot(doc: CircuitDoc, kind: string): SchPlacement {
  const spec = specOf(kind);
  const [x0, y0, x1, y1] = spec?.box ?? [-3, -3, 3, 3];
  const boxes = doc.parts.map((p) => {
    const b = specOf(p.kind)?.box ?? [-3, -3, 3, 3];
    return [p.sch.x + Math.min(b[0], -b[3]) - 2, p.sch.y + Math.min(b[1], -b[2]) - 2, p.sch.x + Math.max(b[2], b[3]) + 2, p.sch.y + Math.max(b[3], b[2]) + 2];
  });
  for (let row = 0; row < 40; row++)
    for (let col = 0; col < 8; col++) {
      const x = 8 + col * 14;
      const y = 8 + row * 12;
      const hit = boxes.some(([a, b, c, d]) => x + x1 > a && x + x0 < c && y + y1 > b && y + y0 < d);
      if (!hit) return { x, y, rot: 0 };
    }
  return { x: 8, y: 8, rot: 0 };
}

export type AddPartOptions = {
  readonly sch?: SchPlacement;
  readonly bb?: BbPlacement;
  readonly params?: Readonly<Record<string, ParamValue>>;
  readonly ref?: string;
  readonly id?: string;
};

export function addPart(doc: CircuitDoc, kind: string, o: AddPartOptions = {}): EditResult {
  const spec = specOf(kind);
  if (!spec) return fail(doc, `Unknown part "${kind}"`);
  const id = o.id ?? uid("p", ids(doc));
  const ref = o.ref ?? nextRef(spec.prefix, doc.parts);
  if (doc.parts.some((p) => p.ref === ref)) return fail(doc, `Reference ${ref} is already used`);
  const part: Part = {
    id,
    ref,
    kind,
    params: { ...defaultParams(kind), ...(o.params ?? {}) },
    sch: o.sch ?? freeSchSlot(doc, kind),
    ...(o.bb && spec.bb !== "none" ? { bb: o.bb } : {}),
  };
  const next = { ...doc, parts: [...doc.parts, part] };
  if (part.bb) {
    const r = reseat(next, id);
    return { ...r, id };
  }
  return ok(next, id);
}

const mapPart = (doc: CircuitDoc, id: string, f: (p: Part) => Part): CircuitDoc => ({ ...doc, parts: doc.parts.map((p) => (p.id === id ? f(p) : p)) });

export function moveSch(doc: CircuitDoc, partIds: ReadonlyArray<string>, dx: number, dy: number, nodeIds: ReadonlyArray<string> = []): CircuitDoc {
  if (dx === 0 && dy === 0) return doc;
  const set = new Set(partIds);
  const nset = new Set(nodeIds);
  // Wires whose both ends move with the selection keep their shape: shift their bend points too.
  const moving = (e: End) => (e.t === "pin" && set.has(e.part)) || (e.t === "node" && nset.has(e.node));
  return {
    ...doc,
    parts: doc.parts.map((p) => (set.has(p.id) ? { ...p, sch: { ...p.sch, x: p.sch.x + dx, y: p.sch.y + dy } } : p)),
    nodes: doc.nodes.map((n) => (nset.has(n.id) ? { ...n, x: n.x + dx, y: n.y + dy } : n)),
    links: doc.links.map((l) =>
      l.sch && moving(l.a) && moving(l.b) ? { ...l, sch: { points: l.sch.points.map(([x, y]) => [x + dx, y + dy] as const) } } : l,
    ),
  };
}

export function setSch(doc: CircuitDoc, id: string, sch: SchPlacement): CircuitDoc {
  return mapPart(doc, id, (p) => ({ ...p, sch }));
}

/** Moves a part on the breadboard canvas and re-seats it. */
export function moveBb(doc: CircuitDoc, id: string, bb: BbPlacement): EditResult {
  const part = doc.parts.find((p) => p.id === id);
  if (!part) return fail(doc, "No such part");
  if (specOf(part.kind)?.bb === "none") return fail(doc, `${part.ref} is schematic-only`);
  return reseat(mapPart(doc, id, (p) => ({ ...p, bb })), id);
}

/** Takes a part off the breadboard view: its seats and its breadboard wires go; schematic wiring stays. */
export function removeFromBoard(doc: CircuitDoc, id: string): EditResult {
  const part = doc.parts.find((p) => p.id === id);
  if (!part) return fail(doc, "No such part");
  const links = doc.links.filter((l) => !(linkTouchesPart(l, id) && (l.kind === "seat" || l.a.t === "hole" || l.b.t === "hole" || (l.bb && !l.sch))));
  return ok({ ...doc, parts: doc.parts.map((p) => (p.id === id ? { ...p, bb: undefined } : p)), links }, id, `${part.ref} removed from the breadboard; its schematic connections are kept.`);
}

export function rotate(doc: CircuitDoc, id: string, view: "sch" | "bb"): EditResult {
  const part = doc.parts.find((p) => p.id === id);
  if (!part) return fail(doc, "No such part");
  if (view === "sch") return ok(mapPart(doc, id, (p) => ({ ...p, sch: { ...p.sch, rot: nextRot(p.sch.rot) } })), id);
  if (!part.bb) return fail(doc, `${part.ref} is not on the breadboard`);
  return moveBb(doc, id, { ...part.bb, rot: nextRot(part.bb.rot) });
}

export function flipSch(doc: CircuitDoc, id: string): CircuitDoc {
  return mapPart(doc, id, (p) => ({ ...p, sch: { ...p.sch, flip: !p.sch.flip } }));
}

export function setParam(doc: CircuitDoc, id: string, key: string, value: ParamValue): EditResult {
  const part = doc.parts.find((p) => p.id === id);
  if (!part) return fail(doc, "No such part");
  const ps = specOf(part.kind)?.params.find((p) => p.key === key);
  if (!ps) return fail(doc, `${part.ref} has no parameter "${key}"`);
  const err = checkParam(ps, value);
  if (err) return fail(doc, err);
  return ok(mapPart(doc, id, (p) => ({ ...p, params: { ...p.params, [key]: value } })), id);
}

export function setRef(doc: CircuitDoc, id: string, ref: string): EditResult {
  const r = ref.trim();
  if (!/^[A-Za-z][A-Za-z0-9_]{0,11}$/.test(r)) return fail(doc, "A reference starts with a letter: letters, digits and _ only (max 12)");
  if (doc.parts.some((p) => p.ref === r && p.id !== id)) return fail(doc, `${r} is already used`);
  return ok(mapPart(doc, id, (p) => ({ ...p, ref: r })), id);
}

export type Selection = { readonly parts?: ReadonlyArray<string>; readonly links?: ReadonlyArray<string>; readonly nodes?: ReadonlyArray<string> };

/** Deletes parts (with every link touching them), links and junction nodes; then drops orphaned junctions. */
export function deleteItems(doc: CircuitDoc, sel: Selection): CircuitDoc {
  const parts = new Set(sel.parts ?? []);
  const links = new Set(sel.links ?? []);
  const nodes = new Set(sel.nodes ?? []);
  let next: CircuitDoc = {
    ...doc,
    parts: doc.parts.filter((p) => !parts.has(p.id)),
    links: doc.links.filter(
      (l) =>
        !links.has(l.id) &&
        ![l.a, l.b].some((e) => (e.t === "pin" && parts.has(e.part)) || (e.t === "node" && nodes.has(e.node))),
    ),
    nodes: doc.nodes.filter((n) => !nodes.has(n.id)),
  };
  next = dropOrphanNodes(next);
  return next;
}

/** Junction nodes with no links are removed; a node joining exactly two schematic wires is merged into one wire. */
export function dropOrphanNodes(doc: CircuitDoc): CircuitDoc {
  let d = doc;
  for (let guard = 0; guard < 100; guard++) {
    const count = new Map<string, Link[]>();
    for (const l of d.links) for (const e of [l.a, l.b]) if (e.t === "node") (count.get(e.node) ?? count.set(e.node, []).get(e.node)!).push(l);
    const orphan = d.nodes.find((n) => !count.has(n.id));
    if (orphan) {
      d = { ...d, nodes: d.nodes.filter((n) => n.id !== orphan.id) };
      continue;
    }
    const pass = d.nodes.find((n) => {
      const ls = count.get(n.id)!;
      return ls.length === 2 && ls.every((l) => l.sch && l.kind === "wire") && ls[0].id !== ls[1].id;
    });
    if (!pass) break;
    const [l1, l2] = count.get(pass.id)!;
    const here: End = { t: "node", node: pass.id };
    // Orient l1 as (x → node) and l2 as (node → y).
    const a = sameEnd(l1.b, here) ? l1.a : l1.b;
    const p1 = sameEnd(l1.b, here) ? l1.sch!.points : [...l1.sch!.points].reverse();
    const b = sameEnd(l2.a, here) ? l2.b : l2.a;
    const p2 = sameEnd(l2.a, here) ? l2.sch!.points : [...l2.sch!.points].reverse();
    if (sameEnd(a, b)) break;
    const merged: Link = { id: l1.id, kind: "wire", a, b, sch: { points: [...p1, [pass.x, pass.y], ...p2] } };
    d = { ...d, nodes: d.nodes.filter((n) => n.id !== pass.id), links: [...d.links.filter((l) => l.id !== l1.id && l.id !== l2.id), merged] };
  }
  return d;
}

export function duplicate(doc: CircuitDoc, partIds: ReadonlyArray<string>): { doc: CircuitDoc; ids: string[] } {
  let d = doc;
  const out: string[] = [];
  const map = new Map<string, string>();
  for (const id of partIds) {
    const p = d.parts.find((x) => x.id === id);
    const spec = p && specOf(p.kind);
    if (!p || !spec) continue;
    const r = addPart(d, p.kind, {
      params: p.params,
      sch: { ...p.sch, x: p.sch.x + 4, y: p.sch.y + 4 },
      bb: p.bb ? { ...p.bb, y: p.bb.y + (spec.bb === "board" ? 0 : 3), x: p.bb.x + (spec.bb === "board" ? 6 : 0) } : undefined,
    });
    if (r.ok && r.id) {
      d = r.doc;
      out.push(r.id);
      map.set(id, r.id);
    }
  }
  // Schematic wires between duplicated parts come along.
  const taken = ids(d);
  const extra: Link[] = [];
  for (const l of doc.links) {
    if (!l.sch || l.a.t !== "pin" || l.b.t !== "pin") continue;
    const a = map.get(l.a.part);
    const b = map.get(l.b.part);
    if (!a || !b) continue;
    const id = uid("w", taken);
    taken.add(id);
    extra.push({ ...l, id, a: { ...l.a, part: a }, b: { ...l.b, part: b }, sch: { points: l.sch.points.map(([x, y]) => [x + 4, y + 4] as const) } });
  }
  return { doc: { ...d, links: [...d.links, ...extra] }, ids: out };
}

// ---------- Wires ----------

export type WireGeometry = { readonly sch?: { readonly points: ReadonlyArray<readonly [number, number]> }; readonly bb?: { readonly colour: string; readonly points?: ReadonlyArray<readonly [number, number]> } };

export function addWire(doc: CircuitDoc, a: End, b: End, geom: WireGeometry = {}): EditResult {
  if (sameEnd(a, b)) return fail(doc, "A wire needs two different ends");
  for (const e of [a, b]) {
    if (e.t === "pin") {
      const p = doc.parts.find((x) => x.id === e.part);
      if (!p || !specOf(p.kind)?.pins.some((q) => q.id === e.pin)) return fail(doc, "Unknown terminal");
    } else if (e.t === "hole") {
      if (!holeById(e.hole)) return fail(doc, `No hole ${e.hole}`);
      if (occupiedHoles(doc).has(e.hole)) return fail(doc, `Hole ${e.hole} is already used: one lead or wire per hole`);
    } else if (!doc.nodes.some((n) => n.id === e.node)) return fail(doc, "Unknown junction");
  }
  const dup = doc.links.find((l) => (sameEnd(l.a, a) && sameEnd(l.b, b)) || (sameEnd(l.a, b) && sameEnd(l.b, a)));
  if (dup && ((geom.sch && dup.sch) || (geom.bb && dup.bb))) return fail(doc, "Those two points are already wired");
  const id = uid("w", ids(doc));
  const link: Link = { id, kind: "wire", a, b, ...(geom.sch ? { sch: geom.sch } : {}), ...(geom.bb ? { bb: geom.bb } : {}) };
  return ok({ ...doc, links: [...doc.links, link] }, id);
}

export function setWireColour(doc: CircuitDoc, id: string, colour: string): CircuitDoc {
  return { ...doc, links: doc.links.map((l) => (l.id === id && l.bb ? { ...l, bb: { ...l.bb, colour } } : l)) };
}

export function addNode(doc: CircuitDoc, x: number, y: number): EditResult {
  const id = uid("j", ids(doc));
  const node: JunctionNode = { id, x, y };
  return ok({ ...doc, nodes: [...doc.nodes, node] }, id);
}

/** Positions of a schematic end in grid units. */
export function schEndPos(doc: CircuitDoc, e: End): [number, number] | null {
  if (e.t === "pin") {
    const p = doc.parts.find((x) => x.id === e.part);
    return p ? schPinPos(p, e.pin) : null;
  }
  if (e.t === "node") {
    const n = doc.nodes.find((x) => x.id === e.node);
    return n ? [n.x, n.y] : null;
  }
  return null;
}

/**
 * The drawn orthogonal polyline of a schematic wire: start, bend points, end, with an L corner (horizontal first)
 * inserted wherever two consecutive points are not aligned.
 */
export function schWirePath(doc: CircuitDoc, l: Link): Array<[number, number]> | null {
  if (!l.sch) return null;
  const a = schEndPos(doc, l.a);
  const b = schEndPos(doc, l.b);
  if (!a || !b) return null;
  return orthogonal([a, ...l.sch.points.map((p) => [p[0], p[1]] as [number, number]), b]);
}

export function orthogonal(pts: Array<[number, number]>): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (const p of pts) {
    const prev = out[out.length - 1];
    if (prev && prev[0] !== p[0] && prev[1] !== p[1]) out.push([p[0], prev[1]]);
    if (!prev || prev[0] !== p[0] || prev[1] !== p[1]) out.push([p[0], p[1]]);
  }
  // Drop collinear middle points.
  return out.filter((p, i) => {
    if (i === 0 || i === out.length - 1) return true;
    const a = out[i - 1];
    const c = out[i + 1];
    return !((a[0] === p[0] && p[0] === c[0]) || (a[1] === p[1] && p[1] === c[1]));
  });
}

/** Is point (x, y) on the polyline? Returns the segment index or -1. */
export function onPath(path: ReadonlyArray<readonly [number, number]>, x: number, y: number, tol = 1e-9): number {
  for (let i = 0; i + 1 < path.length; i++) {
    const [ax, ay] = path[i];
    const [bx, by] = path[i + 1];
    if (Math.abs(ax - bx) < tol && Math.abs(x - ax) < tol && y >= Math.min(ay, by) - tol && y <= Math.max(ay, by) + tol) return i;
    if (Math.abs(ay - by) < tol && Math.abs(y - ay) < tol && x >= Math.min(ax, bx) - tol && x <= Math.max(ax, bx) + tol) return i;
  }
  return -1;
}

/**
 * Taps a schematic wire at a grid point: a junction node is created there and the wire is split into two wires that
 * meet at it. Returns the node id. This is the only way a wire joins the middle of another: crossings never connect.
 */
export function tapWire(doc: CircuitDoc, linkId: string, x: number, y: number): EditResult {
  const l = doc.links.find((k) => k.id === linkId);
  if (!l || !l.sch) return fail(doc, "Not a schematic wire");
  const path = schWirePath(doc, l);
  if (!path) return fail(doc, "Wire has a missing end");
  const seg = onPath(path, x, y);
  if (seg < 0) return fail(doc, "That point is not on the wire");
  // If the point is an existing end, tapping is not needed.
  const a = schEndPos(doc, l.a)!;
  const b = schEndPos(doc, l.b)!;
  if ((a[0] === x && a[1] === y) || (b[0] === x && b[1] === y)) return fail(doc, "That point is already an end of the wire");
  const nr = addNode(doc, x, y);
  const node = nr.id!;
  const inner = path.slice(1, -1);
  const before = inner.slice(0, seg);
  const after = inner.slice(seg);
  const taken = ids(nr.doc);
  const id2 = uid("w", taken);
  const l1: Link = { ...l, b: { t: "node", node }, sch: { points: before } };
  const l2: Link = { id: id2, kind: "wire", a: { t: "node", node }, b: l.b, sch: { points: after } };
  return ok({ ...nr.doc, links: [...nr.doc.links.filter((k) => k.id !== l.id), l1, l2] }, node);
}

export function deleteLink(doc: CircuitDoc, id: string): CircuitDoc {
  return deleteItems(doc, { links: [id] });
}

export function setBoard(doc: CircuitDoc, splitRails: boolean): CircuitDoc {
  return { ...doc, board: { ...doc.board, splitRails } };
}

/** Bounding box of the schematic in grid units (parts, nodes, wire points). */
export function schBounds(doc: CircuitDoc): [number, number, number, number] | null {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  const add = (x: number, y: number) => {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  };
  for (const p of doc.parts) {
    const b = specOf(p.kind)?.box ?? [-3, -3, 3, 3];
    for (const [cx, cy] of [
      [b[0], b[1]],
      [b[2], b[3]],
      [b[0], b[3]],
      [b[2], b[1]],
    ]) {
      const [dx, dy] = rotateOffset(cx, cy, p.sch.rot as Rot, p.sch.flip);
      add(p.sch.x + dx, p.sch.y + dy);
    }
  }
  for (const n of doc.nodes) add(n.x, n.y);
  for (const l of doc.links) for (const [x, y] of l.sch?.points ?? []) add(x, y);
  return Number.isFinite(x0) ? [x0, y0, x1, y1] : null;
}

export { endKey };
