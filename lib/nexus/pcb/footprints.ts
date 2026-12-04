// A small, verified footprint library and the explicit schematic-pin → pad maps per circuit part kind.
//
// Every pad position, size and drill below was read from the KiCad official footprint library
// (gitlab.com/kicad/libraries/kicad-footprints, master, read 2026-12) for the footprint named in `reference`; package
// standards are cited where they define the pitch (JEDEC MS-001 for 300 mil PDIP, JEDEC TO-226AA for TO-92, IPC-7351B
// for chip land patterns). Coordinates are mm relative to the footprint origin, which is pad 1 for through-hole
// footprints and the body centre for chip (SMD) footprints, x right and y DOWN (KiCad's convention too).
//
// Bodies are the nominal package outline (for silkscreen and the courtyard). Courtyards are COMPUTED: the union of the
// body and the pads grown by 0.25 mm (IPC-7351B courtyard excess, nominal density). KiCad's own courtyards for
// through-hole parts use 0.5 mm and are therefore a little larger.
//
// Pin maps are never guessed from how a part looks. Each (part kind, footprint) pair below states where its map comes
// from; kinds without a verified map get no footprint and are reported as unassigned.

import type { Vec } from "./model.ts";
import { getComponent } from "../components/index.ts";

export type PadShape = "circle" | "rect" | "oval" | "roundrect";

export type FootprintPad = {
  readonly number: string;
  readonly x: number;
  readonly y: number;
  readonly shape: PadShape;
  readonly w: number;
  readonly h: number;
  /** Plated drill diameter (through-hole pads only). */
  readonly drill?: number;
  /** "through": plated through hole, copper on F.Cu and B.Cu. "F.Cu": surface-mount pad on the top copper only. */
  readonly layers: "through" | "F.Cu";
  /** roundrect corner radius = rratio · min(w, h) (KiCad's definition). */
  readonly rratio?: number;
};

export type SilkPrim = { readonly kind: "line"; readonly a: Vec; readonly b: Vec } | { readonly kind: "circle"; readonly c: Vec; readonly r: number };

export type Box = { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number };

export type FootprintDef = {
  readonly id: string;
  readonly name: string;
  /** Package family, e.g. "DIP-8", "TO-92", "0805". */
  readonly package: string;
  readonly mount: "tht" | "smd";
  readonly pads: ReadonlyArray<FootprintPad>;
  readonly silk: ReadonlyArray<SilkPrim>;
  /** Nominal body outline (bounding box). */
  readonly body: Box;
  /** Body ∪ pads, grown by 0.25 mm (IPC-7351B nominal courtyard excess). */
  readonly courtyard: Box;
  /** Which way round it goes and what pad 1 is. */
  readonly orientation: string;
  /** Source of every dimension. */
  readonly reference: string;
  /** What was checked and what was not. */
  readonly verified: string;
};

const KICAD = "KiCad official footprint library (kicad-footprints, read 2026-12)";
const COURTYARD_EXCESS = 0.25;

function courtyardOf(body: Box, pads: ReadonlyArray<FootprintPad>): Box {
  let { x0, y0, x1, y1 } = body;
  for (const p of pads) {
    x0 = Math.min(x0, p.x - p.w / 2);
    x1 = Math.max(x1, p.x + p.w / 2);
    y0 = Math.min(y0, p.y - p.h / 2);
    y1 = Math.max(y1, p.y + p.h / 2);
  }
  const r = (v: number) => Math.round(v * 1e6) / 1e6;
  return { x0: r(x0 - COURTYARD_EXCESS), y0: r(y0 - COURTYARD_EXCESS), x1: r(x1 + COURTYARD_EXCESS), y1: r(y1 + COURTYARD_EXCESS) };
}

const rectSilk = (b: Box): SilkPrim[] => [
  { kind: "line", a: [b.x0, b.y0], b: [b.x1, b.y0] },
  { kind: "line", a: [b.x1, b.y0], b: [b.x1, b.y1] },
  { kind: "line", a: [b.x1, b.y1], b: [b.x0, b.y1] },
  { kind: "line", a: [b.x0, b.y1], b: [b.x0, b.y0] },
];

type Draft = Omit<FootprintDef, "courtyard">;
const def = (d: Draft): FootprintDef => ({ ...d, courtyard: courtyardOf(d.body, d.pads) });

