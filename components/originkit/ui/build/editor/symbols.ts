// Schematic symbol geometry (ANSI/IEEE 315 style), pure TypeScript shared by the interactive schematic view and the
// SVG exporter so what you export is what you see.
//
// Every symbol is drawn in its part's LOCAL grid coordinates at rotation 0 (1 unit = 10 px at 100 %), with each lead
// ending exactly on the pin coordinate the part spec declares (lib/nexus/circuit/parts.ts → pins[].sch). The part's
// placement is applied as one SVG transform (translate · rotate · mirror), identical to lib rotateOffset().
//
// Text is never drawn inside the rotated group: symbolTexts() returns WORLD positions so labels stay upright at any
// rotation.

import type { Part } from "@/lib/nexus/circuit/model";
import { rotateOffset } from "@/lib/nexus/circuit/model";
import { LED_MODELS, paramOf, specOf } from "@/lib/nexus/circuit/parts";
import { formatSI } from "@/lib/nexus/units";

export type Shape =
  | { readonly t: "line"; readonly x1: number; readonly y1: number; readonly x2: number; readonly y2: number; readonly role?: ShapeRole }
  | { readonly t: "poly"; readonly pts: ReadonlyArray<readonly [number, number]>; readonly closed?: boolean; readonly fill?: boolean; readonly role?: ShapeRole }
  | { readonly t: "path"; readonly d: string; readonly fill?: boolean; readonly role?: ShapeRole }
  | { readonly t: "circle"; readonly cx: number; readonly cy: number; readonly r: number; readonly fill?: boolean; readonly role?: ShapeRole };

/** "emit": LED light arrows (tinted by brightness); "contact": switch contacts; "body": everything else. */
export type ShapeRole = "body" | "emit" | "contact";

export type TextRole = "ref" | "value" | "pin" | "pinnum" | "label" | "title";
export type SymText = {
  readonly x: number;
  readonly y: number;
  readonly text: string;
  readonly size: number;
  readonly anchor: "start" | "middle" | "end";
  readonly role: TextRole;
};

// ---------- Helpers ----------

const L = (x1: number, y1: number, x2: number, y2: number, role?: ShapeRole): Shape => ({ t: "line", x1, y1, x2, y2, role });
const C = (cx: number, cy: number, r: number, fill = false, role?: ShapeRole): Shape => ({ t: "circle", cx, cy, r, fill, role });
const P = (pts: Array<[number, number]>, closed = false, fill = false, role?: ShapeRole): Shape => ({ t: "poly", pts, closed, fill, role });

/** Filled arrowhead with its tip at (x, y), pointing along (dx, dy). */
function arrowHead(x: number, y: number, dx: number, dy: number, len = 0.6, half = 0.3, role?: ShapeRole): Shape {
  const m = Math.hypot(dx, dy) || 1;
  const ux = dx / m;
  const uy = dy / m;
  const bx = x - ux * len;
  const by = y - uy * len;
  return P(
    [
      [x, y],
      [bx - uy * half, by + ux * half],
      [bx + uy * half, by - ux * half],
    ],
    true,
    true,
    role,
  );
}

function zigzag(x0: number, x1: number, amp = 0.6, peaks = 6): Array<[number, number]> {
  const pts: Array<[number, number]> = [[x0, 0]];
  const step = (x1 - x0) / peaks;
  for (let i = 0; i < peaks; i++) pts.push([x0 + step * (i + 0.5), i % 2 === 0 ? -amp : amp]);
  pts.push([x1, 0]);
  return pts;
}

const pinOf = (kind: string, id: string): readonly [number, number] => specOf(kind)?.pins.find((p) => p.id === id)?.sch ?? [0, 0];

/** Text width estimate in grid units for a monospace-ish font of `size` units. */
export const textWidth = (s: string, size: number) => s.length * size * 0.6;

// ---------- Symbols ----------

