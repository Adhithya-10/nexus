// Schematic geometry for the Digital Logic lab: where each element's pins sit (on a 10-unit grid), its body box,
// wire polylines (hand-routed `via` corners or a simple orthogonal route) and junction dots. Pure functions.

import { gateInputs, pinKey, pinsOf, type LogicDoc, type LogicElement, type LogicPoint, type LogicWire } from "@/lib/nexus/digital/model";

export type Pt = { x: number; y: number };
export type PinGeo = { readonly pin: string; readonly dir: "in" | "out"; /** wire end */ readonly at: Pt; /** where the stub meets the body */ readonly body: Pt };
export type ElGeo = { readonly el: LogicElement; readonly pins: ReadonlyArray<PinGeo>; /** body box, absolute */ readonly box: { x: number; y: number; w: number; h: number } };

/** Width of a multi-input gate body; inverting gates add a bubble to the right of it. */
export const GATE_W = 56;
export const gateH = (n: number) => Math.max(40, n * 20);
const INVERTING = new Set(["nand", "nor", "xnor", "not"]);
export const isInverting = (kind: string) => INVERTING.has(kind);

/** x of an OR body's concave back edge at height y (quadratic with control point at 0.3·w). */
export const orBackX = (y: number, h: number, w = GATE_W) => 2 * (y / h) * (1 - y / h) * 0.3 * w;

export function elementGeo(el: LogicElement): ElGeo {
  const { x, y } = el.pos;
  const P = (pin: string, dir: "in" | "out", ax: number, ay: number, bx: number, by: number): PinGeo => ({ pin, dir, at: { x: x + ax, y: y + ay }, body: { x: x + bx, y: y + by } });
  const box = (w: number, h: number) => ({ x, y, w, h });
  switch (el.kind) {
    case "input":
    case "clock":
      return { el, pins: [P("Y", "out", 60, 10, 40, 10)], box: box(40, 20) };
    case "const0":
    case "const1":
      return { el, pins: [P("Y", "out", 40, 10, 20, 10)], box: box(20, 20) };
    case "output":
      return { el, pins: [P("A", "in", -20, 10, 0, 10)], box: box(20, 20) };
    case "not":
      return { el, pins: [P("A", "in", -20, 20, 0, 20), P("Y", "out", 60, 20, 40, 20)], box: box(40, 40) };
    case "buffer":
      return { el, pins: [P("A", "in", -20, 20, 0, 20), P("Y", "out", 60, 20, 40, 20)], box: box(40, 40) };
    case "dff": {
      const pins: PinGeo[] = [P("D", "in", -20, 20, 0, 20), P("CLK", "in", -20, 60, 0, 60)];
      if (el.params?.clr) pins.push(P("CLR", "in", 30, 100, 30, 80));
      if (el.params?.pre) pins.push(P("PRE", "in", 30, -20, 30, 0));
      pins.push(P("Q", "out", 80, 20, 60, 20), P("QN", "out", 80, 60, 60, 60));
      return { el, pins, box: box(60, 80) };
    }
    case "and":
    case "or":
    case "nand":
    case "nor":
    case "xor":
    case "xnor": {
      const n = Number.isNaN(gateInputs(el)) ? 2 : gateInputs(el);
      const h = gateH(n);
      const orLike = el.kind === "or" || el.kind === "nor" || el.kind === "xor" || el.kind === "xnor";
      const xorLike = el.kind === "xor" || el.kind === "xnor";
      const names = ["A", "B", "C", "D"];
      const pins: PinGeo[] = [];
      for (let i = 0; i < n; i++) {
        const py = h / 2 + (i - (n - 1) / 2) * 20;
        const bx = orLike ? orBackX(py, h) - (xorLike ? 7 : 0) : 0;
        pins.push(P(names[i], "in", -20, py, bx, py));
      }
      pins.push(P("Y", "out", GATE_W + 24, h / 2, isInverting(el.kind) ? GATE_W + 8 : GATE_W, h / 2));
      return { el, pins, box: box(GATE_W, h) };
    }
    default:
      return { el, pins: pinsOf(el).map((p, i) => P(p.id, p.dir, p.dir === "in" ? -20 : 60, 10 + i * 20, p.dir === "in" ? 0 : 40, 10 + i * 20)), box: box(40, Math.max(20, pinsOf(el).length * 20)) };
  }
}