const tht = (number: string, x: number, y: number, shape: PadShape, size: number, drill: number, extra: Partial<FootprintPad> = {}): FootprintPad => ({
  number,
  x,
  y,
  shape,
  w: size,
  h: size,
  drill,
  layers: "through",
  ...extra,
});

// ---------- Axial resistors (DIN 0207: body 6.3 mm × Ø2.5 mm, ¼ W) ----------

function axialResistor(pitch: number): FootprintDef {
  const body: Box = { x0: pitch / 2 - 3.15, y0: -1.25, x1: pitch / 2 + 3.15, y1: 1.25 };
  const p = pitch.toFixed(2);
  return def({
    id: `R_Axial_DIN0207_P${p}mm`,
    name: `Axial resistor, DIN 0207, ${p} mm (${Math.round(pitch / 0.0254)} mil) pitch`,
    package: "Axial DIN 0207",
    mount: "tht",
    pads: [tht("1", 0, 0, "circle", 1.6, 0.8), tht("2", pitch, 0, "circle", 1.6, 0.8)],
    silk: rectSilk(body),
    body,
    orientation: "Horizontal, leads bent to the pitch. Not polarised: pad 1 and pad 2 are interchangeable.",
    reference: `${KICAD}: R_Axial_DIN0207_L6.3mm_D2.5mm_P${p}mm_Horizontal (pads Ø1.6 mm, drill 0.8 mm, pitch ${p} mm; body 6.3 × Ø2.5 mm per the DIN 0207 size class)`,
    verified: "Pad positions, sizes and drill copied from the KiCad footprint. Body is the DIN 0207 nominal; check your resistor's lead diameter (≤ 0.6 mm fits a 0.8 mm drill).",
  });
}

// ---------- Ceramic disc capacitors ----------

function discCap(pitch: number): FootprintDef {
  const body: Box = { x0: pitch / 2 - 2.5, y0: -1.25, x1: pitch / 2 + 2.5, y1: 1.25 };
  const p = pitch.toFixed(2);
  return def({
    id: `C_Disc_D5.0mm_P${p}mm`,
    name: `Ceramic disc capacitor, Ø5.0 × 2.5 mm, ${p} mm pitch`,
    package: "Radial disc",
    mount: "tht",
    pads: [tht("1", 0, 0, "circle", 1.6, 0.8), tht("2", pitch, 0, "circle", 1.6, 0.8)],
    silk: rectSilk(body),
    body,
    orientation: "Not polarised.",
    reference: `${KICAD}: C_Disc_D5.0mm_W2.5mm_P${p}mm (pads Ø1.6 mm, drill 0.8 mm, pitch ${p} mm)`,
    verified:
      "Copied from the KiCad footprint. Metric lead spacing (2.50 / 5.00 mm) as KiCad and most disc-capacitor datasheets give it; parts specified at 2.54 / 5.08 mm (0.1 / 0.2 in) fit the same 0.8 mm holes (0.04–0.08 mm difference).",
  });
}

// ---------- Radial electrolytic capacitors (pad 1 = +) ----------

function radialCP(dia: number, pitch: number): FootprintDef {
  const r = dia / 2;
  const c = pitch / 2;
  const body: Box = { x0: c - r, y0: -r, x1: c + r, y1: r };
  return def({
    id: `CP_Radial_D${dia.toFixed(1)}mm_P${pitch.toFixed(2)}mm`,
    name: `Electrolytic capacitor, radial Ø${dia} mm, ${pitch.toFixed(2)} mm pitch`,
    package: "Radial CP",
    mount: "tht",
    pads: [tht("1", 0, 0, "roundrect", 1.6, 0.8, { rratio: 0.15625 }), tht("2", pitch, 0, "circle", 1.6, 0.8)],
    silk: [
      { kind: "circle", c: [c, 0], r },
      { kind: "line", a: [-r + c - 1.6, -r / 2], b: [-r + c - 0.6, -r / 2] },
      { kind: "line", a: [-r + c - 1.1, -r / 2 - 0.5], b: [-r + c - 1.1, -r / 2 + 0.5] },
    ],
    body,
    orientation: "Polarised: pad 1 (square) is +, pad 2 is − (the striped side of the can).",
    reference: `${KICAD}: CP_Radial_D${dia.toFixed(1)}mm_P${pitch.toFixed(2)}mm (pads 1.6 mm, drill 0.8 mm; pad 1 = +)`,
    verified: "Copied from the KiCad footprint, including its + marking convention. Check the can diameter and lead spacing of your capacitor series.",
  });
}

