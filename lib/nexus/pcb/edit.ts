// Pure editing commands for the PCB. Each returns { ok, doc, message?, ids? } and never mutates its input; when a
// command fails, doc is the input unchanged. Undo/redo: wrap documents in circuit/history.ts's History<PcbDoc>.
//
// Traces are straight segments restricted to horizontal, vertical and 45° directions (route45 makes a two-segment
// path with one 45° bend between any two points).

import { nextRot, type Rot } from "../circuit/model.ts";
import { footprintById } from "./footprints.ts";
import { polygonArea, polygonIsSimple } from "./geometry.ts";
import { netAt } from "./connectivity.ts";
import { ROTATIONS, outlinePolygon, type CopperLayer, type Outline, type PcbDoc, type PcbFootprint, type PcbRules, type PcbTrace, type PcbVia, type Vec } from "./model.ts";

export { historyOf, push, replace, undo, redo, canUndo, canRedo, type History } from "../circuit/history.ts";

export type PcbEditResult = { readonly ok: boolean; readonly doc: PcbDoc; readonly message?: string; readonly ids?: ReadonlyArray<string> };

const fail = (doc: PcbDoc, message: string): PcbEditResult => ({ ok: false, doc, message });
const done = (doc: PcbDoc, ids?: string[], message?: string): PcbEditResult => ({ ok: true, doc, ids, message });
const fin = (...xs: unknown[]) => xs.every((x) => typeof x === "number" && Number.isFinite(x));

function allIds(doc: PcbDoc): Set<string> {
  return new Set([...doc.footprints.map((f) => f.id), ...doc.traces.map((t) => t.id), ...doc.vias.map((v) => v.id), ...doc.holes.map((h) => h.id), ...doc.silk.map((s) => s.id)]);
}

/** The next free id with a prefix: t1, t2… (deterministic, so examples and tests are reproducible). */
export function nextId(doc: PcbDoc, prefix: string, taken: Set<string> = allIds(doc)): string {
  for (let i = 1; ; i++) {
    const id = `${prefix}${i}`;
    if (!taken.has(id)) {
      taken.add(id);
      return id;
    }
  }
}

// ---------- 45° routing ----------

const q = (v: number) => Math.round(v * 1e6) / 1e6;

/** Is a segment horizontal, vertical or at 45°? */
export function isOctilinear(a: Vec, b: Vec, tol = 1e-6): boolean {
  const dx = Math.abs(b[0] - a[0]);
  const dy = Math.abs(b[1] - a[1]);
  return dx <= tol || dy <= tol || Math.abs(dx - dy) <= tol;
}

/**
 * One or two segments from a to b using only 0°/45°/90° directions. `diagonalFirst` puts the 45° leg at the start;
 * by default the straight leg comes first.
 */
export function route45(a: Vec, b: Vec, diagonalFirst = false): Array<[Vec, Vec]> {
  if (isOctilinear(a, b)) return [[a, b]];
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  const d = Math.min(ax, ay);
  const sx = Math.sign(dx);
  const sy = Math.sign(dy);
  const straight: Vec = ax > ay ? [sx * (ax - d), 0] : [0, sy * (ay - d)];
  const mid: Vec = diagonalFirst ? [q(a[0] + sx * d), q(a[1] + sy * d)] : [q(a[0] + straight[0]), q(a[1] + straight[1])];
  return [
    [a, mid],
    [mid, b],
  ];
}

// ---------- Footprints ----------

export function placeFootprint(doc: PcbDoc, f: Omit<PcbFootprint, "id" | "side"> & { readonly id?: string }): PcbEditResult {
  if (!footprintById(f.footprint)) return fail(doc, `Unknown footprint "${f.footprint}"`);
  if (!fin(f.x, f.y)) return fail(doc, "Position must be finite numbers (mm)");
  if (!ROTATIONS.includes(f.rot)) return fail(doc, "Rotation must be 0, 90, 180 or 270°");
  if (doc.footprints.some((x) => x.partId === f.partId)) return fail(doc, `Part ${f.ref} already has a footprint on the board`);
  const id = f.id ?? nextId(doc, "fp");
  if (allIds(doc).has(id)) return fail(doc, `Id "${id}" is already used`);
  return done({ ...doc, footprints: [...doc.footprints, { ...f, id, side: "top" }] }, [id]);
}

const mapFp = (doc: PcbDoc, id: string, f: (x: PcbFootprint) => PcbFootprint): PcbDoc => ({ ...doc, footprints: doc.footprints.map((x) => (x.id === id ? f(x) : x)) });

