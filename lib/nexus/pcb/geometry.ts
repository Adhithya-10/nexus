// Exact 2-D geometry for copper: every copper object is a CORE (a point, a segment or a simple polygon) grown by a
// radius r (the Minkowski sum with a disc).
//
//   circle pad / via      point            r = diameter / 2
//   oval pad              segment          r = min(w, h) / 2
//   rect pad              rectangle        r = 0
//   roundrect pad         shrunk rectangle r = corner radius (rratio · min(w, h))
//   trace                 segment          r = width / 2 (round ends, as Gerber draws a circular aperture)
//
// The gap between two objects is then exactly dist(core₁, core₂) − r₁ − r₂ (negative = overlapping). Footprint
// rotations are multiples of 90°, but the polygon distance is general, so rotated rectangles need nothing special.

import { rotateOffset } from "../circuit/model.ts";
import type { FootprintDef, FootprintPad, Box } from "./footprints.ts";
import type { PcbFootprint, Vec } from "./model.ts";

export type Core = { readonly kind: "point"; readonly p: Vec } | { readonly kind: "segment"; readonly a: Vec; readonly b: Vec } | { readonly kind: "polygon"; readonly pts: ReadonlyArray<Vec> };
export type Shape = { readonly core: Core; readonly r: number };
export type Closest = { readonly d: number; readonly p: Vec; readonly q: Vec };

const EPS = 1e-12;

const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1]];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1];
const cross = (a: Vec, b: Vec) => a[0] * b[1] - a[1] * b[0];
export const dist = (a: Vec, b: Vec) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Closest point on segment ab to p, and its distance. */
export function pointSegment(p: Vec, a: Vec, b: Vec): Closest {
  const ab = sub(b, a);
  const L = dot(ab, ab);
  const t = L < EPS ? 0 : Math.max(0, Math.min(1, dot(sub(p, a), ab) / L));
  const q: Vec = [a[0] + t * ab[0], a[1] + t * ab[1]];
  return { d: dist(p, q), p, q };
}

/** Intersection point of segments ab and cd (including touching and collinear overlap), or null. */
export function segmentIntersection(a: Vec, b: Vec, c: Vec, d: Vec): Vec | null {
  const r = sub(b, a);
  const s = sub(d, c);
  const den = cross(r, s);
  const ca = sub(c, a);
  const scale = Math.max(1, Math.abs(r[0]) + Math.abs(r[1]) + Math.abs(s[0]) + Math.abs(s[1]));
  if (Math.abs(den) < EPS * scale * scale) {
    // Parallel: collinear overlap only.
    if (Math.abs(cross(ca, r)) > EPS * scale * scale) return null;
    for (const [p, x, y] of [
      [c, a, b],
      [d, a, b],
      [a, c, d],
      [b, c, d],
    ] as const)
      if (pointSegment(p, x, y).d < 1e-12 * scale) return p;
    return null;
  }
  const t = cross(ca, s) / den;
  const u = cross(ca, r) / den;
  const tol = 1e-12;
  if (t < -tol || t > 1 + tol || u < -tol || u > 1 + tol) return null;
  return [a[0] + t * r[0], a[1] + t * r[1]];
}

export function segmentSegment(a: Vec, b: Vec, c: Vec, d: Vec): Closest {
  const x = segmentIntersection(a, b, c, d);
  if (x) return { d: 0, p: x, q: x };
  let best = pointSegment(a, c, d);
  const consider = (r: Closest) => {
    if (r.d < best.d) best = r;
  };
  consider(pointSegment(b, c, d));
  const r1 = pointSegment(c, a, b);
  consider({ d: r1.d, p: r1.q, q: c });
  const r2 = pointSegment(d, a, b);
  consider({ d: r2.d, p: r2.q, q: d });
  return best;
}

/** Point in a simple polygon (even-odd); points on the boundary count as inside. */
export function pointInPolygon(p: Vec, poly: ReadonlyArray<Vec>): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (pointSegment(p, a, b).d < 1e-9) return true;
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

const edges = (poly: ReadonlyArray<Vec>): Array<[Vec, Vec]> => poly.map((p, i) => [p, poly[(i + 1) % poly.length]]);

const corePoints = (c: Core): ReadonlyArray<Vec> => (c.kind === "point" ? [c.p] : c.kind === "segment" ? [c.a, c.b] : c.pts);
const coreEdges = (c: Core): Array<[Vec, Vec]> => (c.kind === "point" ? [[c.p, c.p]] : c.kind === "segment" ? [[c.a, c.b]] : edges(c.pts));

const flip = (r: Closest): Closest => ({ d: r.d, p: r.q, q: r.p });

/** Exact distance between two cores (0 when they touch or overlap), with the closest points (p on a, q on b). */
export function coreDistance(a: Core, b: Core): Closest {
  // Containment in a polygon.
  if (b.kind === "polygon") for (const p of corePoints(a)) if (pointInPolygon(p, b.pts)) return { d: 0, p, q: p };
  if (a.kind === "polygon") for (const p of corePoints(b)) if (pointInPolygon(p, a.pts)) return { d: 0, p, q: p };
  let best: Closest | null = null;
  for (const [p1, p2] of coreEdges(a))
    for (const [q1, q2] of coreEdges(b)) {
      const r = segmentSegment(p1, p2, q1, q2);
      if (!best || r.d < best.d) best = r;
      if (best.d === 0) return best;
    }
  return best!;
}

export type Gap = { readonly gap: number; readonly p: Vec; readonly q: Vec; readonly at: Vec };