// ---------- LEDs (pad 1 = cathode) ----------

function led(dia: 3 | 5): FootprintDef {
  const r = dia / 2;
  const body: Box = { x0: 1.27 - r, y0: -r, x1: 1.27 + r, y1: r };
  // The flat (cathode side) of the rim sits on the pad 1 side. KiCad LED_D5.0mm draws it at x = −1.23.
  const flat = dia === 5 ? -1.23 : 1.27 - r + 0.3;
  const half = Math.sqrt(Math.max(0, r * r - (flat - 1.27) ** 2));
  return def({
    id: `LED_D${dia}.0mm`,
    name: `LED, Ø${dia} mm (T-${dia === 5 ? "1¾" : "1"}), 2.54 mm pitch`,
    package: `LED ${dia} mm`,
    mount: "tht",
    pads: [tht("1", 0, 0, "rect", 1.8, 0.9), tht("2", 2.54, 0, "circle", 1.8, 0.9)],
    silk: [
      { kind: "circle", c: [1.27, 0], r },
      { kind: "line", a: [flat, -half], b: [flat, half] },
    ],
    body,
    orientation: "Polarised: pad 1 (square) is the cathode K (flat side of the rim, short lead); pad 2 is the anode A.",
    reference: `${KICAD}: LED_D${dia}.0mm (pads 1.8 mm, drill 0.9 mm, pitch 2.54 mm; KiCad library convention pad 1 = cathode, matching its LED symbol pin 1 = K)`,
    verified: "Copied from the KiCad footprint. Pad numbering is the KiCad library convention, not a lead number printed on the LED: the map below assigns anode → 2, cathode → 1 explicitly.",
  });
}

// ---------- Axial diodes (pad 1 = cathode) ----------

function axialDiode(kind: "DO-35" | "DO-41"): FootprintDef {
  const d35 = kind === "DO-35";
  const pitch = d35 ? 7.62 : 10.16;
  const len = d35 ? 4.0 : 5.2;
  const dia = d35 ? 2.0 : 2.7;
  const pad = d35 ? 1.6 : 2.2;
  const drill = d35 ? 0.8 : 1.1;
  const body: Box = { x0: pitch / 2 - len / 2, y0: -dia / 2, x1: pitch / 2 + len / 2, y1: dia / 2 };
  const band = body.x0 + 0.6;
  return def({
    id: `D_${kind}_P${pitch.toFixed(2)}mm`,
    name: `Axial diode ${kind}, ${pitch.toFixed(2)} mm pitch`,
    package: kind,
    mount: "tht",
    pads: [tht("1", 0, 0, "roundrect", pad, drill, { rratio: 0.25 / pad }), tht("2", pitch, 0, "circle", pad, drill)],
    silk: [...rectSilk(body), { kind: "line", a: [band, body.y0], b: [band, body.y1] }],
    body,
    orientation: "Polarised: pad 1 (square) is the cathode K, on the banded end of the body.",
    reference: d35
      ? `${KICAD}: D_DO-35_SOD27_P7.62mm_Horizontal (pads 1.6 mm, drill 0.8 mm; body 4 × Ø2 mm; pad 1 = cathode)`
      : `${KICAD}: D_DO-41_SOD81_P10.16mm_Horizontal (pads 2.2 mm, drill 1.1 mm; body 5.2 × Ø2.7 mm; pad 1 = cathode)`,
    verified: `Pads copied from the KiCad footprint (pad-1 corner radius 0.25 mm; KiCad stores the ratio rounded to 6 digits, NEXUS keeps 0.25 mm / pad size exactly). Pad 1 = cathode is the KiCad diode convention (symbol pin 1 = K).`,
  });
}

// ---------- TO-92 ----------