export type DocGeo = {
  readonly els: ReadonlyMap<string, ElGeo>;
  readonly pinAt: ReadonlyMap<string, PinGeo>;
  readonly viewBox: { x: number; y: number; w: number; h: number };
};

export function docGeo(doc: LogicDoc): DocGeo {
  const els = new Map<string, ElGeo>();
  const pinAt = new Map<string, PinGeo>();
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  const grow = (p: Pt) => {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  };
  for (const el of doc.elements) {
    const g = elementGeo(el);
    els.set(el.id, g);
    for (const p of g.pins) pinAt.set(pinKey({ el: el.id, pin: p.pin }), p);
    grow({ x: g.box.x - 44, y: g.box.y - 18 }); // room for refs drawn to the left / above
    grow({ x: g.box.x + g.box.w + 50, y: g.box.y + g.box.h + 14 });
    for (const p of g.pins) grow(p.at);
  }
  for (const w of doc.wires) for (const v of w.via ?? []) grow(v);
  if (!Number.isFinite(x0)) return { els, pinAt, viewBox: { x: 0, y: 0, w: 400, h: 200 } };
  const pad = 10;
  return { els, pinAt, viewBox: { x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad } };
}

const r10 = (v: number) => Math.round(v / 10) * 10;

/** A wire's polyline: pin a, its corner points, pin b; an orthogonal route through the mid x when it has none. */
export function wirePoints(w: LogicWire, geo: DocGeo): Pt[] | null {
  const a = geo.pinAt.get(pinKey(w.a));
  const b = geo.pinAt.get(pinKey(w.b));
  if (!a || !b) return null;
  if (w.via?.length) return [a.at, ...w.via.map((v: LogicPoint) => ({ x: v.x, y: v.y })), b.at];
  if (a.at.y === b.at.y || a.at.x === b.at.x) return [a.at, b.at];
  const mx = r10((a.at.x + b.at.x) / 2);
  return [a.at, { x: mx, y: a.at.y }, { x: mx, y: b.at.y }, b.at];
}

const onSeg = (p: Pt, a: Pt, b: Pt) =>
  (a.x === b.x && p.x === a.x && p.y >= Math.min(a.y, b.y) && p.y <= Math.max(a.y, b.y)) || (a.y === b.y && p.y === a.y && p.x >= Math.min(a.x, b.x) && p.x <= Math.max(a.x, b.x));

/** Junction dots: a corner of one wire that lies on another wire of the same net. */
export function junctions(polys: ReadonlyArray<ReadonlyArray<Pt>>): Pt[] {
  const out: Pt[] = [];
  const seen = new Set<string>();
  polys.forEach((p, i) => {
    for (let k = 1; k < p.length - 1; k++) {
      const v = p[k];
      const hit = polys.some((q, j) => j !== i && q.some((_, s) => s > 0 && onSeg(v, q[s - 1], q[s])));
      const key = `${v.x},${v.y}`;
      if (hit && !seen.has(key)) {
        seen.add(key);
        out.push(v);
      }
    }
  });
  return out;
}

export const polyD = (pts: ReadonlyArray<Pt>) => pts.map((p, i) => `${i ? "L" : "M"}${p.x} ${p.y}`).join(" ");

/** ANSI body outline for a gate kind, in local coordinates. */
export function gateBodyPath(kind: string, h: number): string {
  const w = GATE_W;
  switch (kind) {
    case "and":
    case "nand": {
      const r = h / 2;
      const l = w - r;
      return `M0 0 H${l} A${r} ${r} 0 0 1 ${l} ${h} H0 Z`;
    }
    case "or":
    case "nor":
    case "xor":
    case "xnor":
      return `M0 0 Q${w * 0.6} 0 ${w} ${h / 2} Q${w * 0.6} ${h} 0 ${h} Q${w * 0.3} ${h / 2} 0 0 Z`;
    case "not":
      return "M0 0 L32 20 L0 40 Z";
    case "buffer":
      return "M0 0 L40 20 L0 40 Z";
    default:
      return `M0 0 H${w} V${h} H0 Z`;
  }
}

/** The extra back curve of an XOR, local coordinates. */
export const xorBackPath = (h: number) => `M-7 0 Q${GATE_W * 0.3 - 7} ${h / 2} -7 ${h}`;