/** Copper-to-copper gap between two shapes (negative when they overlap), the closest surface points and their midpoint. */
export function shapeGap(s: Shape, t: Shape): Gap {
  const c = coreDistance(s.core, t.core);
  const gap = c.d - s.r - t.r;
  let p = c.p;
  let q = c.q;
  if (c.d > EPS) {
    const ux = (c.q[0] - c.p[0]) / c.d;
    const uy = (c.q[1] - c.p[1]) / c.d;
    p = [c.p[0] + ux * s.r, c.p[1] + uy * s.r];
    q = [c.q[0] - ux * t.r, c.q[1] - uy * t.r];
  }
  return { gap, p, q, at: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2] };
}

// ---------- Shapes of board objects ----------

export const circleShape = (c: Vec, diameter: number): Shape => ({ core: { kind: "point", p: c }, r: diameter / 2 });
export const segmentShape = (a: Vec, b: Vec, width: number): Shape => ({ core: a[0] === b[0] && a[1] === b[1] ? { kind: "point", p: a } : { kind: "segment", a, b }, r: width / 2 });

export function cornerRadius(pad: Pick<FootprintPad, "shape" | "w" | "h" | "rratio">): number {
  const m = Math.min(pad.w, pad.h);
  if (pad.shape === "circle" || pad.shape === "oval") return m / 2;
  if (pad.shape === "roundrect") return Math.min(0.5, Math.max(0, pad.rratio ?? 0.25)) * m;
  return 0;
}

/** Board position of a footprint-local point. */
export function toBoard(fp: Pick<PcbFootprint, "x" | "y" | "rot">, local: Vec): Vec {
  const [dx, dy] = rotateOffset(local[0], local[1], fp.rot);
  return [fp.x + dx, fp.y + dy];
}

/** A pad's copper shape in board coordinates (footprint rotation and position applied). */
export function padShape(fp: Pick<PcbFootprint, "x" | "y" | "rot">, pad: FootprintPad): Shape {
  const r = cornerRadius(pad);
  const hw = pad.w / 2 - r;
  const hh = pad.h / 2 - r;
  const T = (dx: number, dy: number) => toBoard(fp, [pad.x + dx, pad.y + dy]);
  const small = 1e-9;
  let core: Core;
  if (hw <= small && hh <= small) core = { kind: "point", p: T(0, 0) };
  else if (hw <= small) core = { kind: "segment", a: T(0, -hh), b: T(0, hh) };
  else if (hh <= small) core = { kind: "segment", a: T(-hw, 0), b: T(hw, 0) };
  else core = { kind: "polygon", pts: [T(-hw, -hh), T(hw, -hh), T(hw, hh), T(-hw, hh)] };
  return { core, r };
}

export const padCentre = (fp: Pick<PcbFootprint, "x" | "y" | "rot">, pad: FootprintPad): Vec => toBoard(fp, [pad.x, pad.y]);

// ---------- Boxes ----------

export type BBox = { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number };

export function shapeBox(s: Shape): BBox {
  const pts = corePoints(s.core);
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const p of pts) {
    x0 = Math.min(x0, p[0]);
    y0 = Math.min(y0, p[1]);
    x1 = Math.max(x1, p[0]);
    y1 = Math.max(y1, p[1]);
  }
  return { x0: x0 - s.r, y0: y0 - s.r, x1: x1 + s.r, y1: y1 + s.r };
}

export const boxesNear = (a: BBox, b: BBox, margin: number) => a.x0 - margin <= b.x1 && b.x0 - margin <= a.x1 && a.y0 - margin <= b.y1 && b.y0 - margin <= a.y1;

export function polygonBox(pts: ReadonlyArray<Vec>): BBox {
  return shapeBox({ core: { kind: "polygon", pts }, r: 0 });
}

/** A footprint-local box (body, courtyard) as a board polygon. */
export function boxPolygon(fp: Pick<PcbFootprint, "x" | "y" | "rot">, b: Box): Vec[] {
  return [toBoard(fp, [b.x0, b.y0]), toBoard(fp, [b.x1, b.y0]), toBoard(fp, [b.x1, b.y1]), toBoard(fp, [b.x0, b.y1])];
}

export function footprintCourtyard(fp: Pick<PcbFootprint, "x" | "y" | "rot">, def: FootprintDef): BBox {
  return polygonBox(boxPolygon(fp, def.courtyard));
}

// ---------- Outline ----------

/** Smallest gap from a shape to the outline's edges (negative when it crosses an edge) and whether its core is inside. */
export function edgeGap(s: Shape, outline: ReadonlyArray<Vec>): { inside: boolean; gap: number; at: Vec } {
  const inside = corePoints(s.core).every((p) => pointInPolygon(p, outline));
  let best: Gap | null = null;
  for (const [a, b] of edges(outline)) {
    const g = shapeGap(s, { core: { kind: "segment", a, b }, r: 0 });
    if (!best || g.gap < best.gap) best = g;
  }
  return { inside, gap: best!.gap, at: best!.q };
}

/** Is a closed polygon simple (no two non-adjacent edges intersect)? */
export function polygonIsSimple(pts: ReadonlyArray<Vec>): boolean {
  const e = edges(pts);
  for (let i = 0; i < e.length; i++)
    for (let j = i + 1; j < e.length; j++) {
      if (j === i + 1 || (i === 0 && j === e.length - 1)) continue;
      if (segmentIntersection(e[i][0], e[i][1], e[j][0], e[j][1])) return false;
    }
  return true;
}

export function polygonArea(pts: ReadonlyArray<Vec>): number {
  let a = 0;
  for (const [p, q] of edges(pts)) a += cross(p, q);
  return a / 2;
}