const to92: FootprintDef = def({
  id: "TO-92_Inline",
  name: "TO-92, three leads in line, 1.27 mm pitch",
  package: "TO-92 (TO-226AA)",
  mount: "tht",
  pads: [
    { number: "1", x: 0, y: 0, shape: "rect", w: 1.05, h: 1.5, drill: 0.75, layers: "through" },
    { number: "2", x: 1.27, y: 0, shape: "oval", w: 1.05, h: 1.5, drill: 0.75, layers: "through" },
    { number: "3", x: 2.54, y: 0, shape: "oval", w: 1.05, h: 1.5, drill: 0.75, layers: "through" },
  ],
  silk: [
    { kind: "line", a: [-0.5, 1.75], b: [3.04, 1.75] },
    { kind: "line", a: [-1.21, 0], b: [-0.5, 1.75] },
    { kind: "line", a: [3.75, 0], b: [3.04, 1.75] },
    { kind: "line", a: [-1.21, 0], b: [1.27, -2.48] },
    { kind: "line", a: [1.27, -2.48], b: [3.75, 0] },
  ],
  body: { x0: -1.21, y0: -2.48, x1: 3.75, y1: 1.75 },
  orientation: "Flat face toward +y (the bottom of the footprint at rotation 0); leads 1-2-3 left to right seen from the top with the flat face toward the viewer, as datasheets number them.",
  reference: `${KICAD}: TO-92_Inline (pads 1.05 × 1.5 mm, drill 0.75 mm, pitch 1.27 mm — JEDEC TO-226AA lead spacing 0.050 in)`,
  verified: "Copied from the KiCad footprint (its body arc is drawn here as two chords). Pin function per pad comes from each part's datasheet pinout, below.",
});

// ---------- DIP (JEDEC MS-001, 300 mil) ----------

function dip(n: 8 | 14 | 16): FootprintDef {
  const half = n / 2;
  const pads: FootprintPad[] = [];
  for (let p = 1; p <= n; p++) {
    const left = p <= half;
    const y = (left ? p - 1 : n - p) * 2.54;
    pads.push(p === 1 ? tht("1", 0, 0, "roundrect", 1.6, 0.8, { rratio: 0.15625 }) : tht(String(p), left ? 0 : 7.62, y, "circle", 1.6, 0.8));
  }
  const body: Box = { x0: 0.635, y0: -1.27, x1: 6.985, y1: (half - 1) * 2.54 + 1.27 };
  return def({
    id: `DIP-${n}_W7.62mm`,
    name: `DIP-${n}, 2.54 mm pitch, 7.62 mm (300 mil) row spacing`,
    package: `DIP-${n} (PDIP)`,
    mount: "tht",
    pads,
    silk: [
      ...rectSilk(body),
      { kind: "line", a: [2.81, -1.27], b: [3.81, -0.27] },
      { kind: "line", a: [3.81, -0.27], b: [4.81, -1.27] },
    ],
    body,
    orientation: "Pin 1 is the square pad at the origin (top-left, notch toward −y); pins count down the left row and back up the right row, viewed from the top.",
    reference: `${KICAD}: DIP-${n}_W7.62mm (pads Ø1.6 mm, drill 0.8 mm, pad 1 rounded square); pitch 2.54 mm and row spacing 7.62 mm per JEDEC MS-001 (300 mil PDIP)`,
    verified: "Copied from the KiCad footprint. Which signal sits on which pin comes from the IC's datasheet pinout in the component library.",
  });
}

// ---------- Pin headers 1×N, 2.54 mm ----------

function header(n: number): FootprintDef {
  const pads: FootprintPad[] = [];
  for (let i = 0; i < n; i++) pads.push(tht(String(i + 1), 0, i * 2.54, i === 0 ? "rect" : "circle", 1.7, 1.0));
  const body: Box = { x0: -1.27, y0: -1.27, x1: 1.27, y1: (n - 1) * 2.54 + 1.27 };
  const nn = String(n).padStart(2, "0");
  return def({
    id: `PinHeader_1x${nn}_P2.54mm`,
    name: `Pin header 1×${n}, 2.54 mm pitch, vertical`,
    package: `Header 1×${n}`,
    mount: "tht",
    pads,
    silk: rectSilk(body),
    body,
    orientation: "Pad 1 is the square pad at the origin; pins run toward +y.",
    reference: `${KICAD}: PinHeader_1x${nn}_P2.54mm_Vertical (pads 1.7 mm, drill 1.0 mm, pitch 2.54 mm)`,
    verified: "Copied from the KiCad footprint (checked for 1×02 and 1×08; the others follow the same generator rule).",
  });
}

