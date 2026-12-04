// Breadboard view geometry: local part frames, world bounds, endpoint positions and compact value labels.
// World units are hole pitches (0.1 in), the same as lib/nexus/circuit/board.ts. A part's art is drawn in its LOCAL
// frame (pin 0 at the origin, rotation 0, pins at spec.pins[].bb) and placed with translate(bb.x, bb.y) rotate(rot):
// SVG's rotate(90) maps (x, y) → (−y, x), exactly lib/nexus/circuit/model.ts rotateOffset, so art and pins agree.

import { BOARD_BOTTOM, BOARD_TOP, BOARD_WIDTH, holeById } from "@/lib/nexus/circuit/board";
import { rotateOffset, type BbPlacement, type CircuitDoc, type End, type Part } from "@/lib/nexus/circuit/model";
import { bbPinPos } from "@/lib/nexus/circuit/nets";
import { LED_MODELS, DIODE_MODELS, numParam, paramOf, specOf } from "@/lib/nexus/circuit/parts";
import { engNumber } from "@/lib/nexus/circuit/project";

export type Box = readonly [number, number, number, number];

/** The board body in world units (holes run x 1…63, y 0…16). */
export const BOARD_BOX: Box = [-0.7, BOARD_TOP - 0.4, BOARD_WIDTH - 0.3, BOARD_BOTTOM + 0.4];

/** Local-frame bounds of a part's art (pin 0 at the origin, rotation 0). */
export function localBox(kind: string): Box {
  const spec = specOf(kind);
  switch (kind) {
    case "resistor":
    case "diode":
      return [-0.3, -0.6, 4.3, 0.6];
    case "inductor":
      return [-0.3, -0.7, 4.3, 0.7];
    case "capacitor":
      return [-0.3, -0.75, 2.3, 0.75];
    case "led":
      return [-0.55, -1.05, 1.55, 1.05];
    case "switch":
      return [-0.7, -0.85, 2.7, 0.85];
    case "pot":
      return [-0.45, -4.55, 4.45, 0.35];
    case "npn":
    case "pnp":
    case "nmos":
    case "pmos":
      return [-0.55, -1.15, 2.55, 0.6];
    case "ne555":
    case "74hc00": {
      const half = (spec?.pins.length ?? 8) / 2;
      return [-0.65, -2.35, half - 1 + 0.65, 0.35];
    }
    case "vsource":
    case "isource":
      return [-1.5, -4.4, 4.5, 0.95];
    case "ground":
      return [-1.15, -2.5, 1.15, 0.6];
    case "arduino-uno":
    case "esp32": {
      const n = spec?.pins.length ?? 2;
      const half = Math.ceil(n / 2);
      return [-1.3, -1.6, half - 1 + 1.3, 4.3];
    }
    default:
      return [-1, -1, 1, 1];
  }
}

/** World-space axis-aligned box of a part at a placement. */
export function worldBox(kind: string, at: BbPlacement): Box {
  const [x0, y0, x1, y1] = localBox(kind);
  const pts = [
    [x0, y0],
    [x1, y0],
    [x0, y1],
    [x1, y1],
  ].map(([x, y]) => rotateOffset(x, y, at.rot));
  const xs = pts.map((p) => p[0] + at.x);
  const ys = pts.map((p) => p[1] + at.y);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

export const unionBox = (a: Box, b: Box): Box => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];

/** Pin position for a placement that may differ from the stored one (drag preview, tray). */
export function pinAt(kind: string, pin: string, at: BbPlacement): [number, number] | null {
  const p = specOf(kind)?.pins.find((x) => x.id === pin);
  if (!p) return null;
  const [dx, dy] = rotateOffset(p.bb[0], p.bb[1], at.rot);
  return [at.x + dx, at.y + dy];
}

/** Position of a breadboard endpoint (holes and pins of parts on the breadboard canvas). Junction nodes have none. */
export function endPos(doc: CircuitDoc, e: End, override?: (part: Part) => BbPlacement | undefined): [number, number] | null {
  if (e.t === "hole") {
    const h = holeById(e.hole);
    return h ? [h.x, h.y] : null;
  }
  if (e.t === "pin") {
    const p = doc.parts.find((x) => x.id === e.part);
    if (!p) return null;
    const at = override?.(p);
    if (at) return pinAt(p.kind, e.pin, at);
    return bbPinPos(p, e.pin);
  }
  return null;
}

/** A short value for labels: "330Ω", "1µF", "5V", "red", "1N4148". */
export function valueLabel(p: Part): string {
  switch (p.kind) {
    case "resistor":
      return `${engNumber(numParam(p, "resistance"))}Ω`;
    case "pot":
      return `${engNumber(numParam(p, "resistance"))}Ω @ ${Math.round(numParam(p, "position") * 100)}%`;
    case "capacitor":
      return `${engNumber(numParam(p, "capacitance"))}F`;
    case "inductor":
      return `${engNumber(numParam(p, "inductance"))}H`;
    case "vsource":
      return `${engNumber(numParam(p, "voltage"))}V`;
    case "isource":
      return `${engNumber(numParam(p, "current"))}A`;
    case "led":
      return LED_MODELS[String(paramOf(p, "colour"))]?.label.split(" ")[0] ?? String(paramOf(p, "colour"));
    case "diode":
      return DIODE_MODELS[String(paramOf(p, "model"))]?.label.split(" ")[0] ?? "";
    case "switch":
      return paramOf(p, "closed") === true ? "closed" : "open";
    default:
      return "";
  }
}

/** "R1 resistor 330Ω" for accessible names. */
export function accessibleName(p: Part): string {
  const s = specOf(p.kind);
  return [p.ref, s?.name.toLowerCase() ?? p.kind, valueLabel(p)].filter(Boolean).join(" ");
}

export const BB_COLOURS = {
  body: "#15181e",
  bodyEdge: "#262b34",
  bodyHi: "#1d2129",
  hole: "#040506",
  clip: "#5b626d",
  railRed: "#c4443f",
  railBlue: "#3d64c4",
  label: "#6b7487",
  lead: "#aeb6c2",
  accent: "#22d3ee",
  gold: "#d4a64a",
  ok: "#34d399",
  warn: "#f5a524",
} as const;