/** Moves a footprint's origin to (x, y) mm. Its traces are not dragged along: they stay and DRC shows what broke. */
export function moveFootprint(doc: PcbDoc, id: string, x: number, y: number): PcbEditResult {
  if (!doc.footprints.some((f) => f.id === id)) return fail(doc, `No footprint "${id}"`);
  if (!fin(x, y)) return fail(doc, "Position must be finite numbers (mm)");
  return done(mapFp(doc, id, (f) => ({ ...f, x, y })), [id]);
}

/** Sets the rotation, or turns 90° clockwise when rot is omitted. */
export function rotateFootprint(doc: PcbDoc, id: string, rot?: Rot): PcbEditResult {
  const f = doc.footprints.find((x) => x.id === id);
  if (!f) return fail(doc, `No footprint "${id}"`);
  const r = rot ?? nextRot(f.rot);
  if (!ROTATIONS.includes(r)) return fail(doc, "Rotation must be 0, 90, 180 or 270°");
  return done(mapFp(doc, id, (x) => ({ ...x, rot: r })), [id]);
}

// ---------- Outline ----------

export function setOutline(doc: PcbDoc, outline: Outline): PcbEditResult {
  if (outline.kind === "rect") {
    if (!fin(outline.x, outline.y, outline.w, outline.h) || outline.w <= 0 || outline.h <= 0) return fail(doc, "The board needs a positive width and height (mm)");
  } else {
    if (outline.points.length < 3 || !outline.points.every((p) => fin(p[0], p[1]))) return fail(doc, "A board outline needs at least three points");
    if (!polygonIsSimple(outline.points)) return fail(doc, "The outline crosses itself");
    if (Math.abs(polygonArea(outlinePolygon(outline))) < 1e-9) return fail(doc, "The outline has no area");
  }
  return done({ ...doc, outline });
}

// ---------- Traces ----------

export type TraceInput = {
  readonly layer: CopperLayer;
  readonly from: Vec;
  readonly to: Vec;
  /** Taken from the copper under `from` (then `to`) when omitted. */
  readonly net?: string;
  readonly width?: number;
  readonly diagonalFirst?: boolean;
};

/** Adds a trace from a point to a point as one or two 45°-legal segments (route45). */
export function addTrace(doc: PcbDoc, t: TraceInput): PcbEditResult {
  return addTracePath(doc, { layer: t.layer, net: t.net, width: t.width, points: route45(t.from, t.to, t.diagonalFirst).reduce<Vec[]>((pts, [a, b], i) => (i === 0 ? [a, b] : [...pts, b]), []) });
}

/** Adds a polyline of segments; every segment must be horizontal, vertical or 45°. */
export function addTracePath(doc: PcbDoc, t: { readonly layer: CopperLayer; readonly points: ReadonlyArray<Vec>; readonly net?: string; readonly width?: number }): PcbEditResult {
  if (t.layer !== "F.Cu" && t.layer !== "B.Cu") return fail(doc, "Traces go on F.Cu or B.Cu");
  if (t.points.length < 2 || !t.points.every((p) => fin(p[0], p[1]))) return fail(doc, "A trace needs two or more finite points");
  const width = t.width ?? doc.rules.defaults.trackWidth;
  if (!fin(width) || width <= 0) return fail(doc, "Trace width must be positive (mm)");
  const net = t.net ?? netAt(doc, t.layer, t.points[0]) ?? netAt(doc, t.layer, t.points[t.points.length - 1]);
  if (!net) return fail(doc, "Start or end the trace on a pad, trace or via so it knows its net (or give the net)");
  if (!doc.nets.some((n) => n.name === net)) return fail(doc, `Net "${net}" is not on this board`);
  const taken = allIds(doc);
  const add: PcbTrace[] = [];
  for (let i = 0; i + 1 < t.points.length; i++) {
    const a = t.points[i];
    const b = t.points[i + 1];
    if (a[0] === b[0] && a[1] === b[1]) continue;
    if (!isOctilinear(a, b)) return fail(doc, `Segment ${i + 1} is not horizontal, vertical or 45°; use route45 to add a bend`);
    add.push({ id: nextId(doc, "t", taken), net, layer: t.layer, width, a: [a[0], a[1]], b: [b[0], b[1]] });
  }
  if (!add.length) return fail(doc, "The trace has zero length");
  return done({ ...doc, traces: [...doc.traces, ...add] }, add.map((x) => x.id));
}