// ---------- Screw terminal blocks, 5.08 mm ----------

function terminal(n: 2 | 3): FootprintDef {
  const pads: FootprintPad[] = [];
  for (let i = 0; i < n; i++) pads.push(i === 0 ? tht("1", 0, 0, "roundrect", 2.6, 1.3, { rratio: 0.25 / 2.6 }) : tht(String(i + 1), i * 5.08, 0, "circle", 2.6, 1.3));
  const body: Box = { x0: -2.54, y0: -5.2, x1: (n - 1) * 5.08 + 2.54, y1: 4.6 };
  return def({
    id: `TerminalBlock_MKDS-1,5-${n}-5.08`,
    name: `Screw terminal block, ${n}-way, 5.08 mm pitch`,
    package: `Terminal block ${n}P 5.08`,
    mount: "tht",
    pads,
    silk: [...rectSilk(body), { kind: "line", a: [body.x0, -2.3], b: [body.x1, -2.3] }],
    body,
    orientation: "Wire entry toward +y. Pad 1 (rounded square) at the origin.",
    reference: `${KICAD}: TerminalBlock_Phoenix_MKDS-1,5-${n}-5.08_1x0${n}_P5.08mm_Horizontal (pads Ø2.6 mm, drill 1.3 mm, pitch 5.08 mm; body ${n === 2 ? "10.2" : "15.2"} × 9.8 mm per Phoenix Contact MKDS 1,5/${n}-5,08)`,
    verified: "Copied from the KiCad footprint, which cites the Phoenix Contact MKDS 1,5 datasheet. Other makers' 5.08 mm blocks usually share the pitch but check their drill.",
  });
}

// ---------- Chip passives (IPC-7351B nominal, as generated for KiCad) ----------

function chip(kind: "R" | "C", size: "0603" | "0805"): FootprintDef {
  const t = {
    R0603: { at: 0.825, w: 0.8, h: 0.95, rr: 0.25, body: [1.6, 0.8] },
    R0805: { at: 0.9125, w: 1.025, h: 1.4, rr: 0.243902, body: [2.0, 1.25] },
    C0603: { at: 0.775, w: 0.9, h: 0.95, rr: 0.25, body: [1.6, 0.8] },
    C0805: { at: 0.95, w: 1.0, h: 1.45, rr: 0.25, body: [2.0, 1.25] },
  }[`${kind}${size}`]!;
  const metric = size === "0603" ? "1608Metric" : "2012Metric";
  const body: Box = { x0: -t.body[0] / 2, y0: -t.body[1] / 2, x1: t.body[0] / 2, y1: t.body[1] / 2 };
  const pad = (n: string, x: number): FootprintPad => ({ number: n, x, y: 0, shape: "roundrect", w: t.w, h: t.h, layers: "F.Cu", rratio: t.rr });
  return def({
    id: `${kind}_${size}_${metric}`,
    name: `${kind === "R" ? "Resistor" : "Capacitor"} ${size} (${metric.replace("Metric", " metric")}), SMD`,
    package: size,
    mount: "smd",
    pads: [pad("1", -t.at), pad("2", t.at)],
    silk: [
      { kind: "line", a: [-t.at + t.w / 2 + 0.2, body.y0 - 0.1], b: [t.at - t.w / 2 - 0.2, body.y0 - 0.1] },
      { kind: "line", a: [-t.at + t.w / 2 + 0.2, body.y1 + 0.1], b: [t.at - t.w / 2 - 0.2, body.y1 + 0.1] },
    ],
    body,
    orientation: "Not polarised. Origin at the body centre; pads on the top copper only.",
    reference: `${KICAD}: ${kind}_${size}_${metric} ("IPC-7351 nominal"; pads ${t.w} × ${t.h} mm at x = ±${t.at} mm, centre spacing ${(2 * t.at).toFixed(4).replace(/0+$/, "")} mm, corner radius ${(t.rr * Math.min(t.w, t.h)).toFixed(3)} mm; body ${t.body[0]} × ${t.body[1]} mm per IPC-SM-782)`,
    verified: "Copied from KiCad's generated land pattern, which follows IPC-7351B nominal density with KiCad's chip-component parameters; not re-derived with an IPC calculator.",
  });
}