/** Shapes in local coordinates (rotation 0). */
export function symbolShapes(p: Part): Shape[] {
  switch (p.kind) {
    case "resistor":
      return [L(-3, 0, -2, 0), P(zigzag(-2, 2)), L(2, 0, 3, 0)];
    case "pot":
      return [L(-3, 0, -2, 0), P(zigzag(-2, 2)), L(2, 0, 3, 0), L(0, -3, 0, -1.25), arrowHead(0, -0.7, 0, 1, 0.6, 0.32)];
    case "capacitor":
      return [L(-2, 0, -0.3, 0), L(0.3, 0, 2, 0), L(-0.3, -1.25, -0.3, 1.25), L(0.3, -1.25, 0.3, 1.25)];
    case "inductor": {
      let d = "M -2 0";
      for (let i = 0; i < 4; i++) d += ` A 0.5 0.5 0 0 1 ${-1 + i} 0`;
      return [L(-3, 0, -2, 0), { t: "path", d }, L(2, 0, 3, 0)];
    }
    case "diode":
      return [L(-3, 0, -0.9, 0), L(0.9, 0, 3, 0), P([[-0.9, -1], [-0.9, 1], [0.9, 0]], true), L(0.9, -1, 0.9, 1)];
    case "led":
      return [
        L(-3, 0, -0.9, 0),
        L(0.9, 0, 3, 0),
        P([[-0.9, -1], [-0.9, 1], [0.9, 0]], true),
        L(0.9, -1, 0.9, 1),
        L(-0.1, -1.15, 0.75, -1.95, "emit"),
        arrowHead(1.0, -2.2, 1, -1, 0.5, 0.25, "emit"),
        L(0.65, -0.85, 1.5, -1.65, "emit"),
        arrowHead(1.75, -1.9, 1, -1, 0.5, 0.25, "emit"),
      ];
    case "vsource":
      return [
        L(0, -3, 0, -1.8),
        L(0, 1.8, 0, 3),
        C(0, 0, 1.8),
        L(-0.4, -0.85, 0.4, -0.85),
        L(0, -1.25, 0, -0.45),
        L(-0.4, 0.85, 0.4, 0.85),
      ];
    case "isource":
      return [L(0, -3, 0, -1.8), L(0, 1.8, 0, 3), C(0, 0, 1.8), L(0, 1.1, 0, -0.5), arrowHead(0, -1.15, 0, -1, 0.7, 0.4)];
    case "ground":
      return [L(0, -1, 0, 0), L(-1.2, 0, 1.2, 0), L(-0.75, 0.45, 0.75, 0.45), L(-0.3, 0.9, 0.3, 0.9)];
    case "label": {
      const name = String(paramOf(p, "name") ?? "");
      const len = labelLength(name);
      return [P([[0, 0], [0.9, -0.9], [len, -0.9], [len, 0.9], [0.9, 0.9]], true)];
    }
    case "switch": {
      const closed = paramOf(p, "closed") === true;
      return [
        L(-3, 0, -1.5, 0),
        L(1.5, 0, 3, 0),
        C(-1.5, 0, 0.22, true, "contact"),
        C(1.5, 0, 0.22, false, "contact"),
        closed ? L(-1.5, 0, 1.45, -0.28) : L(-1.5, 0, 1.25, -1.45),
      ];
    }
    case "npn":
      return [
        C(0.6, 0, 2.3),
        L(-3, 0, -0.5, 0),
        L(-0.5, -1.3, -0.5, 1.3),
        L(-0.5, -0.6, 2, -1.8),
        L(2, -1.8, 2, -3),
        L(-0.5, 0.6, 2, 1.8),
        L(2, 1.8, 2, 3),
        arrowHead(1.75, 1.68, 2.5, 1.2, 0.6, 0.3),
      ];
    case "pnp":
      // Emitter at the top (toward the positive supply), arrow on the emitter pointing IN to the base.
      return [
        C(0.6, 0, 2.3),
        L(-3, 0, -0.5, 0),
        L(-0.5, -1.3, -0.5, 1.3),
        L(-0.5, -0.6, 2, -1.8),
        L(2, -1.8, 2, -3),
        L(-0.5, 0.6, 2, 1.8),
        L(2, 1.8, 2, 3),
        arrowHead(0.45, -1.06, -2.5, 1.2, 0.6, 0.3),
      ];
    case "pmos":
      // Source at the top; the body arrow points OUT of the channel (P-channel).
      return [
        C(0.6, 0, 2.3),
        L(-3, 0, -0.8, 0),
        L(-0.8, -1.3, -0.8, 1.3),
        L(-0.3, -1.5, -0.3, -0.8),
        L(-0.3, -0.35, -0.3, 0.35),
        L(-0.3, 0.8, -0.3, 1.5),
        L(-0.3, -1.15, 2, -1.15),
        L(2, -1.15, 2, -3),
        L(-0.3, 1.15, 2, 1.15),
        L(2, 1.15, 2, 3),
        L(-0.3, 0, 0.4, 0),
        L(0.95, 0, 2, 0),
        L(2, 0, 2, -1.15),
        arrowHead(0.95, 0, 1, 0, 0.6, 0.3),
      ];
    case "nmos":
      return [
        C(0.6, 0, 2.3),
        L(-3, 0, -0.8, 0),
        L(-0.8, -1.3, -0.8, 1.3),
        L(-0.3, -1.5, -0.3, -0.8),
        L(-0.3, -0.35, -0.3, 0.35),
        L(-0.3, 0.8, -0.3, 1.5),
        L(-0.3, -1.15, 2, -1.15),
        L(2, -1.15, 2, -3),
        L(-0.3, 1.15, 2, 1.15),
        L(2, 1.15, 2, 3),
        L(0.35, 0, 2, 0),
        L(2, 0, 2, 1.15),
        arrowHead(-0.25, 0, -1, 0, 0.6, 0.3),
      ];
    case "ne555":
    case "74hc00":
    case "arduino-uno":
    case "esp32":
      return boxShapes(p.kind);
    default: {
      const b = specOf(p.kind)?.box ?? [-2, -2, 2, 2];
      return [P([[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]], true)];
    }
  }
}