export function setTraceWidth(doc: PcbDoc, ids: ReadonlyArray<string>, width: number): PcbEditResult {
  if (!fin(width) || width <= 0) return fail(doc, "Trace width must be positive (mm)");
  const set = new Set(ids);
  if (!doc.traces.some((t) => set.has(t.id))) return fail(doc, "No such trace");
  return done({ ...doc, traces: doc.traces.map((t) => (set.has(t.id) ? { ...t, width } : t)) }, [...set]);
}

/** Clears the `invalid` mark sync put on traces/vias after the user has reviewed them. */
export function acceptCopper(doc: PcbDoc, ids: ReadonlyArray<string>): PcbEditResult {
  const set = new Set(ids);
  const strip = <T extends { id: string; invalid?: string }>(x: T): T => {
    if (!set.has(x.id) || x.invalid === undefined) return x;
    const { invalid: _i, ...rest } = x;
    return rest as T;
  };
  return done({ ...doc, traces: doc.traces.map(strip), vias: doc.vias.map(strip) }, [...set]);
}

// ---------- Vias and holes ----------

export function addVia(doc: PcbDoc, v: { readonly x: number; readonly y: number; readonly net?: string; readonly diameter?: number; readonly drill?: number }): PcbEditResult {
  if (!fin(v.x, v.y)) return fail(doc, "Position must be finite numbers (mm)");
  const diameter = v.diameter ?? doc.rules.defaults.viaDiameter;
  const drill = v.drill ?? doc.rules.defaults.viaDrill;
  if (!fin(diameter, drill) || diameter <= 0 || drill <= 0 || drill >= diameter) return fail(doc, "A via needs a drill smaller than its diameter");
  const net = v.net ?? netAt(doc, "F.Cu", [v.x, v.y]) ?? netAt(doc, "B.Cu", [v.x, v.y]);
  if (!net) return fail(doc, "Place the via on a trace or give its net");
  if (!doc.nets.some((n) => n.name === net)) return fail(doc, `Net "${net}" is not on this board`);
  const via: PcbVia = { id: nextId(doc, "v"), net, x: v.x, y: v.y, diameter, drill };
  return done({ ...doc, vias: [...doc.vias, via] }, [via.id]);
}

export function addHole(doc: PcbDoc, h: { readonly x: number; readonly y: number; readonly drill: number }): PcbEditResult {
  if (!fin(h.x, h.y, h.drill) || h.drill <= 0) return fail(doc, "A mounting hole needs a position and a positive drill (mm)");
  const id = nextId(doc, "h");
  return done({ ...doc, holes: [...doc.holes, { id, x: h.x, y: h.y, drill: h.drill }] }, [id]);
}

// ---------- Delete ----------

/** Deletes traces, vias, holes and silkscreen items. Footprints follow the circuit: remove the part there instead. */
export function deleteItems(doc: PcbDoc, ids: ReadonlyArray<string>): PcbEditResult {
  const set = new Set(ids);
  if (doc.footprints.some((f) => set.has(f.id))) return fail(doc, "Footprints come from the circuit: delete the part in the circuit, then sync");
  const next = {
    ...doc,
    traces: doc.traces.filter((t) => !set.has(t.id)),
    vias: doc.vias.filter((v) => !set.has(v.id)),
    holes: doc.holes.filter((h) => !set.has(h.id)),
    silk: doc.silk.filter((s) => !set.has(s.id)),
  };
  const n = doc.traces.length + doc.vias.length + doc.holes.length + doc.silk.length - (next.traces.length + next.vias.length + next.holes.length + next.silk.length);
  if (!n) return fail(doc, "Nothing to delete");
  return done(next, [...set]);
}

// ---------- Rules ----------

export function setRules(doc: PcbDoc, patch: Partial<Omit<PcbRules, "defaults">> & { readonly defaults?: Partial<PcbRules["defaults"]> }): PcbEditResult {
  const rules: PcbRules = { ...doc.rules, ...patch, defaults: { ...doc.rules.defaults, ...(patch.defaults ?? {}) } };
  const vals = [rules.clearance, rules.minTrackWidth, rules.minViaDiameter, rules.minDrill, rules.minAnnularRing, rules.edgeClearance, rules.defaults.trackWidth, rules.defaults.viaDiameter, rules.defaults.viaDrill];
  if (!vals.every((v) => fin(v) && v > 0)) return fail(doc, "Every rule must be a positive number (mm)");
  if (rules.defaults.viaDrill >= rules.defaults.viaDiameter) return fail(doc, "The default via drill must be smaller than the via diameter");
  return done({ ...doc, rules });
}