// ---------- Trimmer potentiometer (Phase 14) ----------

const trimmer3386P: FootprintDef = (() => {
  const body: Box = { x0: -4.78, y0: -7.305, x1: 4.75, y1: 2.225 };
  return def({
    id: "Potentiometer_Bourns_3386P_Vertical",
    name: "Trimmer potentiometer, Bourns 3386P, vertical",
    package: "Bourns 3386P",
    mount: "tht",
    pads: [tht("1", 0, 0, "circle", 1.44, 0.8), tht("2", 2.54, -2.54, "circle", 1.44, 0.8), tht("3", 0, -5.08, "circle", 1.44, 0.8)],
    silk: rectSilk(body),
    body,
    orientation: "Pins 1 and 3 (track ends) in one column 5.08 mm apart; pin 2 (wiper) offset 2.54 mm. Adjuster on top.",
    reference: `${KICAD}: Potentiometer_THT/Potentiometer_Bourns_3386P_Vertical (pads Ø1.44 mm, drill 0.8 mm; pads at (0, 0), (2.54, −2.54), (0, −5.08) mm; body 9.53 × 9.53 mm per the Bourns 3386 datasheet)`,
    verified: "Pad positions, sizes and drill copied from the KiCad footprint file (read 2026-12-04). Fits Bourns 3386P only; other trimmers and panel pots have different pinouts and pitches.",
  });
})();

// ---------- Axial inductor (Phase 14) ----------

const inductorIM1: FootprintDef = (() => {
  const body: Box = { x0: 2.43, y0: -1.1, x1: 7.73, y1: 1.1 };
  return def({
    id: "L_Axial_L5.3mm_D2.2mm_P10.16mm_Horizontal_Vishay_IM-1",
    name: "Axial inductor, Vishay IM-1 size (5.3 × Ø2.2 mm), 10.16 mm pitch",
    package: "Axial IM-1",
    mount: "tht",
    pads: [tht("1", 0, 0, "circle", 1.6, 0.8), tht("2", 10.16, 0, "circle", 1.6, 0.8)],
    silk: rectSilk(body),
    body,
    orientation: "Horizontal, leads bent to the pitch. Not polarised.",
    reference: `${KICAD}: Inductor_THT/L_Axial_L5.3mm_D2.2mm_P10.16mm_Horizontal_Vishay_IM-1 (pads Ø1.6 mm, drill 0.8 mm, pitch 10.16 mm; body 5.3 × Ø2.2 mm per Vishay IM-1, doc 34030)`,
    verified: "Copied from the KiCad footprint file (read 2026-12-04). Only for axial inductors of this size; radial, toroidal and SMD inductors need their own footprint.",
  });
})();

export const FOOTPRINTS: ReadonlyArray<FootprintDef> = [
  axialResistor(10.16),
  axialResistor(7.62),
  discCap(2.5),
  discCap(5.0),
  radialCP(5, 2.0),
  radialCP(6.3, 2.5),
  led(3),
  led(5),
  axialDiode("DO-35"),
  axialDiode("DO-41"),
  to92,
  dip(8),
  dip(14),
  dip(16),
  ...[2, 3, 4, 5, 6, 7, 8].map(header),
  terminal(2),
  terminal(3),
  chip("R", "0603"),
  chip("R", "0805"),
  chip("C", "0603"),
  chip("C", "0805"),
  trimmer3386P,
  inductorIM1,
];

const BY_ID = new Map(FOOTPRINTS.map((f) => [f.id, f]));
export const footprintById = (id: string): FootprintDef | undefined => BY_ID.get(id);

// ---------- Part kind → allowed footprints with explicit pin → pad maps ----------

export type FootprintOption = {
  readonly footprint: string;
  /** Schematic pin id (circuit/parts.ts) → pad number. */
  readonly pinMap: Readonly<Record<string, string>>;
  /** Where the map comes from. */
  readonly source: string;
  readonly note?: string;
};