function boxShapes(kind: string): Shape[] {
  const spec = specOf(kind)!;
  const [x0, y0, x1, y1] = spec.box;
  const out: Shape[] = [P([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], true)];
  if (kind === "ne555" || kind === "74hc00") out.push({ t: "path", d: `M -0.8 ${y0} A 0.8 0.8 0 0 0 0.8 ${y0}` });
  for (const pin of spec.pins) {
    const [px, py] = pin.sch;
    out.push(L(px, py, px < 0 ? x0 : x1, py));
  }
  return out;
}

/** Net label flag length in grid units. */
export const labelLength = (name: string) => Math.max(3, 1.6 + textWidth(name, 1.1));

// ---------- Transforms ----------

/** SVG transform for a part's local coordinates. */
export function partTransform(p: Part): string {
  return `translate(${p.sch.x} ${p.sch.y}) rotate(${p.sch.rot})${p.sch.flip ? " scale(-1 1)" : ""}`;
}

export function toWorld(p: Part, lx: number, ly: number): [number, number] {
  const [dx, dy] = rotateOffset(lx, ly, p.sch.rot, p.sch.flip);
  return [p.sch.x + dx, p.sch.y + dy];
}

/** World-space axis-aligned bounds of a part's body box. */
export function partBounds(p: Part): [number, number, number, number] {
  const b = specOf(p.kind)?.box ?? [-2, -2, 2, 2];
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  const box: [number, number, number, number] =
    p.kind === "label" ? [0, -1, labelLength(String(paramOf(p, "name") ?? "")), 1] : [b[0], b[1], b[2], b[3]];
  for (const [cx, cy] of [
    [box[0], box[1]],
    [box[2], box[1]],
    [box[0], box[3]],
    [box[2], box[3]],
  ]) {
    const [x, y] = toWorld(p, cx, cy);
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return [x0, y0, x1, y1];
}

// ---------- Labels ----------

const si = (v: number, unit: string) => formatSI(v, unit, 3, { trim: true }).text;

/** The value text shown beside a part ("4.7 kΩ", "9 V", "Red LED"), or "" when none applies. */
export function valueLabel(p: Part): string {
  const n = (k: string) => Number(paramOf(p, k));
  switch (p.kind) {
    case "resistor":
      return si(n("resistance"), "Ω");
    case "pot":
      return `${si(n("resistance"), "Ω")} · ${Math.round(n("position") * 100)}%`;
    case "capacitor":
      return si(n("capacitance"), "F");
    case "inductor":
      return si(n("inductance"), "H");
    case "vsource":
      return si(n("voltage"), "V");
    case "isource":
      return si(n("current"), "A");
    case "led": {
      const c = String(paramOf(p, "colour"));
      return `${c.charAt(0).toUpperCase()}${c.slice(1)}`;
    }
    case "diode":
      return String(paramOf(p, "model")).toUpperCase();
    case "switch":
      return paramOf(p, "closed") === true ? "closed" : "open";
    case "npn":
      return "2N3904";
    case "pnp":
      return "2N3906";
    case "nmos":
      return "2N7000";
    case "pmos":
      return "PMOS";
    case "ne555":
      return "NE555";
    case "74hc00":
      return "74HC00";
    case "arduino-uno":
      return "Arduino Uno R3";
    case "esp32":
      return "ESP32-DevKitC V4";
    default:
      return "";
  }
}

/** LED emission colour (for brightness tint). */
export const ledColour = (p: Part) => LED_MODELS[String(paramOf(p, "colour"))]?.colour ?? "#ff4b4b";

const REF_SIZE = 1.15;
const VAL_SIZE = 1.0;

/** Upright texts in WORLD coordinates: reference, value, IC pin names/numbers, label name. */
export function symbolTexts(p: Part): SymText[] {
  const spec = specOf(p.kind);
  if (!spec) return [];
  const out: SymText[] = [];
  if (p.kind === "ground") return out;
  if (p.kind === "label") {
    const name = String(paramOf(p, "name") ?? "");
    const len = labelLength(name);
    const [x, y] = toWorld(p, (0.9 + len) / 2 + 0.1, 0);
    out.push({ x, y, text: name, size: 1.1, anchor: "middle", role: "label" });
    return out;
  }
  const [bx0, by0, bx1, by1] = partBounds(p);
  const value = valueLabel(p);
  const isBox = p.kind === "ne555" || p.kind === "74hc00" || p.kind === "arduino-uno" || p.kind === "esp32";
  if (isBox) {
    const cx = (bx0 + bx1) / 2;
    out.push({ x: cx, y: by0 - 0.8, text: p.ref, size: REF_SIZE, anchor: "middle", role: "ref" });
    out.push({ x: cx, y: by1 + 1.2, text: value, size: VAL_SIZE, anchor: "middle", role: "value" });
    const [ox0, , ox1] = spec.box;
    for (const pin of spec.pins) {
      const left = pin.sch[0] < 0;
      // Pin name inside the box edge, number on the lead.
      const [nx, ny] = toWorld(p, left ? ox0 + 0.45 : ox1 - 0.45, pin.sch[1]);
      const [ux, uy] = toWorld(p, (pin.sch[0] + (left ? ox0 : ox1)) / 2, pin.sch[1] - 0.35);
      const wl = toWorld(p, left ? ox0 : ox1, pin.sch[1]);
      const wc = toWorld(p, 0, pin.sch[1]);
      // Anchor so the text grows toward the box centre whatever the rotation.
      const anchor: SymText["anchor"] = Math.abs(wl[0] - wc[0]) < 1e-6 ? "middle" : wl[0] < wc[0] ? "start" : "end";
      const short = pin.name.length > 14 ? pin.name.slice(0, 13) + "…" : pin.name;
      out.push({ x: nx, y: ny, text: short, size: 0.78, anchor, role: "pin" });
      if (p.kind === "ne555" || p.kind === "74hc00") {
        const num = String(spec.pins.indexOf(pin) + 1);
        out.push({ x: ux, y: uy, text: num, size: 0.68, anchor: "middle", role: "pinnum" });
      }
    }
    return out;
  }
  const w = bx1 - bx0;
  const h = by1 - by0;
  if (w >= h) {
    const cx = (bx0 + bx1) / 2;
    out.push({ x: cx, y: by0 - 0.55, text: p.ref, size: REF_SIZE, anchor: "middle", role: "ref" });
    if (value) out.push({ x: cx, y: by1 + 1.35, text: value, size: VAL_SIZE, anchor: "middle", role: "value" });
  } else {
    const x = bx1 + 0.7;
    const cy = (by0 + by1) / 2;
    out.push({ x, y: cy - 0.35, text: p.ref, size: REF_SIZE, anchor: "start", role: "ref" });
    if (value) out.push({ x, y: cy + 1.05, text: value, size: VAL_SIZE, anchor: "start", role: "value" });
  }
  return out;
}

/** Local pin end of a part, for drawing pin markers. */
export const localPin = pinOf;