export type KindFootprints =
  | { readonly kind: "mapped"; readonly options: ReadonlyArray<FootprintOption> }
  /** Ground symbols and net labels: they name nets and have no physical part. */
  | { readonly kind: "net-only" }
  /** No verified mapping: the part stays off the board and is reported. */
  | { readonly kind: "unmapped"; readonly reason: string };

const same2 = { "1": "1", "2": "2" } as const;

/** Pin id → pad number from the component library's datasheet pin numbers (terminal.pin). */
function mapFromComponent(componentId: string, pins: ReadonlyArray<string>): Record<string, string> {
  const c = getComponent(componentId);
  const out: Record<string, string> = {};
  for (const id of pins) {
    const t = c?.terminals.find((x) => x.id === id);
    if (!t || t.pin === undefined) throw new Error(`footprints: ${componentId} has no pin number for ${id}`);
    out[id] = String(t.pin);
  }
  return out;
}

function dipMap(componentId: string, n: number): Record<string, string> {
  const c = getComponent(componentId);
  const out: Record<string, string> = {};
  for (const t of c?.terminals ?? []) if (t.pin !== undefined && Number(t.pin) >= 1 && Number(t.pin) <= n) out[t.id] = String(t.pin);
  if (Object.keys(out).length !== n) throw new Error(`footprints: ${componentId} does not list ${n} numbered pins`);
  return out;
}

const AXIAL_R = ["R_Axial_DIN0207_P10.16mm", "R_Axial_DIN0207_P7.62mm", "R_0805_2012Metric", "R_0603_1608Metric"];
const TO92_BJT_SRC = "component library bjt-2n3904 terminals (onsemi 2N3903/2N3904 datasheet, TO-92: 1 E, 2 B, 3 C)";

export const FOOTPRINT_OPTIONS: Readonly<Record<string, KindFootprints>> = {
  resistor: { kind: "mapped", options: AXIAL_R.map((footprint) => ({ footprint, pinMap: same2, source: "Not polarised: lead 1 → pad 1, lead 2 → pad 2." })) },
  capacitor: {
    kind: "mapped",
    options: [
      ...["C_Disc_D5.0mm_P5.00mm", "C_Disc_D5.0mm_P2.50mm", "C_0805_2012Metric", "C_0603_1608Metric"].map((footprint) => ({ footprint, pinMap: same2, source: "Not polarised: terminal 1 → pad 1, terminal 2 → pad 2." })),
      ...["CP_Radial_D5.0mm_P2.00mm", "CP_Radial_D6.3mm_P2.50mm"].map((footprint) => ({
        footprint,
        pinMap: same2,
        source: "Terminal 1 → pad 1 (+), terminal 2 → pad 2 (−).",
        note: "The circuit's capacitor is not polarised: choose this only when terminal 1 is always the more positive node.",
      })),
    ],
  },
  led: {
    kind: "mapped",
    options: ["LED_D5.0mm", "LED_D3.0mm"].map((footprint) => ({
      footprint,
      pinMap: { anode: "2", cathode: "1" },
      source: "KiCad library convention for LED_D3.0mm / LED_D5.0mm: pad 1 = cathode K (flat side), pad 2 = anode A. (The component library's lead numbering anode 1 / cathode 2 is NOT a pad number.)",
    })),
  },
  diode: {
    kind: "mapped",
    options: [
      { footprint: "D_DO-35_P7.62mm", pinMap: { anode: "2", cathode: "1" }, source: "KiCad DO-35 convention: pad 1 = cathode (banded end). DO-35 is the 1N4148's package (onsemi/Vishay 1N4148 datasheets)." },
      { footprint: "D_DO-41_P10.16mm", pinMap: { anode: "2", cathode: "1" }, source: "KiCad DO-41 convention: pad 1 = cathode (banded end). DO-41 is the 1N4001–1N4007 package." },
    ],
  },
  npn: { kind: "mapped", options: [{ footprint: "TO-92_Inline", pinMap: mapFromComponent("bjt-2n3904", ["emitter", "base", "collector"]), source: TO92_BJT_SRC }] },
  pnp: {
    kind: "mapped",
    options: [
      {
        footprint: "TO-92_Inline",
        pinMap: { emitter: "1", base: "2", collector: "3" },
        source: "onsemi 2N3906 datasheet TO-92 pinout 1 E, 2 B, 3 C, as stated by the part spec (circuit/parts.ts: \"TO-92 leads E-B-C\"). The component library has no 2N3906 entry to cross-check.",
        note: "Check the pinout of your exact 2N3906 (makers differ).",
      },
    ],
  },
  nmos: { kind: "mapped", options: [{ footprint: "TO-92_Inline", pinMap: mapFromComponent("mosfet-2n7000", ["source", "gate", "drain"]), source: "component library mosfet-2n7000 terminals (onsemi 2N7000 datasheet, TO-92: 1 S, 2 G, 3 D)" }] },
  ne555: { kind: "mapped", options: [{ footprint: "DIP-8_W7.62mm", pinMap: dipMap("timer-ne555", 8), source: "component library timer-ne555 terminals (TI NE555 datasheet SLFS022K, P package pinout)" }] },
  "74hc00": { kind: "mapped", options: [{ footprint: "DIP-14_W7.62mm", pinMap: dipMap("logic-74hc00", 14), source: "component library logic-74hc00 terminals (TI SN74HC00 datasheet SCLS181H, N package pinout)" }] },
  vsource: {
    kind: "mapped",
    options: [
      { footprint: "TerminalBlock_MKDS-1,5-2-5.08", pinMap: { pos: "1", neg: "2" }, source: "NEXUS convention for the board's supply input: + on terminal 1, − on terminal 2.", note: "A voltage source becomes the power input connector; label + on the silkscreen." },
      { footprint: "PinHeader_1x02_P2.54mm", pinMap: { pos: "1", neg: "2" }, source: "NEXUS convention for the board's supply input: + on pin 1 (square pad), − on pin 2." },
    ],
  },
  switch: {
    kind: "mapped",
    options: [
      { footprint: "PinHeader_1x02_P2.54mm", pinMap: same2, source: "Off-board switch wired to a 2-pin header: terminal 1 → pin 1, terminal 2 → pin 2.", note: "No switch footprint is in the library; the switch is connected by wires." },
      { footprint: "TerminalBlock_MKDS-1,5-2-5.08", pinMap: same2, source: "Off-board switch wired to a terminal block: terminal 1 → 1, terminal 2 → 2." },
    ],
  },
  ground: { kind: "net-only" },
  label: { kind: "net-only" },
  isource: { kind: "unmapped", reason: "An ideal current source has no physical part to place." },
  inductor: {
    kind: "mapped",
    options: [
      {
        footprint: "L_Axial_L5.3mm_D2.2mm_P10.16mm_Horizontal_Vishay_IM-1",
        pinMap: same2,
        source: "Not polarised: terminal 1 → pad 1, terminal 2 → pad 2 (KiCad footprint, Vishay IM-1 datasheet).",
        note: "Assumes an axial inductor of Vishay IM-1 size. Radial, toroidal or SMD inductors need another footprint: remove it from the board if yours differs.",
      },
    ],
  },
  pot: {
    kind: "mapped",
    options: [
      {
        footprint: "Potentiometer_Bourns_3386P_Vertical",
        pinMap: { "1": "1", w: "2", "3": "3" },
        source: "Bourns 3386 datasheet: terminals 1 and 3 are the track ends, 2 is the wiper (same numbering in the KiCad footprint).",
        note: "Assumes a Bourns 3386P trimmer. Panel pots and other trimmer series have different pinouts and pitches.",
      },
    ],
  },
  pmos: { kind: "unmapped", reason: "Generic P-MOSFET: real parts' pinouts differ (the part spec says to check the datasheet), so no pin → pad map is assumed." },
  "arduino-uno": { kind: "unmapped", reason: "Development board: connect it with headers you place and wire manually; no board footprint in the library." },
  esp32: { kind: "unmapped", reason: "Development board: connect it with headers you place and wire manually; no board footprint in the library." },
};

export function footprintChoices(kind: string): KindFootprints {
  return FOOTPRINT_OPTIONS[kind] ?? { kind: "unmapped", reason: `No footprint mapping for part kind "${kind}".` };
}

/** The (kind, footprint) option, when that footprint is allowed for the kind. */
export function optionFor(kind: string, footprint: string): FootprintOption | undefined {
  const c = footprintChoices(kind);
  return c.kind === "mapped" ? c.options.find((o) => o.footprint === footprint) : undefined;
}
